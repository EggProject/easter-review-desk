import { Predicate } from "effect"

// 65: the settings are wrong; 2: a prerequisite is missing; 1: the DSM or the installation failed.
export function exitCode(error: unknown): number {
  if (!Predicate.hasProperty(error, "_tag")) return 1
  if (error._tag === "ConfigInvalid" || error._tag === "SettingsConflict") return 65
  if (error._tag === "InsecureTlsRefused" || error._tag === "SecretProblem") return 2
  if (error._tag === "CommandFailed" && (!Predicate.hasProperty(error, "code") || error.code === undefined)) return 2
  return 1
}

export function errorText(error: unknown): string {
  return Predicate.hasProperty(error, "message") && Predicate.isString(error.message) ? error.message : String(error)
}
