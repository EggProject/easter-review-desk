import { readFileSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { parseEnvFile } from "@easter-review-desk/deployment-settings/deployment-settings"

const read = (name: string) => readFileSync(new URL(`../../docker/${name}`, import.meta.url), "utf8")
const decode = Schema.decodeUnknownSync(Schema.Struct({
  services: Schema.Record(Schema.String, Schema.Struct({
    healthcheck: Schema.optional(Schema.Struct({ test: Schema.Array(Schema.String) })),
    ports: Schema.optional(Schema.Array(Schema.String)),
    env_file: Schema.optional(Schema.Array(Schema.String)),
  })),
}))

// compose.postgres.yaml extends compose.yaml; together they use every key of local.env.
const composed = read("compose.yaml") + read("compose.postgres.yaml")
// Compose reads the secret with an environment source by the variable's name, without ${...}.
const secretVariable = Schema.decodeUnknownSync(Schema.Struct({
  secrets: Schema.Record(Schema.String, Schema.Struct({ environment: Schema.String })),
}))(Bun.YAML.parse(read("compose.postgres.yaml"))).secrets.postgres_password?.environment ?? ""

describe("the local compose file and its env file", () => {
  it.effect("has no Tailscale service and binds both ports to 127.0.0.1 only", () => Effect.sync(() => {
    const { services } = decode(Bun.YAML.parse(read("compose.yaml")))
    expect(Object.keys(services).sort()).toEqual(["app", "backup"])
    const database = decode(Bun.YAML.parse(read("compose.postgres.yaml"))).services.postgres
    expect(database?.ports).toBeUndefined()
    // The temporary initialization server accepts socket connections only.
    expect(database?.healthcheck?.test).toEqual(["CMD", "pg_isready", "--host=127.0.0.1", "--username=review_desk", "--dbname=review_desk"])
    expect(services.app?.ports).toEqual(["127.0.0.1:${DESK_PORT}:${DESK_PORT}", "127.0.0.1:${HTML_PORT}:${HTML_PORT}"])
    expect(services.backup?.ports).toBeUndefined()
  }))

  it.effect("gives every variable of the compose file a value without any Tailscale key", () => Effect.sync(() => {
    const local = parseEnvFile(read("local.env"))
    expect(local.problems).toEqual([])
    const used = new Set([...composed.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((match) => match[1] ?? ""))
    expect([...local.values.keys()].sort()).toEqual([...used, secretVariable].sort())
    expect([...local.values.keys()].filter((key) => key.startsWith("TS_") || key === "TAILNET")).toEqual([])
  }))

  it.effect("makes every required value fail with its own name when it is missing", () => Effect.sync(() => {
    const required = [...composed.matchAll(/\$\{([A-Z][A-Z0-9_]*):\?([^}]*)\}/g)]
    const keys = new Set(required.map((match) => match[1]))
    expect([...keys, secretVariable].sort()).toEqual([...parseEnvFile(read("local.env")).values.keys()].sort())
    for (const [, key, message] of required) expect(message).toBe(`${key ?? ""} is required`)
  }))

  it.effect("keeps the local restic and PostgreSQL passwords out of every NAS file", () => Effect.sync(() => {
    const restic = parseEnvFile(read("local.restic.env")).values.get("RESTIC_PASSWORD") ?? ""
    const postgres = parseEnvFile(read("local.env")).values.get(secretVariable) ?? ""
    for (const password of [restic, postgres]) expect(password).not.toBe("")
    expect(postgres).not.toBe(restic)
    for (const name of ["compose.nas.postgres.yaml", "nas.env.example", "tailscale/serve-desk.json", "tailscale/serve-html.json"]) {
      for (const password of [restic, postgres]) expect(read(name)).not.toContain(password)
      expect(read(name)).not.toContain("local.restic.env")
    }
  }))
})
