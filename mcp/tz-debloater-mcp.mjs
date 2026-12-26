#!/usr/bin/env node
/**
 * TZ AI DEBLOATER TOOL — Model Context Protocol (MCP) Server
 * Protocol: JSON-RPC 2.0 over stdio (MCP 2024-11-05)
 * Zero external runtime dependencies.
 *
 * Security invariants:
 *  - Spawns `tz-debloater` exclusively via execFile (no shell interpolation).
 *  - Strict allowlist/regex validation on every device serial, package ID, user ID, action, and intent.
 *  - Destructive tool `tz_apply_actions` defaults to `dry_run: true`.
 *  - Live mutations (`tz_apply_actions` with `dry_run: false`, `tz_restore_packages`)
 *    strictly require `confirm: true` AND an explicit `expected_device_serial`.
 *  - Never logs secrets or API keys.
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const SERVER_NAME = 'tz-debloater-mcp';
const SERVER_VERSION = '2.0.0';
const PROTOCOL_VERSION = '2024-11-05';
const EXEC_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const RELEASE_URL =
  'https://github.com/technoezmobile/TZ-AI-PHONE-DEBLOATER-TOOL/releases/tag/v2.0.0';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// Strict validation patterns (defense-in-depth against injection & malformed calls)
const PKG_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const SERIAL_RE = /^[a-zA-Z0-9._:-]+$/;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

const ALLOWED_VIEWS = new Set(['candidates', 'all', 'system', 'removed']);
const ALLOWED_RATINGS = new Set(['recommended', 'advanced', 'expert', 'unsafe', 'unlisted']);
const ALLOWED_TYPES = new Set(['system', 'updatedsystem', 'user']);
const ALLOWED_STATES = new Set(['enabled', 'disabled', 'uninstalled']);
const ALLOWED_INTENTS = new Set(['bloatware', 'trackers', 'promos']);
const ALLOWED_APPLY_ACTIONS = new Set(['disable', 'uninstall', 'enable', 'restore']);

const SAFETY_POLICY_DOC = `# TZ AI DEBLOATER TOOL — Safety Policy Contract (MCP)

1. Three-Axis Classification:
   - Android Package Type: System | UpdatedSystem | User
   - Community Catalog Rating: Recommended | Advanced | Expert | Unsafe | Unlisted
   - Current Removal Eligibility: Eligible | ReviewOnly | Protected | AlreadyRemoved
   Catalog recommendations NEVER override runtime device protection rules.

2. Protected Components (Blocked from Disable / Uninstall):
   - Active home screen launcher (resolved dynamically per user)
   - Active default keyboard / IME (resolved dynamically per user)
   - Critical modem, telephony, and vendor core services (e.g. com.mediatek.telephony, com.mediatek.ims)

3. Multi-User Profile Isolation:
   - Every command targets an explicit Android user ID (--user <id>, default 0).
   - Never assume changes apply across Owner (0), Work (10), and Dual Apps (999).

4. Destructive Action Gate (MCP):
   - Always call tz_list_devices and tz_plan_debloat (or tz_apply_actions with dry_run: true) first.
   - Live mutations REQUIRE confirm: true AND expected_device_serial matching the exact connected device.
   - Present the exact proposed action list to the human operator before invoking confirm: true.

5. Exit Codes (tz-debloater CLI):
   0 Success · 1 Runtime Error · 2 Usage Error · 3 Confirmation Declined · 4 Policy Violation · 5 Device Offline

6. Local Journal & Recovery:
   - Operation journal: %LOCALAPPDATA%\\TZ_AI_Debloater\\operation_journal.json (Windows) or XDG/local app data.
   - Undo any change via tz_restore_packages (or tz-debloater restore --latest -y).
`;

const CLI_REF_DOC = `# tz-debloater CLI Reference (v2.0.0)

Subcommands (append --json for machine-readable stdout):
  doctor                                 Environment, ADB, keyring, journal diagnostics
  devices                                Connected Android devices & connection states
  users [-d <serial>]                    Android user profiles
  scan [-d <s>] [-u <id>] [filters]      Scan packages (--view, --search, --rating, --type, --state)
  candidates [-d <s>] [-u <id>]          Shorthand for scan --view candidates
  plan --intent <bloatware|trackers|promos> | --packages <id,...> [--action <act>]
  apply --packages <id,...> --action <disable|uninstall|enable|restore> [-y] | --plan <file.json>
  history [--limit <n>]                  View recorded operation journal
  restore --latest | --packages <id,...> Restore previously removed/disabled packages
  config <subcommand>                    Inspect/update profiles & endpoints
  models                                 Discover models for active AI profile
`;

/**
 * Locate the tz-debloater CLI binary without modifying PATH.
 */
