import { accessSync, constants, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { fileURLToPath } from "node:url"

// Workers share the executable fixtures. Each worker records calls and owns volumes in its own folder.
const commands = fileURLToPath(new URL("./commands", import.meta.url))
for (const name of ["docker", "git"]) accessSync(join(commands, name), constants.X_OK)
const folder = mkdtempSync(join(tmpdir(), "deploy-stubs-"))
const log = join(folder, "calls.log")
export const originalPath = process.env.PATH ?? ""
process.env.STUB_DIRECTORY = folder
process.env.PATH = `${commands}${delimiter}${originalPath}`

export interface StubAnswers {
  readonly platform: string
  readonly archive: string
  readonly build?: "both" | "volume" | "create" | "compose" | "existing" | "partial" | "cleanup" | "replaced"
  readonly noEngine?: boolean
  readonly status?: string
}

// Sets what the stubs answer and clears their call log.
export function stubTools(answers: StubAnswers) {
  writeFileSync(log, "")
  process.env.STUB_BUILD = answers.build ?? ""
  process.env.STUB_PLATFORM = answers.platform
  process.env.STUB_ARCHIVE = answers.archive
  process.env.STUB_NO_ENGINE = answers.noEngine ? "yes" : "no"
  process.env.STUB_STATUS = answers.status ?? ""
}

export const stubCalls = () => readFileSync(log, "utf8").trim().split("\n").filter((line) => line !== "")
