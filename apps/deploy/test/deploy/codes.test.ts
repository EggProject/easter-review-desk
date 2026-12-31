import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { errorText } from "@easter-review-desk/deployment-settings/deployment-settings"
import { config } from "../../src/operations.ts"
import { exampleValues } from "../support/nas-settings.ts"
import { archived, installed, password, scenario, sequence, signIn } from "../support/deploy-run.ts"

const project = { id: "c0ffee-project", name: exampleValues.get("PROJECT_NAME") ?? "" }
const kept = installed()
const firstInstall = [...signIn, "", ""]

const failure = <A, E>(exit: Exit.Exit<A, E>) => {
  if (Exit.isSuccess(exit)) throw new Error("expected a failure")
  const reason = exit.cause.reasons.find((entry) => entry._tag === "Fail")
  return reason?._tag === "Fail" ? errorText(reason.error) : "no typed failure"
}

describe("DSM codes", () => {
  it.effect.each([403, 406])("asks for the two-step code after %i and signs in with it", (code) => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ check: true, script: { login: [code, "ok"], project }, answers: ["admin", password, "", "123456"] })
    yield* run
    expect(io.questions.at(-1)).toBe(`A DSM kétlépcsős kódot kér (DSM-hibakód: ${String(code)}). Add meg a 6 jegyű kódot: `)
    const logins = dsm.calls.filter(({ method }) => method === "login")
    expect(logins.map(({ params }) => params.otp_code)).toEqual([undefined, "123456"])
    expect(sequence(dsm)[2]).toBe("SYNO.FileStation.List getinfo")
    expect(io.transcript).toContain(`A DSM kétlépcsős kódot kér (DSM-hibakód: ${String(code)}). Add meg a 6 jegyű kódot: 123456`)
    expect(io.english).toContain(`DSM requires two-factor authentication (code ${String(code)}). Enter the six-digit code: 123456`)
  }))

  it.effect("asks for the two-step code with the visible prompt and for the password with the hidden one", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ check: true, answers: ["admin", password, "123456"] })
    yield* run
    expect(dsm.calls.find(({ method }) => method === "login")?.params.otp_code).toBe("123456")
    expect(io.transcript).toContain("Kétlépcsős kód (6 jegy; ha a fiókon nincs kétlépcsős azonosítás, hagyd üresen): 123456")
    expect(io.english).toContain("Six-digit two-factor code (leave blank if disabled): 123456")
    expect(io.transcript).toContain("DSM-jelszó: ******")
    expect(io.transcript.join("\n")).not.toContain(password)
  }))

  const refusals: readonly (readonly [number, string])[] = [
    [400, "bejelentkezés: hibás felhasználónév vagy jelszó (DSM-hibakód: 400)"],
    [404, "bejelentkezés: hibás vagy lejárt kétlépcsős kód; futtasd újra egy friss kóddal (DSM-hibakód: 404)"],
    [407, "bejelentkezés: a DSM a sok hibás próbálkozás miatt letiltotta ezt a címet (DSM-hibakód: 407)"],
  ]
  it.effect.each(refusals)("stops after %i with a Hungarian message naming the code", ([code, message]) => Effect.gen(function* () {
    const { dsm, run } = scenario({ check: true, script: { login: [code] } })
    const exit = yield* Effect.exit(run)
    expect(failure(exit)).toBe(message)
    expect(sequence(dsm)).toEqual(["SYNO.API.Auth login"])
  }))

  it.effect("stops on a success: false answer, names the step and the code, and signs out", () => Effect.gen(function* () {
    const { dsm, run } = scenario({ script: { project, stopCode: 1300, files: kept } })
    const exit = yield* Effect.exit(run)
    expect(failure(exit)).toBe("projekt leállítása: a DSM hibát adott (DSM-hibakód: 1300)")
    expect(sequence(dsm).slice(-2)).toEqual(["SYNO.Docker.Project stop", "SYNO.API.Auth logout"])
  }))

  it.effect("refuses a failed build even if the previous project is running", () => Effect.gen(function* () {
    const { dsm, run } = scenario({ answers: firstInstall, script: { buildCode: 1300 } })
    expect(failure(yield* Effect.exit(run))).toContain("1300")
    expect(sequence(dsm).slice(-2)).toEqual(["SYNO.Docker.Project build_stream", "SYNO.API.Auth logout"])
  }))

  it.effect("waits after 117 until the imported image appears, then goes on", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ answers: firstInstall, script: { importCode: 117 } })
    const fiber = yield* Effect.forkChild(run)
    yield* io.printed(/várakozás: az importált image megjelenése, 1\. lekérdezés/)
    dsm.finishImport()
    yield* TestClock.adjust(config.waits.image.intervalMs)
    yield* Fiber.join(fiber)
    const calls = sequence(dsm)
    const imported = calls.indexOf("SYNO.Docker.Image import")
    expect(calls.slice(imported, imported + 4)).toEqual([
      "SYNO.Docker.Image import", "SYNO.Docker.Image list", "SYNO.Docker.Image list", "SYNO.FileStation.Delete start",
    ])
    expect(io.lines).toContain("A DSM 117-es kódot adott (a rendszer foglalt): az import a háttérben fut, várok az image megjelenésére.")
    expect([...dsm.images]).toEqual(archived)
  }))

  it.effect("skips the stop after 1202 and goes on with the compose update", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { project, stopCode: 1202, statuses: ["STOPPED", "RUNNING"], images: archived, files: kept } })
    yield* run
    const calls = sequence(dsm)
    const stop = calls.indexOf("SYNO.Docker.Project stop")
    expect(calls.slice(stop, stop + 2)).toEqual(["SYNO.Docker.Project stop", "SYNO.Docker.Project update"])
    expect(io.lines).toContain("A projekt már le van állítva (DSM-hibakód: 1202): a leállítás kimarad.")
  }))

  it.effect("gives a named error when the project never runs within the configured queries", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ answers: firstInstall, script: { statuses: ["STARTING"] } })
    const fiber = yield* Effect.forkChild(Effect.exit(run))
    for (let attempt = 1; attempt < config.waits.running.attempts; attempt++) {
      yield* io.printed(new RegExp(`várakozás: a projekt futása \\(az app healthcheckje\\), ${String(attempt)}\\. lekérdezés$`))
      yield* TestClock.adjust(config.waits.running.intervalMs)
    }
    const exit = yield* Fiber.join(fiber)
    expect(failure(exit)).toBe(`a projekt futása (az app healthcheckje): ${String(config.waits.running.attempts)} lekérdezés után sem teljesült (a határ az apps/deploy/config.json waits beállítása)`)
    expect(sequence(dsm).filter((call) => call === "SYNO.Docker.Project get")).toHaveLength(config.waits.running.attempts)
    expect(sequence(dsm).at(-1)).toBe("SYNO.API.Auth logout")
  }))
})

