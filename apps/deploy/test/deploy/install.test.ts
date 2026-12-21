import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { errorText, exitCode } from "../../src/cli/exit.ts"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { accessKeys, nasKeys } from "../../src/config/nas-fields.ts"
import { config } from "../../src/settings.ts"
import { nasDir } from "../support/fake-dsm.ts"
import { golden } from "../support/golden.ts"
import { exampleValues } from "../support/nas-settings.ts"
import { archived, installed, password, scenario, sequence, signIn, storedSettings } from "../support/deploy-run.ts"

const project = { id: "c0ffee-project", name: exampleValues.get("PROJECT_NAME") ?? "" }
const firstInstall = [...signIn, "", ""]

const failure = <A, E>(exit: Exit.Exit<A, E>) => {
  if (Exit.isSuccess(exit)) throw new Error("expected a failure")
  const reason = exit.cause.reasons.find((entry) => entry._tag === "Fail")
  return reason?._tag === "Fail" ? reason.error : undefined
}

const resticPassword = (dsm: ReturnType<typeof scenario>["dsm"]) =>
  parseEnvFile(dsm.file(`${nasDir}/${config.output.resticEnv}`) ?? "").values.get("RESTIC_PASSWORD") ?? ""

const keyQuestions = (questions: readonly string[]) => questions.flatMap((question) => {
  const key = /^([A-Z][A-Z0-9_]*)(?: \[[^\]]*\])?: $/.exec(question)?.[1]
  return key === undefined ? [] : [key]
})

