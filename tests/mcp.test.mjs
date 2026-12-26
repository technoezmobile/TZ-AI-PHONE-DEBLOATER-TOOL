import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SERVER_PATH = path.resolve('mcp/tz-debloater-mcp.mjs');

function createMockCli() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tz-mcp-mock-'));
  const file = path.join(dir, 'mock-cli.mjs');
  fs.writeFileSync(
    file,
    `#!/usr/bin/env node
const args = process.argv.slice(2);
const cmd = args[0];
if (cmd === 'doctor') {
  console.log(JSON.stringify({ status: 'ok', adb: 'available', received: args }));
} else if (cmd === 'devices') {
  console.log(JSON.stringify([{ serial: 'MOCK1234', model: 'Poco X3 Pro', state: 'device' }]));
} else if (cmd === 'scan') {
  console.log(JSON.stringify({ count: 1, received: args, packages: [{ package_id: 'com.facebook.katana' }] }));
} else if (cmd === 'plan') {
  console.log(JSON.stringify({ plan: true, received: args }));
} else if (cmd === 'apply') {
  console.log(JSON.stringify({ applied: true, received: args }));
} else if (cmd === 'restore') {
  console.log(JSON.stringify({ restored: true, received: args }));
} else {
  console.error('Unknown command: ' + cmd);
  process.exit(2);
}
`,
    'utf8'
  );
  return { dir, file };
}

function startClient(envOverrides = {}) {
  const child = spawn(process.execPath, [SERVER_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...envOverrides },
  });
  const pending = new Map();
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const resolver = pending.get(msg.id);
      if (resolver) {
        pending.delete(msg.id);
        resolver(msg);
      }
    }
  });
  let nextId = 1;
  return {
    send(method, params) {
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    close() {
      child.kill();
    },
  };
}

test('MCP initialize, ping, tools/list, and resources work cleanly', async () => {
  const mock = createMockCli();
  const client = startClient({ TZ_DEBLOATER_BIN: mock.file });
  try {
    const init = await client.send('initialize', {});
    assert.equal(init.result.protocolVersion, '2024-11-05');
    assert.equal(init.result.serverInfo.name, 'tz-debloater-mcp');

    const ping = await client.send('ping');
    assert.deepEqual(ping.result, {});

    const tools = await client.send('tools/list');
    assert.equal(tools.result.tools.length, 9);

    const resources = await client.send('resources/list');
    assert.equal(resources.result.resources.length, 2);

    const policy = await client.send('resources/read', { uri: 'tz://safety-policy' });
    assert.match(policy.result.contents[0].text, /Three-Axis Classification/);
  } finally {
    client.close();
    fs.rmSync(mock.dir, { recursive: true, force: true });
  }
});

test('MCP read-only tools execute safely via mock CLI and pass args cleanly', async () => {
  const mock = createMockCli();
  const client = startClient({ TZ_DEBLOATER_BIN: mock.file });
  try {
    const doc = await client.send('tools/call', { name: 'tz_doctor', arguments: {} });
    assert.equal(doc.result.isError, false);
    const docPayload = JSON.parse(doc.result.content[0].text);
    assert.equal(docPayload.ok, true);
    assert.equal(docPayload.data.status, 'ok');

    const scan = await client.send('tools/call', {
      name: 'tz_scan_packages',
      arguments: { device: 'MOCK1234', user: 10, view: 'candidates', search: 'facebook' },
    });
    assert.equal(scan.result.isError, false);
    const scanPayload = JSON.parse(scan.result.content[0].text);
    assert.deepEqual(scanPayload.data.received, [
      'scan',
      '--json',
      '-u',
      '10',
      '-d',
      'MOCK1234',
      '--view',
      'candidates',
      '--search',
      'facebook',
    ]);
  } finally {
    client.close();
    fs.rmSync(mock.dir, { recursive: true, force: true });
  }
});

test('MCP enforces strict safety gates and rejects injection attempts', async () => {
  const mock = createMockCli();
  const client = startClient({ TZ_DEBLOATER_BIN: mock.file });
  try {
    // 1. Shell injection package ID rejected
    const badPkg = await client.send('tools/call', {
      name: 'tz_plan_debloat',
      arguments: { packages: ['com.bad.pkg; rm -rf /'] },
    });
    assert.equal(badPkg.result.isError, true);
    assert.match(badPkg.result.content[0].text, /Invalid package ID/);

    // 2. tz_apply_actions defaults to dry_run: true (calls `plan`, NOT `apply`)
    const dryRun = await client.send('tools/call', {
      name: 'tz_apply_actions',
      arguments: { packages: ['com.facebook.katana'], action: 'disable' },
    });
    assert.equal(dryRun.result.isError, false);
    const dryPayload = JSON.parse(dryRun.result.content[0].text);
    assert.equal(dryPayload.dry_run, true);
    assert.equal(dryPayload.data.plan, true);

    // 3. Live apply without confirm: true blocked (exit 3)
    const noConfirm = await client.send('tools/call', {
      name: 'tz_apply_actions',
      arguments: {
        packages: ['com.facebook.katana'],
        expected_device_serial: 'MOCK1234',
        dry_run: false,
      },
    });
    assert.equal(noConfirm.result.isError, true);
    assert.equal(JSON.parse(noConfirm.result.content[0].text).exitCode, 3);

    // 4. Live apply without expected_device_serial blocked (exit 2)
    const noSerial = await client.send('tools/call', {
      name: 'tz_apply_actions',
      arguments: {
        packages: ['com.facebook.katana'],
        dry_run: false,
        confirm: true,
      },
    });
    assert.equal(noSerial.result.isError, true);
    assert.equal(JSON.parse(noSerial.result.content[0].text).exitCode, 2);

    // 5. Explicit confirmed live apply runs cleanly
    const confirmed = await client.send('tools/call', {
      name: 'tz_apply_actions',
      arguments: {
        packages: ['com.facebook.katana'],
        action: 'uninstall',
        expected_device_serial: 'MOCK1234',
        dry_run: false,
        confirm: true,
      },
    });
    assert.equal(confirmed.result.isError, false);
    assert.equal(JSON.parse(confirmed.result.content[0].text).data.applied, true);

    // 6. Explicit confirmed restore runs cleanly
    const restored = await client.send('tools/call', {
      name: 'tz_restore_packages',
      arguments: {
        expected_device_serial: 'MOCK1234',
        latest: true,
        confirm: true,
      },
    });
    assert.equal(restored.result.isError, false);
    assert.equal(JSON.parse(restored.result.content[0].text).data.restored, true);
  } finally {
    client.close();
    fs.rmSync(mock.dir, { recursive: true, force: true });
  }
});

test('MCP reports a clean structured error when tz-debloater binary is absent', async () => {
  const client = startClient({ TZ_DEBLOATER_BIN: '', PATH: '' });
  try {
    const res = await client.send('tools/call', { name: 'tz_doctor', arguments: {} });
    assert.equal(res.result.isError, true);
    const payload = JSON.parse(res.result.content[0].text);
    assert.equal(payload.exitCode, 5);
    assert.match(payload.error, /not found/i);
  } finally {
    client.close();
  }
});
