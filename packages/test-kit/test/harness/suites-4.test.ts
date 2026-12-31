import * as arrival from "../../browser/arrival-notification/config.ts"
import * as assembled from "../../browser/assembled-mcp/config.ts"
import * as live from "../../browser/live-state/config.ts"
import * as restart from "@easter-review-desk/test-fixtures/browser/server-restart/config"
import * as announcement from "../../browser/session-announcement/config.ts"
import * as reconnect from "../../browser/sse-reconnect/config.ts"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { config, fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("requires complete and immutable evidence settings for each suite", () => Effect.sync(() => {
  for (const { suite, decodeConfig: decode } of [arrival, assembled, live, restart, announcement, reconnect]) {
    expect(Object.isFrozen(suite)).toBe(true)
    expect(() => decode({ ...suite, typo: true })).toThrow()
    for (const key of Object.keys(suite)) {
      expect(() => decode(Object.fromEntries(Object.entries(suite).filter(([name]) => name !== key)))).toThrow()
      for (const bad of [null, "../escape/", "/outside.png", "a/%2e%2e/b.png", "bad?query"]) {
        expect(() => decode({ ...suite, [key]: bad })).toThrow()
      }
    }
  }
  expect(Object.isFrozen(live.suite.viewport)).toBe(true)
  for (const changes of [{ width: 0 }, { height: 0.1 }, { extra: true }, { width: 2 ** 31 }]) {
    expect(() => live.decodeConfig({ ...live.suite, viewport: { ...live.suite.viewport, ...changes } })).toThrow()
  }
  for (const assignmentBase of ["/", "/api/", "/assets/", "/probe/", "/a//", "/a", "/a/*/"]) {
    expect(() => announcement.decodeConfig({ ...announcement.suite, assignmentBase })).toThrow()
  }
  for (const remoteHost of ["localhost", "a.localhost", "127.0.0.1", "x.0x7f", "a-.example", "a,b.net", "x:80"]) {
    expect(() => arrival.decodeConfig({ ...arrival.suite, remoteHost })).toThrow()
  }
  expect(() => arrival.decodeConfig({ ...arrival.suite, counterOnly: arrival.suite.unchangedView })).toThrow()
}))

it.effect("maps alternate remote names to the fixture and uses its allocated port", () => Effect.sync(() => {
  const alternate = arrival.decodeConfig({ ...arrival.suite, remoteHost: "another.example" })
  const { host, scheme } = config.fixtures
  expect(arrival.resolverRule(alternate)).toBe(`--host-resolver-rules=MAP another.example ${host}`)
  expect(arrival.deskOrigins(alternate, 45123)).toEqual({
    desk: `${fixtureAddress}:45123`, remoteDesk: `${scheme}://another.example:45123`,
  })
}))

it.effect("validates the probe route and rasterizer output bounds", () => Effect.sync(() => {
  for (const probeBase of ["/", "/api/", "/api/desk/", "/a//", "/a", "/a/*/", "/a/../"]) {
    expect(() => arrival.decodeConfig({ ...arrival.suite, probeBase })).toThrow()
  }
  for (const prototypeMaxBufferBytes of [0, -1, 0.5, 2 ** 31]) {
    expect(() => restart.decodeConfig({ ...restart.suite, prototypeMaxBufferBytes })).toThrow()
  }
  for (const prototypeMaxBufferBytes of [1, 2 ** 31 - 1]) {
    expect(restart.decodeConfig({ ...restart.suite, prototypeMaxBufferBytes }).prototypeMaxBufferBytes)
      .toBe(prototypeMaxBufferBytes)
  }
}))

it.effect("serves the desk and assets only under the configured probe route", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  yield* Effect.promise(async () => {
    await mkdir(join(folder, "assets"))
    await writeFile(join(folder, "index.html"), "desk")
    await writeFile(join(folder, "assets", "app.js"), "script")
    vi.resetModules()
    vi.doMock("../../config/arrival-notification.json", () => ({
      default: { ...arrival.suite, probeBase: "/alternate/desk/" },
    }))
    try {
      const { startDeskOrigin } = await import("../../browser/arrival-notification/desk-origin.ts")
      const server = await startDeskOrigin(folder, fixtureAddress)
      try {
        const { desk } = arrival.deskOrigins(arrival.suite, server.port)
        expect(await (await fetch(`${desk}/alternate/desk/index.html?desk=arrival-notification`)).text()).toBe("desk")
        expect(await (await fetch(`${desk}/alternate/desk/assets/app.js`)).text()).toBe("script")
        expect((await fetch(`${desk}/other/assets/app.js`)).status).toBe(404)
      } finally {
        await server.close()
      }
    } finally {
      vi.doUnmock("../../config/arrival-notification.json")
      vi.resetModules()
    }
  })
}))

it.effect("bounds the assignment viewport height", () => Effect.sync(() => {
  const read = (viewportHeight: number) => announcement.decodeConfig({ ...announcement.suite, viewportHeight })
  expect(announcement.suite.viewportHeight).toBe(1100)
  expect(read(1).viewportHeight).toBe(1)
  for (const value of [0, 0.1, 2 ** 31]) expect(() => read(value)).toThrow()
}))
