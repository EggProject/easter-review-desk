import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { config, decodeConfig } from "@/config/settings.ts"

it.effect("requires every setting and rejects unknown keys", () => Effect.sync(() => {
  for (const key of Object.keys(config)) {
    const partial = Object.fromEntries(Object.entries(config).filter(([name]) => name !== key))
    expect(() => decodeConfig(partial), key).toThrow()
  }
  expect(() => decodeConfig({ ...config, extra: true })).toThrow()
  expect(Object.isFrozen(config)).toBe(true)
  for (const value of Object.values(config)) {
    if (Array.isArray(value)) expect(Object.isFrozen(value)).toBe(true)
  }
}))

it.each([
  { browser: "firefox" }, { hostPermissions: [] }, { hostPermissions: ["https://*/*"] },
  { permissions: ["storage", "scripting"] }, { permissions: [...config.permissions, "tabs"] },
  { permissions: [...config.permissions, config.permissions[0]] },
  { storageArea: "sync" }, { addressKey: "" }, { liveScript: "../other.js" },
  { matches: ["<all_urls>"] }, { matches: ["*://*/*", "https://*/*"] },
  { matches: ["http://*/*"], protocols: ["https:"] }, { protocols: ["file:"] },
  { excludedHosts: ["other.example"] }, { restrictedPath: "/webstore/detail" },
  { excludedHosts: [...config.excludedHosts, config.restrictedHost] },
  { excludedHosts: [] }, { excludedHosts: ["https://example.com"] },
  { restrictedHost: "bad..host" }, { restrictedHost: config.excludedHosts[0] },
  { restrictedPath: "/../store" }, { restrictedPath: "store" }, { runAt: "ready" },
  { allFrames: 0 }, { openPanelOnActionClick: "false" }, { holdInputWhileDraft: null },
  { reconnectMs: -1 }, { reconnectMs: 1.5 }, { reconnectMs: 0x80000000 }, { reconnectMs: "0" },
])("rejects unsupported settings %j", (change) => {
  expect(() => decodeConfig({ ...config, ...change })).toThrow()
})

it.each([0, 0x7fffffff])("accepts a delay of %i ms", (reconnectMs) => {
  expect(decodeConfig({ ...config, reconnectMs }).reconnectMs).toBe(reconnectMs)
})
