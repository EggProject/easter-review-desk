import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { execFileSync } from "node:child_process"
import { readFileSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { workspaceRoot } from "../src/planner-tests.ts"

const read = (file: string) => readFileSync(join(workspaceRoot, file), "utf8")
const versions = { core: "1.3.1", effect: "1.1.0", openapi: "1.2.0" }
const dependencies = Schema.Record(Schema.String, Schema.String)
const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  workspaces: Schema.optional(Schema.Array(Schema.String)),
  dependencies: Schema.optional(dependencies),
  devDependencies: Schema.optional(dependencies),
  peerDependencies: Schema.optional(dependencies),
})))

it("keeps the upstream manifests out of automated Bun updates", () => {
  const settings = execFileSync("bun", ["-e", "console.log(JSON.stringify(Bun.YAML.parse(await Bun.stdin.text())))"], {
    input: readFileSync(join(workspaceRoot, ".github/dependabot.yml")), encoding: "utf8",
  })
  const { updates } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    updates: Schema.Array(Schema.Struct({
      "package-ecosystem": Schema.String,
      "exclude-paths": Schema.optional(Schema.Array(Schema.String)),
    })),
  })))(settings)
  expect(updates.filter(update => update["package-ecosystem"] === "bun")).toEqual([{
    "package-ecosystem": "bun",
    "exclude-paths": ["vendor/hyper-core/**", "vendor/hyper-effect/**", "vendor/hyper-openapi/**"],
  }])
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
