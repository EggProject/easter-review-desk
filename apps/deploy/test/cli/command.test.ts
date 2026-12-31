import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { command } from "@easter-review-desk/deployment-settings/cli"
import { config } from "../../src/operations.ts"

const main = fileURLToPath(new URL("../../src/main.ts", import.meta.url))
const run = (args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync(process.execPath, [main, "deploy:synology", ...args], {
    input: "", encoding: "utf8", env: { ...process.env, NO_COLOR: "1", ...env },
  })

describe("the NAS command", () => {
  it.each(["deployment-settings", "image-build", "upgrade-checks"])("loads %s without the CLI libraries", name => {
    const result = spawnSync(process.execPath, ["--eval", String.raw`
      Bun.plugin({
        name: "unavailable CLI libraries",
        setup(builder) {
          builder.onResolve({ filter: /^(commander|@inquirer\/prompts)$/ }, ({ path }) => {
            throw new Error("Interactive dependency imported: " + path)
          })
        },
      })
      await import(process.argv.at(-1))
    `, `@easter-review-desk/${name}/${name}`], { encoding: "utf8" })
    expect(result.status, result.stderr).toBe(0)
  })

  it("only requests public access on an explicit Funnel switch", () => {
    expect(command(config, ["deploy:synology"], undefined)).toEqual({
      language: "en",
      operation: { kind: "deploy", options: { configFile: Option.none(), check: false, insecureTls: false, funnel: false } },
    })
    expect(command(config, ["deploy:synology", "--", "--lang=hu", "--funnel", "--insecure-tls"], "settings")).toEqual({
      language: "hu",
      operation: { kind: "deploy", options: { configFile: Option.some("settings"), check: false, insecureTls: true, funnel: true } },
    })
  })

  it("reports a missing prerequisite before asking for credentials", () => {
    const empty = mkdtempSync(join(tmpdir(), "nas-missing-tools-"))
    try {
      const result = run(["--lang=hu"], { PATH: empty, [config.configVariable]: undefined })
      expect(result.status, result.stderr).toBe(2)
      expect(result.stderr).toContain("git parancs nem indítható")
      expect(result.stdout).toBe("")
    } finally {
      rmSync(empty, { recursive: true, force: true })
    }
  })

  it.each([
    { args: ["--help"], heading: "Usage", options: "Options" },
    { args: ["--", "--lang", "hu", "--help"], heading: "Használat", options: "Kapcsolók" },
    { args: ["--help", "--lang=hu"], heading: "Használat", options: "Kapcsolók" },
  ])("prints $heading without reading settings or changing the work folder", ({ args, heading, options }) => {
    const root = mkdtempSync(join(tmpdir(), "nas-help-"))
    try {
      const work = join(root, config.output.workFolder)
      mkdirSync(work)
      writeFileSync(join(work, "keep"), "unchanged")
      const result = run(args, { TMPDIR: root, [config.configVariable]: join(root, "missing.env") })
      expect(result.status).toBe(0)
      expect(result.stderr).toBe("")
      expect(result.stdout).toContain(`${heading}: bun run deploy:synology [${options}]`)
      for (const flag of ["--config", "--lang", "--help", "--version", "--check", "--funnel", "--insecure-tls"]) {
        expect(result.stdout).toContain(flag)
      }
      expect(result.stdout).not.toContain("\u001b")
      expect(readdirSync(root)).toEqual([config.output.workFolder])
      expect(readdirSync(work)).toEqual(["keep"])
      expect(readFileSync(join(work, "keep"), "utf8")).toBe("unchanged")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it.each([["--lang=fr"], ["--lang"], ["--lang", "invalid", "--help"]])("rejects invalid language %#", (...args) => {
    const result = run(args)
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/--lang.*en.*hu/)
    expect(result.stdout).toBe("")
  })

  it("uses the external settings file from the environment unless --config overrides it", () => {
    const root = mkdtempSync(join(tmpdir(), "nas-config-"))
    try {
      const env = { [config.configVariable]: join(root, "from-env") }
      const fallback = run(["--check"], env)
      expect(fallback.status).toBe(65)
      expect(fallback.stderr).toContain("from-env")
      const explicit = run(["--config", join(root, "explicit"), "--check"], env)
      expect(explicit.status).toBe(65)
      expect(explicit.stderr).toContain("explicit")
      expect(explicit.stderr).not.toContain("from-env")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("refuses the second auth key without echoing its value", () => {
    const result = run(["--ts-authkey2=dummy-test-secret"])
    expect(result.status).toBe(65)
    expect(result.stderr).toContain("TS_AUTHKEY2")
    expect(result.stderr).not.toContain("dummy-test-secret")
    expect(result.stdout).toBe("")
  })
})