describe("before the DSM", () => {
  it.effect("checks Docker before asking for credentials or contacting the NAS", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ noEngine: true })
    expect(failure(yield* Effect.exit(run))).toContain("docker info")
    expect(io.questions).toEqual([])
    expect(dsm.calls).toEqual([])
  }))

  it.effect("--check signs in, prints the folder and the project state and makes no writing call", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ check: true, script: { project, statuses: ["RUNNING"], files: kept } })
    yield* run
    expect(sequence(dsm)).toEqual(["SYNO.API.Auth login", "SYNO.FileStation.List getinfo", "SYNO.FileStation.List list",
      "SYNO.FileStation.Download download", "SYNO.Docker.Project list", "SYNO.Docker.Project get", "SYNO.API.Auth logout"])
    expect(io.lines).toContain(`Projekt: ${project.name} (${project.id}), állapot: RUNNING → frissítés következne`)
    expect(io.lines.at(-1)).toBe("Ellenőrzés kész; nem változtattam semmit.")
  }))

  it.effect("--check without stored settings reports a first install", () => Effect.gen(function* () {
    const { io, run } = scenario({ check: true })
    yield* run
    expect(io.lines).toContain(`Nincs tárolt beállítás (${exampleValues.get("NAS_DIR") ?? ""}/nas.env) → első telepítés következne`)
  }))

  it.effect("does not sign in without a DSM certificate name unless --insecure-tls is given", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ check: true, settings: { DSM_CERT_NAME: "" } })
    const exit = yield* Effect.exit(run)
    expect(failure(exit)).toContain("a DSM_CERT_NAME üres: tanúsítvány-ellenőrzés nélkül nem küldöm el a DSM-jelszót")
    expect(dsm.calls).toEqual([])
    expect(io.questions).toEqual([])
  }))

  it.effect("refuses a certificate that is not issued for DSM_CERT_NAME", () => Effect.gen(function* () {
    const { dsm, run } = scenario({ check: true, settings: { DSM_CERT_NAME: "other.example" } })
    const exit = yield* Effect.exit(run)
    expect(failure(exit)).toBe("bejelentkezés: a DSM nem érhető el vagy a tanúsítványa nem ellenőrizhető")
    expect(dsm.calls).toEqual([])
  }))

  it.effect("rejects an image of the wrong architecture before any upload", () => Effect.gen(function* () {
    const { dsm, run } = scenario({ settings: { PLATFORM: "linux/amd64" }, archivePlatform: "linux/arm64", answers: [...signIn, ""] })
    const exit = yield* Effect.exit(run)
    expect(failure(exit)).toBe(`a(z) ${archived[0] ?? ""} image platformja linux/arm64, a PLATFORM pedig linux/amd64: a NAS-on nem futna, ezért nem töltöm fel`)
    expect(dsm.calls.some(({ method }) => method === "upload")).toBe(false)
    expect(sequence(dsm).at(-1)).toBe("SYNO.API.Auth logout")
  }))
})
