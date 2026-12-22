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
if [ "$1 $2" = "volume create" ]; then
  owner=$4
  ( set -C; echo "\${owner#*=}" > "${folder}/$5" ) 2>/dev/null || :
  if [ "$STUB_BUILD" = volume ]; then exit 6; fi
fi
if [ "$1 $2" = "volume inspect" ]; then cat "${folder}/$5" || exit 1; fi
if [ "$1 $2" = "volume rm" ]; then rm "${folder}/$3" || exit 1; fi
if [ "$1 $2" = "buildx create" ] && [ "$STUB_BUILD" = create ]; then exit 5; fi
if [ "$1 $2" = "buildx inspect" ]; then echo "Name: \${3}0"; fi
if [ "$1 $2" = "image inspect" ]; then echo "$STUB_PLATFORM"; fi
if [ "$1 $2" = "image ls" ]; then
  if [ "$STUB_BUILD" = existing ] || [ "$6" = --filter ] && [ "$STUB_BUILD" != replaced ]; then echo abc1234; fi
fi
if [ "$1 $2" = "buildx build" ] && { [ "$STUB_BUILD" = partial ] || [ "$STUB_BUILD" = both ]; }; then exit 7; fi
if [ "$1 $2" = "image rm" ] && { [ "$STUB_BUILD" = cleanup ] || [ "$STUB_BUILD" = both ]; }; then exit 8; fi
if [ "$1" = compose ] && [ "$STUB_BUILD" = compose ]; then exit 9; fi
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
