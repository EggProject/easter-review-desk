import { login } from "@easter-review-desk/browser-harness/browser/login"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { Effect, Schema } from "effect"
import { seedReader, decide, item, readItem, sendItem } from "./desk.ts"
import { makeStack } from "./stack.ts"

const decodeConfig = Schema.decodeUnknownSync(Schema.Struct({
  services: Schema.Record(Schema.String, Schema.Struct({
    ports: Schema.optional(Schema.Array(Schema.Struct({ host_ip: Schema.String, target: Schema.Number }))),
  })),
}))

describe("the local Compose run", () => {
  it.effect("names the missing variable when a required value is absent", () => Effect.promise(async () => {
    const stack = await makeStack("missing")
    writeFileSync(stack.env, readFileSync(stack.env, "utf8").replace(/^DATA_DIR=.*\n/m, ""))
    const result = stack.attempt("config")
    expect(result.status).not.toBe(0)
    expect(result.output).toContain("required variable DATA_DIR is missing a value: DATA_DIR is required")
  }))

  it.effect("has no Tailscale service and publishes both ports on 127.0.0.1 only", () => Effect.promise(async () => {
    const stack = await makeStack("model")
    const { services } = decodeConfig(JSON.parse(stack.compose("config", "--format", "json")))
    expect(Object.keys(services).sort()).toEqual(["app", "backup"])
    expect(services.app?.ports?.map(({ host_ip }) => host_ip)).toEqual(["127.0.0.1", "127.0.0.1"])
    expect(services.backup?.ports).toBeUndefined()
  }))

  it.effect("keeps the data in the bound folder as PUID:PGID and keeps item, mark and decision over down and up", () => Effect.promise(async () => {
    const stack = await makeStack("persist")
    onTestFinished(() => { stack.down() })
    const { data, reader } = seedReader(stack)
    let release: (() => void) | undefined
    try {
      stack.compose("up", "-d", "--build", "--wait")
      const home = await fetch(`${stack.desk}/`)
      expect(home.status).toBe(200)
      release = await login(data, stack.desk, reader)
      const { reviewId } = await sendItem(stack.desk)
      await decide(stack.desk, reviewId)
      const before = await readItem(stack.desk, reviewId)
      expect(before).toEqual({ id: reviewId, title: item.title, markers: [{ note: "Ez a szó változott.", quote: "Old" }],
        decision: { outcome: "accepted", note: "Mehet így." } })
      const owner = `${stack.values.get("PUID") ?? ""}:${stack.values.get("PGID") ?? ""}`
      expect(stack.compose("exec", "-T", "app", "stat", "-c", "%u:%g %n", "/data/store.sqlite", "/data/media").trim().split("\n"))
        .toEqual([`${owner} /data/store.sqlite`, `${owner} /data/media`])
      expect(existsSync(`${stack.values.get("DATA_DIR") ?? ""}/store.sqlite`)).toBe(true)
      const container = stack.compose("ps", "-q", "app").trim()
      expect(execFileSync("docker", ["diff", container], { encoding: "utf8" })).not.toMatch(/store\.sqlite/)
      stack.compose("down")
      stack.compose("up", "-d", "--wait")
      expect(await readItem(stack.desk, reviewId)).toEqual(before)
    } finally {
      release?.()
    }
  }))
})