describe("first install against the fake DSM", () => {
  it.effect("installs from a complete settings file in the recorded order, with the printed steps", () => Effect.gen(function* () {
    const { dsm, io, run, work } = scenario({ answers: firstInstall })
    yield* run
    expect(sequence(dsm)).toEqual([
      "SYNO.API.Auth login",
      "SYNO.FileStation.List getinfo",
      "SYNO.FileStation.List list",
      "SYNO.FileStation.List list",
      "SYNO.Docker.Project list",
      "SYNO.FileStation.CreateFolder create",
      "SYNO.FileStation.List list",
      "upload auth.env",
      "upload restic.env",
      "upload serve-desk.json",
      "upload serve-html.json",
      "SYNO.Docker.Image list",
      "upload images.tar",
      "SYNO.Docker.Image import",
      "SYNO.FileStation.Delete start",
      "SYNO.Docker.Project create",
      "SYNO.Docker.Project build_stream",
      "SYNO.Docker.Project get",
      "upload nas.env",
      "SYNO.API.Auth logout",
    ])
    expect(dsm.calls.slice(1).every(({ session }) => session)).toBe(true)
    expect(dsm.calls.filter(({ method }) => method === "upload").map(({ params }) => [params.file, params.overwrite])).toEqual([
      ["auth.env", undefined], ["restic.env", undefined], ["serve-desk.json", "true"], ["serve-html.json", "true"],
      ["images.tar", "true"], ["nas.env", "true"],
    ])
    expect([...dsm.images]).toEqual(archived)
    // The stored settings hold every key except the four that reach the NAS, and no secret.
    const stored = parseEnvFile(dsm.file(`${nasDir}/${config.output.settings}`) ?? "")
    expect([...stored.values.keys()]).toEqual(nasKeys.filter((key) => !accessKeys.includes(key)))
    expect(dsm.file(`${nasDir}/${config.output.settings}`)).toBe(storedSettings())
    const restic = resticPassword(dsm)
    expect(restic).toMatch(new RegExp(`^[a-f0-9]{${String(config.output.passwordBytes * 2)}}$`))
    expect(io.transcript.filter((line) => line.includes(restic))).toHaveLength(1)
    expect(io.transcript.join("\n")).not.toContain(password)
    expect(io.lines.at(-1)).toContain("Kész")
    yield* golden("first-install", io.transcript, { [dsm.port]: "<port>", [work]: "<munkamappa>", [restic]: "<restic-jelszó>" })
  }))

  it.effect("without a settings file asks every value one by one with its default, and asks a refused answer again", () => Effect.gen(function* () {
    const { dsm, io, run, work } = scenario({
      settings: null,
      answers: (fake) => [
        "127.0.0.1", fake.port, fake.serverName, "",
        ...signIn,
        "Review Desk", "", "", "", "", "",
        "0", "1030", "100", "", "", "3000", "", "", "example.ts.net",
        "", "", "", "", "", "", "", "", "", "",
        "",
        "", "",
      ],
    })
    yield* run
    expect(keyQuestions(io.questions)).toEqual([
      ...accessKeys, "PROJECT_NAME", "PROJECT_NAME", "ACCESS", "DATA_DIR", "BACKUP_DIR", "APP_USER", "PUID", "PUID", "PGID",
      ...nasKeys.slice(nasKeys.indexOf("PLATFORM")), "HTML_PORT",
    ])
    expect(io.questions).toContain("DSM_PORT [5001]: ")
    expect(io.questions).toContain("DATA_DIR [/volume1/docker/review-desk/data]: ")
    expect(io.questions).toContain("TAILNET: ")
    expect(io.lines).toContain("Hibás érték, PROJECT_NAME: kisbetűs projektnév kell (betű, szám, kötőjel, aláhúzás), kapott érték: Review Desk. Add meg újra.")
    expect(io.lines).toContain("Hibás érték, HTML_PORT: a HTML-port nem lehet azonos a Desk-porttal (DESK_PORT). Add meg újra.")
    expect(dsm.file(`${nasDir}/${config.output.settings}`)).toBe(storedSettings({ PUID: "1030", PGID: "100" }))
    yield* golden("first-install-asked", io.transcript, { [dsm.port]: "<port>", [work]: "<munkamappa>", [resticPassword(dsm)]: "<restic-jelszó>" })
  }))

  it.effect("with a settings file asks only the keys it lacks", () => Effect.gen(function* () {
    const { io, run } = scenario({ settings: { TAILNET: undefined, PUID: undefined }, answers: [...signIn, "1030", "example.ts.net", "", ""] })
    yield* run
    expect(keyQuestions(io.questions)).toEqual(["PUID", "TAILNET"])
  }))

  it.effect("does not print an unsaved password when another install creates restic.env first", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({
      answers: (fake) => [...signIn, () => {
        fake.files.set(nasDir, new Map([[config.output.resticEnv, "RESTIC_PASSWORD=kept\n"]]))
        return ""
      }],
    })
    yield* run
    expect(sequence(dsm)).not.toContain("upload restic.env")
    expect(resticPassword(dsm)).toBe("kept")
    expect(io.lines.join("\n")).not.toContain("Review Desk restic (")
  }))

  it.effect("stops if a concurrent creation races the upload itself", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { concurrentFile: config.output.resticEnv }, answers: firstInstall })
    expect(errorText(failure(yield* Effect.exit(run)))).toContain("1805")
    expect(resticPassword(dsm)).toBe("kept")
    expect(io.lines.join("\n")).not.toContain("Review Desk restic (")
    expect(sequence(dsm)).not.toContain("SYNO.Docker.Project create")
  }))

  it.effect("keeps the secrets an interrupted install left on the NAS and does not show the restic password", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({
      answers: [...signIn, ""],
      script: { files: { [nasDir]: { [config.output.authEnv]: "BETTER_AUTH_SECRET=kept\n", [config.output.resticEnv]: "RESTIC_PASSWORD=kept\n" } } },
    })
    yield* run
    expect(sequence(dsm)).not.toContain("upload auth.env")
    expect(sequence(dsm)).not.toContain("upload restic.env")
    expect(resticPassword(dsm)).toBe("kept")
    expect(io.lines.join("\n")).not.toContain("restic) eltétele")
    expect(sequence(dsm)).toContain("SYNO.Docker.Project create")
  }))

  it.effect("with DB=postgres generates the PostgreSQL password once and keeps it on the update", () => Effect.gen(function* () {
    const install = scenario({ settings: { DB: "postgres" }, answers: firstInstall })
    yield* install.run
    const file = `${nasDir}/${config.output.postgresPassword}`
    const generated = install.dsm.file(file) ?? ""
    expect(generated).toMatch(new RegExp(`^[a-f0-9]{${String(config.output.passwordBytes * 2)}}$`))
    expect(install.dsm.calls.filter(({ method }) => method === "upload").map(({ params }) => [params.file, params.overwrite]))
      .toContainEqual([config.output.postgresPassword, undefined])
    expect(install.io.transcript.join("\n")).not.toContain(generated)
    const created = install.dsm.calls.find(({ api, method }) => api === "SYNO.Docker.Project" && method === "create")?.params
    expect(String(JSON.parse(created?.content ?? "\"\""))).toContain(`file: ./${config.output.postgresPassword}`)
    expect(String(JSON.parse(created?.content ?? "\"\""))).not.toContain(generated)

    const update = scenario({
      settings: { DB: "postgres" },
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], files: installed({ DB: "postgres" }, { [config.output.postgresPassword]: generated }) },
    })
    yield* update.run
    expect(sequence(update.dsm)).not.toContain(`upload ${config.output.postgresPassword}`)
    expect(update.dsm.file(file)).toBe(generated)
    expect(sequence(update.dsm)).toContain("SYNO.Docker.Project update")
  }))
})

