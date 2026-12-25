// Which lockfiles are checked, left out or refused.
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { ci } from "../../../../.github/scripts/config.ts"
import { LOCK_FILE, auditIn, createCheckout, lockFileWith } from "./audit-checkout.ts"
import { VULNERABLE, startRegistry } from "./audit-registry.ts"

const LEFT_OUT = `docs/${LOCK_FILE}`

it.each(ci.audit.uncheckedLockFiles)("the lockfile %s, which the check cannot read, fails", async (name) => {
  const registry = await startRegistry()
  const { lines, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool"), [`folder/${name}`]: "" }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(lines).toContain(`folder/${name}: NOT CHECKED`)
})

it("an excluded lockfile is not checked, and the report names it", async () => {
  const registry = await startRegistry()
  const root = createCheckout({ [LOCK_FILE]: lockFileWith("tool"), [LEFT_OUT]: lockFileWith(VULNERABLE) })
  const { lines, status } = await auditIn(root, registry.address, { excludedLockFiles: [LEFT_OUT] })
  expect({ lines, status }).toEqual({
    lines: [`${LOCK_FILE}: 1 packages, 0 with a known vulnerability`, `${LEFT_OUT}: SKIPPED, because the setting audit.excludedLockFiles names it`],
    status: PASSED,
  })
  expect(registry.asked.flatMap(Object.keys)).not.toContain(VULNERABLE)
})

it.each([`other/${LOCK_FILE}`, "package.json", "docs"])("the excluded path %s, which is no tracked lockfile, fails", async (path) => {
  const root = createCheckout({ [LOCK_FILE]: lockFileWith("tool"), [LEFT_OUT]: lockFileWith("tool") })
  await expect(auditIn(root, "http://127.0.0.1/", { excludedLockFiles: [path] }))
    .rejects.toThrow(`audit.excludedLockFiles names what is no tracked lockfile: ${path}`)
})
