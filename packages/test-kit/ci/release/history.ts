import { execFileSync } from "node:child_process"
import { readFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { extensionArchive } from "../../../../.github/scripts/release/extension-archive.mts"
import { workspaceRoot } from "@easter-review-desk/planner-tests/planner-tests"

export const repositoryUrl = "https://github.com/EggProject/easter-review-desk"

// The commits are older than the tag, like work that was written before the previous release.
const released = "1735776000 +0000"
const written = "1735689600 +0000"

// Stands in for the build of the extension. The archive holds only what the build was given.
const pack = `mkdir -p ${dirname(extensionArchive)} && echo "$REVIEW_DESK_EXTENSION_VERSION token=$GITHUB_TOKEN$GH_TOKEN $(cat source)" > ${extensionArchive}`

export const workspace = (script = pack) => JSON.stringify({ private: true, scripts: { "zip:extension": script } })

// A bare remote that refuses every push to main, like the ruleset, and a checkout of its main branch.
export function releaseHistory(folder: string, version: string, messages: readonly string[], next?: string) {
  const remote = join(folder, "remote.git")
  const checkout = join(folder, "checkout")
  const env = {
    PATH: process.env.PATH, HOME: folder, TMPDIR: folder, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
    // semantic-release adds the token to the address when the plain one refuses its push.
    GIT_CONFIG_COUNT: "2", GIT_CONFIG_KEY_0: `url.${remote}.insteadOf`, GIT_CONFIG_VALUE_0: repositoryUrl,
    GIT_CONFIG_KEY_1: `url.${remote}.insteadOf`, GIT_CONFIG_VALUE_1: repositoryUrl.replace("https://", "https://x-access-token:fake-token@"),
  }
  function git(args: readonly string[], input?: string): string {
    return execFileSync("git", args, { cwd: remote, encoding: "utf8", input, env }).trim()
  }
  const data = (text: string) => `data ${String(Buffer.byteLength(text))}\n${text}\n`
  function land(commits: readonly string[], files: Record<string, string> = {}, date = written) {
    const from = git(["for-each-ref", "--format=from %(objectname)\n", "refs/heads/main"])
    const changes = Object.entries(files).map(([path, content]) => `M 100644 inline ${path}\n${data(content)}`).join("")
    git(["fast-import", "--quiet"], commits.map((message, index) =>
      `commit refs/heads/main\ncommitter Fixture <fixture@example.invalid> ${date}\n${data(message)}` +
      (index === 0 && from ? from + "\n" : "") + changes).join(""))
    return git(["rev-parse", "main"])
  }

  mkdirSync(remote)
  git(["init", "--quiet", "--bare", "--template=", "--initial-branch=main"])
  land([`chore: seed ${version}`], {
    ".releaserc.json": readFileSync(join(workspaceRoot, ".releaserc.json"), "utf8"), "package.json": workspace(), source: "tagged files",
  }, released)
  git(["tag", `v${version}`, "main"])
  if (messages.length) land(messages)
  if (next !== undefined) git(["tag", `v${next}`, "main"])
  mkdirSync(join(remote, "hooks"))
  writeFileSync(join(remote, "hooks/update"), '#!/bin/sh\n[ "$1" != refs/heads/main ]\n', { mode: 0o755 })

  git(["clone", "--quiet", "--template=", repositoryUrl, checkout])
  for (const path of ["packages/test-kit/node_modules", ".github/scripts"]) {
    mkdirSync(join(checkout, path, ".."), { recursive: true })
    symlinkSync(join(workspaceRoot, path), join(checkout, path))
  }
  return { checkout, env, git, land }
}
