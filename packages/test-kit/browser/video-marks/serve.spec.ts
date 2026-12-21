import { suite } from "./config.ts"
import { execFileSync, spawn } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  watch,
  mkdirSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test as baseTest } from "@playwright/test"

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url))

function signalGroup(pid: number, signal: NodeJS.Signals | 0): boolean {
  try {
    process.kill(-pid, signal)
    return true
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") {
      return false
    }
    throw error
  }
}

function tempFixtureFolders(folder: string): string[] {
  return readdirSync(folder).filter((name) =>
    name.startsWith("video-marks-fixture-")
  )
}

const test = baseTest.extend<{
  launch: (firstLine: string) => {
    pid: number
    exited: Promise<number | null>
    started: Promise<void>
    signaled: Promise<void>
    fixtureFolders: () => string[]
    log: string
  }
}>({
  // The process group owns even children that are still silent or have yet to publish a PID.
  launch: async ({}, use) => {
    const base = await mkdtemp(join(tmpdir(), "video-marks-serve-test-"))
    const log = join(base, "log")
    let pid: number | undefined
    let closed: Promise<number | null> | undefined
    try {
      await use((firstLine) => {
        const copy = join(base, "copy")
        const fixtureTmp = join(base, "tmp")
        const bin = join(base, "bin")
        const suiteDir = "packages/test-kit/browser/video-marks"
        mkdirSync(join(copy, suiteDir), { recursive: true })
        mkdirSync(join(copy, "packages/test-kit/src/browser"), { recursive: true })
        mkdirSync(join(copy, "packages/test-kit/config"))
        mkdirSync(fixtureTmp)
        mkdirSync(log)
        mkdirSync(bin)
        for (const file of [
          `${suiteDir}/serve.ts`,
          `${suiteDir}/config.ts`,
          "packages/test-kit/config/shared.json",
          "packages/test-kit/config/video-marks.json",
          "packages/test-kit/src/config.ts",
          `${suiteDir}/fixture-source.ts`,
          "packages/test-kit/src/browser/compiler-runtime-alias.ts",
          "packages/test-kit/src/browser/service.ts",
          "packages/test-kit/src/guards.ts",
        ]) {
          copyFileSync(join(repositoryRoot, file), join(copy, file))
        }
        symlinkSync(join(repositoryRoot, "scripts"), join(copy, "scripts"))
        symlinkSync(join(repositoryRoot, "apps"), join(copy, "apps"))
        symlinkSync(join(repositoryRoot, "node_modules"), join(copy, "node_modules"))
        symlinkSync(
          join(repositoryRoot, "packages/test-kit/node_modules"),
          join(copy, "packages/test-kit/node_modules")
        )

        const fakeBun = join(bin, "bun")
        writeFileSync(fakeBun, '#!/bin/sh\nexec "$REAL_BUN" "$FAKE_BUN_LOG/service.ts"\n')
        chmodSync(fakeBun, suite.executableMode)
        writeFileSync(join(log, "service.ts"), `
import { existsSync, watch, writeFileSync } from "node:fs"
import { join } from "node:path"
const log = import.meta.dir
let stopping = false
function stopIfReleased() {
  if (stopping && existsSync(join(log, "release"))) process.exit(0)
}
watch(log, stopIfReleased)
process.on("SIGTERM", () => {
  stopping = true
  writeFileSync(join(log, "signaled"), "")
  stopIfReleased()
})
writeFileSync(join(log, "started"), "")
if (${JSON.stringify(firstLine)} !== "") console.log(${JSON.stringify(firstLine)})
`)
        const realBun = execFileSync("sh", ["-c", "command -v bun"], {
          encoding: "utf8",
        }).trim()
        const started = Promise.withResolvers<undefined>()
        const signaled = Promise.withResolvers<undefined>()
        const watcher = watch(log, () => {
          if (existsSync(join(log, "started"))) started.resolve(undefined)
          if (existsSync(join(log, "signaled"))) signaled.resolve(undefined)
        })
        const child = spawn(realBun, [join(copy, suiteDir, "serve.ts")], {
          cwd: copy,
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH ?? ""}`,
            REAL_BUN: realBun,
            FAKE_BUN_LOG: log,
            TMPDIR: fixtureTmp,
          },
          stdio: "ignore",
          detached: true,
        })
        const exited = new Promise<number | null>((resolve, reject) => {
          child.once("close", resolve)
          child.once("error", reject)
        })
        child.once("close", () => { watcher.close() })
        closed = exited
        pid = child.pid
        if (pid === undefined) throw new Error("missing launcher process id")
        return { pid, exited, started: started.promise, signaled: signaled.promise, fixtureFolders: () => tempFixtureFolders(fixtureTmp), log }
      })
    } finally {
      if (pid !== undefined && signalGroup(pid, 0)) {
        const group = pid
        writeFileSync(join(log, "release"), "")
        signalGroup(group, "SIGTERM")
        await closed
        if (signalGroup(group, 0)) signalGroup(group, "SIGKILL")
        expect(signalGroup(group, 0)).toBe(false)
      }
      await rm(base, { recursive: true, force: true })
    }
  },
})

test("a setup failure awaits the mark service shutdown before removing the fixture tree", async ({
  launch,
}) => {
  const { pid, exited, signaled, fixtureFolders, log } = launch("invalid JSON")
  await signaled
  expect(existsSync(join(log, "signaled"))).toBe(true)
  expect(fixtureFolders()).toHaveLength(1)

  writeFileSync(join(log, "release"), "")
  expect(await exited).toBe(1)
  expect(signalGroup(pid, 0)).toBe(false)
  expect(fixtureFolders()).toHaveLength(0)
})

test("an interruption before the first service line awaits shutdown before removing the fixture tree", async ({
  launch,
}) => {
  const { pid, exited, started, signaled, fixtureFolders, log } = launch("")
  await started
  expect(existsSync(join(log, "started"))).toBe(true)

  expect(signalGroup(pid, "SIGTERM")).toBe(true)
  await signaled
  expect(existsSync(join(log, "signaled"))).toBe(true)
  expect(fixtureFolders()).toHaveLength(1)

  writeFileSync(join(log, "release"), "")
  await exited
  expect(signalGroup(pid, 0)).toBe(false)
  expect(fixtureFolders()).toHaveLength(0)
})
