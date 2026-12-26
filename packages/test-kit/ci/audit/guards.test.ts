import { expect, it } from "@effect/vitest"
import { isAdvisory, isTolerated } from "../../../../.github/scripts/audit/advisories.ts"
import { isBunAdvisory, isBunReport } from "../../../../.github/scripts/audit/bun-report.ts"
import { isCollection, isOptionalString, isRecord } from "../../../../.github/scripts/audit/guards.ts"
import { isLockedPackage, isPackages } from "../../../../.github/scripts/audit/locked-package.ts"
import { isArborist, isNormalizer, isPackageReader, isParser, isPicker, isVersioned } from "../../../../.github/scripts/audit/npm-parts.ts"
import { isVulnerability } from "../../../../.github/scripts/audit/npm-report.ts"
import { isEdge, isInstalled, isTree } from "../../../../.github/scripts/audit/planned-tree.ts"
import { isManifest } from "../../../../.github/scripts/audit/registry.ts"
import { listOrEmpty, matches } from "../../../../.github/scripts/config.ts"

const PRIMITIVES = [null, undefined, 1, "text", true]
const nothing = () => undefined

// Every changed field makes a valid value invalid. The quality check counts only a direct call of a guard, not one passed on.
function expectEach(guard: (value: unknown) => boolean, valid: object, violations: Readonly<Record<string, readonly unknown[]>>): void {
  expect(guard(valid)).toBe(true)
  for (const value of [...PRIMITIVES, [], {}]) expect(guard(value), JSON.stringify(value)).toBe(false)
  for (const [field, values] of Object.entries(violations)) {
    for (const value of values) expect(guard({ ...valid, [field]: value }), `${field}: ${JSON.stringify(value)}`).toBe(false)
  }
}

it("tells records, collections and optional texts from other values", () => {
  for (const value of [...PRIMITIVES, []]) expect(isRecord(value)).toBe(false)
  for (const value of [{}, new Map(), new Error("text")]) expect(isRecord(value)).toBe(true)
  for (const value of [...PRIMITIVES, [], {}, { values: 1 }]) expect(isCollection(value)).toBe(false)
  for (const value of [new Map(), new Set()]) expect(isCollection(value)).toBe(true)
  for (const value of [undefined, "", "text"]) expect(isOptionalString(value)).toBe(true)
  for (const value of [null, 1, true, {}, []]) expect(isOptionalString(value)).toBe(false)
})

it("accepts an empty list of settings only where one is allowed", () => {
  const guard = listOrEmpty(matches(/^a$/u))
  for (const value of [[], ["a"], ["a", "a"]]) expect(guard(value)).toBe(true)
  for (const value of [...PRIMITIVES, {}, ["b"], ["a", 1]]) expect(guard(value)).toBe(false)
})

it("checks advisories and the severities that do not fail", () => {
  const advisory = { severity: "high", title: "title", url: "address" }
  const invalid = { severity: [undefined, null, 1], title: [undefined, 1], url: [undefined, 1] }
  expectEach(value => isAdvisory(value), advisory, invalid)
  const bunAdvisory = { ...advisory, vulnerable_versions: "*" }
  expectEach(value => isBunAdvisory(value), bunAdvisory, { ...invalid, vulnerable_versions: [undefined, 1] })
  for (const value of [...PRIMITIVES, [], { tool: {} }, { tool: [advisory] }, { tool: null }]) expect(isBunReport(value)).toBe(false)
  for (const value of [{}, { tool: [] }, { tool: [bunAdvisory] }]) expect(isBunReport(value)).toBe(true)
  for (const severity of ["info", "low", "moderate"]) expect(isTolerated(severity)).toBe(true)
  for (const severity of ["high", "critical", "severe", "lowest", "Low", ""]) expect(isTolerated(severity)).toBe(false)
})

