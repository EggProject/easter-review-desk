import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readSettingsFile } from "../../src/config/read.ts"
import { deployRoot } from "../../src/paths.ts"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { nasKeys } from "../../src/config/nas-fields.ts"
import { translate } from "../../src/i18n/index.ts"
import { config } from "../../src/settings.ts"
import { validateNasConfig } from "../../src/config/nas-config.ts"
import { exampleText, nasSettings } from "../support/nas-settings.ts"

const problems = (text: string) => {
  const file = parseEnvFile(text)
  const result = validateNasConfig(file.values)
  return [...file.problems, ...(result._tag === "Invalid" ? result.problems : [])]
}

describe("NAS settings file", () => {
  it.effect("the example holds every key once, each after its own explanation, and is valid", () => Effect.sync(() => {
    const lines = exampleText.split("\n")
    const keys = lines.flatMap((line, index) => {
      const key = /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1]
      return key === undefined ? [] : [{ key, index }]
    })
    expect(keys.map(({ key }) => key).sort()).toEqual([...nasKeys].sort())
    for (const { key, index } of keys) {
      let above = index - 1
      while (above >= 0 && /^[A-Z][A-Z0-9_]*=/.test(lines[above] ?? "")) above--
      expect(lines[above], `${key} has an explanation`).toMatch(/^# \S/)
    }
    expect(problems(exampleText)).toEqual([])
  }))

  it.effect("rejects unknown access modes", () => Effect.sync(() => {
    expect(problems(nasSettings({ ACCESS: "unknown" }))).toEqual([{ key: "ACCESS", message: "tailscale vagy public kell, kapott érték: unknown" }])
  }))

  it.effect("keeps the active settings outside the checkout", () => Effect.gen(function* () {
    const error = yield* Effect.flip(readSettingsFile(deployRoot + "docker/nas.env.example"))
    expect(error.message).toContain("repón kívül")
  }))

  it.effect("validates the ranges, names and steps of the backup schedule", () => Effect.sync(() => {
    for (const cron of ["0 60 3 * * *", "0 0 */0 * * *", "0 0 0 * BAD MON", "0 0 0 * * 5-2"]) {
      expect(problems(nasSettings({ BACKUP_CRON: cron })).map(({ key }) => key)).toEqual(["BACKUP_CRON"])
    }
    expect(problems(nasSettings({ BACKUP_CRON: "0 15,45 */6 * JAN-MAR MON-FRI" }))).toEqual([])
  }))

  it.effect("rejects PostgreSQL images without IS JSON or newer than the backup client", () => Effect.sync(() => {
    for (const image of ["postgres:15.10", "postgres:18.1", "postgres:alpine"]) {
      expect(problems(nasSettings({ DB: "postgres", POSTGRES_IMAGE: image })).map(({ key }) => key)).toEqual(["POSTGRES_IMAGE"])
    }
    expect(problems(nasSettings({ DB: "postgres", POSTGRES_IMAGE: "postgres:16.10" }))).toEqual([])
  }))

  const cases: readonly (readonly [Readonly<Record<string, string | undefined>>, string, string])[] = [
    [{ BACKUP_DIR: "/volume1/docker/review-desk/data/copy" }, "BACKUP_DIR", "a DATA_DIR és a BACKUP_DIR nem fedheti egymást"],
    [{ DATA_DIR: "/volume1/docker" }, "DATA_DIR", "a csatolt mappa nem tartalmazhatja a NAS_DIR titkait"],
    [{ BACKUP_IMAGE: "review-desk" }, "BACKUP_IMAGE", "az APP_IMAGE és a BACKUP_IMAGE neve legyen különböző"],
    [{ EXTRA_KEY: "1" }, "EXTRA_KEY", "ismeretlen kulcs"],
    [{ TAILNET: undefined }, "TAILNET", "hiányzik"],
    [{ TS_DESK_HOSTNAME: undefined }, "TS_DESK_HOSTNAME", "hiányzik"],
    [{ TS_HTML_HOSTNAME: undefined }, "TS_HTML_HOSTNAME", "hiányzik"],
    [{ TAILSCALE_IMAGE: undefined }, "TAILSCALE_IMAGE", "hiányzik"],
    [{ DESK_PORT: "http" }, "DESK_PORT", "1 és 65535 közötti egész szám kell, kapott érték: http"],
    [{ DSM_PORT: "65536" }, "DSM_PORT", "1 és 65535 közötti egész szám kell, kapott érték: 65536"],
    [{ HTML_PORT: "0" }, "HTML_PORT", "1 és 65535 közötti egész szám kell, kapott érték: 0"],
    [{ PLATFORM: "linux/386" }, "PLATFORM", "linux/amd64 vagy linux/arm64 kell, kapott érték: linux/386"],
    [{ NAS_DIR: "docker/review-desk" }, "NAS_DIR", "abszolút NAS-út kell, például /volume1/docker/review-desk, kapott érték: docker/review-desk"],
    [{ DATA_DIR: "/volume1/docker/../data" }, "DATA_DIR", "abszolút NAS-út kell, például /volume1/docker/review-desk, kapott érték: /volume1/docker/../data"],
    [{ APP_USER: "Review Desk" }, "APP_USER", "kisbetűs DSM-felhasználónév kell (betű, szám, pont, kötőjel, aláhúzás), kapott érték: Review Desk"],
    [{ ACCESS: undefined }, "ACCESS", "hiányzik"],
    [{ DSM_CERT_NAME: "Not A Name" }, "DSM_CERT_NAME", "üres vagy a DSM tanúsítványának DNS-neve kell, kapott érték: Not A Name"],
    [{ PUID: "0" }, "PUID", "1 és 2147483647 közötti egész szám kell (a 0 a root), kapott érték: 0"],
    [{ TAILNET: "example.com" }, "TAILNET", "a tailnet DNS-neve kell, például example.ts.net, kapott érték: example.com"],
    [{ TZ: "Mars/Olympus" }, "TZ", "IANA időzóna kell, például Europe/Budapest, kapott érték: Mars/Olympus"],
    [{ BACKUP_CRON: "0 3 * * *" }, "BACKUP_CRON", "hatmezős cron kifejezés kell (másodperc perc óra nap hónap hét napja), kapott érték: 0 3 * * *"],
    [{ BUN_IMAGE: "Oven/Bun latest" }, "BUN_IMAGE", "rögzített verziójú image kell, például név:verzió, kapott érték: Oven/Bun latest"],
    [{ TS_HTML_HOSTNAME: "review-desk" }, "TS_HTML_HOSTNAME", "a két Tailscale-gépnév nem lehet azonos (TS_DESK_HOSTNAME)"],
    [{ HTML_PORT: "3000" }, "HTML_PORT", "a HTML-port nem lehet azonos a Desk-porttal (DESK_PORT)"],
  ]
  it.effect.each(cases)("names %o with key and reason", ([changes, key, message]) => Effect.sync(() => {
    expect(problems(nasSettings(changes))).toEqual([{ key, message }])
  }))

  it.effect("identifies the release image when the operator supplies a different Bun image", () => Effect.sync(() => {
    const found = problems(nasSettings({ BUN_IMAGE: "oven/bun:1.4.5-slim" }))
    expect(found).toHaveLength(1)
    expect(found[0]?.key).toBe("BUN_IMAGE")
    const message = found[0]?.message ?? ""
    expect(message).toContain(config.defaults.BUN_IMAGE)
    expect(translate(message, "en")).toContain("Use the Bun image for this release")
    expect(translate(message, "en")).toContain("nas.env on the NAS")
  }))

  it.effect("accepts a registry mirror only with the release image digest", () => Effect.sync(() => {
    const mirror = (config.defaults.BUN_IMAGE ?? "").replace("oven/bun", "registry.example.invalid/oven/bun")
    expect(problems(nasSettings({ BUN_IMAGE: mirror }))).toEqual([])
    expect(problems(nasSettings({ BUN_IMAGE: mirror.replace(/@sha256:.+/, "@sha256:" + "0".repeat(64)) })))
      .toMatchObject([{ key: "BUN_IMAGE" }])
  }))

  it.effect("reports every problem of one file at once", () => Effect.sync(() => {
    const found = problems(nasSettings({ PLATFORM: "linux/386", DESK_PORT: "x", UNKNOWN: "1", TAILNET: undefined }))
    expect(found.map(({ key }) => key).sort()).toEqual(["DESK_PORT", "PLATFORM", "TAILNET", "UNKNOWN"])
  }))

  it.effect("rejects unquoted values with spaces, duplicates and lines that are no assignments", () => Effect.sync(() => {
    expect(parseEnvFile("A=1\nA=2\nB=two words\nnot a line\n").problems).toEqual([
      { key: "A", message: "kétszer szerepel" },
      { key: "B", message: "a szóközt, # jelet vagy idézőjelet tartalmazó értéket tedd idézőjelek közé" },
      { key: "4. sor", message: "nem KULCS=érték alakú sor" },
    ])
    expect([...parseEnvFile("# note\n\nC=\"0 30 3 * * *\"\nD='x y'\nE=\n").values]).toEqual([["C", "0 30 3 * * *"], ["D", "x y"], ["E", ""]])
  }))
})
