import { readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { ci } from "../../../../.github/scripts/config.ts"

const document = readFileSync(new URL("../../../../docs/security/audit-exceptions.md", import.meta.url), "utf8")
const rows = document.split("\n").filter((line) => line.startsWith("| [GHSA-")).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))

it("the document and the settings name the same exceptions", () => {
  const documented = rows.map(([advisory = ""]) => /^\[(.+)\]\(https:\/\/github\.com\/advisories\/\1\)$/u.exec(advisory)?.[1])
  expect([...documented].sort()).toEqual([...ci.audit.exceptions.advisories].sort())
})

it("each row states the package, the tool that brings it, the affected versions and the day", () => {
  for (const [advisory, name, tool, versions, day, ...others] of rows) {
    for (const cell of [name, tool, versions]) expect(cell, advisory).toMatch(/^`.+/u)
    expect(day, advisory).toMatch(/^\d{4}-\d{2}-\d{2}$/u)
    expect(others, advisory).toEqual([])
  }
})

it("the document names each lockfile that the check leaves out", () => {
  for (const file of ci.audit.excludedLockFiles) expect(document).toContain(`\`${file}\``)
})
