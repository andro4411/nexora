from pathlib import Path
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parents[1]

def read(name: str) -> str:
    path = ROOT / name
    if not path.is_file():
        raise SystemExit(f"Missing required source file: {name}")
    return path.read_text(encoding="utf-8")

checks = {
    "app-config.ts": [
        'mode: "local",',
        'saved.mode !== "local" || Object.hasOwn(saved, "cloudUrl")',
    ],
    "paths.ts": [
        "void cloud;\n  return local;",
        "for (const path of [paths.root, paths.profiles, paths.extensions, paths.inbox, paths.reports, paths.browser])",
    ],
    "paths.test.ts": [
        "profile data always stays in the local store, including Cloud account mode",
        "state initialization creates local profile storage without creating a Cloud cache",
    ],
    "cli.ts": [
        "profileDataPaths(paths, false, configuredDbPath, configuredDataRoot)",
        "const pendingSync: PendingSyncRuntime | undefined = undefined;",
        "makeCloudBrowser(launcher, store, cloudConnection, undefined)",
        "watchInbox(store, paths.inbox)",
    ],
    "ui.ts": [
        "Cloud authentication and workspace services do not own profile data.",
        "Profile endpoints below always operate on this device's ProfileStore.",
    ],
    "web.ts": [
        "function cloudAutomationError(_req: Request, _opts: DashboardServerOptions): Response | null",
        "Profile APIs are always local.",
        "return null;",
    ],
    "web/api.ts": [
        'cloudAuthAction("signin", { email, password });',
    ],
    "web/app.tsx": [
        "const isCloudProfileMode = false;",
        'credential_delete", { key: "queue_encryption_key" }',
        "Your profiles and browser data remain on this computer.",
    ],
    "new-identity.ts": [
        "Profile data and browser sessions",
        "remain local to this computer.",
    ],
    "README.md": [
        "Profile records, browser data, cookies, sessions, extensions and settings remain on this computer",
        "No account sign-in, Cloud workspace, profile upload or cross-device profile synchronization is required",
    ],
    "README.ru.md": [
        "записи профилей, данные браузера, cookies, сессии, расширения и настройки хранятся на этом компьютере",
        "синхронизация между устройствами не требуются",
    ],
    "docs/public/local-api.openapi.json": [
        "does not reset or delete data on other devices",
    ],
    "docs/public/mcp-tools/current-source.json": [
        "Profiles are stored locally on this computer",
    ],
}

missing = []
for name, needles in checks.items():
    content = read(name)
    folded = content.casefold()
    for needle in needles:
        if needle.casefold() not in folded:
            missing.append(f"{name}: missing invariant {needle!r}")

# These are the profile-sync ownership guards that must not return.
cli = read("cli.ts")
ui = read("ui.ts")
web_api = read("web/api.ts")
if "cloudProfileCache" in cli:
    missing.append("cli.ts: Cloud profile-cache path is still selected")
if "if (options.appConfig?.read().mode === \"cloud\" && !remote && !options.cloudBrowser)" in ui:
    missing.append("ui.ts: Cloud mode still blocks local profile routes")
if "queueKey ? { queueKey }" in web_api:
    missing.append("web/api.ts: sign-in still sends the profile-sync encryption key")

if missing:
    print("Local-only profile storage verification failed:")
    for item in missing:
        print(f" - {item}".encode("ascii", "backslashreplace").decode("ascii"))
    sys.exit(1)

print(f"Verified {len(checks)} source/document groups: the app starts in Local workspace, migrates saved Cloud settings, and keeps profile records and browser data on this computer.")
