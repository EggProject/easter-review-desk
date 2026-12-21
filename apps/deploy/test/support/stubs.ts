import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

// docker and git are stub commands on PATH: they record their arguments and answer like the real tools.
// docker save copies the archive the test prepared; docker image inspect prints the platform the test chose.
const folder = mkdtempSync(join(tmpdir(), "deploy-stubs-"))
const log = join(folder, "calls.log")
writeFileSync(join(folder, "docker"), `#!/bin/sh
printf 'docker %s\\n' "$*" >> "${log}"
if [ "$1" = info ] && [ "$STUB_NO_ENGINE" = yes ]; then exit 1; fi
if [ "$1" = image ]; then echo "$STUB_PLATFORM"; fi
if [ "$1" = save ]; then cp "$STUB_ARCHIVE" "$5"; fi
`)
writeFileSync(join(folder, "git"), `#!/bin/sh
printf 'git %s\\n' "$*" >> "${log}"
if [ "$1" = rev-parse ]; then echo abc1234; fi
if [ "$1" = status ]; then echo "$STUB_STATUS"; fi
`)
chmodSync(join(folder, "docker"), 0o755)
chmodSync(join(folder, "git"), 0o755)
export const originalPath = process.env.PATH ?? ""
process.env.PATH = `${folder}${delimiter}${originalPath}`

export interface StubAnswers {
  readonly platform: string
  readonly archive: string
  readonly noEngine?: boolean
  readonly status?: string
}

// Sets what the stubs answer and clears their call log.
export function stubTools(answers: StubAnswers) {
  writeFileSync(log, "")
  process.env.STUB_PLATFORM = answers.platform
  process.env.STUB_ARCHIVE = answers.archive
  process.env.STUB_NO_ENGINE = answers.noEngine ? "yes" : "no"
  process.env.STUB_STATUS = answers.status ?? ""
}

export const stubCalls = () => readFileSync(log, "utf8").trim().split("\n").filter((line) => line !== "")
