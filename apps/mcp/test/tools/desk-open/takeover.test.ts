import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { claimProfile } from "../../../src/window/control/ownership.ts"
import { contactName, windowError } from "../../../src/window/control/protocol.ts"
import { observeOwnerWait } from "./observe-owner-wait.ts"

it.live("starts once after a closing owner removes its contact and releases its reservation", () =>
  Effect.promise(() => observeOwnerWait(async ({ open, watching, retry }) => {
    const profile = await mkdtemp(join(tmpdir(), "desk-owner-"))
    const sockets = await mkdtemp("/tmp/review-desk-window-")
    const unix = join(sockets, "focus")
    const contact = join(profile, contactName)
    const secondKnock = Promise.withResolvers<undefined>()
    const held = Promise.withResolvers<undefined>()
    let knocks = 0
    let release = claimProfile(profile)
    let opening: ReturnType<typeof open> | undefined
    const previous = Bun.serve({
      unix,
      fetch() {
        if (++knocks === 2) secondKnock.resolve(undefined)
        return Response.json("closed")
      },
    })
    try {
      expect(release).toBeDefined()
      await writeFile(contact, unix)
      opening = open({
        address: "http://127.0.0.1",
        profile,
        extensionPath: profile,
        executable: join(profile, "missing-chrome"),
      })
      const earlyReturn = opening.then(() => { throw new Error("Returned before waiting for the owner") })
      await Promise.race([secondKnock.promise, retry, earlyReturn])
      expect(knocks).toBe(2)
      await Promise.race([watching, retry, earlyReturn])
      expect(knocks).toBe(2)
      const closing = held.promise.then(async () => {
        await rm(contact)
        const available = claimProfile(profile)
        available?.()
        expect(available).toBeUndefined()
        release?.()
        release = undefined
      })
      held.resolve(undefined)
      await closing
      expect(await Promise.race([opening, retry])).toEqual(windowError("Hiba: a Review Desk felülete Chrome-ot kíván"))
      expect(knocks).toBe(2)
    } finally {
      release?.()
      await opening
      await previous.stop(true)
      await Promise.all([profile, sockets].map((path) => rm(path, { recursive: true, force: true })))
    }
  })))
