import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { globSync, lstatSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { tempFolder } from "../../src/effect/temp-folder.ts"
import { workspaceRoot } from "./workspace.ts"

const read = (file: string) => readFileSync(join(workspaceRoot, file), "utf8")
const versions = { core: "1.3.1", effect: "1.1.0", openapi: "1.2.0" }
const provenance = {
  upstream: "https://github.com/pontusab/hyper",
  revision: "dd71a388dfeefa8b31a7d1780a662e1e432b5dfc",
  license: "MIT",
}
const licenseDigest = "ebeb93f2197a3a368bbc029512c8ca707bfabe24024b59cfa6ac21892eca923f"

function matchesUpstream(record: unknown, hashes: Record<string, string>) {
  return Object.keys(versions).every(name => hashes[`vendor/hyper-${name}/LICENSE`] === licenseDigest)
    && isDeepStrictEqual(record, { ...provenance, sha256: hashes })
}

it("checks each Hyper source, manifest and original MIT license against the recorded revision", () => {
  const files = globSync("vendor/hyper-*/**/*", { cwd: workspaceRoot, exclude: ["**/node_modules/**", "**/.turbo/**"] })
    .filter(file => !lstatSync(join(workspaceRoot, file)).isDirectory())
  const hashes = Object.fromEntries(files.map(file => [file, createHash("sha256").update(read(file)).digest("hex")]))
  expect(files).toHaveLength(51)
  expect(matchesUpstream(JSON.parse(read("vendor/hyper.json")), hashes)).toBe(true)
})

it("rejects incomplete origin, license, missing hashes and changed contents", () => {
  const hashes = Object.fromEntries(Object.keys(versions).map(name => [`vendor/hyper-${name}/LICENSE`, licenseDigest]))
  const source = "vendor/hyper-effect/src/index.ts"
  const contents = { ...hashes, [source]: "a".repeat(64) }
  const record = { ...provenance, sha256: contents }
  expect(matchesUpstream(record, contents)).toBe(true)
  for (const field of ["upstream", "revision", "license", "sha256"]) {
    const incomplete = Object.fromEntries(Object.entries(record).filter(([key]) => key !== field))
    expect(matchesUpstream(incomplete, contents)).toBe(false)
  }
  expect(matchesUpstream({ ...record, sha256: hashes }, contents)).toBe(false)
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

const dependencies = Schema.Record(Schema.String, Schema.String)
const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  packageManager: Schema.optional(Schema.String),
  workspaces: Schema.optional(Schema.Array(Schema.String)),
  dependencies: Schema.optional(dependencies),
  devDependencies: Schema.optional(dependencies),
  peerDependencies: Schema.optional(dependencies),
})))

it("uses the same Bun for installation, types, CI, browser downloads and deployment", () => {
  const version = execFileSync("bun", ["--version"], { encoding: "utf8" }).trim()
  expect(supported(version)).toBe(true)
  expect(manifest(read("package.json")).packageManager).toBe("bun@" + version)
  expect(read("mise.toml").match(/^bun = "([^"]+)"$/mu)?.[1]).toBe(version)
  for (const folder of [".", "apps/deploy", "apps/server", "packages/contract", "packages/test-kit"]) {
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

it("resolves all three private workspaces and the adapter's peer and development dependencies locally", () => {
  const root = manifest(read("package.json"))
  const lock = read("bun.lock")
  const server = manifest(read("apps/server/package.json"))
  const adapter = manifest(read("vendor/hyper-effect/package.json"))
  expect(server.dependencies).toMatchObject({ "@hyper/core": "workspace:*", "@hyper/effect": "workspace:*" })
  expect(adapter.peerDependencies?.["@hyper/core"]).toBe("workspace:*")
  expect(adapter.devDependencies).toMatchObject({ "@hyper/core": "workspace:*", "@hyper/openapi": "workspace:*" })
  for (const [name, version] of Object.entries(versions)) {
    const folder = "vendor/hyper-" + name
    expect(root.workspaces).toContain(folder)
    expect(JSON.parse(read(folder + "/package.json"))).toMatchObject({
      name: "@hyper/" + name, version, private: true, license: "MIT", engines: { bun: ">=1.5.0" },
    })
    expect(lock).toContain(`"@hyper/${name}": ["@hyper/${name}@workspace:${folder}"]`)
    const consumer = name === "effect" ? "apps/server" : "vendor/hyper-effect"
    expect(realpathSync(join(workspaceRoot, consumer, "node_modules/@hyper", name))).toBe(join(workspaceRoot, folder))
  }
  expect(realpathSync(join(workspaceRoot, "vendor/hyper-effect/node_modules/effect")))
    .toBe(realpathSync(join(workspaceRoot, "apps/server/node_modules/effect")))
})

it("pins the Effect and Better Auth families in the lock and serves an Effect response through Hyper", () => {
  const root = manifest(read("package.json"))
  const lock = read("bun.lock")
  for (const folder of [".", ...root.workspaces ?? []]) {
    if (folder.startsWith("vendor/")) continue
    const workspace = manifest(read(folder + "/package.json"))
    for (const [name, version] of Object.entries({ ...workspace.dependencies, ...workspace.devDependencies })) {
      if (!/^(?:effect|better-auth|@(?:effect|better-auth)\/.+)$/u.test(name)) continue
      expect(version, folder + "/" + name).toBe(name.includes("better-auth") ? "1.7.32" : "4.2.3")
      expect(lock).toContain(`"${name}": ["${name}@${version}"`)
    }
  }
  const response = execFileSync("bun", ["-e", `
import { hyperEffect } from "@hyper/effect"
import { Effect } from "effect"
import { betterAuth } from "better-auth"

const app = hyperEffect().get("/probe", Effect.succeed({ auth: typeof betterAuth }))
const response = await app.fetch(new Request("http://localhost/probe"))
console.log(JSON.stringify([response.status, await response.json()]))
`], { cwd: join(workspaceRoot, "apps/server"), encoding: "utf8" })
  expect(JSON.parse(response)).toEqual([200, { auth: "function" }])
})

it.effect("type-checks an Effect UI component and its browser mount with exact optional props", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    symlinkSync(join(workspaceRoot, "node_modules"), join(folder, "node_modules"), "dir")
    writeFileSync(join(folder, "review.ts"), `
import { Schema } from "effect"
import { Html, BrowserHost } from "effect/ui/html"
import { UiSchema } from "effect/ui"

const Message = UiSchema.TaggedEnum({ ClickedReview: {} })
const Review = Html.component({
  name: "Review",
  props: Schema.Struct({ title: Schema.String }),
  model: Schema.Struct({ opened: Schema.Boolean }),
  message: Message
}).make({
  init: () => ({ opened: false }),
  update: { ClickedReview: $ => $.evolve({ opened: true }) },
  view: (h, model) => h.button.disabled(model.opened).on("click", Message.ClickedReview()).children("Review")
})
export const mount = (root: HTMLElement) => BrowserHost.mount(Review, { title: "Test" }, root)
`)
    execFileSync(join(workspaceRoot, "node_modules/.bin/tsc"), [
      "--ignoreConfig", "--noEmit", "--strict", "--exactOptionalPropertyTypes", "--noUncheckedIndexedAccess",
      "--module", "preserve", "--target", "es2023", "--skipLibCheck", "--types", "bun", "review.ts",
    ], { cwd: folder })
  }))
