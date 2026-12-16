import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { it } from "@effect/vitest"
import { Effect } from "effect"
import { expect } from "vitest"
import { claimProfile } from "../../../src/window/control/ownership.ts"

it.live("reserves a profile until release and allows another profile to open independently", () =>
  Effect.promise(async () => {
    const first = await mkdtemp(join(tmpdir(), "desk-owner-"))
    const second = await mkdtemp(join(tmpdir(), "desk-owner-"))
    try {
      const releaseFirst = claimProfile(first)
      try {
        expect(releaseFirst).toBeDefined()
        expect(claimProfile(first)).toBeUndefined()
        const releaseSecond = claimProfile(second)
        expect(releaseSecond).toBeDefined()
        releaseSecond?.()
      } finally {
        releaseFirst?.()
      }
      const reopened = claimProfile(first)
      expect(reopened).toBeDefined()
      reopened?.()
    } finally {
      await Promise.all([first, second].map((path) => rm(path, { recursive: true, force: true })))
    }
  }))

it.live("releases the profile reservation when its owner is killed with SIGKILL", () =>
  Effect.promise(async () => {
    const profile = await mkdtemp(join(tmpdir(), "desk-owner-"))
    const entry = fileURLToPath(new URL("hold-profile.ts", import.meta.url))
    const owner = spawn(process.execPath, [entry, profile], { stdio: ["pipe", "pipe", "inherit"] })
    const closed = once(owner, "close")
    const lines = createInterface({ input: owner.stdout })
    try {
      const { value } = await lines[Symbol.asyncIterator]().next()
      expect(value).toBe("claimed")
      const busy = claimProfile(profile)
      busy?.()
      expect(busy).toBeUndefined()
      expect(owner.kill("SIGKILL")).toBe(true)
      expect(await closed).toEqual([null, "SIGKILL"])
      const reopened = claimProfile(profile)
      reopened?.()
      expect(reopened).toBeDefined()
    } finally {
      lines.close()
      owner.kill("SIGKILL")
      await closed
      await rm(profile, { recursive: true, force: true })
    }
  }))