function findCliBinary() {
  const override = process.env.TZ_DEBLOATER_BIN;
  if (override && fs.existsSync(override)) {
    return { command: override, prefixArgs: [] };
  }

  const isWin = process.platform === 'win32';
  const binName = isWin ? 'tz-debloater.exe' : 'tz-debloater';
  const candidates = [
    path.join(REPO_ROOT, 'src-tauri', 'target', 'release', binName),
    path.join(REPO_ROOT, 'src-tauri', 'target', 'debug', binName),
  ];

  if (isWin && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'TZ_AI_Debloater', binName));
    candidates.push(path.join(process.env.LOCALAPPDATA, 'TZ_AI_Debloater', binName));
  } else {
    candidates.push(path.join(os.homedir(), '.local', 'bin', binName));
    candidates.push(path.join('/usr/local/bin', binName));
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { command: candidate, prefixArgs: [] };
    }
  }

  // Fallback to PATH lookup via execFile
  return { command: binName, prefixArgs: [], fromPath: true };
}

function validateDeviceSerial(value, fieldName = 'device') {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 128 || !SERIAL_RE.test(value)) {
    throw new Error(`Invalid ${fieldName}: must match /^[a-zA-Z0-9._:-]+$/ (max 128 chars).`);
  }
  return value;
}

function validateUserId(value) {
  if (value === undefined || value === null) return 0;
  if (!Number.isInteger(value) || value < 0 || value > 9999) {
    throw new Error('Invalid user: must be an integer between 0 and 9999.');
  }
  return value;
}

function validatePackageList(list) {
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('packages must be a non-empty array of Android package IDs.');
  }
  if (list.length > 100) {
    throw new Error('packages cannot exceed 100 entries per call.');
  }
  for (const pkg of list) {
    if (typeof pkg !== 'string' || pkg.length > 255 || !PKG_ID_RE.test(pkg)) {
      throw new Error(
        `Invalid package ID '${String(pkg)}': must match reverse-DNS format (e.g. com.example.app).`
      );
    }
  }
  return [...new Set(list)];
}

function validateEnum(value, set, label) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !set.has(value.toLowerCase())) {
    throw new Error(`Invalid ${label} '${String(value)}'. Allowed: ${[...set].join(', ')}.`);
  }
  return value.toLowerCase();
}

function validateSearch(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 80 || CONTROL_CHAR_RE.test(value)) {
    throw new Error('Invalid search query: max 80 printable characters.');
  }
  return value;
}

/**
 * Execute the CLI safely without a shell.
 * Supports .mjs/.js mock CLI scripts when TZ_DEBLOATER_BIN points to a Node script.
 */
