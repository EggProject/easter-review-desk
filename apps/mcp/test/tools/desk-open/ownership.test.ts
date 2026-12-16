import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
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
