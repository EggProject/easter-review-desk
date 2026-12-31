import { spawnSync } from "node:child_process"
import { resolve } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import manifest from "../../../../package.json" with { type: "json" }

const run = (...args: string[]) => spawnSync(process.execPath, ["run", "help", ...args], {
  cwd: resolve(import.meta.dirname, "../../../.."), encoding: "utf8",
})

describe("repository command directory", () => {
  it("covers every root script in English and ends with the detailed usage", () => {
    const { status, stdout } = run()
    expect(status).toBe(0)
    for (const name of Object.keys(manifest.scripts)) expect(stdout).toContain(" " + name + " ")
    expect(stdout.match(/\bcheck:[a-z-]+/g)?.sort()).toEqual(
      Object.keys(manifest.scripts).filter((name) => name.startsWith("check:")).sort()
    )
    expect(stdout).toContain("Unavailable · verify:release-candidate")
    expect(stdout).toContain("Install or update")
    expect(stdout).not.toContain("--config")
    expect(stdout).not.toContain("\u001b")
    expect(stdout.trimEnd().endsWith("bun run help --parameters")).toBe(true)
  })

  it("shows localized installer and delegated options", () => {
    const { status, stdout } = run("--parameters", "--lang", "hu")
    expect(status).toBe(0)
    expect(stdout).toContain("A projekt parancsai")
    for (const flag of ["--config <fájl>", "--check", "--funnel", "--insecure-tls", "--filter", "--grep", "--parameters"]) {
      expect(stdout).toContain(flag)
    }
  })

  it("describes its own flags", () => {
    expect(run("--lang=hu", "--help").stdout).toContain("A parancsok paramétereinek")
  })

  it.each(["--lang=fr", "--unknown", "unexpected"])("rejects %s", (arg) => {
    const { status, stdout } = run(arg)
    expect(status).toBe(1)
    expect(stdout).toBe("")
  })
})
