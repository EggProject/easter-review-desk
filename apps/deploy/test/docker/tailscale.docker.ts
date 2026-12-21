import { execFileSync, spawn, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { createInterface } from "node:readline"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { fillTemplate } from "../../src/compose/fill.ts"
import { nasTemplateValues } from "../../src/compose/nas-values.ts"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { validateNasConfig } from "../../src/config/nas-config.ts"
import { source } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import { nasSettings } from "../support/nas-settings.ts"

const decodeEnv = Schema.decodeUnknownSync(Schema.Array(Schema.String))

// Reads the container log until a line contains the text; the log ends when the container stops.
const logLine = (container: string, text: string) => new Promise<string | undefined>((resolve) => {
  const logs = spawn("docker", ["logs", "--follow", container], { stdio: ["ignore", "pipe", "pipe"] })
  const lines = [createInterface({ input: logs.stdout }), createInterface({ input: logs.stderr })]
  let found: string | undefined
  for (const reader of lines) {
    reader.on("line", (line) => {
      if (found === undefined && line.includes(text)) {
        found = line
        logs.kill()
      }
    })
  }
  logs.on("close", () => { resolve(found) })
})

// Each node of the filled NAS template, started on the local engine. Its login server is a closed local port,
// so it reaches no Tailscale service: the check is that it starts and goes to the interactive login, keyless.
describe("the Tailscale node of the NAS template", () => {
  it.effect.each(["tailscale-desk", "tailscale-html"])("%s starts without an auth key and runs tailscale up for the interactive login", (service) => Effect.gen(function* () {
    const folder = mkdtempSync(join(tmpdir(), "rd-tailscale-"))
    const project = basename(folder).toLowerCase()
    const result = validateNasConfig(parseEnvFile(nasSettings({ PROJECT_NAME: project })).values)
    if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
    const values = { ...nasTemplateValues(result.config, "test"), NAS_DIR: folder }
    mkdirSync(join(folder, config.nas.serveFolder))
    writeFileSync(join(folder, config.nas.serveFolder, config.output.serveDesk),
      yield* fillTemplate(config.sources.serveDesk, readFileSync(source("serveDesk"), "utf8"), values))
    writeFileSync(join(folder, config.nas.serveFolder, config.output.serveHtml),
      yield* fillTemplate(config.sources.serveHtml, readFileSync(source("serveHtml"), "utf8"), values))
    writeFileSync(join(folder, "compose.yaml"), yield* fillTemplate(config.sources.nasCompose, readFileSync(source("nasCompose"), "utf8"), values))
    writeFileSync(join(folder, "login.yaml"), `services:\n  ${service}:\n    environment:\n      TS_EXTRA_ARGS: --login-server=http://127.0.0.1:9\n`)
    for (const name of [config.output.authEnv, config.output.resticEnv]) writeFileSync(join(folder, name), "")
    const compose = (...args: string[]) => execFileSync("docker", ["compose", "-f", "compose.yaml", "-f", "login.yaml", ...args],
      { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    try {
      compose("up", "-d", "--no-deps", service)
      const container = compose("ps", "-q", service).trim()
      const env = decodeEnv(JSON.parse(execFileSync("docker", ["inspect", "--format", "{{json .Config.Env}}", container], { encoding: "utf8" })))
      for (const key of config.secretKeys) expect(env.some((entry) => entry.startsWith(`${key}=`)), key).toBe(false)
      expect(env).toContain("TS_AUTH_ONCE=true")
      expect(yield* Effect.promise(() => logLine(container, "Running 'tailscale up'"))).toBeDefined()
    } finally {
      spawnSync("docker", ["compose", "-f", "compose.yaml", "-f", "login.yaml", "down", "--volumes", "--remove-orphans"], { cwd: folder })
    }
  }))
})
