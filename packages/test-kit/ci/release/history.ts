import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const workspace = new URL("../../../../", import.meta.url)
const dates = {
  beforeRelease: "2025-01-01T00:00:00Z",
  release: "2025-01-02T00:00:00Z",
  afterRelease: "2025-01-03T00:00:00Z",
}

export function releaseHistory(folder: string, version: string) {
  function git(args: string[], date = dates.afterRelease): string {
    return execFileSync("git", args, {
      cwd: folder,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Release fixture",
        GIT_AUTHOR_EMAIL: "release@example.invalid",
        GIT_COMMITTER_NAME: "Release fixture",
        GIT_COMMITTER_EMAIL: "release@example.invalid",
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
    })
  }

  git(["init", "--quiet", "--initial-branch=main"])
  for (const file of ["release-please-config.json", "bun.lock"]) {
    copyFileSync(new URL(file, workspace), join(folder, file))
  }
  // The repository's changelog grows with every real release; the reference history starts empty.
  writeFileSync(join(folder, "CHANGELOG.md"), "")
  mkdirSync(join(folder, "packages/test-kit"), { recursive: true })
  copyFileSync(new URL("packages/test-kit/package.json", workspace), join(folder, "packages/test-kit/package.json"))
  writeFileSync(join(folder, "package.json"), JSON.stringify({ private: true, version }, null, 2) + "\n")
  writeFileSync(join(folder, ".release-please-manifest.json"), JSON.stringify({ ".": version }, null, 2) + "\n")
  git(["add", "."])
  git(["commit", "--quiet", "-m", "chore: seed repository"], dates.beforeRelease)
  git(["branch", "older-work"])
  if (version !== "0.0.0") {
    git(["commit", "--quiet", "--allow-empty", "-m", `chore: release ${version}`], dates.release)
    git(["tag", `v${version}`])
  }

  function commit(message: string, date = dates.afterRelease): string {
    git(["commit", "--quiet", "--allow-empty", "-m", message], date)
    return git(["rev-parse", "HEAD"]).trim()
  }

  function rebaseOlderCommit(message: string): string {
    git(["switch", "--quiet", "older-work"])
    const original = commit(message, dates.beforeRelease)
    git(["rebase", "--quiet", "--keep-empty", "main"])
    git(["switch", "--quiet", "main"])
    git(["merge", "--quiet", "--ff-only", "older-work"])
    return original
  }

  return { git, commit, rebaseOlderCommit }
}
