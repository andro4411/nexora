import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { extractZipTo } from "../unzip.ts";
import { ALIASMODE_VERSION } from "../version.ts";

export const NODE_WINDOWS_X64_VERSION = "22.23.2";
export const NODE_WINDOWS_X64_SHA256 = "1177b4137ba5adaa56354ae40f1080c7450e8ae09cecb47da459d1c52ac99f97";
export const NODE_WINDOWS_X64_URL = `https://nodejs.org/dist/v${NODE_WINDOWS_X64_VERSION}/node-v${NODE_WINDOWS_X64_VERSION}-win-x64.zip`;

export interface PreparedBrowserMetadata { chromiumOnly: true; }

export interface PrepareWindowsBundleOptions {
  cwd?: string;
  platform?: NodeJS.Platform;
  arch?: string;
  compileSidecar?: (output: string) => Promise<void>;
  compileMcpHelper?: (output: string) => Promise<void>;
  hashFile?: (path: string) => Promise<string>;
  downloadNode?: () => Promise<Uint8Array>;
  installNode?: (playwrightRoot: string) => Promise<void>;
}

async function sha256File(path: string): Promise<string> {
  const bytes = readFileSync(path);
  return createHash("sha256").update(bytes).digest("hex");
}

function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function expectedSha256(value: string | undefined, label: string): string {
  const hash = value?.toLowerCase();
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) {
    throw new Error(`${label} SHA-256 is missing or invalid`);
  }
  return hash;
}

export const WINDOWS_SIDECAR_TARGET = "bun-windows-x64-baseline";
export const WINDOWS_MCP_HELPER_TARGET = "x86_64-pc-windows-msvc";

/** Bundler flags of the compiled sidecar; a test bundles with them to catch startup hangs. */
export const SIDECAR_BUILD_FLAGS = [
  "--define=ALIASMODE_COMPILED=true",
  "--external=playwright-core",
  "--external=chromium-bidi",
  "--external=electron",
];

export async function compileSidecar(cwd: string, output: string, target = WINDOWS_SIDECAR_TARGET): Promise<void> {
  const child = Bun.spawn([
    process.execPath,
    "build",
    "--compile",
    `--target=${target}`,
    ...SIDECAR_BUILD_FLAGS,
    // One program for the sidecar and the MCP helper; Cargo builds the aliasmode-mcp launcher.
    "sidecar-entry.ts",
    "--outfile",
    output,
  ], { cwd, stdout: "inherit", stderr: "inherit" });
  const code = await child.exited;
  if (code !== 0) throw new Error(`sidecar compilation exited with code ${code}`);
}

export async function compileMcpLauncher(cwd: string, output: string, target = WINDOWS_MCP_HELPER_TARGET): Promise<void> {
  // tauri_build::build validates every externalBin path while compiling the
  // Cargo package itself. Seed the path before Cargo starts, then replace it
  // with the actual launcher executable after the target has been built.
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, "NEXORA MCP launcher build placeholder");

  const child = Bun.spawn([
    "cargo",
    "build",
    "--manifest-path",
    join(cwd, "src-tauri", "Cargo.toml"),
    "--release",
    "--bin",
    "aliasmode-mcp",
    "--target",
    target,
  ], { cwd, stdout: "inherit", stderr: "inherit" });
  const code = await child.exited;
  if (code !== 0) throw new Error(`MCP launcher compilation exited with code ${code}`);
  const built = join(cwd, "src-tauri", "target", target, "release", process.platform === "win32" ? "aliasmode-mcp.exe" : "aliasmode-mcp");
  if (!statSync(built).isFile()) throw new Error("MCP launcher compiler did not create the expected Windows executable");
  cpSync(built, output);
}

const AGENT_PACKAGE_VERSIONS: Record<string, string> = {
  "@modelcontextprotocol/sdk": "1.30.0",
  "@playwright/mcp": "0.0.56",
  "playwright": "1.58.0-alpha-2026-01-16",
  "playwright-core": "1.58.2",
};

function packageDirectory(root: string, name: string): string {
  return join(root, "node_modules", ...name.split("/"));
}

