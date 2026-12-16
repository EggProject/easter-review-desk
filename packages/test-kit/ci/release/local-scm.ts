import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { Errors, GitHub, Manifest, type PullRequest } from "release-please"

// Every git call is a process start, so each read below takes its whole answer from one process.
const exec = promisify(execFile)

export async function localScm(folder: string, pullRequest?: PullRequest): Promise<GitHub> {
  async function git(args: string[], input?: string): Promise<string> {
    const run = exec("git", args, { cwd: folder, encoding: "utf8" })
    run.child.stdin?.end(input)
    return (await run).stdout
  }

  async function* tags() {
    for (const line of (await git(["for-each-ref", "--format=%(objectname) %(refname:lstrip=2)", "refs/tags"])).split("\n").filter(Boolean)) {
      const separator = line.indexOf(" ")
      yield { sha: line.slice(0, separator), name: line.slice(separator + 1) }
    }
  }

  const github = await GitHub.create({
    owner: "release-fixture",
    repo: "review-desk",
    defaultBranch: "main",
    fetch: () => Promise.reject(new Error("Unexpected network request during release test")),
  })

  const local: Pick<Parameters<typeof Manifest.fromManifest>[0],
    "getFileContentsOnBranch" | "mergeCommitIterator" | "releaseIterator" | "tagIterator"> = {
    async getFileContentsOnBranch(path, branch) {
      const answer = await git(["cat-file", "--batch"], `${branch}:${path}\n`)
      const header = answer.slice(0, answer.indexOf("\n"))
      if (header.endsWith(" missing")) {
        await git(["rev-parse", "--verify", `${branch}^{tree}`])
        throw new Errors.FileNotFoundError(path)
      }
      const parsedContent = answer.slice(header.length + 1, -1)
      return {
        sha: header.slice(0, header.indexOf(" ")),
        mode: "100644",
        content: Buffer.from(parsedContent).toString("base64"),
        parsedContent,
      }
    },
    async *mergeCommitIterator(branch) {
      for (const record of (await git(["log", "--date-order", "-z", "--format=%H%n%B", branch])).split("\0").filter(Boolean)) {
        const separator = record.indexOf("\n")
        const sha = record.slice(0, separator)
        yield { sha, message: record.slice(separator + 1).trimEnd(), files: [], ...(pullRequest?.sha === sha ? { pullRequest } : {}) }
      }
    },
    tagIterator: tags,
    async *releaseIterator() {
      for await (const { name: tagName, sha } of tags()) {
        yield {
          id: 1,
          tagName,
          sha,
          url: `https://github.com/release-fixture/review-desk/releases/tag/${tagName}`,
        }
      }
    },
  }
  return Object.assign(github, local)
}
