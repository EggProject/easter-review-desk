import { config, deploymentLayer, keyHelp } from "../../src/operations.ts"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { errorText, exitCode, secretArguments } from "@easter-review-desk/deployment-settings/cli"
import {
  defaultFor, fieldProblem, isNasKey, isSecretKey, type NasKey,
  nasKeys, parseSettings, readSettingsFile, secretRefusal, WorkRoot,
} from "@easter-review-desk/deployment-settings/deployment-settings"
import { exampleValues } from "../support/nas-settings.ts"

const example = new Map<NasKey, string>()
for (const [key, value] of exampleValues) if (isNasKey(key)) example.set(key, value)

const file = (text: string) => {
  const path = join(mkdtempSync(join(tmpdir(), "nas-file-")), "nas.env")
  writeFileSync(path, text)
  return path
}

describe("the optional settings file", () => {
  it.effect("may hold any subset of the keys", () => Effect.gen(function* () {
    const values = yield* readSettingsFile(file("NAS_HOST=nas.example.com\nTZ=UTC\n")).pipe(Effect.provide(deploymentLayer))
    expect([...values]).toEqual([["NAS_HOST", "nas.example.com"], ["TZ", "UTC"]])
    expect((yield* parseSettings("", "üres").pipe(Effect.provide(deploymentLayer))).size).toBe(0)
  }))

  it.effect("protects the operator file and symlinks from installer cleanup", () => Effect.gen(function* () {
    const root = mkdtempSync(join(tmpdir(), "nas-config-"))
    try {
      const work = join(root, config.output.workFolder)
      const inside = join(work, "settings")
      const sibling = join(work + "-settings")
      const alias = join(root, "alias")
      const link = join(work, "link")
      mkdirSync(work)
      writeFileSync(inside, "DSM_PORT=5001")
      writeFileSync(sibling, "DSM_PORT=5002")
      symlinkSync(inside, alias)
      symlinkSync(sibling, link)
      const read = (path: string) => readSettingsFile(path).pipe(Effect.provide(deploymentLayer), Effect.provideService(WorkRoot, root))
      for (const path of [inside, alias, link]) {
        const error = yield* Effect.flip(read(path))
        expect(error.message).toContain("ideiglenes munkamappáján kívüli")
      }
      expect(readFileSync(inside, "utf8")).toBe("DSM_PORT=5001")
      expect((yield* read(sibling)).get("DSM_PORT")).toBe("5002")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }))

  it.effect.each(config.secretKeys)("refuses the secret key %s with its name and a non-zero exit code", (key) => Effect.gen(function* () {
    const error = yield* Effect.flip(readSettingsFile(file(`NAS_HOST=nas.example.com\n${key}=value\n`)).pipe(Effect.provide(deploymentLayer)))
    expect(error.problems).toEqual([{ key, message: secretRefusal }])
    expect(errorText(error)).toContain(`${key}: titkot nem lehet megadni`)
    expect(exitCode(error)).toBe(65)
  }))

  it.effect("names an unknown key and an invalid value", () => Effect.gen(function* () {
    const error = yield* Effect.flip(readSettingsFile(file("PACKAGE_DIR=/tmp/x\nDSM_PORT=http\n")).pipe(Effect.provide(deploymentLayer)))
    expect(error.problems).toEqual([
      { key: "PACKAGE_DIR", message: "ismeretlen kulcs" },
      { key: "DSM_PORT", message: "1 és 65535 közötti egész szám kell, kapott érték: http" },
    ])
  }))
})

describe("secrets on the command line", () => {
  it.effect.each([["--ts-authkey", "tskey-1"], ["--TS_AUTHKEY=tskey-1"], ["RESTIC_PASSWORD=x"], ["--better-auth-secret", "x"], ["--postgres-password=x"]])(
    "refuses %s with the key's name", (args) => Effect.sync(() => {
      const refused = secretArguments(config, ["deploy:synology", ...args])
      expect(refused?.problems.map(({ key }) => key)).toHaveLength(1)
      expect(refused === undefined ? 0 : exitCode(refused)).toBe(65)
      expect(isSecretKey(config, refused?.problems[0]?.key ?? "")).toBe(true)
    }))

  it.effect("accepts the command's own flags", () => Effect.sync(() => {
    expect(secretArguments(config, ["deploy:synology", "--config", "/tmp/nas.env", "--check", "--insecure-tls"])).toBeUndefined()
  }))
})

describe("defaults and explanations", () => {
  it.effect("every default belongs to a key, and every offered default passes the key's check", () => Effect.sync(() => {
    for (const key of Object.keys(config.defaults)) expect(isNasKey(key), key).toBe(true)
    for (const key of nasKeys) {
      const offered = defaultFor(config, key, example)
      if (offered !== undefined) expect(fieldProblem(config, key, offered), key).toBeUndefined()
    }
  }))

  it.effect("the defaults without placeholders are the values of the example file", () => Effect.sync(() => {
    for (const [key, value] of Object.entries(config.defaults)) {
      if (!value.includes("${")) expect(value, key).toBe(exampleValues.get(key))
    }
  }))

  it.effect("fills placeholders from the values known so far and offers no invalid default", () => Effect.sync(() => {
    expect(defaultFor(config, "DATA_DIR", new Map([["NAS_DIR", "/volume2/apps/desk"]]))).toBe("/volume2/apps/desk/data")
    expect(defaultFor(config, "TS_HTML_HOSTNAME", new Map([["PROJECT_NAME", "desk"]]))).toBe("desk-html")
    expect(defaultFor(config, "DATA_DIR", new Map())).toBeUndefined()
    for (const host of ["::1", "192.168.1.1", "nas.example.com"]) {
      expect(defaultFor(config, "DSM_CERT_NAME", new Map([["NAS_HOST", host]]))).toBeUndefined()
    }
    expect(defaultFor(config, "TAILNET", example)).toBeUndefined()
  }))

  it.effect("every key has a Hungarian explanation in the example file", () => Effect.sync(() => {
    for (const key of nasKeys) expect(keyHelp(key).length, key).toBeGreaterThan(0)
    expect(keyHelp("HTML_PORT")).toEqual(keyHelp("DESK_PORT"))
  }))
})
