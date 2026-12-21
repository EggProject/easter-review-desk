import { readFileSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { parseEnvFile } from "../../src/config/env-file.ts"

const read = (name: string) => readFileSync(new URL(`../../docker/${name}`, import.meta.url), "utf8")
const decode = Schema.decodeUnknownSync(Schema.Struct({
  services: Schema.Record(Schema.String, Schema.Struct({
    ports: Schema.optional(Schema.Array(Schema.String)),
    env_file: Schema.optional(Schema.Array(Schema.String)),
  })),
}))

describe("the local compose file and its env file", () => {
  it.effect("has no Tailscale service and binds both ports to 127.0.0.1 only", () => Effect.sync(() => {
    const { services } = decode(Bun.YAML.parse(read("compose.yaml")))
    expect(Object.keys(services).sort()).toEqual(["app", "backup"])
    expect(services.app?.ports).toEqual(["127.0.0.1:${DESK_PORT}:${DESK_PORT}", "127.0.0.1:${HTML_PORT}:${HTML_PORT}"])
    expect(services.backup?.ports).toBeUndefined()
  }))

  it.effect("gives every variable of the compose file a value without any Tailscale key", () => Effect.sync(() => {
    const local = parseEnvFile(read("local.env"))
    expect(local.problems).toEqual([])
    const used = new Set([...read("compose.yaml").matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((match) => match[1] ?? ""))
    expect([...local.values.keys()].sort()).toEqual([...used].sort())
    expect([...local.values.keys()].filter((key) => key.startsWith("TS_") || key === "TAILNET")).toEqual([])
  }))

  it.effect("makes every required value fail with its own name when it is missing", () => Effect.sync(() => {
    const required = [...read("compose.yaml").matchAll(/\$\{([A-Z][A-Z0-9_]*):\?([^}]*)\}/g)]
    const keys = new Set(required.map((match) => match[1]))
    expect([...keys].sort()).toEqual([...parseEnvFile(read("local.env")).values.keys()].sort())
    for (const [, key, message] of required) expect(message).toBe(`${key ?? ""} is required`)
  }))

  it.effect("keeps the local restic password out of every NAS file", () => Effect.sync(() => {
    const password = parseEnvFile(read("local.restic.env")).values.get("RESTIC_PASSWORD") ?? ""
    expect(password).not.toBe("")
    for (const name of ["compose.nas.yaml", "nas.env.example", "tailscale/serve-desk.json", "tailscale/serve-html.json"]) {
      expect(read(name)).not.toContain(password)
      expect(read(name)).not.toContain("local.restic.env")
    }
  }))
})
