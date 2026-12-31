import { readFileSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { config } from "../../src/operations.ts"
import { parseEnvFile } from "@easter-review-desk/deployment-settings/deployment-settings"

const read = (name: string) => readFileSync(new URL(`../../docker/${name}`, import.meta.url), "utf8")
const major = (text: string, pattern: RegExp, label: string) => {
  const found = pattern.exec(text)?.[1]
  if (found === undefined) throw new Error(`No major version in ${label}`)
  return Number(found)
}

// pg_dump refuses a server newer than itself, so the backup's client may not be older than the pinned server.
describe("the PostgreSQL versions of the pinned images", () => {
  const client = major(read("backup/Dockerfile"), /\bpostgresql(\d+)-client\b/, "backup/Dockerfile")

  it.effect("validates NAS overrides against the installed backup client", () => Effect.sync(() => {
    expect(config.nas.pgDumpMajor).toBe(client)
  }))

  for (const name of ["local.env", "nas.env.example"]) {
    it.effect(`gives the backup a pg_dump at least as new as the server pinned in ${name}`, () => Effect.sync(() => {
      const image = parseEnvFile(read(name)).values.get("POSTGRES_IMAGE") ?? ""
      expect(image).toMatch(/^postgres:\d+\.\d+-[a-z]+@sha256:[a-f0-9]{64}$/)
      expect(client).toBeGreaterThanOrEqual(major(image, /^postgres:(\d+)\./, name))
    }))
  }

  it.effect("pins the same server image locally and in the NAS example", () => Effect.sync(() => {
    const image = (name: string) => parseEnvFile(read(name)).values.get("POSTGRES_IMAGE")
    expect(image("local.env")).toBe(image("nas.env.example"))
  }))
})
