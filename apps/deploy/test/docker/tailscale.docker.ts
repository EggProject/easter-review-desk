import { execFileSync, spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { describe, expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { Effect, Schema } from "effect"
import { fillTemplate } from "../../src/compose/fill.ts"
import { nasTemplateValues } from "../../src/compose/nas-values.ts"
import { parseEnvFile } from "../../src/config/env-file.ts"
import { validateNasConfig } from "../../src/config/nas-config.ts"
import { newBuilder } from "../../src/process/builder.ts"
import { source } from "../../src/paths.ts"
import { config } from "../../src/settings.ts"
import { nasSettings } from "../support/nas-settings.ts"
import { recordResource } from "./records.ts"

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
// so it reaches no Tailscale service: check the selected dummy key in the running process.
describe("the Tailscale node of the NAS template", () => {
  it.effect.each([
    { template: "nasPostgresCompose", service: "tailscale-desk" },
    { template: "nasPostgresCompose", service: "tailscale-html" },
  ] as const)("$template $service runs tailscale up with only its own one-off key", ({ template, service }) => Effect.gen(function* () {
    const folder = mkdtempSync(join(tmpdir(), "rd-tailscale-"))
    const project = newBuilder()
    const result = validateNasConfig(parseEnvFile(nasSettings({ PROJECT_NAME: project })).values)
    if (result._tag === "Invalid") throw new Error(JSON.stringify(result.problems))
    const values = { ...nasTemplateValues(result.config, "test"), NAS_DIR: folder }
    mkdirSync(join(folder, config.nas.serveFolder))
    writeFileSync(join(folder, config.nas.serveFolder, config.output.serveDesk),
      yield* fillTemplate(config.sources.serveDesk, readFileSync(source("serveDesk"), "utf8"), values))
    writeFileSync(join(folder, config.nas.serveFolder, config.output.serveHtml),
      yield* fillTemplate(config.sources.serveHtml, readFileSync(source("serveHtml"), "utf8"), values))
    writeFileSync(join(folder, "compose.yaml"), yield* fillTemplate(config.sources[template], readFileSync(source(template), "utf8"), values))
    writeFileSync(join(folder, "login.yaml"), `services:\n  ${service}:\n    environment:\n      TS_EXTRA_ARGS: --login-server=http://127.0.0.1:9\n`)
    for (const name of [config.output.authEnv, config.output.resticEnv]) writeFileSync(join(folder, name), "")
    writeFileSync(join(folder, config.output.tailscaleEnv), "TS_AUTHKEY=fake-desk\nTS_AUTHKEY2=fake-html\n")
    const compose = (...args: string[]) => execFileSync("docker", ["compose", "-p", project, "-f", "compose.yaml", "-f", "login.yaml", ...args],
      { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    const released = recordResource("tailscale", project)
    onTestFinished(() => {
      compose("down", "--volumes")
      released()
    })
    compose("up", "-d", "--no-deps", service)
    const container = compose("ps", "-q", service).trim()
    const env = decodeEnv(JSON.parse(execFileSync("docker", ["inspect", "--format", "{{json .Config.Env}}", container], { encoding: "utf8" })))
    const expected = service === "tailscale-desk" ? "fake-desk" : "fake-html"
    const other = service === "tailscale-desk" ? "fake-html" : "fake-desk"
    expect(env.join("\n")).not.toContain(other)
    expect(env).toContain("TS_AUTH_ONCE=true")
    expect(yield* Effect.promise(() => logLine(container, "Running 'tailscale up'"))).toBeDefined()
    const processEnv = compose("exec", "-T", service, "cat", "/proc/1/environ").split("\0")
    expect(processEnv).toContain(`TS_AUTHKEY=${expected}`)
    expect(processEnv.some((entry) => entry.startsWith("TS_AUTHKEY2="))).toBe(false)
  }))
})
