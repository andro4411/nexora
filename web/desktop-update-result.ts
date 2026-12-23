export type DesktopUpdateFailureReason =
  | "browserCleanup"
  | "installerLaunch"
  | "installationUnconfirmed"
  | "startupMismatch";

export type DesktopUpdateResult =
  | { state: "succeeded"; fromVersion: string; version: string }
  | { state: "installedRelaunchUnconfirmed"; version: string }
  | {
      state: "failedOrInterrupted";
      fromVersion: string;
      expectedVersion: string;
      reason: DesktopUpdateFailureReason;
    };

export interface DesktopUpdateResultSummary {
  tone: "success" | "warning" | "error";
  title: string;
  detail: string;
}

const FAILURE_REASONS = new Set<DesktopUpdateFailureReason>([
  "browserCleanup",
  "installerLaunch",
  "installationUnconfirmed",
  "startupMismatch",
]);

function isVersion(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

export function parseDesktopUpdateResult(value: unknown): DesktopUpdateResult | null {
  if (value === null) return null;
  if (!value || typeof value !== "object") {
    throw new Error("NEXORA returned an invalid update result.");
  }
  const result = value as Record<string, unknown>;
  if (
    result.state === "succeeded" &&
    isVersion(result.fromVersion) &&
    isVersion(result.version)
  ) {
    return {
      state: "succeeded",
      fromVersion: result.fromVersion,
      version: result.version,
    };
  }
  if (result.state === "installedRelaunchUnconfirmed" && isVersion(result.version)) {
    return { state: "installedRelaunchUnconfirmed", version: result.version };
  }
  if (
    result.state === "failedOrInterrupted" &&
    isVersion(result.fromVersion) &&
    isVersion(result.expectedVersion) &&
    typeof result.reason === "string" &&
    FAILURE_REASONS.has(result.reason as DesktopUpdateFailureReason)
  ) {
    return {
      state: "failedOrInterrupted",
      fromVersion: result.fromVersion,
      expectedVersion: result.expectedVersion,
      reason: result.reason as DesktopUpdateFailureReason,
    };
  }
  throw new Error("NEXORA returned an invalid update result.");
}

// The recovery hints name what each system offers: the Start menu and offline installer, or Applications and the install command.
// Each hint is a full sentence per platform so translations never mix languages.
const MAC = typeof navigator !== "undefined" && /Macintosh/.test(navigator.userAgent);

/** Cookie with the last version whose successful update was shown. */
export const UPDATE_SUCCESS_SHOWN_KEY = "aliasmode.update-success-shown";

/**
 * The shell returns the last update result at every start. A success shows once per version:
 * true when `shownVersion` (the cookie) already names this result's version. Warnings and failures always show.
 */
export function updateSuccessAlreadyShown(result: DesktopUpdateResult | null, shownVersion: string | null): boolean {
  return result?.state === "succeeded" && shownVersion === result.version;
}

export function describeDesktopUpdateResult(result: DesktopUpdateResult, t: (key: string, values?: Record<string, string>) => string): DesktopUpdateResultSummary {
  if (result.state === "succeeded") {
    return {
      tone: "success",
      title: t("NEXORA {version} installed successfully.", { version: result.version }),
      detail: t("Updated from {fromVersion} and verified the installed app after restart.", { fromVersion: result.fromVersion }),
    };
  }
  if (result.state === "installedRelaunchUnconfirmed") {
    return {
      tone: "warning",
      title: t("NEXORA {version} is installed.", { version: result.version }),
      detail: MAC
        ? t("The automatic restart was not confirmed. Close NEXORA, then open it from the Applications folder.")
        : t("The automatic restart was not confirmed. Close NEXORA, then launch it from Windows Start."),
    };
  }

  const detail = result.reason === "browserCleanup"
    ? t("NEXORA {fromVersion} remains installed because browser services could not close safely.", { fromVersion: result.fromVersion })
    : result.reason === "installerLaunch"
      ? t("NEXORA {expectedVersion} could not start. NEXORA {fromVersion} remains installed.", { expectedVersion: result.expectedVersion, fromVersion: result.fromVersion })
      : result.reason === "startupMismatch"
        ? MAC
          ? t("NEXORA could not verify {expectedVersion} at the expected install location. Close NEXORA, then open it from the Applications folder.", { expectedVersion: result.expectedVersion })
          : t("NEXORA could not verify {expectedVersion} at the expected install location. Close NEXORA, then launch it from Windows Start.", { expectedVersion: result.expectedVersion })
        : MAC
          ? t("NEXORA could not confirm {expectedVersion}. If the installed version did not change, run the install command again.", { expectedVersion: result.expectedVersion })
          : t("NEXORA could not confirm {expectedVersion}. If the installed version did not change, run the full offline installer without uninstalling.", { expectedVersion: result.expectedVersion });
  return {
    tone: "error",
    title: t("The last update did not finish."),
    detail,
  };
}

// The native updater returns these texts as errors. They are listed here so each one has a
// translation; the dashboard passes the received text through t().
export const NATIVE_UPDATE_ERRORS = [
  "An update operation is already running.",
  "NEXORA could not check for updates. Try again.",
  "The update download was interrupted. Your browsers are still open. Try again.",
  "The update download stopped because no data arrived for 1 minute. Your browsers are still open. Check your connection and try again.",
  "NEXORA could not verify the downloaded update. Your browsers are still open. Try again.",
  "NEXORA cannot safely update this installation. Close NEXORA and run the full offline installer from the release page. Do not uninstall.",
  "NEXORA cannot update this copy. Move NEXORA to the Applications folder and open it again, or run the install command again.",
  "NEXORA cannot update this copy. Close NEXORA and run the install command from aliasmode.com/download again.",
  "The update was not installed because NEXORA could not safely close browser services. The current version remains installed.",
  "NEXORA could not start the verified update. The current version will restart.",
  "NEXORA updates are not available on this system.",
  "NEXORA is already up to date.",
  "NEXORA could not read the last update result.",
] as const;
