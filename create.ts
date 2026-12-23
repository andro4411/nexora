/**
 * Build a brand-new profile from scratch (the "New Profile" flow).
 *
 * Unlike AdsPower's multi-tab fingerprint form, the operator does NOT configure
 * the fingerprint by hand: a fresh unique id yields a unique deterministic seed,
 * and CloakBrowser derives a coherent, unique fingerprint + UA from that seed at
 * launch (forcing a separate UA would risk UA/UA-CH desync). The operator only
 * supplies name / folder / proxy / (optional) screen; the initial host timezone
 * is saved without a network lookup. Chromium receives a deterministic launch seed;
 * Firefox receives a complete persisted Camoufox config.
 */

import type { Profile, ProfileEngine, ProxySpec } from "./types.ts";
import { completeProfileFingerprint, normalizeChromiumRuntime } from "./firefox-config.ts";
import { chromiumDeviceScale, defaultChromiumRuntime, hostDisplayScale, hostDisplaySize } from "./aliasmode-chromium.ts";
import { deterministicSeed, generateProfileHardware, hostPlatformOs, newChromiumIdentity, newProfileGpuIdentity, platformFromUA, switchOff } from "./fingerprint.ts";
import { hostGpuVendor } from "./host-gpu.ts";
import { normalizeProxySpec } from "./proxy.ts";
import { parseStrictCustomNo, parseStrictResolution, parsePlatformOs } from "./parse.ts";

export interface NewProfileInput {
  /** Browser identity engine. Omitted means this computer's default engine. */
  engine?: ProfileEngine;
  /** "aliasmode" (Chromium 159) or "cloakbrowser". Omitted means Chromium 159 where this computer can run it. */
  chromiumRuntime?: string;
  name?: string;
  group?: string;
  /** Account platform: "x.com", "telegram.org", or "" (none). */
  platform?: string;
  username?: string;
  password?: string;
  email?: string;
  emailPassword?: string;
  twofa?: string;
  proxy?: { type?: string; host?: string; port?: string; user?: string; pass?: string } | null;
  /**
   * "1920x1080" / "1920*1080"; empty → this computer's display for Firefox, else a random realistic
   * resolution no smaller than that display.
   */
  screen?: string;
  /** Fingerprint OS override: "windows" | "macos" | "linux". Empty/omitted → host OS. */
  platformOs?: string;
  /** Operator-chosen serial shown in the roster and the browser window title. */
  customNo?: string;
  /** IANA timezone that stays when the proxy changes. Empty/omitted → the proxy's or this computer's. */
  timezone?: string;
  /** BCP-47 language that stays when the proxy changes. Empty/omitted → automatic. */
  locale?: string;
  /** Processor count, e.g. "8". Empty/omitted → automatic. */
  cores?: string;
  /** Save proxy traffic: no images, no autoplay. */
  blockMedia?: boolean;
}

// Realistic desktop resolutions, so each created profile gets a varied screen.
const SCREENS: Array<[number, number]> = [
  [1920, 1080],
  [1536, 864],
  [1366, 768],
  [1440, 900],
  [1600, 900],
  [2560, 1440],
];

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join(""); // 8 base36 chars, AdsPower-ish
}

/**
 * This computer's display as a new profile's pages would measure it, or null when unknown.
 * Chromium 155 on Windows reports the stored screen divided by the display scale, as Chrome
 * does there; every other engine reports the stored screen.
 */
export function hostScreenFloor(
  engine: ProfileEngine,
  chromiumRuntime: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): { width: number; height: number } | null {
  const display = hostDisplaySize(env);
  if (!display) return null;
  const hostScale = hostDisplayScale(env);
  const scale = hostScale / (engine === "chromium" ? chromiumDeviceScale(platform, chromiumRuntime, hostScale) : 1);
  return { width: Math.round(display.width / scale), height: Math.round(display.height / scale) };
}

/**
 * A random realistic resolution not smaller than `floor`, or `floor` itself when none is.
 * On a smaller screen a maximized window would have to shrink to fit it.
 */
export function defaultScreen(floor: { width: number; height: number } | null, random = Math.random): { width: number; height: number } {
  const fits = SCREENS.filter(([width, height]) => !floor || (width >= floor.width && height >= floor.height));
  if (!fits.length) return floor!;
  const [width, height] = fits[Math.floor(random() * fits.length)]!;
  return { width, height };
}

/**
 * The engine of a new profile that names none: AliasMode Chromium on Windows and AliasMode
 * Firefox on macOS and Linux. CloakBrowser profiles on one computer can be linked to each other.
 */
export function defaultProfileEngine(_platform: NodeJS.Platform = process.platform): ProfileEngine {
  return "chromium";
}

/** A unique profile id, collision-checked against `exists`. */
export function generateId(exists: (id: string) => boolean): string {
  for (let i = 0; i < 100; i++) {
    const id = randomId();
    if (!exists(id)) return id;
  }
  throw new Error("could not generate a unique profile id");
}

/** This computer's GPU vendor for a new profile, unless the gpu-family switch is off. */
function newProfileGpuVendor(): string | undefined {
  return switchOff("gpu-family") ? undefined : hostGpuVendor();
}

