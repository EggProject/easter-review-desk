import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { deploy } from "../../src/deploy/run.ts"
import { ExtraCertificates } from "../../src/dsm/client.ts"
import { startFakeDsm, type FakeDsmScript } from "./fake-dsm.ts"
import { nasSettings, exampleValues } from "./nas-settings.ts"
import { writePackage } from "./package-fixture.ts"
import { terminal } from "./terminal.ts"

export const tag = "20261221-abc1234"
export const archived = [`${exampleValues.get("APP_IMAGE") ?? ""}:${tag}`, `${exampleValues.get("BACKUP_IMAGE") ?? ""}:${tag}`]
export const password = "dsm-password-must-stay-private"

export interface Scenario {
  readonly script?: FakeDsmScript
  readonly answers?: readonly string[]
  readonly settings?: Readonly<Record<string, string | undefined>>
  readonly archivePlatform?: string
  readonly check?: boolean
  readonly insecureTls?: boolean
}

// One NAS command run against the fake DSM, with a prepared package and scripted answers.
export function scenario(options: Scenario = {}) {
  const dsm = startFakeDsm(options.script ?? {}, archived)
  const platform = options.settings?.PLATFORM ?? exampleValues.get("PLATFORM") ?? ""
  const packageDir = writePackage(tag, archived, options.archivePlatform ?? platform)
  const file = join(mkdtempSync(join(tmpdir(), "nas-settings-")), "nas.env")
  writeFileSync(file, nasSettings({
    NAS_HOST: "127.0.0.1", DSM_PORT: dsm.port, DSM_CERT_NAME: dsm.serverName, PACKAGE_DIR: packageDir, ...options.settings,
  }))
  const io = terminal(options.answers ?? ["admin", password, ""])
  const run = deploy({ configFile: file, check: options.check ?? false, build: false, insecureTls: options.insecureTls ?? false }).pipe(
    Effect.provide(Layer.mergeAll(BunServices.layer, io.layer)),
    Effect.provideService(ExtraCertificates, dsm.certificate),
    Effect.ensuring(Effect.promise(() => dsm.stop())),
  )
  return { dsm, io, run, packageDir, file }
}

// The calls in order, with the uploaded file name for uploads.
export const sequence = (dsm: ReturnType<typeof startFakeDsm>) =>
  dsm.calls.map(({ api, method, params }) => api === "SYNO.FileStation.Upload" ? `upload ${params.file ?? ""}` : `${api} ${method}`)
