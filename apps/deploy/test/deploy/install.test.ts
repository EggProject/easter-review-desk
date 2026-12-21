import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Fiber, Schema } from "effect"
import { TestClock } from "effect/testing"
import { config } from "../../src/settings.ts"
import { exampleValues } from "../support/nas-settings.ts"
import { archived, scenario, sequence } from "../support/deploy-run.ts"

const strings = Schema.decodeUnknownSync(Schema.Array(Schema.String))
const nasDir = (exampleValues.get("NAS_DIR") ?? "").replace(/^\/volume\d+/, "")
const project = { id: "c0ffee-project", name: exampleValues.get("PROJECT_NAME") ?? "" }

describe("NAS install and update against the fake DSM", () => {
  it.effect("installs a new project in the recorded order and signs out", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario()
    yield* run
    expect(sequence(dsm)).toEqual([
      "SYNO.API.Auth login",
      "SYNO.Docker.Project list",
      "SYNO.FileStation.CreateFolder create",
      "SYNO.FileStation.List getinfo",
      "SYNO.FileStation.List list",
      "upload tailscale.env",
      "upload restic.env",
      "upload auth.env",
      "upload serve-desk.json",
      "upload serve-html.json",
      "SYNO.Docker.Image list",
      "upload images.tar",
      "SYNO.Docker.Image import",
      "SYNO.FileStation.Delete start",
      "SYNO.Docker.Project create",
      "SYNO.Docker.Project build_stream",
      "SYNO.Docker.Project get",
      "SYNO.API.Auth logout",
    ])
    expect(dsm.calls.slice(1).every(({ session }) => session)).toBe(true)
    const folders = dsm.calls.find(({ api }) => api === "SYNO.FileStation.CreateFolder")?.params
    const names = strings(JSON.parse(folders?.name ?? "[]"))
    const created = strings(JSON.parse(folders?.folder_path ?? "[]")).map((parent, index) => `${parent}/${names[index] ?? ""}`)
    expect(created).toEqual(expect.arrayContaining([nasDir, `${nasDir}/tailscale-desk`, `${nasDir}/tailscale-html`, `${nasDir}/tailscale-config`,
      (exampleValues.get("DATA_DIR") ?? "").replace(/^\/volume\d+/, ""), (exampleValues.get("BACKUP_DIR") ?? "").replace(/^\/volume\d+/, "")]))
    const uploads = dsm.calls.filter(({ api }) => api === "SYNO.FileStation.Upload").map(({ params }) => [params.file, params.path])
    expect(dsm.calls.filter(({ method }) => method === "upload").map(({ params }) => params.overwrite))
      .toEqual(["false", "false", "false", "true", "true", "true"])
    expect(uploads).toEqual([
      ["tailscale.env", nasDir], ["restic.env", nasDir], ["auth.env", nasDir],
      ["serve-desk.json", `${nasDir}/tailscale-config`], ["serve-html.json", `${nasDir}/tailscale-config`],
      ["images.tar", nasDir],
    ])
    expect([...dsm.images]).toEqual(archived)
    expect(io.lines.at(-1)).toContain("Kész")
  }))

  it.effect("keeps secrets left by an interrupted first install", () => Effect.gen(function* () {
    const { dsm, run } = scenario({ script: { files: { [nasDir]: ["auth.env", "restic.env", "tailscale.env"] } } })
    yield* run
    expect(sequence(dsm)).not.toContain("upload auth.env")
    expect(sequence(dsm)).not.toContain("upload restic.env")
    expect(sequence(dsm)).not.toContain("upload tailscale.env")
    expect(sequence(dsm)).toContain("SYNO.Docker.Project create")
  }))

  it.effect("updates an existing project without uploading the kept secrets again", () => Effect.gen(function* () {
    const { dsm, run } = scenario({
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], files: { [nasDir]: ["auth.env", "restic.env", "tailscale.env", "compose.yaml"] } },
    })
    yield* run
    expect(sequence(dsm)).toEqual([
      "SYNO.API.Auth login",
      "SYNO.Docker.Project list",
      "SYNO.Docker.Project get",
      "SYNO.FileStation.CreateFolder create",
      "SYNO.FileStation.List getinfo",
      "SYNO.FileStation.List list",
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
      "SYNO.API.Auth logout",
    ])
    const update = dsm.calls.find(({ method }) => method === "update")?.params
    expect(update?.id).toBe(JSON.stringify(project.id))
    expect(String(JSON.parse(update?.content ?? "\"\""))).toContain(`image: ${archived[0] ?? ""}`)
  }))

  it.effect("skips the upload and the import of an image that is already imported with the same tag", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], images: archived,
      files: { [nasDir]: ["auth.env", "restic.env", "tailscale.env"] } } })
    yield* run
    expect(sequence(dsm)).not.toContain("upload images.tar")
    expect(sequence(dsm)).not.toContain("SYNO.Docker.Image import")
    expect(io.lines).toContain(`Az image már a NAS-on van (${archived.join(", ")}): a feltöltés és az import kimarad.`)
  }))

  it.effect("waits for STOPPED before updating a transitioning project", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { project, statuses: ["RUNNING", "STOPPING", "STOPPED", "RUNNING"] } })
    const fiber = yield* Effect.forkChild(run)
    yield* io.printed(/várakozás: a projekt leállása/)
    expect(sequence(dsm)).not.toContain("SYNO.Docker.Project update")
    yield* TestClock.adjust(config.waits.stopped.intervalMs)
    yield* Fiber.join(fiber)
    expect(sequence(dsm)).toContain("SYNO.Docker.Project update")
  }))

  it.effect("starts a project that the build left stopped, once, and waits for it to run", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ script: { statuses: ["STOPPED", "RUNNING"] } })
    const fiber = yield* Effect.forkChild(run)
    yield* io.printed(/várakozás: a projekt futása/)
    yield* TestClock.adjust(config.waits.running.intervalMs)
    yield* Fiber.join(fiber)
    expect(sequence(dsm).slice(-5)).toEqual([
      "SYNO.Docker.Project build_stream", "SYNO.Docker.Project get", "SYNO.Docker.Project start_stream",
      "SYNO.Docker.Project get", "SYNO.API.Auth logout",
    ])
  }))

  it.effect("with DB=postgres generates the PostgreSQL password once, uploads it once and keeps it on update", () => Effect.gen(function* () {
    const install = scenario({ settings: { DB: "postgres" } })
    yield* install.run
    const file = join(install.packageDir, config.output.postgresPassword)
    const password = readFileSync(file, "utf8")
    expect(password).toMatch(new RegExp(`^[a-f0-9]{${String(config.output.passwordBytes * 2)}}$`))
    expect(statSync(file).mode & 0o777).toBe(config.output.secretMode)
    const uploads = install.dsm.calls.filter(({ method }) => method === "upload").map(({ params }) => [params.file, params.overwrite])
    expect(uploads).toContainEqual([config.output.postgresPassword, "false"])
    expect(install.io.lines.join("\n")).not.toContain(password)
    const created = install.dsm.calls.find(({ api, method }) => api === "SYNO.Docker.Project" && method === "create")?.params
    expect(String(JSON.parse(created?.content ?? "\"\""))).toContain(`file: ./${config.output.postgresPassword}`)
    expect(String(JSON.parse(created?.content ?? "\"\""))).not.toContain(password)

    const update = scenario({
      settings: { DB: "postgres", PACKAGE_DIR: install.packageDir },
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"],
        files: { [nasDir]: ["auth.env", "restic.env", "tailscale.env", config.output.postgresPassword] } },
    })
    yield* update.run
    expect(readFileSync(file, "utf8")).toBe(password)
    expect(sequence(update.dsm)).not.toContain(`upload ${config.output.postgresPassword}`)
    expect(sequence(update.dsm)).toContain("SYNO.Docker.Project update")
  }))
})
