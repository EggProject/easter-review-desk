import { ci, controller as policy } from "../config.ts"
import { ghJson, record, repository, sha } from "./local-ci-status.ts"

export const versionBranch = `release-please--branches--${policy.branch}`
export const versionPrefix = `chore(${policy.branch}): release `
const manifest = policy.manifest
const files = [manifest, policy.changelog, ci.planner.manifest]

function semver(value: unknown): string {
  const match = typeof value === "string" &&
    /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/u.exec(value)
  if (typeof value !== "string" || !match || match[1]?.split(".").some(part => /^0\d+$/u.test(part))) {
    throw new Error("invalid release SemVer")
  }
  return value
}

export function releaseVersion(title: unknown): string {
  if (typeof title !== "string" || !title.startsWith(versionPrefix)) throw new Error("unexpected version PR title")
  return semver(title.slice(versionPrefix.length))
}

async function verifyAppReleaseHead(head: string, author: unknown, signal: AbortSignal): Promise<void> {
  const branch = encodeURIComponent("refs/heads/" + versionBranch)
  const tip = await ghJson(["api", `repos/${repository}/commits/${branch}`], process.env, signal)
  if (!record(author) || author.is_bot !== true || author.login !== "app/" + policy.releaseApp ||
      !record(tip) || tip.sha !== head || !record(tip.author) || tip.author.login !== policy.releaseApp + "[bot]" ||
      !record(tip.committer) || tip.committer.login !== "web-flow" ||
      !record(tip.commit) || !record(tip.commit.verification) || tip.commit.verification.verified !== true) {
    throw new Error("version PR does not match the release branch and release-please identity")
  }
}

async function verifyReleaseHead(head: string, author: unknown, signal: AbortSignal): Promise<void> {
  const [owner, name] = repository.split("/")
  const query = `query {
    viewer { login }
    repository(owner: "${owner}", name: "${name}") {
      ref(qualifiedName: "refs/heads/${versionBranch}") {
        target { oid ... on Commit { committer { user { login } } } }
      }
    }
  }`
  const response = await ghJson(["api", "graphql", policy.hostname, policy.host, "-f", "query=" + query], process.env, signal)
  if (!record(response) || response.errors || !record(response.data) || !record(response.data.viewer) ||
      !record(response.data.repository) || !record(response.data.repository.ref)) {
    throw new Error("cannot verify release branch identity")
  }
  const { login } = response.data.viewer
  const { target } = response.data.repository.ref
  if (typeof login !== "string" || !login || !record(author) || author.login !== login ||
      !record(target) || target.oid !== head || !record(target.committer) ||
      !record(target.committer.user) || target.committer.user.login !== login) {
    throw new Error("version PR does not match the release branch and release-please identity")
  }
}

export async function discoverVersion(main: string, signal: AbortSignal, source: "hosted" | "local") {
  const list = await ghJson(["pr", "list", "--repo", repository, "--state", "open", policy.head, versionBranch,
    "--limit", "2", "--json", "number,headRefName,headRefOid,baseRefName,baseRefOid,isCrossRepository,isDraft,title,labels,author"], process.env, signal)
  if (!Array.isArray(list) || list.length > 1) throw new Error("ambiguous version PR discovery")
  if (!list.length) return undefined
  const item: unknown = list[0]
  if (!record(item) || typeof item.number !== "number" || !Number.isSafeInteger(item.number) || item.number < 1 ||
      item.headRefName !== versionBranch || item.baseRefName !== policy.branch || item.baseRefOid !== main ||
      item.isCrossRepository !== false || item.isDraft !== false || !Array.isArray(item.labels) ||
      !item.labels.some((label: unknown) => record(label) && label.name === policy.pendingLabel)) {
    throw new Error("ineligible version PR")
  }
  const head = sha(item.headRefOid, "version head")
  if (source === "hosted") await verifyAppReleaseHead(head, item.author, signal)
  else await verifyReleaseHead(head, item.author, signal)
  return { pr: String(item.number), head, target: main,
    branch: versionBranch, version: releaseVersion(item.title) }
}

export type VersionRequest = NonNullable<Awaited<ReturnType<typeof discoverVersion>>>

export async function checkVersion(pr: string, head: string, main: string, version: string | undefined, signal: AbortSignal,
  source: "hosted" | "local"): Promise<VersionRequest> {
  const current = await discoverVersion(main, signal, source)
  if (!current || current.pr !== pr || current.head !== head || (version !== undefined && current.version !== version)) {
    throw new Error("version PR changed")
  }
  return current
}

export async function inspectVersion(
  { head, target, version }: VersionRequest, comparison: string,
  git: (step: string, ...args: string[]) => Promise<string>,
): Promise<void> {
  if (comparison !== target && await git("version base", "diff", "--name-only", comparison, target, "--", ...files)) {
    throw new Error("release files changed on main")
  }
  const changes = await git("version files", "diff", "--raw", "--no-renames", "-z", comparison, head, "--")
  const entries = changes.split("\0")
  if (entries.pop() !== "" || entries.length !== files.length * 2 || files.some((path, i) =>
    entries[i * 2 + 1] !== path || !/^:100644 100644 [a-f0-9]+ [a-f0-9]+ M$/u.test(entries[i * 2] ?? ""))) {
    throw new Error("expected only three regular version files")
  }
  const blob = (ref: string, path: string) => git("inspect " + ref + ":" + path, "show", ref + ":" + path)
  const before = await blob(target, ci.planner.manifest)
  const pkg: unknown = JSON.parse(before)
  if (!record(pkg)) throw new Error("invalid root package")
  const old = semver(pkg.version)
  if (Bun.semver.order(version, old) !== 1) throw new Error("release version must increase")
  for (const [path, key] of [[ci.planner.manifest, "version"], [manifest, "."]] as const) {
    const original = path === ci.planner.manifest ? before : await blob(target, path)
    const previous: unknown = JSON.parse(original)
    const updated = await blob(head, path)
    const next: unknown = JSON.parse(updated)
    if (!record(previous) || previous[key] !== old || !record(next) || next[key] !== version ||
        updated !== original.replace('"' + old + '"', '"' + version + '"')) {
      throw new Error("expected only the version change in " + path)
    }
  }
  const header = "# Changelog\n\n"
  const prior = await blob(target, policy.changelog)
  const current = await blob(head, policy.changelog)
  const history = prior.slice(header.length)
  const section = current.slice(header.length, current.length - history.length)
  if (!prior.startsWith(header) || !current.startsWith(header) || !current.endsWith(history) ||
      !section.startsWith(`## [${version}](https://${policy.host}/${repository}/compare/v${old}...v${version}) `) || !section.endsWith("\n\n") ||
      /^ {0,3}(?:=+|-+)[ \t]*$/mu.test(section) ||
      section.match(/^ {0,3}#{1,2}(?:\s|$)/gmu)?.length !== 1 || !/^\* .+/mu.test(section)) {
    throw new Error("expected one matching changelog section and intact history")
  }
}
