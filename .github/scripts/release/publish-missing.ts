import { ci, controller, planner } from "../config.ts"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildExtensionArchive } from "./extension-archive.mts"

const generator = "@semantic-release/release-notes-generator"

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: planner.maxBufferBytes }).trimEnd()

// The highest version in the history, like semantic-release. Other tags are not releases.
function latestTag(revision: string): string {
  const tag = git("tag", "--merged", revision, "--sort=-version:refname").split("\n").find(name => /^v\d+\.\d+\.\d+$/u.test(name))
  if (tag === undefined) throw new Error(`No version tag before ${revision}`)
  return tag
}

// A run that stopped during the upload of the archive leaves a draft, which nobody can download.
function hasRelease(tag: string): boolean {
  const { status, stdout, stderr } = spawnSync("gh", ["release", "view", tag, "--json", "isDraft", "--jq", ".isDraft"], { encoding: "utf8" })
  if (status === 0 && stdout.trim() === "false") return true
  if (status === 0 && stdout.trim() === "true") {
    execFileSync("gh", ["release", "delete", tag, "--yes"], { stdio: "inherit" })
    return false
  }
  if (status === 1 && stderr.trim() === "release not found") return false
  throw new Error(`Cannot read the release of ${tag}: ${stderr}`)
}

function generatorOptions(): unknown {
  const settings: unknown = JSON.parse(readFileSync(".releaserc.json", "utf8"))
  if (typeof settings !== "object" || settings === null || !("plugins" in settings) || !Array.isArray(settings.plugins)) {
    throw new Error(".releaserc.json has no plugins")
  }
  const plugin: unknown = settings.plugins.find(entry => Array.isArray(entry) && entry[0] === generator)
  if (!Array.isArray(plugin)) throw new Error(`.releaserc.json does not configure ${generator}`)
  return plugin[1]
}

// The same generator, options and commits give the notes that the stopped run would have published.
async function releaseNotes(tag: string): Promise<string> {
  const previous = latestTag(`${tag}^`)
  const commits = git("log", "-z", "--format=%H%n%B", `${previous}..${tag}`).split("\0").map((entry) => {
    const end = entry.indexOf("\n")
    return { hash: entry.slice(0, end), message: entry.slice(end + 1).trim() }
  })
  const module: unknown = await import(Bun.resolveSync(generator, join(import.meta.dirname, "../../..", ci.root.testKit)))
  if (typeof module !== "object" || module === null || !("generateNotes" in module) || typeof module.generateNotes !== "function") {
    throw new Error(`Unexpected ${generator}`)
  }
  const notes: unknown = await Reflect.apply(module.generateNotes, undefined, [generatorOptions(), {
    cwd: process.cwd(), commits, lastRelease: { gitTag: previous }, nextRelease: { gitTag: tag, version: tag.slice(1) },
    options: { repositoryUrl: `https://${controller.host}/${controller.repository}` },
  }])
  if (typeof notes !== "string") throw new Error("Missing release notes")
  return notes
}

// The archive comes from the files of the tag, because main can already be ahead of it.
async function publish(tag: string): Promise<void> {
  const input = await releaseNotes(tag)
  const folder = mkdtempSync(join(tmpdir(), "release-"))
  const checkout = join(folder, "checkout")
  try {
    git("worktree", "add", "--detach", checkout, tag)
    execFileSync("bun", ["install", "--frozen-lockfile", "--ignore-scripts", "--filter", "./", "--filter", "@easter-review-desk/extension"], { cwd: checkout, stdio: "inherit" })
    const archive = buildExtensionArchive(checkout, tag.slice(1))
    execFileSync("gh", ["release", "create", tag, archive, "--verify-tag", "--title", tag, "--notes-file", "-"], { input, stdio: ["pipe", "inherit", "inherit"] })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    git("worktree", "prune")
  }
}

const tag = latestTag("HEAD")
if (!hasRelease(tag)) await publish(tag)
