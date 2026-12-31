import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { globSync, lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { workspaceRoot } from "../src/planner-tests.ts"

const read = (file: string) => readFileSync(join(workspaceRoot, file), "utf8")
const packages = ["core", "effect", "openapi"]
const originalSources = {
  "vendor/hyper-core/src/projection.ts": "dce110143e030c8b514fc86a1d48e33aa5c50854470dd436f19d485c7a36bd49",
  "vendor/hyper-openapi/src/generate.ts": "3c31b493ad1fd4ae75dfddb63580ea7e114fe86dc63ac3bd952087a4484ed7c7",
}
const provenance = {
  upstream: "https://github.com/pontusab/hyper",
  revision: "dd71a388dfeefa8b31a7d1780a662e1e432b5dfc",
  license: "MIT",
  localChanges: { decision: "D-0192", upstreamSha256: originalSources },
  workspaces: Object.fromEntries(packages.map(name => ["@hyper/" + name, "vendor/hyper-" + name])),
}
const licenseDigest = "ebeb93f2197a3a368bbc029512c8ca707bfabe24024b59cfa6ac21892eca923f"

function matchesUpstream(record: unknown, hashes: Record<string, string>) {
  return packages.every(name => hashes[`vendor/hyper-${name}/LICENSE`] === licenseDigest)
    && isDeepStrictEqual(record, { ...provenance, sha256: hashes })
}

it("accounts for every installed Hyper file and only the two approved deviations from upstream", () => {
  const files = globSync("vendor/hyper-*/**/*", { cwd: workspaceRoot, exclude: ["**/node_modules/**", "**/.turbo/**"] })
    .filter(file => !lstatSync(join(workspaceRoot, file)).isDirectory())
  const hashes = Object.fromEntries(files.map(file => [file, createHash("sha256").update(read(file)).digest("hex")]))
  expect(files).toHaveLength(51)
  expect(matchesUpstream(JSON.parse(read("vendor/hyper.json")), hashes)).toBe(true)
  for (const [file, digest] of Object.entries(originalSources)) {
    expect(hashes[file], file).toBeDefined()
    expect(hashes[file], file).not.toBe(digest)
  }
  // The sorted list before D-0192 is pinned independently of the installed file hashes.
  const upstream = Object.entries({ ...hashes, ...originalSources }).sort()
  expect(createHash("sha256").update(JSON.stringify(upstream)).digest("hex"))
    .toBe("9a963eb84396091c645565dc752970d59ebd68c25be49a3fa9f5426533a7a84b")
})

it("rejects incomplete origin, license, missing hashes and changed contents", () => {
  const hashes = Object.fromEntries(packages.map(name => [`vendor/hyper-${name}/LICENSE`, licenseDigest]))
  const source = "vendor/hyper-effect/src/index.ts"
  const contents = { ...hashes, [source]: "a".repeat(64) }
  const record = { ...provenance, sha256: contents }
  expect(matchesUpstream(record, contents)).toBe(true)
  for (const field of ["upstream", "revision", "license", "workspaces", "localChanges", "sha256"]) {
    const incomplete = Object.fromEntries(Object.entries(record).filter(([key]) => key !== field))
    expect(matchesUpstream(incomplete, contents)).toBe(false)
  }
  expect(matchesUpstream({ ...record, sha256: hashes }, contents)).toBe(false)
  for (const upstreamSha256 of [{}, { ...originalSources, [source]: contents[source] }]) {
    const localChanges = { ...provenance.localChanges, upstreamSha256 }
    expect(matchesUpstream({ ...record, localChanges }, contents)).toBe(false)
  }
  expect(matchesUpstream(record, { ...contents, [source]: "b".repeat(64) })).toBe(false)
  for (const file of Object.keys(hashes)) {
    const missing = Object.fromEntries(Object.entries(contents).filter(([key]) => key !== file))
    expect(matchesUpstream({ ...record, sha256: missing }, missing)).toBe(false)
  }
})

function supported(version: string) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u.exec(version)
  return match !== null && (Number(match[1]) > 1 || (match[1] === "1" && Number(match[2]) >= 5))
}

it("requires a stable exact Bun pin at or above 1.5.0", () => {
  for (const value of ["", "0.99.99", "1.0.0", "1.4.5", "1.4.999", "1.5", "1.5.0-beta.1", "^1.5.0"]) {
    expect(supported(value), value).toBe(false)
  }
  for (const value of ["1.5.0", "1.10.0", "2.0.0"]) expect(supported(value)).toBe(true)
})

const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  packageManager: Schema.optional(Schema.String),
  devDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
})))

it("uses the same Bun for installation, types, CI, browser downloads and deployment", () => {
  const version = execFileSync("bun", ["--version"], { encoding: "utf8" }).trim()
  expect(supported(version)).toBe(true)
  expect(manifest(read("package.json")).packageManager).toBe("bun@" + version)
  expect(read("mise.toml").match(/^bun = "([^"]+)"$/mu)?.[1]).toBe(version)
  for (const folder of [".", "apps/deploy", "apps/server", "packages/contract", "packages/test-kit",
    "packages/deployment-settings", "packages/image-build", "packages/upgrade-checks",
    "packages/event-delivery", "packages/identity", "packages/review-operations", "packages/storage",
    "packages/browser-harness", "packages/browser-inputs", "packages/test-fixtures", "packages/planner-tests"]) {
    expect(manifest(read(folder + "/package.json")).devDependencies?.["@types/bun"], folder).toBe(version)
  }
  for (const name of ["audit", "ci", "pull-request-title", "release"]) {
    const workflow = read(`.github/workflows/${name}.yml`)
    const pins = [...workflow.matchAll(/^\s*bun-version:\s*(\S+)$/gmu)].map(match => match[1])
    const steps = workflow.match(/uses: oven-sh\/setup-bun@/gu) ?? []
    expect(steps.length, name).toBeGreaterThan(0)
    expect(pins, name).toEqual(steps.map(() => version))
  }
  const browser = read("scripts/browser/index.ts")
  expect(browser).toContain(`bun-v${version}/`)
  expect(browser).toContain("bun-linux-x64.zip; digest=a88270d43012c3dd0bf41f1977af753851c383b179c889ae1dba822c43533b8e")
  expect(browser).toContain("bun-linux-aarch64.zip; digest=24f0230bcb70747cf48920197a22ba4e057d67636381a3a764b6a77f7062f159")
  const image = `oven/bun:${version}-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d`
  expect(read("apps/deploy/config.json")).toContain(`"BUN_IMAGE": "${image}"`)
  for (const file of ["local.env", "nas.env.example"]) expect(read("apps/deploy/docker/" + file)).toContain("BUN_IMAGE=" + image)
})
