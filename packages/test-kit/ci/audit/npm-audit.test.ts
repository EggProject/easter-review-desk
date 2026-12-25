// Which results fail, and that every tracked lockfile is checked. npm and Git are the real programs, the registry is a fake.
import { rmSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import { FOUND, NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { ci } from "../../../../.github/scripts/config.ts"
import { ADVISORY, REPAIRED, TITLE, VULNERABLE, addressOf, advisoryOf, digestOf, startRegistry } from "./audit-registry.ts"
import { LOCK_FILE, auditIn, createCheckout, lockFileWith, type Entry } from "./audit-checkout.ts"

const { vulnerablePackage } = ci.audit
// More folders than the path of the one for temporary files has, in which npm audit runs.
const DEPTH = 20

afterEach(() => { vi.unstubAllEnvs() })

it("a development tool with a known vulnerability of a high severity fails", async () => {
  const registry = await startRegistry()
  const { lines, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith(VULNERABLE) }), registry.address)
  expect(status).toBe(FOUND)
  expect(lines.slice(0, 4)).toEqual([
    `${LOCK_FILE}: 1 packages, 1 with a known vulnerability`,
    `  high: ${VULNERABLE} <${REPAIRED} (node_modules/${VULNERABLE})`,
    `    high: ${TITLE}, ${ADVISORY}`,
    `    repair: install ${VULNERABLE} ${REPAIRED}`,
  ])
  expect(lines.at(-1)).toContain("pull-requests/SKILL.md")
})

it("a moderate vulnerability is shown and does not fail", async () => {
  const registry = await startRegistry({ advisories: [advisoryOf("moderate")] })
  const { lines, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith(VULNERABLE) }), registry.address)
  expect(status).toBe(PASSED)
  expect(lines).toContain(`    moderate: ${TITLE}, ${ADVISORY}`)
})

it("packages without a known vulnerability pass", async () => {
  const registry = await startRegistry()
  const { lines, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool") }), registry.address)
  expect({ lines, status }).toEqual({ lines: [`${LOCK_FILE}: 1 packages, 0 with a known vulnerability`], status: PASSED })
})

it.each([
  ["an answer that is no JSON", "<html>", 200],
  ["an answer that names no vulnerability", {}, 200],
  ["an answer that says nothing", "null", 200],
  ["an internal error", {}, 500],
] as const)("%s fails, and not as a finding", async (_, body, answered) => {
  const registry = await startRegistry({ failure: () => ({ body, status: answered }) })
  const { lines, report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool") }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(lines[0]).toBe(`${LOCK_FILE}: NOT CHECKED`)
  expect(report).toContain(`npm audit did not report the vulnerable package ${vulnerablePackage.name}`)
  if (answered === 500) expect(report).toMatch(/npm printed:\n\{[^]*npm error/u)
})

it("a registry that cannot be reached fails, and not as a finding", async () => {
  const registry = await startRegistry()
  registry.close()
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool") }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain("The registry gave no usable answer about tool")
})

it.each([
  ["alone", [advisoryOf("severe")]],
  ["beside a tolerated one", [advisoryOf("moderate"), { ...advisoryOf("severe"), id: 2 }]],
] as const)("a severity that npm does not know fails %s", async (_, advisories) => {
  const registry = await startRegistry({ advisories })
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith(VULNERABLE) }), registry.address)
  expect(status, report).toBe(FOUND)
})

it("the package that is asked about each time is found in a lockfile too", async () => {
  const registry = await startRegistry()
  const { name, version } = vulnerablePackage
  const changes = { integrity: digestOf(name, version), resolved: addressOf(name, version), version }
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith(name, changes) }), registry.address)
  expect(status, report).toBe(FOUND)
})

it.each([["NODE_ENV", "production"], ["npm_config_omit", "dev"]] as const)("the variable %s takes no package out", async (name, value) => {
  vi.stubEnv(name, value)
  const registry = await startRegistry()
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith(VULNERABLE) }), registry.address)
  expect(status, report).toBe(FOUND)
})

it("every tracked lockfile is checked, and no other one", async () => {
  const registry = await startRegistry()
  const files = {
    ".gitignore": "ignored/\n",
    [LOCK_FILE]: lockFileWith("tool"),
    [`examples/new/${LOCK_FILE}`]: lockFileWith(VULNERABLE),
    [`ignored/${LOCK_FILE}`]: "{",
    "older/npm-shrinkwrap.json": lockFileWith("older-tool"),
  }
  const { lines, status } = await auditIn(createCheckout(files), registry.address)
  expect(status).toBe(FOUND)
  expect(lines.flatMap((line) => /^(\S+): \d+ packages/u.exec(line)?.[1] ?? [])).toEqual([`examples/new/${LOCK_FILE}`, "older/npm-shrinkwrap.json", LOCK_FILE])
  expect(new Set(registry.asked.flatMap(Object.keys))).toEqual(new Set(["older-tool", "tool", VULNERABLE, vulnerablePackage.name]))
})

it("a project in a deep folder is checked together with its link to a folder above", async () => {
  const registry = await startRegistry()
  const resolved = `${"../".repeat(DEPTH)}own`
  const others: Readonly<Record<string, Entry>> = { "node_modules/own": { link: true, resolved }, [resolved]: {} }
  const file = `${"deep/".repeat(DEPTH)}${LOCK_FILE}`
  const { lines, report, status } = await auditIn(createCheckout({ [file]: lockFileWith(VULNERABLE, {}, others) }), registry.address)
  expect(status, report).toBe(FOUND)
  expect(lines[0]).toBe(`${file}: 1 packages, 1 with a known vulnerability`)
})

it("a lockfile that cannot be read does not hide a finding, and decides the status", async () => {
  const registry = await startRegistry()
  const root = createCheckout({ [LOCK_FILE]: lockFileWith(VULNERABLE), [`gone/${LOCK_FILE}`]: "{}" })
  rmSync(join(root, "gone", LOCK_FILE))
  const { lines, status } = await auditIn(root, registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(lines).toContain(`gone/${LOCK_FILE}: NOT CHECKED`)
  expect(lines).toContain(`    high: ${TITLE}, ${ADVISORY}`)
})
