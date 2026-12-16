import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const workspace = new URL("../../../../", import.meta.url)
const identity = "Release fixture <release@example.invalid>"
const dates = {
  beforeRelease: "2025-01-01T00:00:00Z",
  release: "2025-01-02T00:00:00Z",
  afterRelease: "2025-01-03T00:00:00Z",
}

const stamp = (date: string) => `${String(Date.parse(date) / 1000)} +0000`

// One `git fast-import` writes the whole history. A fixture used to need about twenty git
// processes, and process starts dominated the case time once the test files ran in parallel.
export function releaseHistory(folder: string, version: string, messages: string[], rebased: boolean) {
  function git(args: string[], input?: Buffer): string {
    return execFileSync("git", args, {
      cwd: folder,
      encoding: "utf8",
      input,
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
      },
    })
  }

  const files: Record<string, string | Buffer> = {
    "release-please-config.json": readFileSync(new URL("release-please-config.json", workspace)),
    "bun.lock": readFileSync(new URL("bun.lock", workspace)),
    // The repository's changelog grows with every real release; the reference history starts empty.
    "CHANGELOG.md": "",
    "packages/test-kit/package.json": readFileSync(new URL("packages/test-kit/package.json", workspace)),
    "package.json": JSON.stringify({ private: true, version }, null, 2) + "\n",
    ".release-please-manifest.json": JSON.stringify({ ".": version }, null, 2) + "\n",
  }
  git(["init", "--quiet", "--initial-branch=main"])
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true })
    writeFileSync(join(folder, file), content)
  }

  const stream: Buffer[] = []
  const line = (text: string) => stream.push(Buffer.from(text + "\n"))
  const data = (content: string | Buffer) => {
    const body = Buffer.from(content)
    stream.push(Buffer.from(`data ${String(body.length)}\n`), body, Buffer.from("\n"))
  }
  let marks = 0
  function commit(
    ref: string, message: string, authorDate: string, committerDate: string, parent?: number, changes: typeof files = {},
  ): number {
    const mark = ++marks
    line(`commit ${ref}`)
    line(`mark :${String(mark)}`)
    line(`author ${identity} ${stamp(authorDate)}`)
    line(`committer ${identity} ${stamp(committerDate)}`)
    data(message)
    if (parent !== undefined) line(`from :${String(parent)}`)
    for (const [file, content] of Object.entries(changes)) {
      line(`M 100644 inline ${file}`)
      data(content)
    }
    return mark
  }

  let tip = commit("refs/heads/main", "chore: seed repository", dates.beforeRelease, dates.beforeRelease, undefined, files)
  const seed = tip
  if (version !== "0.0.0") {
    tip = commit("refs/heads/main", `chore: release ${version}`, dates.release, dates.release, tip)
    line(`reset refs/tags/v${version}`)
    line(`from :${String(tip)}`)
  }
  const originals: number[] = []
  for (const message of messages) {
    if (!rebased) {
      tip = commit("refs/heads/main", message, dates.afterRelease, dates.afterRelease, tip)
      continue
    }
    // A rebase merge keeps the original on the pull request branch and replays it onto main.
    originals.push(commit("refs/heads/older-work", message, dates.beforeRelease, dates.beforeRelease, seed))
    tip = commit("refs/heads/main", message, dates.beforeRelease, dates.afterRelease, tip)
  }
  for (const mark of [tip, ...originals]) line(`get-mark :${String(mark)}`)

  const [head = "", ...originalShas] = git(["fast-import", "--quiet"], Buffer.concat(stream)).trim().split("\n")
  git(["reset", "--quiet"])
  return { git, head, originals: originalShas }
}
