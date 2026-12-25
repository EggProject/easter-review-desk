// What the check makes of a lockfile of Bun. Bun and Git are the real programs, the registry is a fake.
import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import { FOUND, NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { ci } from "../../../../.github/scripts/config.ts"
import { LOCK_FILE, auditIn, createCheckout, lockFileWith, type Files } from "./audit-checkout.ts"
import { ADVISORY, REPAIRED, TITLE, VERSION, VULNERABLE, advisoryOf, startRegistry } from "./audit-registry.ts"

const { vulnerablePackage } = ci.audit
const ACCEPTED = "GHSA-2222-3333-4444"
const OTHER = "GHSA-5555-6666-7777"
const accept = (...advisories: readonly string[]) => ({ exceptions: { lockFile: "bun.lock", advisories } })

const bunLockWith = (name: string) => JSON.stringify({
  lockfileVersion: 1,
  workspaces: { "": { name: "project", devDependencies: { [name]: VERSION } } },
  packages: { [name]: [`${name}@${VERSION}`, "", {}, ""] },
})

const checkout = (name: string, others: Files = {}) => createCheckout({
  "bun.lock": bunLockWith(name), "package.json": JSON.stringify({ devDependencies: { [name]: VERSION }, name: "project" }), ...others,
})

afterEach(() => { vi.unstubAllEnvs() })

it("a development tool with a known vulnerability of a high severity fails", async () => {
  const registry = await startRegistry()
  const { lines, status } = await auditIn(checkout(VULNERABLE), registry.address)
  expect(status).toBe(FOUND)
  expect(lines.slice(0, 2)).toEqual([
    "bun.lock: 1 known vulnerabilities, 0 of them with an exception",
    `  high: ${VULNERABLE} <${REPAIRED}: ${TITLE}, ${ADVISORY}`,
  ])
})

it("the lockfile and the package that is known to be vulnerable are asked about", async () => {
  const registry = await startRegistry()
  const { lines, status } = await auditIn(checkout("tool"), registry.address)
  expect({ lines, status }).toEqual({ lines: ["bun.lock: 0 known vulnerabilities, 0 of them with an exception"], status: PASSED })
  expect(registry.asked).toHaveLength(2)
  expect(Object.assign({}, ...registry.asked)).toEqual({ tool: [VERSION], [vulnerablePackage.name]: [vulnerablePackage.version] })
})

it("a moderate vulnerability is shown and does not fail, and a severity that Bun does not know fails", async () => {
  const moderate = await startRegistry({ advisories: [advisoryOf("moderate")] })
  const tolerated = await auditIn(checkout(VULNERABLE), moderate.address)
  expect(tolerated.status).toBe(PASSED)
  expect(tolerated.report).toContain(`  moderate: ${VULNERABLE}`)
  const unknown = await startRegistry({ advisories: [advisoryOf("severe")] })
  expect((await auditIn(checkout(VULNERABLE), unknown.address)).status).toBe(FOUND)
})

it("an exception lets its problem pass, and the report names it", async () => {
  const registry = await startRegistry()
  const { lines, status } = await auditIn(checkout(VULNERABLE), registry.address, accept(ACCEPTED))
  expect({ lines, status }).toEqual({
    lines: ["bun.lock: 1 known vulnerabilities, 1 of them with an exception", `  exception, high: ${VULNERABLE} <${REPAIRED}: ${TITLE}, ${ADVISORY}`],
    status: PASSED,
  })
})

it("another high problem of a package with an exception fails", async () => {
  const other = { ...advisoryOf("high", `https://github.com/advisories/${OTHER}`), id: 2 }
  const registry = await startRegistry({ advisories: [advisoryOf("high"), other] })
  const { report, status } = await auditIn(checkout(VULNERABLE), registry.address, accept(ACCEPTED))
  expect(status, report).toBe(FOUND)
  expect(report).toContain(`  high: ${VULNERABLE} <${REPAIRED}: ${TITLE}, ${other.url}`)
})

it("an exception for one lockfile does not count for another one", async () => {
  const registry = await startRegistry()
  const root = checkout("tool", { "other/bun.lock": bunLockWith(VULNERABLE), "other/package.json": "{}" })
  const { report, status } = await auditIn(root, registry.address, accept(ACCEPTED))
  expect(status, report).toBe(FOUND)
})

it.each([
  ["that no longer appears", [advisoryOf("high")], "tool"],
  ["whose problem is only moderate now", [advisoryOf("moderate")], VULNERABLE],
] as const)("an exception %s is reported and does not fail", async (_, advisories, name) => {
  const registry = await startRegistry({ advisories })
  const { report, status } = await auditIn(checkout(name), registry.address, accept(ACCEPTED))
  expect(status, report).toBe(PASSED)
  expect(report).toContain(`The exception ${ACCEPTED} is not needed any more`)
})

it("an exception for a lockfile that Git does not track fails", async () => {
  await expect(auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool") }), "http://127.0.0.1/", accept(ACCEPTED)))
    .rejects.toThrow("audit.exceptions.lockFile names what is no tracked lockfile: bun.lock")
})

it.each([
  ["an answer that is no JSON", "<html>", 200, "bun audit gave no report"],
  ["an answer that is empty", "", 200, "bun audit gave no report"],
  ["an answer that is no list of advisories", [], 200, "bun audit gave no report"],
  ["an answer that says nothing", "null", 200, "bun audit gave no report"],
  ["a refusal", {}, 403, "bun audit gave no report"],
  ["an answer that names no vulnerability", {}, 200, "bun audit did not report the vulnerable package"],
] as const)("%s fails, and not as a finding", async (_, body, answered, reason) => {
  const registry = await startRegistry({ failure: () => ({ body, status: answered }) })
  const { lines, report, status } = await auditIn(checkout("tool"), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(lines[0]).toBe("bun.lock: NOT CHECKED")
  expect(report).toContain(reason)
})

it("a registry that knows only the package that is asked about each time does not turn a failure into a pass", async () => {
  const registry = await startRegistry({
    failure: (names) => names.includes(vulnerablePackage.name)
      ? { body: { [vulnerablePackage.name]: [advisoryOf("critical")] }, status: 200 }
      : { body: "<html>", status: 200 },
  })
  expect((await auditIn(checkout("tool"), registry.address)).status).toBe(NOT_CHECKED)
})

it("a registry that cannot be reached fails, and not as a finding", async () => {
  const registry = await startRegistry()
  registry.close()
  expect((await auditIn(checkout("tool"), registry.address)).status).toBe(NOT_CHECKED)
})

it("a lockfile that Bun cannot read fails, and not as a finding", async () => {
  const registry = await startRegistry()
  const { report, status } = await auditIn(checkout("tool", { "bun.lock": "{" }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain("failed to parse lockfile")
})

it.each([
  ["a repository", "tool@github:owner/tool#abc1234", "abc1234"],
  ["an archive behind a web address", "tool@https://host.invalid/tool-1.0.0.tgz", ""],
])("a package from %s, about which Bun asks nobody, fails, and not as a finding", async (_, place, commit) => {
  const registry = await startRegistry()
  const lockFile = JSON.stringify({
    lockfileVersion: 1,
    workspaces: { "": { name: "project", dependencies: { tool: place.slice("tool@".length) } } },
    packages: { tool: [place, {}, commit] },
  })
  const { lines, report, status } = await auditIn(createCheckout({ "bun.lock": lockFile, "package.json": "{}" }), registry.address)
  expect(status, report).toBe(NOT_CHECKED)
  expect(lines[0]).toBe("bun.lock: NOT CHECKED")
  expect(report).toContain(`bun audit asks no registry about these packages of bun.lock: ${place}`)
  expect(registry.asked.flatMap(Object.keys)).not.toContain("tool")
})

it("no setting of the project or of the environment changes what is asked, and whom", async () => {
  const other = await startRegistry({ failure: () => ({ body: {}, status: 200 }) })
  const registry = await startRegistry()
  vi.stubEnv("BUN_CONFIG_REGISTRY", other.address)
  vi.stubEnv("NODE_ENV", "production")
  const name = `@scope/${VULNERABLE}`
  const root = checkout(name, {
    ".npmrc": `registry=${other.address}\n@scope:registry=${other.address}\n`,
    "bunfig.toml": `[install]\nregistry = "${other.address}"\n[install.scopes]\nscope = "${other.address}"\n`,
  })
  const { report, status } = await auditIn(root, registry.address)
  expect(status, report).toBe(PASSED)
  expect(other.asked).toEqual([])
  expect(registry.asked).toContainEqual({ [name]: [VERSION] })
})
