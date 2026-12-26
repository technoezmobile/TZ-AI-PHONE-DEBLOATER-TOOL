# AI Agent Integration (Model Context Protocol — MCP)

TZ AI DEBLOATER TOOL ships a zero-dependency **Model Context Protocol (MCP)** server ([`mcp/tz-debloater-mcp.mjs`](../mcp/tz-debloater-mcp.mjs)) implementing JSON-RPC 2.0 over `stdio` (`2024-11-05`). Any MCP-compatible agent (Claude Desktop, Cursor, Antigravity, Cline, etc.) can inspect Android devices, evaluate debloat plans, and execute approved operations safely through the `tz-debloater` CLI.

---

## 1. Prerequisites

1. **Node.js 20+** installed.
2. **`tz-debloater` CLI binary** downloaded from [Release v1.1.0](https://github.com/technoezmobile/TZ-AI-PHONE-DEBLOATER-TOOL/releases/tag/v1.1.0) (or built via `cargo build --release --bin tz-debloater`).
3. Optional: set `TZ_DEBLOATER_BIN` if `tz-debloater` is not in your system `PATH` or default install directory.

Start manually for debugging:

```bash
npm run mcp
```

---

## 2. Client Configuration

Add the following server block to your MCP client config (Claude Desktop `claude_desktop_config.json`, Cursor `.cursor/mcp.json`, or Antigravity MCP config):

```json
{
  "mcpServers": {
    "tz-debloater": {
      "command": "node",
      "args": ["<PATH_TO_REPO>/mcp/tz-debloater-mcp.mjs"],
      "env": {
        "TZ_DEBLOATER_BIN": "<OPTIONAL_PATH_TO_TZ_DEBLOATER_BINARY>"
      }
    }
  }
}
```

---

## 3. Exposed Tools (9)

| Tool | Access | Safety Gate | Description |
| :--- | :--- | :--- | :--- |
| `tz_doctor` | Read-only | None | OS, ADB bridge, native vault, journal, and device diagnostics |
| `tz_list_devices` | Read-only | None | List USB and wireless ADB Android devices |
| `tz_list_users` | Read-only | None | List Android user profiles (0, 10, 999) |
| `tz_scan_packages` | Read-only | Allowlist filters | Inspect packages with `view`, `search`, `rating`, `type`, `state` |
| `tz_list_candidates` | Read-only | None | List catalog-verified debloat candidates |
| `tz_get_history` | Read-only | Bounded `limit` | Inspect recorded local operation journal |
| `tz_plan_debloat` | Read-only | Dry-run only | Generate SafetyPolicy-checked ActionPlan |
| `tz_apply_actions` | **Mutating** | **`dry_run: true` default** · requires `confirm: true` + `expected_device_serial` | Apply `disable`, `uninstall`, `enable`, or `restore` |
| `tz_restore_packages` | **Mutating** | Requires `confirm: true` + `expected_device_serial` | Undo latest operation or restore specified package IDs |

### Exposed Resources (2)
- `tz://safety-policy` — Three-axis classification, protected role rules, confirmation contract, and POSIX exit codes.
- `tz://cli-reference` — Concise `tz-debloater` CLI command reference.

---

## 4. Security & Permission Guarantees

- **No Shell Execution:** Always spawns `tz-debloater` using `execFile` with argument arrays (`shell: false`, `30s` timeout, `8 MB` buffer cap).
- **Strict Input Validation:** Regex-checks every package ID (`^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$`), device serial (`^[a-zA-Z0-9._:-]+$`), user ID (`0–9999`), enum filter, and search string.
- **Cross-Device Protection:** Mutating tools require `expected_device_serial`; the underlying CLI additionally verifies `plan.target_device_serial` and `plan.target_user_id` match before execution.
- **Explicit Approval Gate:** Calling `tz_apply_actions` without `dry_run: false` always runs a dry-run plan. Calling with `dry_run: false` without `confirm: true` fails with exit code `3`.
- **Zero Telemetry / Zero Secrets:** Credentials remain exclusively in the host OS native vault (Windows DPAPI, macOS Keychain, Linux Secret Service).

---

## 5. End-to-End Test Suite

Run both the Tauri IPC contract tests and the full MCP stdio end-to-end test suite:

```bash
npm test
```