function runCli(args) {
  const located = findCliBinary();
  let cmd = located.command;
  let finalArgs = [...located.prefixArgs, ...args];

  if (/\.(mjs|cjs|js)$/i.test(cmd)) {
    finalArgs = [cmd, ...finalArgs];
    cmd = process.execPath;
  }

  return new Promise((resolve) => {
    execFile(
      cmd,
      finalArgs,
      {
        timeout: EXEC_TIMEOUT_MS,
        maxBuffer: MAX_BUFFER_BYTES,
        windowsHide: true,
        shell: false,
      },
      (error, stdout, stderr) => {
        if (error && error.code === 'ENOENT') {
          resolve({
            ok: false,
            exitCode: 5,
            error: 'tz-debloater CLI binary not found.',
            hint: `Install tz-debloater from ${RELEASE_URL} or set TZ_DEBLOATER_BIN to its path.`,
          });
          return;
        }
        const exitCode = typeof error?.code === 'number' ? error.code : error ? 1 : 0;
        const rawOut = (stdout || '').trim();
        const rawErr = (stderr || '').trim();

        let parsed = null;
        if (rawOut) {
          try {
            parsed = JSON.parse(rawOut);
          } catch {
            // Non-JSON text output returned cleanly below
          }
        }

        if (error) {
          resolve({
            ok: false,
            exitCode,
            error: rawErr || error.message,
            data: parsed ?? (rawOut || null),
          });
          return;
        }

        resolve({
          ok: true,
          exitCode: 0,
          data: parsed ?? rawOut,
        });
      }
    );
  });
}

const TOOLS = [
  {
    name: 'tz_doctor',
    description:
      'Run environment diagnostics (OS, ADB bridge, native credential vault, audit journal, connected devices). Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'tz_list_devices',
    description: 'List all connected USB and wireless ADB Android devices and states. Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'tz_list_users',
    description: 'List Android user profiles (Owner 0, Work 10, Dual Apps 999) for a device. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string', description: 'Optional ADB device serial number.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'tz_scan_packages',
    description:
      'Inspect installed packages for a device and user profile with optional filters. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string', description: 'Optional ADB device serial number.' },
        user: { type: 'integer', minimum: 0, maximum: 9999, default: 0 },
        view: { type: 'string', enum: ['candidates', 'all', 'system', 'removed'] },
        search: { type: 'string', maxLength: 80 },
        rating: {
          type: 'string',
          enum: ['recommended', 'advanced', 'expert', 'unsafe', 'unlisted'],
        },
        type: { type: 'string', enum: ['system', 'updatedsystem', 'user'] },
        state: { type: 'string', enum: ['enabled', 'disabled', 'uninstalled'] },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'tz_list_candidates',
    description: 'List catalog-verified debloat candidates for the target device/user. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string' },
        user: { type: 'integer', minimum: 0, maximum: 9999, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'tz_get_history',
    description: 'Read local operation journal history entries for audit and recovery. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 20 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'tz_plan_debloat',
    description:
      'Generate a SafetyPolicy-validated dry-run ActionPlan by intent (bloatware, trackers, promos) or explicit package IDs. Does NOT modify the device.',
    inputSchema: {
      type: 'object',
      properties: {
        device: { type: 'string' },
        user: { type: 'integer', minimum: 0, maximum: 9999, default: 0 },
        intent: { type: 'string', enum: ['bloatware', 'trackers', 'promos'] },
        packages: { type: 'array', items: { type: 'string' }, maxItems: 100 },
        action: { type: 'string', enum: ['disable', 'uninstall', 'enable', 'restore'] },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'tz_apply_actions',
    description:
      'Execute approved package actions on a connected Android device. DEFAULTS TO dry_run: true. Live execution requires BOTH confirm: true AND expected_device_serial matching the target device.',
    inputSchema: {
      type: 'object',
      properties: {
        expected_device_serial: {
          type: 'string',
          description: 'Required for live execution: exact target device serial for cross-device safety.',
        },
        user: { type: 'integer', minimum: 0, maximum: 9999, default: 0 },
        packages: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 100 },
        action: {
          type: 'string',
          enum: ['disable', 'uninstall', 'enable', 'restore'],
          default: 'disable',
        },
        dry_run: {
          type: 'boolean',
          default: true,
          description: 'When true (default), runs plan validation only without touching the device.',
        },
        confirm: {
          type: 'boolean',
          default: false,
          description: 'Must be explicitly true (after human approval) to mutate the device.',
        },
      },
      required: ['packages'],
      additionalProperties: false,
    },
  },
  {
    name: 'tz_restore_packages',
    description:
      'Restore previously disabled or uninstalled packages back to their prior state. Requires confirm: true and expected_device_serial.',
    inputSchema: {
      type: 'object',
      properties: {
        expected_device_serial: {
          type: 'string',
          description: 'Exact target device serial for safety verification.',
        },
        user: { type: 'integer', minimum: 0, maximum: 9999, default: 0 },
        latest: { type: 'boolean', default: false },
        packages: { type: 'array', items: { type: 'string' }, maxItems: 100 },
        confirm: { type: 'boolean', default: false },
      },
      required: ['expected_device_serial', 'confirm'],
      additionalProperties: false,
    },
  },
];

