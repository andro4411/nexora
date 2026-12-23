import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppConfigStore, legacyHubUrl, parseAppConfig } from "./app-config.ts";

describe("NEXORA local workspace config", () => {
  test("fresh installs start directly in the Local workspace", () => {
    const root = mkdtempSync(join(tmpdir(), "nexora-config-"));
    expect(new AppConfigStore(join(root, "config.json")).read()).toEqual({
      version: 1,
      mode: "local",
      localAnalytics: false,
    });
  });

  test("legacy Cloud config is migrated to Local and its Cloud URL is discarded", () => {
    expect(parseAppConfig({
      version: 1,
      mode: "cloud",
      cloudUrl: "https://old-cloud.example",
      localAnalytics: false,
    })).toEqual({ version: 1, mode: "local", localAnalytics: false });
  });

  test("reading an old Cloud config rewrites it as Local and removes the stored endpoint", () => {
    const root = mkdtempSync(join(tmpdir(), "nexora-config-"));
    const path = join(root, "config.json");
    const store = new AppConfigStore(path);
    require("node:fs").writeFileSync(path, JSON.stringify({
      version: 1,
      mode: "cloud",
      cloudUrl: "https://old-cloud.example",
      localAnalytics: false,
    }));
    expect(store.read()).toEqual({ version: 1, mode: "local", localAnalytics: false });
    const saved = JSON.parse(readFileSync(path, "utf8"));
    expect(saved.mode).toBe("local");
    expect(saved.cloudUrl).toBeUndefined();
  });

  test("setMode always persists Local without a Cloud endpoint", () => {
    const root = mkdtempSync(join(tmpdir(), "nexora-config-"));
    const path = join(root, "config.json");
    const store = new AppConfigStore(path);
    expect(store.setMode("cloud", "https://cloud.aliasmode.test/")).toEqual({
      version: 1,
      mode: "local",
      localAnalytics: false,
    });
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(store.read());
  });

  test("legacy HUB_URL is never used by the Local workspace", () => {
    const env = { HUB_URL: "https://legacy-hub.example" };
    expect(legacyHubUrl({ version: 1, mode: "local", localAnalytics: false }, env)).toBeUndefined();
  });
});
