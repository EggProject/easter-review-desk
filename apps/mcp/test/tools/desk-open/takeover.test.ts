import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { claimProfile } from "../../../src/window/control/ownership.ts"
import { contactName, windowError } from "../../../src/window/control/protocol.ts"
import { observeOwnerWait } from "./observe-owner-wait.ts"

it.live("starts once after a closing owner removes its contact and releases its reservation", () =>
  observeOwnerWait(async ({ open, watching, retry }, signal) => {
    const profile = await mkdtemp(join(tmpdir(), "desk-owner-"))
    const sockets = await mkdtemp("/tmp/review-desk-window-")
    const unix = join(sockets, "focus")
    const contact = join(profile, contactName)
    const secondKnock = Promise.withResolvers<undefined>()
    const held = Promise.withResolvers<undefined>()
    const interrupted = Promise.withResolvers<never>()
    const abort = () => { interrupted.reject(new Error("Owner wait interrupted")) }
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
      signal.throwIfAborted()
      signal.addEventListener("abort", abort, { once: true })
      opening = open({
        address: "http://127.0.0.1",
        profile,
        extensionPath: profile,
        executable: join(profile, "missing-chrome"),
      })
      const earlyReturn = opening.then(() => { throw new Error("Returned before waiting for the owner") })
      await Promise.race([secondKnock.promise, retry, earlyReturn, interrupted.promise])
      expect(knocks).toBe(2)
      await Promise.race([watching, retry, earlyReturn, interrupted.promise])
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
      expect(await Promise.race([opening, retry, interrupted.promise])).toEqual(windowError("Hiba: a Review Desk felülete Chrome-ot kíván"))
      expect(knocks).toBe(2)
    } finally {
      signal.removeEventListener("abort", abort)
      release?.()
      await previous.stop(true)
      await opening
      await Promise.all([profile, sockets].map((path) => rm(path, { recursive: true, force: true })))
    }
  }))
