import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { golden, pair } from "../src/test-fixtures.ts"
import { decodeBrowserAccess, decodeBrowserUser } from "../src/server/auth/browser-user.ts"
import { submissionServerOptions } from "../src/server/mcp/tools/submissions/serve.ts"

it.effect("uses the same card and selected option in the upload and expected decision", () => Effect.sync(() => {
  expect(pair.title).toBe(golden.title)
  expect(pair.options.find(option => option.id === golden.decision.optionId)?.label).toBe(golden.option)
  expect(pair.sides.find(side => side.id === golden.marker.sideId)?.shots.map(shot => shot.width)).toContain(golden.marker.width)
}))

it.effect("keeps a restart separate from the initial submission seed", () => Effect.sync(() => {
  expect(submissionServerOptions(["data", "seed"])).toEqual({ folder: "data", seed: true })
  expect(submissionServerOptions(["data", "restart"])).toEqual({ folder: "data", seed: false })
  for (const args of [[], ["", "restart"], ["data"], ["data", "reset"]]) {
    expect(() => submissionServerOptions(args)).toThrow("Expected a store folder and startup mode")
  }
}))

it.effect("requires a real URL and the server protocol version at the browser boundary", () => Effect.sync(() => {
  const user = { dataFolder: "desk", email: "reader@example.invalid", password: "example" }
  expect(decodeBrowserUser(JSON.stringify({ ...user, origin: "http://localhost" })).origin.hostname).toBe("localhost")
  expect(() => decodeBrowserUser(JSON.stringify({ ...user, origin: "relative" }))).toThrow()
  const access = { token: "sample", protocolVersion: "2026-07-28" }
  expect(decodeBrowserAccess(JSON.stringify(access))).toEqual(access)
  expect(() => decodeBrowserAccess(JSON.stringify({ token: access.token }))).toThrow()
  expect(() => decodeBrowserAccess(JSON.stringify({ ...access, token: "" }))).toThrow()
}))

it.effect("keeps all PostgreSQL connection fields when seeding a Docker user", () => Effect.sync(() => {
  const user = { dataFolder: "desk", email: "reader@example.invalid", password: "example", origin: "http://localhost" }
  const postgres = { host: "postgres", user: "reader", database: "desk", passwordFile: "postgres.secret" }
  expect(decodeBrowserUser(JSON.stringify(user))).not.toHaveProperty("postgres")
  expect(decodeBrowserUser(JSON.stringify({ ...user, postgres }))).toMatchObject({ postgres })
  for (const field of Object.keys(postgres)) {
    expect(() => decodeBrowserUser(JSON.stringify({ ...user, postgres: { ...postgres, [field]: "" } }))).toThrow()
    expect(() => decodeBrowserUser(JSON.stringify({ ...user, postgres: { ...postgres, [field]: undefined } }))).toThrow()
  }
}))
