import { mkdtempSync, readFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { BunServices } from "@effect/platform-bun"
import { Effect, Layer, Schema } from "effect"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { validateNasConfig } from "../../src/config/nas-config.ts"
import { bindSources } from "../../src/compose/model.ts"
import { preparePackage } from "../../src/package/assemble.ts"
import { repositoryRoot } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import serverSettings from "../../../server/config.json" with { type: "json" }
import { nasSettings } from "../support/nas-settings.ts"
import { imageArchive, testTag } from "../support/package-fixture.ts"
import { stubTools } from "../support/stubs.ts"
import { terminal } from "../support/terminal.ts"

const tag = testTag
const Service = Schema.Struct({
  image: Schema.String,
  hostname: Schema.optional(Schema.String),
  network_mode: Schema.optional(Schema.String),
  ports: Schema.optional(Schema.Array(Schema.Unknown)),
  user: Schema.optional(Schema.String),
  command: Schema.optional(Schema.Array(Schema.String)),
  env_file: Schema.optional(Schema.Array(Schema.String)),
  environment: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  volumes: Schema.optional(Schema.Array(Schema.String)),
  depends_on: Schema.optional(Schema.Unknown),
  secrets: Schema.optional(Schema.Array(Schema.String)),
  healthcheck: Schema.optional(Schema.Struct({ test: Schema.Array(Schema.String) })),
})
const decodeCompose = Schema.decodeUnknownSync(Schema.Struct({
  name: Schema.String,
  services: Schema.Record(Schema.String, Service),
  volumes: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  secrets: Schema.optional(Schema.Record(Schema.String, Schema.Struct({ file: Schema.String }))),
}))
const decodeServe = Schema.decodeUnknownSync(Schema.Struct({
  AllowFunnel: Schema.Record(Schema.String, Schema.Boolean),
  Web: Schema.Record(Schema.String, Schema.Struct({ Handlers: Schema.Record(Schema.String, Schema.Struct({ Proxy: Schema.String })) })),
}))

const build = (changes: Readonly<Record<string, string>>) => Effect.gen(function* () {
  const result = validateNasConfig(parseEnvFile(nasSettings(changes)).values)
  if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
  const settings = result.config
  stubTools({ platform: settings.PLATFORM, archive: imageArchive([`${settings.APP_IMAGE}:${tag}`, `${settings.BACKUP_IMAGE}:${tag}`], settings.PLATFORM) })
  const folder = mkdtempSync(join(tmpdir(), "nas-package-"))
  const pkg = yield* preparePackage(settings, folder).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, terminal([]).layer)))
  const uploaded = readFileSync(pkg.files.compose, "utf8")
  return {
    settings, pkg, uploaded, folder,
    model: decodeCompose(Bun.YAML.parse(uploaded)),
    serveDesk: decodeServe(JSON.parse(readFileSync(pkg.files.serveDesk, "utf8"))),
    serveHtml: decodeServe(JSON.parse(readFileSync(pkg.files.serveHtml, "utf8"))),
  }
})

const databaseFlags = ["--database", "postgres", "--postgres-host", "postgres", "--postgres-database", "review_desk",
    "--postgres-user", "review_desk", "--postgres-password-file", "/run/secrets/postgres_password"]

const first = {
  PROJECT_NAME: "desk-one", NAS_DIR: "/volume1/docker/desk-one",
  DATA_DIR: "/volume1/docker/desk-one/data", BACKUP_DIR: "/volume2/backup/desk-one", PUID: "1030", PGID: "101",
  DESK_PORT: "4100", HTML_PORT: "4101", TS_DESK_HOSTNAME: "desk-one", TS_HTML_HOSTNAME: "desk-one-html",
  TAILNET: "first.ts.net", BACKUP_CRON: "0 15 2 * * *", RESTIC_FORGET_ARGS: "--keep-last 3 --prune", TZ: "UTC",
}
const second = {
  PROJECT_NAME: "desk-two", NAS_DIR: "/volume3/apps/desk-two",
  DATA_DIR: "/volume3/apps/desk-two/data", BACKUP_DIR: "/volume3/apps/desk-two/backup", PUID: "2001", PGID: "2002",
  DESK_PORT: "5200", HTML_PORT: "5300", TS_DESK_HOSTNAME: "review", TS_HTML_HOSTNAME: "review-pages",
  TAILNET: "second-net.ts.net", BACKUP_CRON: "0 0 */6 * * *", RESTIC_FORGET_ARGS: "--keep-daily 14 --prune", TZ: "America/New_York",
  PLATFORM: "linux/arm64",
}