/** `gpuVendor` is this computer's GPU vendor: a new profile claims a GPU of that vendor where it can. */
export function buildNewProfile(
  input: NewProfileInput,
  exists: (id: string) => boolean,
  seedFor: (id: string) => number = deterministicSeed,
  gpuVendor = newProfileGpuVendor(),
): Profile {
  const id = generateId(exists);
  const seed = seedFor(id);

  const proxy: ProxySpec | null = normalizeProxySpec(input.proxy);

  // NEXORA creates Chromium profiles only; reject stale clients asking for Firefox.
  if (input.engine === "firefox") throw new Error("Firefox profiles are no longer supported. Create a Chromium profile instead.");
  const engine: ProfileEngine = "chromium";
  const chromiumRuntime = input.chromiumRuntime ? normalizeChromiumRuntime(input.chromiumRuntime, engine) : defaultChromiumRuntime();
  const screen = (input.screen || "").trim();
  const display = hostScreenFloor(engine, chromiumRuntime);
  const selected = screen ? parseStrictResolution(screen) : defaultScreen(display);
  const platformOs = parsePlatformOs(input.platformOs) ?? hostPlatformOs();
  const identity = chromiumRuntime ? newChromiumIdentity(newProfileGpuIdentity(platformOs, hostPlatformOs(), gpuVendor)) : undefined;

  return completeProfileFingerprint({
    id,
    engine,
    ...(chromiumRuntime ? { chromiumRuntime } : {}),
    ...(identity ? { identity } : {}),
    ...(!chromiumRuntime ? { hardware: generateProfileHardware(seed) } : {}),
    accId: "",
    name: (input.name || "").trim() || id, // AdsPower auto-names blank profiles after the id
    group: (input.group || "").trim(),
    platform: (input.platform || "").trim(),
    username: (input.username || "").trim(),
    password: input.password || "",
    email: (input.email || "").trim(),
    emailPassword: input.emailPassword || "",
    twofa: (input.twofa || "").trim(),
    proxy,
    customNo: parseStrictCustomNo(input.customNo),
    ua: "",
    // ...but the platform must be pinned, or a blank UA means no
    // --fingerprint-platform flag and the browser inherits whatever host it
    // happens to run on — a silent identity change on a move between boxes.
    // An explicit operator choice wins; otherwise fall back to the host OS.
    platformOs,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screenWidth: selected.width,
    screenHeight: selected.height,
    fingerprintSeed: seed,
    cookies: [],
    seeded: false,
  });
}

/**
 * "New identity": the profile with the fingerprint a new profile on the same system, engine and
 * runtime gets: a random seed that `taken` does not use, a new screen and new hardware. Its
 * cookies, display scale, stored identity and measured or imported fingerprints go; the GPU decision
 * is made again on this computer. Name, folder, proxy, login
 * details, notes, tags and extensions stay.
 */
export function freshIdentity(
  profile: Profile,
  taken: (seed: number) => boolean = () => false,
  gpuVendor = newProfileGpuVendor(),
): Profile {
  let seed: number;
  do seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  while (seed === 0 || seed === profile.fingerprintSeed || taken(seed));
  const engine: ProfileEngine = "chromium";
  const fresh = buildNewProfile({ engine, chromiumRuntime: profile.chromiumRuntime ?? "cloakbrowser", platformOs: profile.platformOs }, () => false, () => seed, gpuVendor);
  // The stored identity goes too: the new one takes this computer's GPU decision, as a new profile does.
  const { displayScale: _scale, fpObserved: _observed, fpExpected: _expected, fpVerdict: _verdict, hardware, identity: _identity, firefox: _legacyFirefox, ...kept } = profile;
  const next: Profile = {
    ...kept,
    // The old identity's language, never this computer's.
    locale: completeProfileFingerprint(profile).locale,
    ua: fresh.ua,
    engine: "chromium",
    // Without stored hardware, the engine draws it from the seed.
    ...(hardware && fresh.hardware ? { hardware: fresh.hardware } : {}),
    ...(fresh.identity ? { identity: fresh.identity } : {}),
    screenWidth: fresh.screenWidth,
    screenHeight: fresh.screenHeight,
    fingerprintSeed: seed,
    cookies: [],
    seeded: false,
  };
  return completeProfileFingerprint(next);
}

/**
 * A new imported profile that names no browser, as AdsPower and other tools export it, gets the
 * browser of every other new profile on this computer. It keeps its screen, system, seed and
 * timezone. Chrome extensions need Chromium.
 */
export function withDefaultBrowser(profile: Profile, gpuVendor = newProfileGpuVendor()): Profile {
  const { firefox: _legacyFirefox, ...chromiumProfile } = profile;
  const chromiumRuntime = profile.chromiumRuntime ?? defaultChromiumRuntime();
  const platformOs = parsePlatformOs(profile.platformOs) ?? platformFromUA(profile.ua) ?? hostPlatformOs();
  const gpu = chromiumRuntime ? newProfileGpuIdentity(platformOs, hostPlatformOs(), gpuVendor) : undefined;
  const identity = chromiumRuntime ? newChromiumIdentity(gpu) : undefined;
  return { ...chromiumProfile, engine: "chromium", ...(chromiumRuntime ? { chromiumRuntime } : {}), ...(identity ? { identity } : {}) };
}
