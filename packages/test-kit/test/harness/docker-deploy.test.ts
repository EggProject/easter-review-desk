import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeConfig, decodeTarget, deploy } from "../../browser/docker-deploy/config.ts"
import { appOptions } from "../../browser/docker-deploy/engine.ts"
import { forward } from "../../browser/docker-deploy/proxy.ts"
import { config } from "@easter-review-desk/browser-harness/config"

const target = {
  image: "sha256:" + "a".repeat(64), network: "private", data: "/fixture", user: "1:1", timezone: "UTC",
  command: ["--data-dir", "/data", "--port", "${DESK_PORT:?required}", "--html-port", "${HTML_PORT:?required}",
    "--desk-origin", "http://127.0.0.1:${DESK_PORT}", "--html-origin", "http://127.0.0.1:${HTML_PORT}"],
  healthcheck: { test: ["CMD", "bun", "-e", "probe(${DESK_PORT})"], interval: "2s", timeout: "1s", start_period: "3s", retries: 2 },
}

it.effect("requires every docker-deploy setting and rejects unknown or unsafe ones", () => Effect.sync(() => {
  expect(Object.isFrozen(deploy)).toBe(true)
  expect(() => decodeConfig({ ...deploy, typo: true })).toThrow()
  for (const key of Object.keys(deploy)) {
    expect(() => decodeConfig(Object.fromEntries(Object.entries(deploy).filter(([name]) => name !== key)))).toThrow()
  }
  for (const change of [
    { composeFile: "../compose.yaml" }, { composeFile: "/abs/compose.yaml" }, { service: "App" },
    { socket: "docker.sock" }, { evidenceDirectory: "evidence" }, { targetVariable: "lower" },
    { healthy: "healthy" }, { scaleFlag: "--scale" },
  ]) expect(() => decodeConfig({ ...deploy, ...change })).toThrow()
}))

it.effect("decodes the launcher's target and rejects a malformed one", () => Effect.sync(() => {
  expect(decodeTarget(JSON.stringify(target))).toEqual(target)
  for (const change of [
    { image: "latest" }, { network: "" }, { user: "" }, { data: "relative" }, { extra: 1 },
    { deskPort: 1 }, { htmlPort: 2 }, { healthcheck: { ...target.healthcheck, interval: "bad" } },
  ]) expect(() => decodeTarget(JSON.stringify({ ...target, ...change }))).toThrow()
  expect(() => decodeTarget("not json")).toThrow()
}))

it.effect("uses both live proxy reservations in the app listeners, public origins and health check", () => Effect.promise(async () => {
  const desk = await forward(config.fixtures.host)
  try {
    const html = await forward(config.fixtures.host)
    try {
      expect(html.port).not.toBe(desk.port)
      const options = appOptions(decodeTarget(JSON.stringify(target)), "app", desk.port, html.port)
      expect(options.Cmd).toEqual(["--data-dir", "/data/app", "--port", String(desk.port), "--html-port", String(html.port),
        "--desk-origin", desk.origin, "--html-origin", html.origin])
      expect(options.Healthcheck.Test.at(-1)).toBe(`probe(${String(desk.port)})`)
    } finally {
      await html.close()
    }
  } finally {
    await desk.close()
  }
}))
