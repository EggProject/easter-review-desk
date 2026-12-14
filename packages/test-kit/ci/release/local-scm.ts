import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { Errors, GitHub, Manifest, type PullRequest } from "release-please"

const exec = promisify(execFile)

export async function localScm(folder: string, pullRequest?: PullRequest): Promise<GitHub> {
  async function git(args: string[]): Promise<string> {
    return (await exec("git", args, { cwd: folder, encoding: "utf8" })).stdout
  }

  async function* tags() {
    for (const name of (await git(["tag", "--list"])).trim().split("\n").filter(Boolean)) {
      yield { name, sha: (await git(["rev-parse", name])).trim() }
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
      const object = `${branch}:${path}`
      if (await git(["ls-tree", "--name-only", branch, "--", path]) === "") {
        throw new Errors.FileNotFoundError(path)
      }
      const parsedContent = await git(["show", object])
      return {
        sha: (await git(["rev-parse", object])).trim(),
        mode: "100644",
        content: Buffer.from(parsedContent).toString("base64"),
        parsedContent,
      }
    },
    async *mergeCommitIterator(branch) {
      for (const sha of (await git(["rev-list", "--date-order", branch])).trim().split("\n")) {
        const message = (await git(["show", "-s", "--format=%B", sha])).trimEnd()
        yield { sha, message, files: [], ...(pullRequest?.sha === sha ? { pullRequest } : {}) }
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