function copyRuntimePackage(
  cwd: string,
  destinationRoot: string,
  name: string,
  copied = new Set<string>(),
): void {
  if (copied.has(name)) return;
  const source = packageDirectory(cwd, name);
  const manifestPath = join(source, "package.json");
  if (!statSync(source).isDirectory() || !statSync(manifestPath).isFile()) {
    throw new Error(`desktop dependency is missing: ${name}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    version?: string;
    dependencies?: Record<string, string>;
  };
  const expected = AGENT_PACKAGE_VERSIONS[name];
  if (expected && manifest.version !== expected) {
    throw new Error(`desktop dependency version mismatch: ${name}`);
  }
  const destination = packageDirectory(destinationRoot, name);
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true });
  copied.add(name);
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    if (statSync(join(source, "node_modules", ...dependency.split("/")), { throwIfNoEntry: false })?.isDirectory()) {
      continue;
    }
    copyRuntimePackage(cwd, destinationRoot, dependency, copied);
  }
}

/** Copies the worker scripts, agent files and their Node packages; every desktop bundle needs them. */
export function stageAgentRuntime(cwd: string, playwrightRoot: string): void {
  cpSync(join(cwd, "playwright-worker.mjs"), join(playwrightRoot, "worker.mjs"));
  cpSync(join(cwd, "playwright-worker.mjs"), join(playwrightRoot, "playwright-worker.mjs"));

  const agentRoot = join(playwrightRoot, "agent");
  mkdirSync(agentRoot, { recursive: true });
  for (const file of [
    "mcp-host.mjs",
    "playwright-proxy.mjs",
    "playwright-runner.mjs",
    "script-runner.mjs",
    "script-runner.py",
    "runtime-client.mjs",
  ]) {
    cpSync(join(cwd, "agent", file), join(agentRoot, file));
  }
  const copied = new Set<string>();
  for (const dependency of [
    "playwright-core",
    "ws",
    "@modelcontextprotocol/sdk",
    "@playwright/mcp",
    "playwright",
  ]) {
    copyRuntimePackage(cwd, playwrightRoot, dependency, copied);
  }
}

export async function prepareWindowsBundle(
  options: PrepareWindowsBundleOptions = {},
): Promise<PreparedBrowserMetadata> {
  const cwd = resolve(options.cwd ?? process.cwd());
  if ((options.platform ?? process.platform) !== "win32" || (options.arch ?? process.arch) !== "x64") {
    throw new Error("desktop bundle preparation requires Windows x64");
  }

  const tauri = join(cwd, "src-tauri");
  const generated = join(tauri, "generated");
  const binaries = join(tauri, "binaries");
  const resources = join(tauri, "resources");
  const staging = join(tauri, "target", "desktop-staging");
  const playwrightRoot = join(resources, "playwright");
  const sidecar = join(binaries, "aliasmode-sidecar-x86_64-pc-windows-msvc.exe");
  const mcpHelper = join(binaries, "aliasmode-mcp-x86_64-pc-windows-msvc.exe");

  rmSync(staging, { recursive: true, force: true });
  rmSync(playwrightRoot, { recursive: true, force: true });
  rmSync(join(resources, "firefox"), { recursive: true, force: true });
  rmSync(mcpHelper, { force: true });
  mkdirSync(staging, { recursive: true });
  mkdirSync(generated, { recursive: true });
  mkdirSync(binaries, { recursive: true });
  mkdirSync(resources, { recursive: true });

  await (options.compileSidecar ?? ((output) => compileSidecar(cwd, output)))(sidecar);
  if (!statSync(sidecar).isFile()) throw new Error("sidecar compiler did not create the expected Windows executable");
  if (options.installNode) {
    await options.installNode(playwrightRoot);
  } else {
    const nodeStaging = join(staging, "node");
    const nodeBytes = await (options.downloadNode ?? (async () => {
      const response = await fetch(NODE_WINDOWS_X64_URL, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error("official Node runtime download failed");
      return new Uint8Array(await response.arrayBuffer());
    }))();
    const nodeHash = createHash("sha256").update(nodeBytes).digest("hex");
    if (nodeHash !== NODE_WINDOWS_X64_SHA256) throw new Error("official Node runtime SHA-256 mismatch");
    await extractZipTo(nodeBytes, nodeStaging);
    const extractedNode = join(nodeStaging, `node-v${NODE_WINDOWS_X64_VERSION}-win-x64`, "node.exe");
    if (!statSync(extractedNode).isFile()) throw new Error("official Node runtime archive is incomplete");
    mkdirSync(join(playwrightRoot, "node"), { recursive: true });
    cpSync(extractedNode, join(playwrightRoot, "node", "node.exe"));
  }
  if (!statSync(join(playwrightRoot, "node", "node.exe")).isFile()) throw new Error("official Node runtime is incomplete");
  stageAgentRuntime(cwd, playwrightRoot);

  // Tauri validates configured resource paths while Cargo compiles the MCP launcher,
  // so stage the complete Playwright resource tree before compiling that helper.
  await (options.compileMcpHelper ?? ((output) => compileMcpLauncher(cwd, output)))(mcpHelper);
  if (!statSync(mcpHelper).isFile()) throw new Error("MCP launcher compiler did not create the expected Windows executable");

  const metadata: PreparedBrowserMetadata = { chromiumOnly: true };
  writeFileSync(join(generated, "browser.json"), `${JSON.stringify(metadata, null, 2)}\n`, "utf8");
  writeFileSync(join(generated, "VERSION.txt"), `${ALIASMODE_VERSION}\n`, "utf8");
  return metadata;
}

if (import.meta.main) {
  try {
    const metadata = await prepareWindowsBundle();
    console.log("prepared NEXORA Windows bundle with Chromium only");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