describe("the uploaded NAS compose model", () => {
  it.effect("sets Funnel on each HTTPS address only for public access", () => Effect.gen(function* () {
    for (const ACCESS of ["public", "tailscale"]) {
      const { serveDesk, serveHtml, model } = yield* build({ ...first, ACCESS })
      for (const node of [serveDesk, serveHtml]) {
        expect(node.AllowFunnel).toEqual({ "${TS_CERT_DOMAIN}:443": ACCESS === "public" })
      }
      expect(model.services.app?.env_file).toEqual([config.output.authEnv])
    }
  }))

  it.effect("two settings files give two different, correct models", () => Effect.gen(function* () {
    for (const values of [first, second]) {
      const { model } = yield* build(values)
      const { app, backup } = model.services
      const desk = model.services["tailscale-desk"]
      const html = model.services["tailscale-html"]
      expect(model.name).toBe(values.PROJECT_NAME)
      expect(Object.keys(model.services).sort()).toEqual(["app", "backup", "postgres", "tailscale-desk", "tailscale-html"])
      expect(app?.image).toBe(`review-desk:${tag}`)
      expect(backup?.image).toBe(`review-desk-backup:${tag}`)
      expect(app?.user).toBe(`${values.PUID}:${values.PGID}`)
      expect(app?.command).toEqual(["bun", "apps/server/src/main.ts", "--data-dir", "/data", "--host", "0.0.0.0",
        "--port", values.DESK_PORT, "--html-port", values.HTML_PORT,
        "--desk-origin", `https://${values.TS_DESK_HOSTNAME}.${values.TAILNET}`,
        "--html-origin", `https://${values.TS_HTML_HOSTNAME}.${values.TAILNET}`, ...databaseFlags])
      expect(app?.volumes).toEqual([`${values.DATA_DIR}:/data`])
      expect(backup?.volumes).toEqual([`${values.DATA_DIR}:/data`, `${values.BACKUP_DIR}:/repository`])
      expect(backup?.environment?.BACKUP_CRON).toBe(values.BACKUP_CRON)
      expect(backup?.environment?.RESTIC_FORGET_ARGS).toBe(values.RESTIC_FORGET_ARGS)
      expect(backup?.environment?.TZ).toBe(values.TZ)
      expect(desk?.environment?.TS_HOSTNAME).toBe(values.TS_DESK_HOSTNAME)
      expect(html?.environment?.TS_HOSTNAME).toBe(values.TS_HTML_HOSTNAME)
      expect(desk?.volumes).toEqual([`${values.NAS_DIR}/tailscale-desk:/var/lib/tailscale`, `${values.NAS_DIR}/${config.nas.serveFolder}:/config:ro`])
      expect(html?.volumes).toEqual([`${values.NAS_DIR}/tailscale-html:/var/lib/tailscale`, `${values.NAS_DIR}/${config.nas.serveFolder}:/config:ro`])
    }
    const one = yield* build(first)
    const two = yield* build(second)
    expect(one.uploaded).not.toBe(two.uploaded)
  }))

  it.effect("always has both Tailscale nodes, the app in the Desk node's network and no published port", () => Effect.gen(function* () {
    const { model } = yield* build(first)
    expect(model.services.app?.network_mode).toBe("service:tailscale-desk")
    for (const service of Object.values(model.services)) expect(service.ports).toBeUndefined()
    expect(model.services["tailscale-desk"]?.hostname).not.toBe(model.services["tailscale-html"]?.hostname)
  }))

  it.effect("serves the Desk port from the Desk node and the HTML port of the Desk service from the HTML node", () => Effect.gen(function* () {
    const { serveDesk, serveHtml, model } = yield* build(second)
    expect(serveDesk.Web["${TS_CERT_DOMAIN}:443"]?.Handlers["/"]?.Proxy).toBe(`http://127.0.0.1:${second.DESK_PORT}`)
    expect(serveHtml.Web["${TS_CERT_DOMAIN}:443"]?.Handlers["/"]?.Proxy).toBe(`http://tailscale-desk:${second.HTML_PORT}`)
    expect(model.services["tailscale-desk"]?.environment?.TS_SERVE_CONFIG).toBe(`/config/${config.output.serveDesk}`)
    expect(model.services["tailscale-html"]?.environment?.TS_SERVE_CONFIG).toBe(`/config/${config.output.serveHtml}`)
  }))

  it.effect("holds no secret and no path of the packing machine, and lists env files by name", () => Effect.gen(function* () {
    const { uploaded, model, folder } = yield* build(first)
    for (const path of [folder, repositoryRoot, homedir(), tmpdir()]) expect(uploaded).not.toContain(path)
    const envFiles = Object.values(model.services).flatMap(({ env_file }) => env_file ?? [])
    expect(envFiles.every((name) => typeof name === "string" && !name.includes("/"))).toBe(true)
    expect([...new Set(envFiles)].sort()).toEqual([config.output.authEnv, config.output.resticEnv, config.output.tailscaleEnv].sort())
  }))

  it.effect("selects separate one-off keys from the NAS file", () => Effect.gen(function* () {
    const { model, uploaded, settings } = yield* build(first)
    for (const [service, selected, excluded] of [
      ["tailscale-desk", "TS_AUTHKEY", "TS_AUTHKEY2"],
      ["tailscale-html", "TS_AUTHKEY2", "TS_AUTHKEY"],
    ] as const) {
      const node = model.services[service]
      expect(node?.env_file).toEqual([config.output.tailscaleEnv])
      expect(node?.environment?.[excluded]).toBe("")
      expect(node?.environment?.[selected]).toBeUndefined()
      expect(node?.environment?.TS_EXTRA_ARGS).toBe(`--advertise-tags=${settings.TS_TAG}`)
      expect(node?.environment?.TS_AUTH_ONCE).toBe("true")
      expect(node?.command?.[2]).toContain(`"$$${selected}"`)
    }
    for (const service of Object.values(model.services)) {
      for (const key of config.secretKeys) expect(service.environment?.[key] ?? "").toBe("")
    }
    expect(uploaded).not.toContain("tskey-")
  }))

  it.effect("backs up the database and media folder names of the server settings with the online backup", () => Effect.gen(function* () {
    const { model } = yield* build(first)
    const environment = model.services.backup?.environment ?? {}
    expect(environment.RESTIC_BACKUP_SOURCES).toBe(`/snapshot/review_desk.dump /data/${serverSettings.storage.media}`)
    expect(environment.RUN_ON_STARTUP).toBe("true")
    expect(model.services.backup?.depends_on).toEqual({ app: { condition: "service_healthy" } })
  }))
})

