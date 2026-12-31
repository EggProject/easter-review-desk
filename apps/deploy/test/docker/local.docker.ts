import { login } from "../../../../scripts/browser/accounts.mts"
import { deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { Effect, Schema } from "effect"
import { compose, seedReader } from "./postgres.ts"
import { decide, item, readItem, sendItem } from "./desk.ts"
import { makeStack, type Stack } from "./stack.ts"

const query = ["exec", "-T", "postgres", "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "review_desk", "-d", "review_desk"]

// PGlite serializes its transactions. Here the identity pool and the writer share a real PostgreSQL server.
async function checkConcurrentSession(stack: Stack, signal: AbortSignal) {
  const expiry = () => stack.compose(...query, "-c", 'SELECT extract(epoch FROM "expiresAt") FROM desk_auth_session').trim()
  stack.compose(...query, "-c", `UPDATE desk_auth_session SET "expiresAt" = "expiresAt" - interval '2 days'`)
  const before = Number(expiry())
  const writer = spawn("docker", [...compose(stack), ...query], { env: stack.environment, stdio: ["pipe", "pipe", "inherit"] })
  const finished = once(writer, "close")
  const replies = createInterface({ input: writer.stdout })
  try {
    writer.stdin.write("BEGIN; LOCK TABLE submission IN ACCESS EXCLUSIVE MODE; SELECT 'locked';\n")
    const first = await replies[Symbol.asyncIterator]().next()
    expect(first.value).toBe("locked")
    const ticket = await deskFetch(stack.desk + "/api/html-ticket", {
      method: "POST", headers: { origin: stack.desk }, signal,
    })
    expect(ticket.status).toBe(200)
    expect(await ticket.text()).not.toBe("")
    expect(Number(expiry())).toBeGreaterThan(before)
  } finally {
    writer.stdin.end("ROLLBACK;\n")
    replies.close()
    expect(await finished).toEqual([0, null])
  }
}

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
    expect(Object.keys(services).sort()).toEqual(["app", "backup", "postgres"])
    expect(services.app?.ports?.map(({ host_ip }) => host_ip)).toEqual(["127.0.0.1", "127.0.0.1"])
    expect(services.backup?.ports).toBeUndefined()
    expect(services.postgres?.ports).toBeUndefined()
  }))

  it.effect("keeps bound files as PUID:PGID, refreshes a session during a write and keeps records over down and up", () => Effect.promise(async (signal) => {
    const stack = await makeStack("persist")
    onTestFinished(() => { stack.down() })
    let release: (() => void) | undefined
    try {
      stack.compose("up", "-d", "--build", "--wait")
      const home = await fetch(`${stack.desk}/`)
      expect(home.status).toBe(200)
      release = await login(stack.dataFolder, stack.desk, seedReader(stack))
      await checkConcurrentSession(stack, signal)
      const { reviewId } = await sendItem(stack.desk)
      await decide(stack.desk, reviewId)
      const before = await readItem(stack.desk, reviewId)
      expect(before).toEqual({ id: reviewId, title: item.title, markers: [{ note: "Ez a szó változott.", quote: "Old" }],
        decision: { outcome: "accepted", note: "Mehet így." } })
      const owner = `${stack.values.get("PUID") ?? ""}:${stack.values.get("PGID") ?? ""}`
      expect(stack.compose("exec", "-T", "app", "stat", "-c", "%u:%g %n", "/data/auth.env", "/data/media").trim().split("\n"))
        .toEqual([`${owner} /data/auth.env`, `${owner} /data/media`])
      expect(existsSync(`${stack.values.get("DATA_DIR") ?? ""}/auth.env`)).toBe(true)
      const container = stack.compose("ps", "-q", "app").trim()
      expect(execFileSync("docker", ["diff", container], { encoding: "utf8" })).not.toMatch(/auth\.env|\/data\/media/)
      stack.compose("down")
      stack.compose("up", "-d", "--wait")
      expect(await readItem(stack.desk, reviewId)).toEqual(before)
    } finally {
      release?.()
    }
  }))
})