describe("update against the fake DSM", () => {
  const stored = { DESK_PORT: "4100", HTML_PORT: "4101", TAILNET: "second-net.ts.net" }

  it.effect("re-authenticates before creating the first secret after a long build", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { afterBuildCode: 106 }, answers: [...signIn, password, "", "", ""] })
    yield* run
    expect(sequence(dsm).filter((call) => call === "SYNO.API.Auth login")).toHaveLength(2)
    expect(sequence(dsm).filter((call) => call === "upload restic.env")).toHaveLength(1)
    expect(io.lines.filter((line) => line.includes(resticPassword(dsm)))).toHaveLength(1)
  }))

  it.effect.each([106, 107, 119])("renews an expired session after the build (%s)", (afterBuildCode) => Effect.gen(function* () {
    const { dsm, run } = scenario({
      script: { afterBuildCode, project, statuses: ["RUNNING", "STOPPED", "RUNNING"], files: installed() },
      answers: [...signIn, password, ""],
    })
    yield* run
    expect(dsm.calls.filter(({ method }) => method === "login").map(({ params }) => params.account)).toEqual(["admin", "admin"])
    expect(sequence(dsm).filter((call) => call === "SYNO.Docker.Project update")).toHaveLength(1)
    expect(sequence(dsm)).not.toContain("upload restic.env")
  }))

  it.effect("rejects incomplete stored settings without asking for replacements", () => Effect.gen(function* () {
    const { dsm, run, io } = scenario({ script: { files: installed({}, { [config.output.settings]: "DB=sqlite" }) } })
    expect(errorText(failure(yield* Effect.exit(run)))).toContain("PROJECT_NAME: hiányzik")
    expect(keyQuestions(io.questions)).toEqual([])
    expect(dsm.calls.some(({ method }) => method === "upload")).toBe(false)
  }))

  it.effect("asks only the values that reach the NAS and reads the rest back from the project folder", () => Effect.gen(function* () {
    const { dsm, io, run, work } = scenario({
      settings: null,
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], files: installed(stored) },
      answers: (fake) => ["127.0.0.1", fake.port, fake.serverName, "", ...signIn],
    })
    yield* run
    expect(keyQuestions(io.questions)).toEqual(accessKeys)
    expect(sequence(dsm)).toEqual([
      "SYNO.API.Auth login",
      "SYNO.FileStation.List getinfo",
      "SYNO.FileStation.List list",
      "SYNO.FileStation.Download download",
      "SYNO.FileStation.List list",
      "SYNO.FileStation.Download download",
      "SYNO.Docker.Project list",
      "SYNO.Docker.Project get",
      "SYNO.FileStation.CreateFolder create",
      "upload serve-desk.json",
      "upload serve-html.json",
      "SYNO.Docker.Image list",
      "upload images.tar",
      "SYNO.Docker.Image import",
      "SYNO.FileStation.Delete start",
      "SYNO.Docker.Project stop",
      "SYNO.Docker.Project get",
      "SYNO.Docker.Project update",
      "SYNO.Docker.Project build_stream",
      "SYNO.Docker.Project get",
      "upload nas.env",
      "SYNO.API.Auth logout",
    ])
    const update = dsm.calls.find(({ method }) => method === "update")?.params
    expect(update?.id).toBe(JSON.stringify(project.id))
    const compose = String(JSON.parse(update?.content ?? "\"\""))
    expect(compose).toContain(`image: ${archived[0] ?? ""}`)
    expect(compose).toContain("--port\n      - '4100'")
    expect(compose).toContain("https://review-desk.second-net.ts.net")
    expect(dsm.file(`${nasDir}/${config.output.settings}`)).toBe(storedSettings(stored))
    yield* golden("update", io.transcript, { [dsm.port]: "<port>", [work]: "<munkamappa>" })
  }))

  it.effect.each([true, false])("stops, naming the key, when a given value differs from the stored one (check=%s)", (check) => Effect.gen(function* () {
    const { dsm, run } = scenario({ check, settings: { DESK_PORT: "3000", TZ: "UTC" }, script: { project, files: installed(stored) } })
    const error = failure(yield* Effect.exit(run))
    expect(errorText(error)).toContain(`a megadott beállítás ütközik a NAS-on tárolttal (${exampleValues.get("NAS_DIR") ?? ""}/nas.env):`)
    expect(errorText(error)).toContain("DESK_PORT: a NAS-on 4100, megadva 3000")
    expect(errorText(error)).toContain("TZ: a NAS-on Europe/Budapest, megadva UTC")
    expect(exitCode(error)).toBe(65)
    expect(dsm.calls.some(({ method }) => method === "upload")).toBe(false)
    expect(sequence(dsm).at(-1)).toBe("SYNO.API.Auth logout")
  }))

  it.effect("skips the upload and the import of an image that is already imported with the same tag", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], images: archived, files: installed() } })
    yield* run
    expect(sequence(dsm)).not.toContain("upload images.tar")
    expect(sequence(dsm)).not.toContain("SYNO.Docker.Image import")
    expect(io.lines).toContain(`Az image már a NAS-on van (${archived.join(", ")}): a feltöltés és az import kimarad.`)
  }))

  it.effect("waits for STOPPED before updating a transitioning project", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { project, statuses: ["RUNNING", "STOPPING", "STOPPED", "RUNNING"], files: installed() } })
    const fiber = yield* Effect.forkChild(run)
    yield* io.printed(/várakozás: a projekt leállása/)
    expect(sequence(dsm)).not.toContain("SYNO.Docker.Project update")
    yield* TestClock.adjust(config.waits.stopped.intervalMs)
    yield* Fiber.join(fiber)
    expect(sequence(dsm)).toContain("SYNO.Docker.Project update")
  }))

  it.effect("starts a project that the build left stopped, once, and waits for it to run", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ answers: firstInstall, script: { statuses: ["STOPPED", "RUNNING"] } })
    const fiber = yield* Effect.forkChild(run)
    yield* io.printed(/várakozás: a projekt futása/)
    yield* TestClock.adjust(config.waits.running.intervalMs)
    yield* Fiber.join(fiber)
    expect(sequence(dsm).slice(-6)).toEqual([
      "SYNO.Docker.Project build_stream", "SYNO.Docker.Project get", "SYNO.Docker.Project start_stream",
      "SYNO.Docker.Project get", "upload nas.env", "SYNO.API.Auth logout",
    ])
  }))
})
