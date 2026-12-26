import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import fs from "node:fs";
// @ts-expect-error type error without @types/node package
import path from "node:path";
// @ts-expect-error type error without @types/node package
import { execFile } from "node:child_process";

const host = process.env.TAURI_DEV_HOST;
const SAFE_SERIAL = /^[A-Za-z0-9.:_-]{2,80}$/;

function findAdb(): string | null {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk", "platform-tools", "adb.exe"),
    "C:\\platform-tools\\adb.exe",
    "C:\\Android\\platform-tools\\adb.exe",
    "adb",
  ];
  for (const c of candidates) {
    if (c === "adb") return c;
    try {
      if (c && fs.existsSync(c)) return c;
    } catch {
      // ignore
    }
  }
  return null;
}

function runAdb(args: string[], timeoutMs = 6000): Promise<string> {
  return new Promise((resolve, reject) => {
    const adb = findAdb();
    if (!adb) return reject(new Error("ADB not found"));
    execFile(adb, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err: any, stdout: string, stderr: string) => {
      if (err) return reject(new Error(stderr || err.message || "ADB error"));
      resolve(stdout || "");
    });
  });
}

function devReadOnlyAdbPlugin(): Plugin {
  return {
    name: "tz-dev-readonly-adb",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith("/__dev_adb/")) return next();
        const remote = req.socket?.remoteAddress || "";
        if (remote && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: "localhost only" }));
          return;
        }
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        try {
          const u = new URL(req.url, "http://127.0.0.1");
          if (u.pathname === "/__dev_adb/status") {
            const adb = findAdb();
            if (!adb) {
              res.end(JSON.stringify({ found: false, path: null, version: null, source: "Missing" }));
              return;
            }
            try {
              const out = await runAdb(["version"]);
              const first = out.split(/\r?\n/)[0] || "ADB available";
              res.end(JSON.stringify({ found: true, path: adb, version: first.trim(), source: "System" }));
            } catch {
              res.end(JSON.stringify({ found: false, path: null, version: null, source: "Missing" }));
            }
            return;
          }
          if (u.pathname === "/__dev_adb/devices") {
            const out = await runAdb(["devices", "-l"]);
            const lines = out.split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean);
            const devices = [];
            for (const line of lines) {
              const parts = line.split(/\s+/);
              const serial = parts[0];
              const rawState = parts[1];
              if (!serial || !SAFE_SERIAL.test(serial)) continue;
              const state =
                rawState === "device" ? "Ready" :
                rawState === "unauthorized" ? "Unauthorized" :
                rawState === "offline" ? "Offline" :
                rawState;
              let model = (parts.find((p) => p.startsWith("model:")) || "").replace("model:", "").replace(/_/g, " ") || "Android Device";
              let brand = "";
              let android_version = "";
              if (state === "Ready") {
                try {
                  const [b, m, v] = await Promise.all([
                    runAdb(["-s", serial, "shell", "getprop", "ro.product.brand"]),
                    runAdb(["-s", serial, "shell", "getprop", "ro.product.model"]),
                    runAdb(["-s", serial, "shell", "getprop", "ro.build.version.release"]),
                  ]);
                  brand = b.trim();
                  if (m.trim()) model = m.trim();
                  android_version = v.trim();
                } catch {
                  // keep fallback model
                }
              }
              devices.push({
                serial,
                state,
                brand,
                model,
                android_version,
                connection_type: serial.includes(":") ? "Wireless" : "USB",
              });
            }
            res.end(JSON.stringify(devices));
            return;
          }
          if (u.pathname === "/__dev_adb/users") {
            const serial = u.searchParams.get("serial") || "";
            if (!SAFE_SERIAL.test(serial)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: "Invalid serial" }));
              return;
            }
            const out = await runAdb(["-s", serial, "shell", "pm", "list", "users"]);
            const users = [];
            for (const line of out.split(/\r?\n/)) {
              const m = line.match(/UserInfo\{(\d+):([^:}]+)/);
              if (m) users.push({ id: Number(m[1]), name: m[2].trim(), is_running: line.includes("running") });
            }
            res.end(JSON.stringify(users.length ? users : [{ id: 0, name: "Owner", is_running: true }]));
            return;
          }
          if (u.pathname === "/__dev_adb/packages") {
            const serial = u.searchParams.get("serial") || "";
            const userIdRaw = u.searchParams.get("userId") || "0";
            if (!SAFE_SERIAL.test(serial) || !/^\d{1,3}$/.test(userIdRaw)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: "Invalid arguments" }));
              return;
            }
            const [allOut, disOut, sysOut] = await Promise.all([
              runAdb(["-s", serial, "shell", "pm", "list", "packages", "--user", userIdRaw], 12000),
              runAdb(["-s", serial, "shell", "pm", "list", "packages", "-d", "--user", userIdRaw], 12000),
              runAdb(["-s", serial, "shell", "pm", "list", "packages", "-s", "--user", userIdRaw], 12000),
            ]);
            const disabled = new Set(disOut.split(/\r?\n/).map((l) => l.replace(/^package:/, "").trim()).filter(Boolean));
            const system = new Set(sysOut.split(/\r?\n/).map((l) => l.replace(/^package:/, "").trim()).filter(Boolean));
            const pkgs = allOut
              .split(/\r?\n/)
              .map((l) => l.replace(/^package:/, "").trim())
              .filter(Boolean)
              .sort()
              .map((id) => ({
                package_id: id,
                state: disabled.has(id) ? "Disabled" : "Enabled",
                package_type: system.has(id) ? "System" : "User",
                removal_recommendation: "Unlisted",
                description: system.has(id) ? "System package detected via live ADB." : "User-installed package detected via live ADB.",
                safety_eligibility: system.has(id) ? "ReviewRequired" : "Eligible",
                origin: "LiveADB",
              }));
            res.end(JSON.stringify(pkgs));
            return;
          }
          res.statusCode = 404;
          res.end(JSON.stringify({ error: "Not found" }));
        } catch (err: any) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || "ADB bridge error" }));
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), devReadOnlyAdbPlugin()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
