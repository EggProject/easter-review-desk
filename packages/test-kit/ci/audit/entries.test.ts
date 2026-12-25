// The command npm ci believes what an entry of the lockfile states about a package, so it has to state what the registry states.
import { expect, it } from "@effect/vitest"
import { NOT_CHECKED, PASSED } from "../../../../.github/scripts/audit/result.ts"
import { LOCK_FILE, auditIn, createCheckout, lockFileWith } from "./audit-checkout.ts"
import { VERSION, VULNERABLE, startRegistry } from "./audit-registry.ts"

// What a lockfile can state about a package so that npm installs it on no computer, on some only, without another package, or with a program of another name.
it.each([
  ["bin", { [VULNERABLE]: "index.js" }], ["bundleDependencies", ["other"]], ["cpu", ["none"]], ["engines", { npm: "0.0.1" }], ["hasInstallScript", true],
  ["inBundle", true], ["libc", ["musl"]], ["optionalDependencies", { other: VERSION }], ["os", ["none"]],
] as const)("the field %s, which the registry does not state, fails", async (field, value) => {
  const registry = await startRegistry()
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool", { [field]: value }) }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain(`node_modules/tool: the registry states no ${field}`)
})

it("the fields that the registry states have to be there, as npm writes them", async () => {
  // The system of this computer, because npm refuses a package that cannot run here.
  const os = [process.platform]
  const stated = { engines: { node: ">=1" }, os }
  const registry = await startRegistry({ published: { [`tool@${VERSION}`]: { ...stated, bin: "./index.js", libc: ["glibc"] } } })
  const notes = Object.fromEntries(["deprecated", "devOptional", "extraneous", "funding", "license", "optional", "peer"].map((field) => [field, true]))
  // An older npm does not write the field libc.
  const written = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool", { ...stated, bin: { tool: "index.js" }, ...notes }) }), registry.address)
  expect(written.status, written.report).toBe(PASSED)
  const { report, status } = await auditIn(createCheckout({ [LOCK_FILE]: lockFileWith("tool") }), registry.address)
  expect(status).toBe(NOT_CHECKED)
  expect(report).toContain(`node_modules/tool: the registry states os ${JSON.stringify(os)}`)
})