const RESOURCES = [
  {
    uri: 'tz://safety-policy',
    name: 'TZ Debloater Safety Policy Contract',
    description: '3-axis package classification, protected component rules, confirmation gate, and exit codes.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'tz://cli-reference',
    name: 'tz-debloater CLI Reference',
    description: 'Complete CLI subcommand summary and machine-readable JSON contract.',
    mimeType: 'text/markdown',
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'tz_doctor':
      return runCli(['doctor', '--json']);

    case 'tz_list_devices':
      return runCli(['devices', '--json']);

    case 'tz_list_users': {
      const cliArgs = ['users', '--json'];
      const dev = validateDeviceSerial(args.device);
      if (dev) cliArgs.push('-d', dev);
      return runCli(cliArgs);
    }

    case 'tz_scan_packages': {
      const cliArgs = ['scan', '--json', '-u', String(validateUserId(args.user))];
      const dev = validateDeviceSerial(args.device);
      if (dev) cliArgs.push('-d', dev);
      const view = validateEnum(args.view, ALLOWED_VIEWS, 'view');
      if (view) cliArgs.push('--view', view);
      const search = validateSearch(args.search);
      if (search) cliArgs.push('--search', search);
      const rating = validateEnum(args.rating, ALLOWED_RATINGS, 'rating');
      if (rating) cliArgs.push('--rating', rating);
      const pkgType = validateEnum(args.type, ALLOWED_TYPES, 'type');
      if (pkgType) cliArgs.push('--type', pkgType);
      const state = validateEnum(args.state, ALLOWED_STATES, 'state');
      if (state) cliArgs.push('--state', state);
      return runCli(cliArgs);
    }

    case 'tz_list_candidates': {
      const cliArgs = ['candidates', '--json', '-u', String(validateUserId(args.user))];
      const dev = validateDeviceSerial(args.device);
      if (dev) cliArgs.push('-d', dev);
      return runCli(cliArgs);
    }

    case 'tz_get_history': {
      const limit = args.limit === undefined ? 20 : args.limit;
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
        throw new Error('limit must be an integer between 1 and 200.');
      }
      return runCli(['history', '--json', '--limit', String(limit)]);
    }

    case 'tz_plan_debloat': {
      const cliArgs = ['plan', '--json', '-u', String(validateUserId(args.user))];
      const dev = validateDeviceSerial(args.device);
      if (dev) cliArgs.push('-d', dev);
      const intent = validateEnum(args.intent, ALLOWED_INTENTS, 'intent');
      const action = validateEnum(args.action, ALLOWED_APPLY_ACTIONS, 'action');
      if (args.packages && args.packages.length > 0) {
        const pkgs = validatePackageList(args.packages);
        cliArgs.push('--packages', pkgs.join(','));
        if (action) cliArgs.push('--action', action);
      } else if (intent) {
        cliArgs.push('--intent', intent);
      } else {
        throw new Error('Provide either intent (bloatware|trackers|promos) or packages[].');
      }
      return runCli(cliArgs);
    }

    case 'tz_apply_actions': {
      const pkgs = validatePackageList(args.packages);
      const action = validateEnum(args.action ?? 'disable', ALLOWED_APPLY_ACTIONS, 'action');
      const user = validateUserId(args.user);
      const dryRun = args.dry_run !== false; // strictly true unless explicitly false
      const dev = validateDeviceSerial(args.expected_device_serial, 'expected_device_serial');

      if (dryRun) {
        const cliArgs = ['plan', '--json', '-u', String(user), '--packages', pkgs.join(','), '--action', action];
        if (dev) cliArgs.push('-d', dev);
        const res = await runCli(cliArgs);
        return { ...res, dry_run: true, note: 'Dry-run only. No device changes were executed.' };
      }

      if (args.confirm !== true) {
        return {
          ok: false,
          exitCode: 3,
          error:
            'Safety gate blocked execution: live mutation requires confirm: true after explicit human approval.',
        };
      }
      if (!dev) {
        return {
          ok: false,
          exitCode: 2,
          error:
            'Safety gate blocked execution: expected_device_serial is required for live mutations.',
        };
      }

      return runCli([
        'apply',
        '--json',
        '-d',
        dev,
        '-u',
        String(user),
        '--packages',
        pkgs.join(','),
        '--action',
        action,
        '-y',
      ]);
    }

    case 'tz_restore_packages': {
      const dev = validateDeviceSerial(args.expected_device_serial, 'expected_device_serial');
      if (!dev) {
        return {
          ok: false,
          exitCode: 2,
          error: 'Safety gate blocked restore: expected_device_serial is required.',
        };
      }
      if (args.confirm !== true) {
        return {
          ok: false,
          exitCode: 3,
          error: 'Safety gate blocked restore: confirm: true is required after explicit approval.',
        };
      }
      const user = validateUserId(args.user);
      const cliArgs = ['restore', '--json', '-d', dev, '-u', String(user), '-y'];
      if (args.latest === true) {
        cliArgs.push('--latest');
      } else {
        const pkgs = validatePackageList(args.packages);
        cliArgs.push('--packages', pkgs.join(','));
      }
      return runCli(cliArgs);
    }

    default:
      return null;
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    sendError(null, -32700, 'Parse error: invalid JSON.');
    return;
  }

  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    sendError(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request.');
    return;
  }

  const { id, method, params } = msg;

  // Notifications have no id and require no response
  if (id === undefined || id === null) {
    return;
  }

  try {
    switch (method) {
      case 'initialize':
        sendResult(id, {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: SERVER_NAME,
            version: SERVER_VERSION,
          },
          instructions:
            'Always read tz://safety-policy and run tz_list_devices + tz_plan_debloat (or tz_apply_actions with dry_run: true) before requesting human approval for any live mutation.',
        });
        return;

      case 'ping':
        sendResult(id, {});
        return;

      case 'tools/list':
        sendResult(id, { tools: TOOLS });
        return;

      case 'resources/list':
        sendResult(id, { resources: RESOURCES });
        return;

      case 'resources/read': {
        const uri = params?.uri;
        if (uri === 'tz://safety-policy') {
          sendResult(id, {
            contents: [{ uri, mimeType: 'text/markdown', text: SAFETY_POLICY_DOC }],
          });
          return;
        }
        if (uri === 'tz://cli-reference') {
          sendResult(id, {
            contents: [{ uri, mimeType: 'text/markdown', text: CLI_REF_DOC }],
          });
          return;
        }
        sendError(id, -32002, `Resource not found: ${String(uri)}`);
        return;
      }

      case 'tools/call': {
        const toolName = params?.name;
        const toolArgs = params?.arguments ?? {};
        const outcome = await handleToolCall(toolName, toolArgs);
        if (outcome === null) {
          sendError(id, -32601, `Unknown tool: ${String(toolName)}`);
          return;
        }
        sendResult(id, {
          isError: !outcome.ok,
          content: [{ type: 'text', text: JSON.stringify(outcome, null, 2) }],
        });
        return;
      }

      default:
        sendError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    sendResult(id, {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            ok: false,
            exitCode: 2,
            error: err instanceof Error ? err.message : String(err),
          }),
        },
      ],
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (trimmed) {
    void handleMessage(trimmed);
  }
});
