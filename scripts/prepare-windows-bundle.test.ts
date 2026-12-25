import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareWindowsBundle, SIDECAR_BUILD_FLAGS, WINDOWS_MCP_HELPER_TARGET, WINDOWS_SIDECAR_TARGET } from "./prepare-windows-bundle.ts";
import { MCP_MODE } from "../sidecar-entry.ts";
import { NEXORA_VERSION } from "../version.ts";

test("Windows sidecar targets x64 CPUs without AVX2 and uses the MSVC helper target", () => {
  expect(WINDOWS_SIDECAR_TARGET).toBe("bun-windows-x64-baseline");
  expect(WINDOWS_MCP_HELPER_TARGET).toBe("x86_64-pc-windows-msvc");
});

test("the installed bundle includes both the sidecar and the MCP launcher", () => {
  const repo = join(import.meta.dir, "..");
  const tauri = JSON.parse(readFileSync(join(repo, "src-tauri", "tauri.conf.json"), "utf8"));
  expect(tauri.bundle.externalBin).toEqual(["binaries/aliasmode-sidecar", "binaries/aliasmode-mcp"]);
  const cargo = readFileSync(join(repo, "src-tauri", "Cargo.toml"), "utf8");
  expect(cargo).toContain('default-run = "aliasmode"');
  expect(cargo).toContain('name = "aliasmode-mcp"');
  expect(cargo).toContain('path = "src/bin/aliasmode-mcp.rs"');
  const launcher = readFileSync(join(repo, "src-tauri", "src", "bin", "aliasmode-mcp.rs"), "utf8");
  expect(launcher).toContain(`const MCP_MODE: &str = "${MCP_MODE}";`);
});

test("the bundled sidecar finishes loading its modules", async () => {
  const repo = join(import.meta.dir, "..");
  const out = mkdtempSync(join(tmpdir(), "nexora-sidecar-bundle-"));
  try {
    const build = Bun.spawnSync([process.execPath, "build", "--target=bun", ...SIDECAR_BUILD_FLAGS, "sidecar-entry.ts", "--outdir", out], { cwd: repo });
    expect(build.exitCode).toBe(0);
    const child = Bun.spawn([process.execPath, join(out, "sidecar-entry.js"), "__import-cloakpit"], { cwd: out, stdout: "pipe", stderr: "pipe" });
    const timer = setTimeout(() => child.kill(), 30_000);
    const stdout = await new Response(child.stdout).text();
    clearTimeout(timer);
    expect(await child.exited).toBe(1);
    expect(JSON.parse(stdout)).toMatchObject({ ok: false, message: expect.stringContaining("No Cloakpit source was selected") });
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}, 60_000);

function workspace(): string {
  const cwd = mkdtempSync(join(tmpdir(), "nexora-windows-bundle-"));
  mkdirSync(join(cwd, "src-tauri"), { recursive: true });
  writeFileSync(join(cwd, "playwright-worker.mjs"), "worker");
  mkdirSync(join(cwd, "agent"), { recursive: true });
  for (const file of [
    "mcp-host.mjs",
    "playwright-proxy.mjs",
    "playwright-runner.mjs",
    "script-runner.mjs",
    "script-runner.py",
    "runtime-client.mjs",
  ]) {
    writeFileSync(join(cwd, "agent", file), file);
  }
  const dependencies: Record<string, { version: string; dependencies?: Record<string, string> }> = {
    "playwright-core": { version: "1.58.2" },
    "ws": { version: "8.21.0" },
    "@modelcontextprotocol/sdk": { version: "1.30.0", dependencies: { zod: "1.0.0" } },
    "@playwright/mcp": {
      version: "0.0.56",
      dependencies: { playwright: "1.58.0-alpha-2026-01-16", "playwright-core": "1.58.0-alpha-2026-01-16" },
    },
    "playwright": { version: "1.58.0-alpha-2026-01-16", dependencies: { "playwright-core": "1.58.0-alpha-2026-01-16" } },
    "zod": { version: "1.0.0" },
  };
  for (const [dependency, manifest] of Object.entries(dependencies)) {
    const root = join(cwd, "node_modules", ...dependency.split("/"));
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: dependency, ...manifest }));
  }
  return cwd;
}

