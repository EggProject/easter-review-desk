import { watch } from "node:fs"
import { waitUntil } from "./wait.ts"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Schema } from "effect"
import { describeFailure, InstallError } from "../cli/install-error.ts"
import { installation } from "../settings.ts"

const preferences = Schema.Struct({
  extensions: Schema.optional(Schema.Struct({
    ui: Schema.optional(Schema.Struct({ developer_mode: Schema.optional(Schema.Boolean) })),
    settings: Schema.optional(Schema.Record(Schema.String, Schema.Struct({ location: Schema.optional(Schema.Int) }))),
  })),
})

const decodePreferences = Schema.decodeUnknownSync(Schema.fromJsonString(preferences))

// Chrome's location code for an extension loaded from a folder, which keeps the built-in component extensions out of the list.
const { profile } = installation

export interface ProfileState {
  readonly developerMode: boolean
  readonly extensions: ReadonlyArray<string>
}

export function createProfile(): Promise<string> {
  return mkdtemp(join(tmpdir(), profile.prefix))
}

export function removeProfile(folder: string): Promise<void> {
  return rm(folder, { recursive: true, force: true, maxRetries: profile.maxRetries, retryDelay: profile.retryDelayMs })
}

async function readPreferences(file: string) {
  let text: string
  try {
    text = await readFile(file, "utf8")
  } catch (error) {
    // Chrome has not written the file yet, which means the profile holds no settings.
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
    throw new InstallError(`cannot read the profile settings ${file}: ${describeFailure(error)}`, { cause: error })
  }
  try {
    return decodePreferences(text).extensions
  } catch (cause) {
    throw new InstallError(`the profile settings ${file} are not readable: ${describeFailure(cause)}`, { cause })
  }
}

// Chrome keeps the developer mode switch in Preferences and the loaded extensions in Secure Preferences.
export async function readProfileState(folder: string): Promise<ProfileState> {
  const files = await Promise.all([profile.preferences, profile.securePreferences].map((name) =>
    readPreferences(join(folder, profile.directory, name))))
  const extensions = new Set<string>()
  for (const file of files) {
    for (const [id, settings] of Object.entries(file?.settings ?? {})) {
      if (settings.location === profile.unpackedLocation) extensions.add(id)
    }
  }
  return {
    developerMode: files.some((file) => file?.ui?.developer_mode === true),
    extensions: [...extensions].sort(),
  }
}

export function describeState(state: ProfileState): string {
  return `developer mode ${state.developerMode ? "on" : "off"}, extensions [${state.extensions.join(", ")}]`
}

export function waitForProfile(profile: string, extensionId: string) {
  // Chrome replaces preference files atomically. Watch their parent directory.
  return waitUntil(() => readProfileState(profile), (changed, failed) => {
    const { directory, preferences, securePreferences } = installation.profile
    const watcher = watch(join(profile, directory), (_, name) => {
      if (name === null || name === preferences || name === securePreferences) changed()
    })
    watcher.on("error", failed)
    return () => { watcher.close() }
  }, state => state.developerMode && state.extensions.includes(extensionId))
}
