// The checkouts of the audit tests: a project with its lockfile, which Git tracks.
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { beforeAll, expect, onTestFinished } from "vitest"
import { audit } from "../../../../.github/scripts/audit/audit.ts"
import { isRecord } from "../../../../.github/scripts/audit/guards.ts"
import { isPackages, type Packages } from "../../../../.github/scripts/audit/locked-package.ts"
import { npmParts } from "../../../../.github/scripts/audit/npm-parts.ts"
import type { Result } from "../../../../.github/scripts/audit/result.ts"
import { ci } from "../../../../.github/scripts/config.ts"
import { VERSION, addressOf, digestOf, startRegistry, type Published } from "./audit-registry.ts"

export type Entry = Readonly<Record<string, unknown>>
export type Files = Readonly<Record<string, string>>

export const LOCK_FILE = "package-lock.json"
// The folder of our second package.
export const MEMBER = "member"
// The fields of our own package.json that npm repeats in the lockfile.
export const OWN_FIELDS = ["acceptDependencies", "bundleDependencies", "cpu", "dependencies", "devDependencies", "engines", "name",
  "optionalDependencies", "os", "peerDependencies", "peerDependenciesMeta", "version", "workspaces"]

// What npm writes into a lockfile for a package of the registry.
export const entryOf = (name: string): Entry => ({ integrity: digestOf(name, VERSION), resolved: addressOf(name, VERSION), version: VERSION })

// The parts of npm are loaded once for a file, so the first test does not pay for all of them.
beforeAll(async () => { await npmParts() })

const textOf = (value: unknown, other: string) => typeof value === "string" ? value : other

// What a project asks for, so that npm installs exactly the given entries of its lockfile.
function dependenciesOn(entries: Readonly<Record<string, Entry>>): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(entries).filter(([location]) => /^node_modules\/(?:@[^/]+\/)?[^/]+$/u.test(location)).map(([location, entry]) => {
    const folder = location.replace("node_modules/", "")
    const [name, version] = [textOf(entry.name, folder), textOf(entry.version, VERSION)]
    const source = name === folder ? version : `npm:${name}@${version}`
    return [folder, entry.link === true ? `file:${textOf(entry.resolved, "")}` : source]
  }))
}

// The lockfile of a project with a workspace and one development tool. The changes are the fields of the entry of the tool that differ from what npm writes.
export function lockFileWith(tool: string, changes: Entry = {}, others: Readonly<Record<string, Entry>> = {}): string {
  const packages = {
    "": {
      dependencies: dependenciesOn(others), devDependencies: dependenciesOn({ [`node_modules/${tool}`]: changes }), name: "project", workspaces: [MEMBER],
    },
    [MEMBER]: { version: VERSION },
    [`node_modules/${MEMBER}`]: { link: true, resolved: MEMBER },
    [`node_modules/${tool}`]: { dev: true, ...entryOf(tool), ...changes },
    ...others,
  }
  return JSON.stringify({ lockfileVersion: 3, name: "project", packages, requires: true })
}

function ownEntryOf(location: string, project: Entry): Entry {
  return Object.fromEntries(Object.entries(project).filter(([field, value]) =>
    OWN_FIELDS.includes(field) && (field !== "name" || value !== basename(location)) && !["[]", "{}"].includes(JSON.stringify(value))))
}

// The texts of some tests are broken on purpose.
function contentOf(text: string): Entry {
  const content: unknown = /^\{["}]/u.test(text) ? JSON.parse(text) : {}
  return isRecord(content) ? content : {}
}

function packagesOf(text: string): Packages | undefined {
  const { packages } = contentOf(text)
  return isPackages(packages) ? packages : undefined
}

// Makes a lockfile and the package.json files of our own fit each other, as npm does. A package.json that is missing gets the content that the lockfile states.
export function fit(file: string, files: Files): Files {
  const text = files[file] ?? ""
  const entries = packagesOf(text)
  if (entries === undefined) return { [join(dirname(file), "package.json")]: "{}" }
  const projects = Object.entries(entries).filter(([location]) => !location.includes("node_modules")).map(([location, entry]) => {
    const project = join(dirname(file), location, "package.json")
    const content = files[project] ?? JSON.stringify(entry)
    return { content, entry: ownEntryOf(location, contentOf(content)), location, project }
  })
  const packages = { ...entries, ...Object.fromEntries(projects.map(({ entry, location }) => [location, entry])) }
  return { ...Object.fromEntries(projects.map(({ content, project }) => [project, content])), [file]: JSON.stringify({ ...contentOf(text), packages }) }
}

export function writeFiles(root: string, files: Files): void {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), text)
  }
}

export function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "review-desk-audit-test-"))
  onTestFinished(() => { rmSync(directory, { force: true, recursive: true }) })
  return directory
}

export function runGit(root: string, ...args: readonly string[]): void {
  const { status, stderr } = spawnSync("git", args, { cwd: root, encoding: "utf8" })
  expect(status, stderr).toBe(0)
}

// Writes the files, with each package.json that the lockfiles among them need, and lets Git track them.
export function createCheckout(files: Files): string {
  const locks = Object.keys(files).filter((file) => ci.audit.npmLockFiles.includes(basename(file)))
  const root = temporaryDirectory()
  for (const part of [files, ...locks.map((file) => fit(file, files))]) writeFiles(root, part)
  runGit(root, "init", "--quiet")
  runGit(root, "add", "--all")
  return root
}

// Lets the registry state what the entries of a lockfile state.
export function publishedIn(text: string): Published {
  return Object.fromEntries(Object.entries(packagesOf(text) ?? {}).map(([location, { name, version, ...fields }]) =>
    [`${name ?? location.replace(/^.*node_modules\//u, "")}@${String(version)}`, fields]))
}

export interface Report {
  readonly lines: readonly string[]
  readonly report: string
  readonly status: number
}

// Checks a checkout against a registry, without an exception and without an excluded file.
export async function auditIn(root: string, registry: string, settings: Partial<Parameters<typeof audit>[1]> = {}): Promise<Report> {
  const { lines, status }: Result = await audit(root, { ...ci.audit, excludedLockFiles: [], exceptions: { lockFile: "bun.lock", advisories: [] }, registry, ...settings })
  return { lines, report: lines.join("\n"), status }
}

// Checks a project whose files differ from the lockfile with the package tool. The registry knows what this lockfile states before prepare changes the checkout.
export async function checkProject(files: Files, prepare?: (root: string) => void): Promise<Report> {
  const text = files[LOCK_FILE] ?? lockFileWith("tool")
  const registry = await startRegistry({ published: publishedIn(text) })
  const root = createCheckout({ [LOCK_FILE]: text, ...files })
  prepare?.(root)
  return auditIn(root, registry.address)
}