describe("the uploaded NAS compose model with DB=postgres", () => {
  const postgres = { ...first, DB: "postgres" }


  it.effect("adds the pinned PostgreSQL service on a named volume with no published port", () => Effect.gen(function* () {
    const { model, pkg, settings } = yield* build(postgres)
    expect(Object.keys(model.services).sort()).toEqual(["app", "backup", "postgres", "tailscale-desk", "tailscale-html"])
    const database = model.services.postgres
    expect(database?.image).toBe(settings.POSTGRES_IMAGE)
    expect(database?.volumes).toEqual(["postgres:/var/lib/postgresql/data"])
    expect(model.volumes).toHaveProperty("postgres")
    expect(database?.environment?.POSTGRES_PASSWORD_FILE).toBe("/run/secrets/postgres_password")
    expect(database?.environment?.POSTGRES_INITDB_ARGS).toContain(`--lc-collate=${serverSettings.database.postgres.collation}`)
    for (const service of Object.values(model.services)) expect(service.ports).toBeUndefined()
    // The named volume is Docker's: the installer creates only the host folders.
    expect(bindSources(pkg.model).every((folder) => folder.startsWith("/volume"))).toBe(true)
    expect(bindSources(pkg.model)).not.toContain("postgres")
  }))

  it.effect("starts the app on PostgreSQL only after pg_isready reports the database ready", () => Effect.gen(function* () {
    const { model } = yield* build(postgres)
    const { app } = model.services
    expect(model.services.postgres?.healthcheck?.test).toEqual(["CMD", "pg_isready", "--host=127.0.0.1", "--username=review_desk", "--dbname=review_desk"])
    expect(app?.depends_on).toEqual({ "tailscale-desk": { condition: "service_started" }, postgres: { condition: "service_healthy" } })
    expect(app?.command?.slice(-databaseFlags.length)).toEqual(databaseFlags)
    expect(app?.volumes).toEqual([`${postgres.DATA_DIR}:/data`])
    expect(app?.secrets).toEqual(["postgres_password"])
  }))

  it.effect("backs up a pg_dump of the database with the media folder and reads the generated password file", () => Effect.gen(function* () {
    const { model } = yield* build(postgres)
    const environment = model.services.backup?.environment ?? {}
    // Compose turns $$ into $, so the shell of resticker reads the password file when the backup runs.
    expect(environment.PRE_COMMANDS).toBe('PGPASSWORD="$$(cat /run/secrets/postgres_password)" pg_dump --format=custom --file=/snapshot/review_desk.dump')
    expect(environment.RESTIC_BACKUP_SOURCES).toBe(`/snapshot/review_desk.dump /data/${serverSettings.storage.media}`)
    expect(environment.PGHOST).toBe("postgres")
    expect(model.secrets).toEqual({ postgres_password: { file: `./${config.output.postgresPassword}` } })
  }))

  it.effect("rejects SQLite before packaging a NAS deployment", () => Effect.sync(() => {
    const result = validateNasConfig(parseEnvFile(nasSettings({ DB: "sqlite" })).values)
    expect(result._tag === "Invalid" && result.problems.map(({ key }) => key)).toEqual(["DB"])
  }))
})
