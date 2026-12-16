import { execFileSync, spawn } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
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
    fixtureFolders: () => string[]
    log: string
  }
}>({
  // The process group owns even children that are still silent or have yet to publish a PID.
  launch: async ({}, use) => {
    const base = await mkdtemp(join(tmpdir(), "video-marks-serve-test-"))
    const log = join(base, "log")
    let pid: number | undefined
    try {
      await use((firstLine) => {
        const copy = join(base, "copy")
        const fixtureTmp = join(base, "tmp")
        const bin = join(base, "bin")
        const suite = "packages/test-kit/browser/video-marks"
        mkdirSync(join(copy, suite), { recursive: true })
        mkdirSync(join(copy, "packages/test-kit/src/browser"), { recursive: true })
        mkdirSync(fixtureTmp)
        mkdirSync(log)
        mkdirSync(bin)
        for (const file of [
          `${suite}/serve.ts`,
          `${suite}/fixture-source.ts`,
          "packages/test-kit/src/browser/compiler-runtime-alias.ts",
          "packages/test-kit/src/browser/service.ts",
        ]) {
          copyFileSync(join(repositoryRoot, file), join(copy, file))
        }
        symlinkSync(join(repositoryRoot, "apps"), join(copy, "apps"))
        symlinkSync(join(repositoryRoot, "node_modules"), join(copy, "node_modules"))
        symlinkSync(
          join(repositoryRoot, "packages/test-kit/node_modules"),
          join(copy, "packages/test-kit/node_modules")
        )

        const fakeBun = join(bin, "bun")
        writeFileSync(fakeBun, '#!/bin/sh\nexec "$REAL_BUN" "$FAKE_BUN_LOG/service.ts"\n')
        chmodSync(fakeBun, 0o755)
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
        const child = spawn(realBun, [join(copy, suite, "serve.ts")], {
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
          child.once("exit", resolve)
          child.once("error", reject)
        })
        pid = child.pid
        if (pid === undefined) throw new Error("missing launcher process id")
        return { pid, exited, fixtureFolders: () => tempFixtureFolders(fixtureTmp), log }
      })
    } finally {
      if (pid !== undefined && signalGroup(pid, 0)) {
        const group = pid
        writeFileSync(join(log, "release"), "")
        signalGroup(group, "SIGTERM")
        try {
          await expect.poll(() => signalGroup(group, 0)).toBe(false)
        } finally {
          if (signalGroup(group, "SIGKILL")) {
            await expect.poll(() => signalGroup(group, 0)).toBe(false)
          }
        }
      }
      await rm(base, { recursive: true, force: true })
    }
  },
})

test("a setup failure awaits the mark service shutdown before removing the fixture tree", async ({
  launch,
}) => {
  const { pid, exited, fixtureFolders, log } = launch("invalid JSON")
  await expect.poll(() => existsSync(join(log, "signaled"))).toBe(true)
  expect(fixtureFolders()).toHaveLength(1)

  writeFileSync(join(log, "release"), "")
  expect(await exited).toBe(1)
  await expect.poll(() => signalGroup(pid, 0)).toBe(false)
  expect(fixtureFolders()).toHaveLength(0)
})

test("an interruption before the first service line awaits shutdown before removing the fixture tree", async ({
  launch,
}) => {
  const { pid, exited, fixtureFolders, log } = launch("")
  await expect.poll(() => existsSync(join(log, "started"))).toBe(true)

  expect(signalGroup(pid, "SIGTERM")).toBe(true)
  await expect.poll(() => existsSync(join(log, "signaled"))).toBe(true)
  expect(fixtureFolders()).toHaveLength(1)

  writeFileSync(join(log, "release"), "")
  await exited
  await expect.poll(() => signalGroup(pid, 0)).toBe(false)
  expect(fixtureFolders()).toHaveLength(0)
})
