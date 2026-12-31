import { imageBuild } from "@easter-review-desk/image-build/image-build"
import { ExtraCertificates, Reach, upgradeChecks } from "@easter-review-desk/upgrade-checks/upgrade-checks"
import { config, deploymentLayer } from "../../src/operations.ts"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { Effect, Layer, Option } from "effect"
import { deploy } from "@easter-review-desk/deployment-settings/cli"
import { parseEnvFile, storedText, validateNasConfig, WorkRoot } from "@easter-review-desk/deployment-settings/deployment-settings"
import { nasDir, startFakeDsm, type FakeDsm, type FakeDsmScript } from "./fake-dsm.ts"
import { nasSettings, exampleValues } from "./nas-settings.ts"
import { imageArchive, testTag } from "./package-fixture.ts"
import { stubTools } from "./stubs.ts"
import { terminal, type Answer } from "./terminal.ts"

export const archived = [`${exampleValues.get("APP_IMAGE") ?? ""}:${testTag}`, `${exampleValues.get("BACKUP_IMAGE") ?? ""}:${testTag}`]
export const password = "dsm-password-must-stay-private"
export const signIn: readonly Answer[] = ["admin", password, ""]

export interface Scenario {
  readonly script?: FakeDsmScript
  readonly answers?: readonly Answer[] | ((dsm: FakeDsm) => readonly Answer[])
  // The settings file: changes to the example, or null for a run without a settings file.
  readonly settings?: Readonly<Record<string, string | undefined>> | null
  readonly archivePlatform?: string
  readonly funnel?: boolean
  readonly noEngine?: boolean
  readonly check?: boolean
  readonly insecureTls?: boolean
  // What the two addresses answer, in the order the installer asks; true when the list runs out.
  readonly reach?: readonly boolean[]
}

// One NAS command run against the fake DSM, with stub docker and git, a fake reachability check and
// scripted answers. The work folder is made under a fresh temp folder of the test.
export function scenario(options: Scenario = {}) {
  const dsm = startFakeDsm(options.script ?? {}, archived)
  const platform = options.settings?.PLATFORM ?? exampleValues.get("PLATFORM") ?? ""
  stubTools({ platform, noEngine: options.noEngine ?? false, archive: imageArchive(archived, options.archivePlatform ?? platform) })
  const workRoot = mkdtempSync(join(tmpdir(), "nas-work-"))
  const file = join(mkdtempSync(join(tmpdir(), "nas-settings-")), "nas.env")
  if (options.settings !== null) {
    writeFileSync(file, nasSettings({ NAS_HOST: "127.0.0.1", DSM_PORT: dsm.port, DSM_CERT_NAME: dsm.serverName, ...options.settings }))
  }
  const io = terminal(typeof options.answers === "function" ? options.answers(dsm) : options.answers ?? signIn)
  const reach = [...(options.reach ?? [])]
  const probes: string[] = []
  const reachLayer = Layer.succeed(Reach, Reach.of({
    reachable: (url) => Effect.sync(() => {
      probes.push(url)
      return reach.shift() ?? true
    }),
  }))
  const run = deploy({
    configFile: options.settings === null ? Option.none() : Option.some(file),
    funnel: options.funnel ?? false,
    check: options.check ?? false,
    insecureTls: options.insecureTls ?? false,
  }, imageBuild, upgradeChecks).pipe(
    Effect.provide(Layer.mergeAll(BunServices.layer, deploymentLayer, io.layer, reachLayer)),
    Effect.provideService(ExtraCertificates, dsm.certificate),
    Effect.provideService(WorkRoot, workRoot),
    Effect.ensuring(Effect.promise(() => dsm.stop())),
  )
  const work = () => {
    const path = io.lines.find(line => line.startsWith("Munkamappa: "))?.slice("Munkamappa: ".length)
    if (!path?.startsWith(join(workRoot, config.output.workFolder) + "-")) throw new Error("Expected a private work folder")
    return path
  }
  return { dsm, io, run, file, probes, work, workRoot }
}

// The example settings with changes, as the last install stored them in the project folder.
export function storedSettings(changes: Readonly<Record<string, string | undefined>> = {}) {
  const result = validateNasConfig(config, parseEnvFile(nasSettings(changes)).values)
  if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
  return storedText(result.config)
}

// The project folder of an earlier install: the stored settings and its secret files.
export const installed = (changes: Readonly<Record<string, string | undefined>> = {}, extra: Readonly<Record<string, string>> = {}) => ({
  [nasDir]: { [config.output.settings]: storedSettings(changes), [config.output.postgresPassword]: "kept", [config.output.authEnv]: "BETTER_AUTH_SECRET=kept\n", [config.output.resticEnv]: "RESTIC_PASSWORD=kept\n", [config.output.tailscaleEnv]: "TS_AUTHKEY=fake-kept-desk\nTS_AUTHKEY2=fake-kept-html\n", ...extra },
})

// The calls in order, with the uploaded file name for uploads.
export const sequence = (dsm: FakeDsm) =>
  dsm.calls.map(({ api, method, params }) => api === "SYNO.FileStation.Upload" ? `upload ${params.file ?? ""}` : `${api} ${method}`)
