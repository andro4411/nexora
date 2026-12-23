import { describe, expect, test } from "bun:test";
import { resolve, sep } from "node:path";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { ensureStateDirectories, profileDataPaths, resolveStateRoot, statePaths } from "./paths.ts";

describe("state paths", () => {
  test("explicit state root wins over environment and cwd", () => {
    expect(resolveStateRoot(["--state-root", "./explicit"], { ALIASMODE_STATE_ROOT: "./env" }, "/tmp/base"))
      .toBe(resolve("/tmp/base", "explicit"));
  });

  test("environment root is used by packaged sidecars", () => {
    expect(resolveStateRoot([], { ALIASMODE_STATE_ROOT: "./env" }, "/tmp/base"))
      .toBe(resolve("/tmp/base", "env"));
  });

  test("CLI defaults to its current working directory", () => {
    expect(resolveStateRoot([], {}, "/tmp/base")).toBe(resolve("/tmp/base"));
  });

  test("profile data always stays in the local store, including Cloud account mode", () => {
    const paths = statePaths("/tmp/aliasmode-state");
    expect(paths.pendingSyncKey).toBe(resolve("/tmp/aliasmode-state", "pending-sync.key"));
    const local = profileDataPaths(paths, false);
    const cloudMode = profileDataPaths(paths, true);
    expect(local).toEqual({ database: paths.database, profiles: paths.profiles });
    expect(cloudMode).toEqual(local);

    const explicitLocal = profileDataPaths(paths, false, "/tmp/custom.sqlite", "/tmp/custom-profiles");
    const explicitCloudMode = profileDataPaths(paths, true, "/tmp/custom.sqlite", "/tmp/custom-profiles");
    expect(explicitLocal).toEqual({ database: resolve("/tmp/custom.sqlite"), profiles: resolve("/tmp/custom-profiles") });
    expect(explicitCloudMode).toEqual(explicitLocal);
  });

  test("state initialization creates local profile storage without creating a Cloud cache", () => {
    const root = mkdtempSync(resolve(tmpdir(), "aliasmode-local-profiles-"));
    try {
      const paths = statePaths(root);
      ensureStateDirectories(paths);
      expect(existsSync(paths.profiles)).toBe(true);
      expect(existsSync(resolve(root, "cloud-cache"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("CLI uses the isolated runtime database even with --db", () => {
    const cli = readFileSync(resolve(import.meta.dir, "cli.ts"), "utf8");
    expect(cli).toContain("const dbPath = activeProfilePaths.database;");
    expect(cli).not.toContain("const dbPath = configuredDbPath ?? activeProfilePaths.database;");
  });

  test("every mutable path is confined below the state root", () => {
    const root = resolve("/tmp/aliasmode-state");
    const paths = statePaths(root);
    expect(paths.root).toBe(root);
    for (const [name, path] of Object.entries(paths)) {
      if (name === "root") continue;
      expect(path.startsWith(`${root}${sep}`)).toBe(true);
    }
  });
});
