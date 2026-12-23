import { test, expect } from "bun:test";
import { availableLanguages, detectLanguage, languageNativeName, translate } from "./i18n.tsx";
import enUS from "./locales/en-US.json";
import ruRU from "./locales/ru-RU.json";

const tables = {
  "en-US": enUS as Record<string, string>,
  "ru-RU": ruRU as Record<string, string>,
};

test("every Russian translation key is used by the application and keeps its placeholders", async () => {
  const sources = await Promise.all(
    [
      "app.tsx", "api.ts", "proxies.tsx", "scripts.tsx", "trash.tsx", "proxy-offer.tsx",
      "store.tsx", "agent.tsx", "markdown.tsx", "desktop-update-result.ts", "team-access.tsx",
      "confirm.tsx", "community.tsx", "tray-panel.tsx", "tray-tabs.ts",
      "proxy-input.ts", "qr.ts", "shell-prefs.ts", "store-events.ts", "theme.ts",
      "../ui.ts", "../web.ts", "../server.ts", "../contracts/cloud-v1.ts",
      "../launcher.ts", "../cloud-client.ts", "../agent-runner.ts",
      "../app-config.test.ts", "../cloud-client.test.ts",
      "../src-tauri/src/releases.rs", "../src-tauri/src/update_attempt.rs", "../src-tauri/src/sidecar.rs",
    ].map((file) => Bun.file(new URL(`./${file}`, import.meta.url)).text()),
  );
  const source = sources.join("\n");
  const placeholders = (text: string) => (text.match(/\{\{?\w+\}\}?/g) ?? []).sort().join();
  const stale = Object.keys(tables["ru-RU"]).filter((key) => !key.startsWith("language.") && !source.includes(key));
  expect(stale).toEqual([]);
  const mismatched = Object.entries(tables["ru-RU"]).filter(([key, value]) =>
    !key.startsWith("language.") && placeholders(key) !== placeholders(value)
  );
  expect(mismatched).toEqual([]);
});

test("t() returns the translation for the active language", () => {
  expect(translate(tables, "ru-RU", "Appearance")).toBe(tables["ru-RU"]!["Appearance"]!);
  expect(translate(tables, "en-US", "Appearance")).toBe("Appearance");
});

test("t() falls back to English for missing keys", () => {
  const partial = {
    "en-US": { hello: "Hello" },
    "ru-RU": {} as Record<string, string>,
  };
  expect(translate(partial, "ru-RU", "hello")).toBe("Hello");
  expect(translate(partial, "ru-RU", "unknown.key")).toBe("unknown.key");
  expect(translate(partial, "fr-FR", "hello")).toBe("Hello");
});

test("t() interpolates {name} and {{name}} placeholders", () => {
  const partial = { "en-US": { greeting: "Hello {name}", formal: "Hi {{name}}" } };
  expect(translate(partial, "en-US", "greeting", { name: "Ada" })).toBe("Hello Ada");
  expect(translate(partial, "en-US", "formal", { name: "Ada" })).toBe("Hi Ada");
  expect(translate(partial, "en-US", "greeting")).toBe("Hello {name}");
});

test("only English and Russian are bundled", () => {
  expect(availableLanguages()).toEqual(["en-US", "ru-RU"]);
  expect(languageNativeName("en-US")).toBe("English");
  expect(languageNativeName("ru-RU")).toBe("Русский");
  expect(languageNativeName("zh-CN")).toBe("zh-CN");
});

test("language detection matches exact or primary tags only", () => {
  const known = ["en-US", "ru-RU"];
  expect(detectLanguage(["ru-RU", "en"], known)).toBe("ru-RU");
  expect(detectLanguage(["ru", "en"], known)).toBe("ru-RU");
  expect(detectLanguage(["en-GB", "ru"], known)).toBe("en-US");
  expect(detectLanguage(["zh-CN", "fr-FR"], known)).toBeNull();
  expect(detectLanguage([], known)).toBeNull();
});
