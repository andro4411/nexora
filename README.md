# NEXORA

NEXORA is a Windows desktop browser and local profile manager. It provides isolated Chromium profiles, proxy settings, browser identity controls and local automation tools.

## Supported platform

- Windows 10 version 1809 or newer and Windows 11
- x64
- Chromium only

macOS, Linux and Firefox are not included or supported.

## Local workspace

NEXORA runs with a **Local workspace**. Profile records, browser data, cookies, sessions, extensions and settings remain on this computer. No account sign-in, Cloud workspace, profile upload or cross-device profile synchronization is required.

Existing local profile folders and the current application identifier are retained when upgrading. Install a newer version over the existing installation; do not remove the local data directory if you need to keep your profiles and sessions.

## Browser and automation

NEXORA manages Chromium-based browser profiles with separate local data directories. The app includes proxy configuration, profile identity settings, import/export, a local API and script execution.

## Install

Download `NEXORA-Setup.exe` from the [NEXORA releases](https://github.com/andro4411/nexora/releases), run it and follow the installer. The app is installed for the current Windows user.

## Build

Requires Windows x64, Bun, Rust MSVC, WebView2 and Visual Studio C++ Build Tools.

```powershell
bun install
bun test
bun run typecheck
bun run desktop:prepare
bun run desktop:build:nsis
```

## Updates

NEXORA checks the signed Windows update manifest at startup and periodically while running. When a newer compatible signed release is found, the app downloads and verifies the update, closes browser processes safely, installs the update and restarts.

## Branding

The geometric N mark with a cyan, blue and violet gradient is used by the application and its Windows installer.

## License

NEXORA is distributed under [Apache-2.0](LICENSE). Third-party components retain their respective licenses.