test("Windows bundle preparation stages the sidecar, MCP launcher and local Playwright runtime", async () => {
  const cwd = workspace();
  const staging = join(cwd, "src-tauri", "target", "desktop-staging");
  mkdirSync(staging, { recursive: true });
  writeFileSync(join(staging, "stale"), "remove");
  try {
    let mcpCompileSawStagedRuntime = false;
    const metadata = await prepareWindowsBundle({
      cwd,
      platform: "win32",
      arch: "x64",
      compileSidecar: async (output) => { writeFileSync(output, "sidecar"); },
      compileMcpHelper: async (output) => {
        mcpCompileSawStagedRuntime = existsSync(join(cwd, "src-tauri", "resources", "playwright", "node", "node.exe"))
          && existsSync(join(cwd, "src-tauri", "resources", "playwright", "agent", "mcp-host.mjs"));
        writeFileSync(output, "mcp-helper");
      },
      installNode: async (root) => {
        mkdirSync(join(root, "node"), { recursive: true });
        writeFileSync(join(root, "node", "node.exe"), "node");
      },
    });

    expect(metadata).toEqual({ chromiumOnly: true });
    expect(mcpCompileSawStagedRuntime).toBe(true);
    expect(existsSync(join(staging, "stale"))).toBe(false);
    expect(existsSync(join(cwd, "src-tauri", "resources", "firefox"))).toBe(false);
    expect(existsSync(join(cwd, "src-tauri", "resources", "cloakbrowser"))).toBe(false);
    expect(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node", "node.exe"), "utf8")).toBe("node");
    expect(existsSync(join(cwd, "src-tauri", "resources", "playwright", "python"))).toBe(false);
    expect(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "agent", "script-runner.mjs"), "utf8")).toBe("script-runner.mjs");
    expect(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "agent", "script-runner.py"), "utf8")).toBe("script-runner.py");
    expect(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "worker.mjs"), "utf8")).toBe("worker");
    expect(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "playwright-worker.mjs"), "utf8")).toBe("worker");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node_modules", "playwright-core", "package.json"), "utf8")).version).toBe("1.58.2");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node_modules", "ws", "package.json"), "utf8")).version).toBe("8.21.0");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node_modules", "@modelcontextprotocol", "sdk", "package.json"), "utf8")).version).toBe("1.30.0");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node_modules", "@playwright", "mcp", "package.json"), "utf8")).version).toBe("0.0.56");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node_modules", "playwright", "package.json"), "utf8")).version).toBe("1.58.0-alpha-2026-01-16");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "node_modules", "zod", "package.json"), "utf8")).version).toBe("1.0.0");
    expect(readFileSync(join(cwd, "src-tauri", "resources", "playwright", "agent", "mcp-host.mjs"), "utf8")).toBe("mcp-host.mjs");
    expect(readFileSync(join(cwd, "src-tauri", "binaries", "aliasmode-sidecar-x86_64-pc-windows-msvc.exe"), "utf8")).toBe("sidecar");
    expect(readFileSync(join(cwd, "src-tauri", "binaries", "aliasmode-mcp-x86_64-pc-windows-msvc.exe"), "utf8")).toBe("mcp-helper");
    expect(JSON.parse(readFileSync(join(cwd, "src-tauri", "generated", "browser.json"), "utf8"))).toEqual(metadata);
    expect(readFileSync(join(cwd, "src-tauri", "generated", "VERSION.txt"), "utf8")).toBe(`${NEXORA_VERSION}\n`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("Windows bundle preparation fails if the MCP launcher compiler produces no executable", async () => {
  const cwd = workspace();
  try {
    await expect(prepareWindowsBundle({
      cwd,
      platform: "win32",
      arch: "x64",
      compileSidecar: async (output) => { writeFileSync(output, "sidecar"); },
      compileMcpHelper: async () => {},
    })).rejects.toThrow("MCP launcher compiler did not create the expected Windows executable");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("desktop bundle preparation is Windows x64 only", async () => {
  await expect(prepareWindowsBundle({ platform: "linux", arch: "x64" })).rejects.toThrow("Windows x64");
  await expect(prepareWindowsBundle({ platform: "win32", arch: "arm64" })).rejects.toThrow("Windows x64");
});
