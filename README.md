# NEXORA

NEXORA is a free, open-source [antidetect browser](https://aliasmode.com/) and local-first profile manager, with its own open-source engine, [NEXORA Firefox](https://github.com/aliasmode/aliasmode-firefox), and optional Cloud account and workspace services.

Chinese version: [简体中文](README.zh-CN.md)

> **Status:** public beta for Windows, macOS, and Linux. Download the current version from [aliasmode.com/download](https://aliasmode.com/download/).

## Quick facts

- **Is NEXORA open source?** Yes, from engine to app. This repository is the complete desktop application — dashboard, local runtime, Local API, and MCP server — under Apache-2.0. The NEXORA Firefox antidetect engine, with every fingerprint patch, is MPL-2.0 at [aliasmode/aliasmode-firefox](https://github.com/aliasmode/aliasmode-firefox). NEXORA Cloud is an optional hosted account and workspace service; browser profiles are not synchronized.
- **Which browser engines does it use?** The engine is chosen per profile. New profiles use [NEXORA Chromium](https://github.com/aliasmode/aliasmode-chromium) on Windows and NEXORA Firefox on macOS and Linux. NEXORA Firefox 159 is our own open-source antidetect engine with C++ fingerprint spoofing (Windows x64, macOS Apple Silicon and Intel, Linux x64). CloakBrowser, a third-party engine included at no extra cost, stays available for Chromium profiles. CloakBrowser profiles on one computer can be linked to each other.
- **Is NEXORA a CloakBrowser wrapper?** No. NEXORA ships its own open-source engines, NEXORA Chromium and NEXORA Firefox, and supports CloakBrowser as an optional engine for Chromium profiles. NEXORA adds fingerprint profiles, per-profile proxies, Scripts, Trash, bulk Proxy Tools, local profile storage, the NEXORA Local API (AdsPower-compatible), Playwright over CDP, and MCP servers for AI agents.
- **Does data stay local?** Yes. Profile records and browser data stay on this computer in both modes. Cloud mode enables optional account, workspace, support, store and Remote MCP services without uploading profiles.
- **Where do I get proxies?** Use any HTTP or SOCKS5 proxy. NobleProxy supports NEXORA and its users: NEXORA users pay 40% less for dedicated static residential proxies at [nobleproxy.com](https://nobleproxy.com/t/aliasmode?src=readme).
- **Who makes NEXORA?** The [Xreacher](https://xreacher.com/) team builds and maintains NEXORA. Xreacher is a cold outreach tool that sends automated DM campaigns from your own X (Twitter), LinkedIn, and Telegram accounts.
- **What does it cost?** Nothing. Every feature is free, including both browser engines, which NEXORA downloads and verifies for you. No separate purchase, subscription, or account is required.

## Modes

- **NEXORA Local:** no account and no NEXORA Cloud connection. Profiles stay on the computer.
- **NEXORA Cloud:** verified accounts and optional workspace, support, store and Remote MCP services. Profiles and browser data remain local; there is no profile synchronization.

Browser cache, history, downloads, and temporary files remain local in both modes.

## What this repository contains

This repository is the complete Apache-2.0 desktop application and local runtime:

- React dashboard and Bun/TypeScript sidecar
- Browser profile, group, proxy, and fingerprint management
- Browser engine lifecycle for NEXORA Firefox and CloakBrowser: pinned download, hash verification, launch, and safe close
- Scripts: JavaScript and Python Playwright scripts run across profiles, with a public Script Library
- Trash for recoverable profile deletes, and bulk Proxy Tools
- Local SQLite profile storage
- Local session capture and restore
- NEXORA Local API (AdsPower-compatible, loopback only)
- MCP server (`aliasmode-mcp.exe`) with the pinned Playwright MCP tool set for AI agents
- NEXORA Cloud client for optional account, workspace and device services

The managed NEXORA Cloud service and production infrastructure are maintained separately.

## Development

Requirements:

- [Bun](https://bun.sh/)
- A supported CloakBrowser installation
- Rust and Tauri prerequisites for desktop builds

```sh
bun install
bun test
bun cli.ts start
```

The dashboard and compatibility API bind to loopback only.

### macOS source run

A supported macOS CloakBrowser executable can run through the local web dashboard without Tauri or a separate backend. Install Bun and Node.js 18 or newer (Node 22.23.2 is recommended), then run:

```sh
bun install --frozen-lockfile
export CLOAKBROWSER_BINARY_PATH="/path/to/CloakBrowser.app/Contents/MacOS/CloakBrowser"
export CLOAKBROWSER_BINARY_SHA256="$(shasum -a 256 "$CLOAKBROWSER_BINARY_PATH" | cut -d ' ' -f 1)"
bun run start
```

Open `http://127.0.0.1:50400` and choose Local or Cloud services mode. Profiles and browser data always remain on the Mac. Cloud sign-in is optional and enables account/workspace services; it does not create a profile-sync queue or upload browser profiles.

### macOS desktop beta

The macOS app supports Apple Silicon and Intel Macs with macOS 13 or newer. Install it from Terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/aliasmode/aliasmode/main/scripts/install-macos.sh | bash
```

The script downloads the newest macOS build for the Mac's processor from GitHub Releases, verifies its published SHA-256 and its code signature seal, and installs `NEXORA.app` into Applications. Each release also has a `.dmg` for each processor (`_aarch64` for Apple Silicon, `_x64` for Intel). The beta is not notarized by Apple, so an app that comes from the `.dmg` needs approval in **System Settings → Privacy & Security → Open Anyway**.

New profiles made on macOS use NEXORA Firefox. New Chromium profiles use NEXORA Chromium 159 on Apple Silicon and on Intel. CloakBrowser stays optional for existing profiles. A CloakBrowser profile opens on macOS with the macOS build of CloakBrowser (Chrome 145), which the app downloads on first use. The app updates itself from the dashboard, with the same signed update check as the Windows app. Remote MCP hosting needs the Windows app.

Packaging requires a Mac, Bun, and the Rust toolchain. It builds for the Mac's own processor:

```sh
bun run desktop:build:macos
```

### Linux desktop beta

The Linux app supports x64 computers with a graphical desktop and glibc 2.35 or newer, for example Ubuntu 22.04, Debian 12 or Fedora 36 and newer. Install it from a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/aliasmode/aliasmode/main/scripts/install-linux.sh | bash
```

The script downloads the newest Linux build from GitHub Releases, verifies its published SHA-256, installs the app into `~/.local/share/aliasmode`, and adds NEXORA to the app menu. It asks for your password once (sudo) when the computer misses WebKitGTK 4.1 or a library that the browsers need, and on Ubuntu 23.10 or newer to let the Chrome sandbox start through an AppArmor profile.

New profiles use NEXORA Firefox. Chromium profiles use NEXORA Chromium 159 or CloakBrowser (Chrome 146), which the app downloads on first use. The app updates itself from the dashboard, with the same signed update check as the Windows and macOS apps.

Packaging requires Linux x64, Bun, the Rust toolchain and the WebKitGTK 4.1 development package:

```sh
bun run desktop:build:linux
```

### Windows desktop beta

Published installers support Windows 10 version 1809 or newer, Windows 11, and Windows Server 2019 or newer on x64 processors with SSE4.2. They install for the current user and remain unsigned while release signing is configured.

Desktop packaging requires Windows x64, Bun, the Rust MSVC toolchain, WebView2, and Visual Studio C++ Build Tools. The approved Alias Loop icon is included at `src-tauri/icons/icon.ico`.

```sh
bun run desktop:prepare
bun run desktop:build:nsis
```

New profiles use NEXORA Chromium, which the app downloads on first use. The installer does not include CloakBrowser. The app downloads the pinned CloakBrowser build into its data folder when a CloakBrowser profile needs it, and starts that download when the app starts. NEXORA verifies the archive and executable SHA-256 hashes before every browser launch, and the download survives app updates.

### Import from Cloakpit

Close Cloakpit and all of its browsers. Then run:

```powershell
NEXORA.exe --import-cloakpit C:\Cloakpit
```

Use `--cloakpit-profile-root <dir>` if NEXORA reports browser data in multiple historical locations. Import works only into an empty Local destination on the same Windows machine and account because Windows DPAPI protects browser secrets. It preserves persisted persona data and session-bearing browser files, but runtime or browser differences can change the fingerprint visible to an account.

## Agent browser automation

The Windows installer includes `aliasmode-mcp.exe`. It connects AI agents to the free, open-source NEXORA client through local stdio MCP.

```powershell
& "$env:LOCALAPPDATA\NEXORA\aliasmode-mcp.exe" setup --client auto --yes --json
```

On macOS the helper is `/Applications/NEXORA.app/Contents/MacOS/aliasmode-mcp`, and on Linux it is `~/.local/share/aliasmode/bin/aliasmode-mcp`. Both take the same commands. To install the app and connect the agent clients in one step, add `-s -- --agent-setup` after `bash` in the macOS or Linux install command.

Setup configures Claude Code, Codex, OpenClaw, and Hermes when installed. Its JSON result also includes generic stdio MCP configuration. Restart an active agent harness after setup so it loads the new server.

Agents can create profiles, open several headful or headless browsers, select one browser, and use the full pinned Playwright MCP tool set. NEXORA remains responsible for local profile data, browser processes, profile locks, and safe close. Profile records and browser data are always stored locally on this computer in both Local and Cloud account modes. Cloud mode adds optional account, workspace, support, store and Remote MCP services; it does not upload or synchronize browser profiles.

When Cloud services are enabled, the app can also expose one specific Windows installation to a remote Streamable HTTP MCP client. Keep NEXORA open on that Windows device. Open **Account & Settings → Remote MCP** and copy its pinned server URL. Claude.ai and ChatGPT connect through NEXORA sign-in and OAuth. Claude Code and other bearer-capable clients can also use the displayed access key in a secret header. See the [Claude and ChatGPT connector guide](https://aliasmode.com/docs/connectors/) for the complete setup and Playwright workflow.

Advanced users can create additional independently revocable connectors from the packaged helper:

```powershell
$aliasmode = "$env:LOCALAPPDATA\NEXORA\aliasmode-mcp.exe"
& $aliasmode remote-mcp create --name "Linux Claude"
& $aliasmode remote-mcp list
& $aliasmode remote-mcp revoke --id <connector-id>
```

The Settings access key is stored in Windows Credential Manager. Extra keys created by the helper are returned once, so store them in the remote client's secret settings. Do not put keys in scripts or logs. OAuth web connectors never need the access key. An offline device returns an error and never redirects work to another machine.

For the same installation session, the helper also provides JSON-only commands:

```powershell
$aliasmode = "$env:LOCALAPPDATA\NEXORA\aliasmode-mcp.exe"
& $aliasmode profiles list --json
& $aliasmode profiles create --name research --json
& $aliasmode browser open --profile <profile-id> --headless --json
& $aliasmode playwright run --profile <profile-id> --file .\task.mjs --json
& $aliasmode browser close --profile <profile-id> --json
```

The versioned bootstrap script tries winget first. It falls back to an exact GitHub Release installer and verifies its published SHA-256 manifest before installation. Unsigned beta installers can still require Windows SmartScreen or antivirus approval.

### Platform matrix

- **Windows:** native installer, local dashboard, local stdio MCP, and Remote MCP host.
- **macOS:** native app for Apple Silicon and Intel (Terminal installer or `.dmg`), local dashboard, in-app updates, and local stdio MCP. The source run stays available.
- **Linux:** native app for x64 (Terminal installer), local dashboard, in-app updates, local stdio MCP, and Remote MCP host.

### Public documentation contracts

The website copies two contracts from this repository:

- `docs/public/local-api.openapi.json`: OpenAPI 3.1 for the loopback Local API. See [aliasmode.com/docs/local-api](https://aliasmode.com/docs/local-api/).
- `docs/public/mcp-tools/`: versioned MCP tool catalogs generated from the MCP host. See [aliasmode.com/docs/mcp](https://aliasmode.com/docs/mcp/).

`bun run docs:public` regenerates them. `bun run docs:public:check` fails when the committed files drift from the source.

## Browser runtime

NEXORA Firefox is NEXORA's own antidetect engine, built on top of Camoufox and published at [aliasmode/aliasmode-firefox](https://github.com/aliasmode/aliasmode-firefox) under MPL-2.0. NEXORA downloads it from that repository's releases and verifies the archive and executable SHA-256 hashes before launch. Firefox profiles take Firefox add-ons instead of Chrome extensions. Automation reaches them through Playwright (`firefox.connect` to the `ws.playwright` URL that the Local API returns) and MCP instead of CDP.

New profiles use NEXORA Chromium on Windows and NEXORA Firefox on macOS and Linux. Imported profiles that name no browser get the same default. The Local API creates Chromium profiles on every computer unless a request names Firefox, because most of its clients use CDP. Chromium profiles use Chromium 159, which is NEXORA Chromium, published at [aliasmode/aliasmode-chromium](https://github.com/aliasmode/aliasmode-chromium), for Windows, Linux, and macOS (Apple Silicon and Intel). NEXORA downloads it on first use and verifies the pinned archive and executable SHA-256 hashes.

CloakBrowser stays available for Chromium profiles that ask for it. CloakBrowser profiles on one computer can be linked to each other, so use NEXORA Chromium or NEXORA Firefox for separate identities. NEXORA downloads CloakBrowser from its official releases on first use and verifies the pinned archive and executable SHA-256 hashes. The runtime is included at no extra cost: no separate CloakBrowser purchase, subscription, or account is required. The CloakBrowser binary is a third-party component and is not part of this repository or the Apache-2.0 license.

## Support NEXORA

NEXORA is free and open source. Supporters pay for the servers and the engine builds: [become a supporter](https://aliasmode.com/supporters/).

[![NEXORA partners](https://aliasmode.com/_am/supporters/logos.svg?tier=partner)](https://aliasmode.com/supporters/)

## Security

For product help, email [support@aliasmode.com](mailto:support@aliasmode.com). Report vulnerabilities privately to [security@aliasmode.com](mailto:security@aliasmode.com) using the process in [SECURITY.md](SECURITY.md). Do not include cookies, passwords, proxy credentials, TOTP seeds, profile exports, or diagnostic archives in public issues.

## License

NEXORA is open source under [Apache-2.0](LICENSE): this repository is the complete desktop application. The NEXORA Firefox engine is open source under MPL-2.0 in [its own repository](https://github.com/aliasmode/aliasmode-firefox). The CloakBrowser engine is a third-party component included at no extra cost under its own license, and NEXORA Cloud is an optional hosted service.

Built by the [Xreacher](https://xreacher.com/) team.

## Windows installer

The `NEXORA Windows installer` GitHub Actions workflow prewarms Bun's Windows compiler cache, repairs Windows app icons from the valid ICNS master, builds the Chromium-only NSIS installer, verifies the executable, and publishes it as the `NEXORA-Setup` workflow artifact.


The Windows installer is available from the `NEXORA-Setup` artifact produced by the `NEXORA Windows installer` workflow.
