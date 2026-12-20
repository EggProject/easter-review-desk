import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import settings from "../config.json" with { type: "json" }
import { config, decodeConfig } from "../src/config.ts"

it.effect("requires every setting and rejects unknown or malformed configuration", () => Effect.sync(() => {
  expect(Object.isFrozen(config)).toBe(true)
  expect(config).toEqual(settings)
  expect(config.protocolVersion).toBe("2026-07-28")
  expect(decodeConfig({ ...config, idleTimeoutSeconds: 255, disableLogger: false }).disableLogger).toBe(false)
  for (const key of Object.keys(settings)) {
    const partial = Object.fromEntries(Object.entries(settings).filter(([name]) => name !== key))
    expect(() => decodeConfig(partial), key).toThrow()
    expect(() => decodeConfig({ ...settings, [key]: null }), key).toThrow()
  }
  for (const value of [null, [], "{", { ...settings, unknown: false }]) expect(() => decodeConfig(value)).toThrow()
}))

it.effect("rejects unsafe downloads, incompatible transports and invalid test settings", () => Effect.sync(() => {
  for (const [key, values] of Object.entries({
    protocolVersion: ["2025-11-25", "2027-01-01", ""],
    legacy: ["serve", "accept"], redirect: ["follow", "manual"],
    pictureMode: ["644", "0600", 384, "777"], picturePrefix: ["", "../", "a/b", "a\\b", ".", "a\0", "a".repeat(250)],
    pictureExtension: ["png", ".js", ".png/..", "..", ".png\n"],
    skillUri: ["https://example.com", "skill://a/../x", "skill://a/a b", "skill://a/x?y"],
    projectAddress: ["http://example.com:0", "http://127.0.0.1", "http://127.0.0.1:42", "http://127.0.0.1:0/path"],
    minify: [0, "false"], idleTimeoutSeconds: [-1, 1.5, 256], disableLogger: [1],
  })) {
    for (const value of values) expect(() => decodeConfig({ ...settings, [key]: value }), key).toThrow()
  }
}))
