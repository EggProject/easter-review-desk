import { execFileSync, spawn } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { startFakeDsm } from "../support/fake-dsm.ts"
import { nasSettings, exampleValues } from "../support/nas-settings.ts"
import { archived, password } from "../support/deploy-run.ts"

const main = fileURLToPath(new URL("../../src/main.ts", import.meta.url))

// The real command in its own process: answers arrive on stdin only after each question is printed.
function runCommand(args: readonly string[]) {
  const child = spawn(process.execPath, [main, "deploy:synology", "--lang", "hu", ...args], { stdio: ["pipe", "pipe", "pipe"] })
  let output = ""
  const waiters: { text: string; resolve: () => void }[] = []
  const collect = (chunk: Buffer) => {
    output += chunk.toString()
    for (const waiter of waiters.splice(0)) {
      if (output.includes(waiter.text)) waiter.resolve()
      else waiters.push(waiter)
    }
  }
  child.stdout.on("data", collect)
  child.stderr.on("data", collect)
  const printed = (text: string) => new Promise<void>((resolve) => {
    if (output.includes(text)) resolve()
    else waiters.push({ text, resolve })
  })
  const exited = new Promise<number | null>((resolve) => child.on("close", resolve))
  return { child, printed, exited, output: () => output }
}

describe("the DSM password", () => {
  it.effect("reaches only the DSM: not the process list, not the output", () => Effect.promise(async () => {
    const dsm = startFakeDsm({ project: { id: "c0ffee-project", name: exampleValues.get("PROJECT_NAME") ?? "" } }, archived)
    try {
      const file = join(mkdtempSync(join(tmpdir(), "nas-settings-")), "nas.env")
      writeFileSync(file, nasSettings({ NAS_HOST: "127.0.0.1", DSM_PORT: dsm.port, DSM_CERT_NAME: "" }))
      const run = runCommand(["--config", file, "--check", "--insecure-tls"])
      await run.printed("DSM-felhasználó")
      run.child.stdin.write("admin\n")
      await run.printed("DSM-jelszó")
      run.child.stdin.write(`${password}\n`)
      await run.printed("Kétlépcsős kód")
      const pid = run.child.pid
      if (pid === undefined) throw new Error("Missing installer process")
      const processes = execFileSync("ps", ["-ww", "-p", String(pid), "-o", "command="], { encoding: "utf8" })
      expect(processes).toContain(main)
      expect(processes).not.toContain(password)
      run.child.stdin.end("\n")
      expect(await run.exited).toBe(0)
      expect(run.output()).toContain("Ellenőrzés kész; nem változtattam semmit.")
      expect(run.output()).toContain("Figyelem: --insecure-tls, a DSM tanúsítványát nem ellenőrzöm.")
      expect(run.output()).not.toContain(password)
      expect(dsm.calls.find(({ method }) => method === "login")?.params.passwd).toBe(password)
    } finally {
      await dsm.stop()
    }
  }))

  it.effect("a secret on the command line stops the command with the key's name before any question", () => Effect.promise(async () => {
    const run = runCommand(["--ts-authkey", "tskey-auth-0123456789"])
    expect(await run.exited).toBe(65)
    expect(run.output()).toContain("TS_AUTHKEY: titkot nem lehet megadni")
    expect(run.output()).not.toContain("NAS_HOST")
  }))
})