it("checks a vulnerability of npm", () => {
  const vulnerability = { fixAvailable: true, name: "tool", nodes: ["node"], range: "*", severity: "high", via: ["other", { severity: "high", title: "t", url: "u" }] }
  expectEach(value => isVulnerability(value), vulnerability, {
    fixAvailable: [undefined, "yes", {}, { name: "tool" }, { name: 1, version: "1.0.0" }], name: [undefined, 1], nodes: [undefined, "node", [1]],
    range: [undefined, 1], severity: [undefined, 1], via: [undefined, "other", [1], [{}]],
  })
  for (const change of [{ severity: null }, { fixAvailable: false }, { fixAvailable: { name: "tool", version: "1.0.0" } }, { nodes: [], via: [] }]) {
    expect(isVulnerability({ ...vulnerability, ...change })).toBe(true)
  }
})

it("checks the entries of a lockfile and the answer of the registry", () => {
  for (const value of [...PRIMITIVES, []]) expect(isLockedPackage(value)).toBe(false)
  for (const field of ["integrity", "name", "resolved", "version"]) {
    expect(isLockedPackage({ [field]: "text" })).toBe(true)
    expect(isLockedPackage({ [field]: 1 })).toBe(false)
  }
  expect(isLockedPackage({ link: 1, other: {} })).toBe(true)
  for (const value of [...PRIMITIVES, [], { "": 1 }, { "": {}, tool: { version: 1 } }]) expect(isPackages(value)).toBe(false)
  for (const value of [{}, { "": {} }]) expect(isPackages(value)).toBe(true)
  const manifest = { dist: { integrity: "digest", tarball: "address" }, name: "tool", version: "1.0.0" }
  expectEach(value => isManifest(value), manifest, { dist: [undefined, null, {}, { tarball: 1 }, { integrity: 1, tarball: "address" }], name: [undefined, 1], version: [undefined, 1] })
  expect(isManifest({ ...manifest, dist: { tarball: "address" } })).toBe(true)
})

it("checks the plan of an installation", () => {
  const edge = { accept: undefined, from: { location: "" }, name: "tool", rawSpec: "*", spec: "*", type: "prod", valid: true }
  expectEach(value => isEdge(value), edge, {
    accept: [null, 1], from: [undefined, null, {}, { location: 1 }], name: [undefined, 1], rawSpec: [undefined, 1], spec: [undefined, 1], type: [undefined, 1], valid: [undefined, 1],
  })
  expect(isEdge({ ...edge, accept: "1.0.0" })).toBe(true)
  const collections = [undefined, null, []]
  expectEach(value => isInstalled(value), { edgesIn: new Set(), edgesOut: new Map(), errors: [], location: "" }, {
    edgesIn: collections, edgesOut: collections, errors: [undefined, {}], location: [undefined, 1],
  })
  expectEach(value => isTree(value), { inventory: new Map(), meta: { commit: nothing, data: {} }, package: {} }, {
    inventory: collections, meta: [undefined, {}, { commit: nothing }, { commit: 1, data: {} }], package: [undefined, []],
  })
})

it("checks the parts of npm", () => {
  const Shrinkwrap = Object.assign(() => undefined, { metaFromNode: nothing })
  expect(isArborist(Object.assign(() => undefined, { Node: nothing, Shrinkwrap }))).toBe(true)
  for (const parts of [{}, { Node: nothing }, { Shrinkwrap }, { Node: 1, Shrinkwrap }, { Node: nothing, Shrinkwrap: nothing }, { Node: nothing, Shrinkwrap: Object.assign(() => undefined, { metaFromNode: 1 }) }]) {
    expect(isArborist(Object.assign(() => undefined, parts))).toBe(false)
  }
  for (const value of [...PRIMITIVES, {}, []]) {
    expect([isArborist(value), isParser(value), isPackageReader(value), isNormalizer(value), isPicker(value), isVersioned(value)])
      .toEqual([false, false, false, false, false, false])
  }
  for (const [part, valid] of [[nothing, true], [1, false]] as const) {
    expect([isParser({ resolve: part }), isPackageReader({ normalize: part })]).toEqual([valid, valid])
  }
  expect(isParser(Object.assign(() => undefined, { resolve: nothing }))).toBe(true)
  expect(isPackageReader(Object.assign(() => undefined, { normalize: nothing }))).toBe(true)
  expect([isNormalizer(nothing), isPicker(nothing)]).toEqual([true, true])
  expect(isVersioned({ version: "11.14.0" })).toBe(true)
  expect(isVersioned({ version: 11 })).toBe(false)
})
