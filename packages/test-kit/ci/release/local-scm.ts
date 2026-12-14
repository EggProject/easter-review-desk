import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { Errors, GitHub, Manifest } from "release-please"

const exec = promisify(execFile)

export async function localScm(folder: string): Promise<GitHub> {
  async function git(args: string[]): Promise<string> {
    return (await exec("git", args, { cwd: folder, encoding: "utf8" })).stdout
  }

  const github = await GitHub.create({
    owner: "release-fixture",
    repo: "review-desk",
    defaultBranch: "main",
    fetch: () => Promise.reject(new Error("Unexpected network request during release test")),
  })

  const local: Pick<Parameters<typeof Manifest.fromManifest>[0],
    "getFileContentsOnBranch" | "mergeCommitIterator" | "releaseIterator"> = {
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
      for (const sha of (await git(["rev-list", "--topo-order", branch])).trim().split("\n")) {
        yield { sha, message: (await git(["show", "-s", "--format=%B", sha])).trimEnd(), files: [] }
      }
    },
    async *releaseIterator() {
      for (const tagName of (await git(["tag", "--list"])).trim().split("\n").filter(Boolean)) {
        yield {
          id: 1,
          tagName,
          sha: (await git(["rev-parse", tagName])).trim(),
          url: `https://github.com/release-fixture/review-desk/releases/tag/${tagName}`,
        }
      }
    },
  }
  return Object.assign(github, local)
}
