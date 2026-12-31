import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { once } from "node:events"
import { Socket } from "node:net"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { uploadBundle } from "./bundle.ts"
import { withHtmlListeners } from "./listeners.ts"

for (const listener of ["desk", "html"] as const) {
  it.live(`closes the ${listener} listener with an incomplete request still open`, () =>
    Effect.scoped(Effect.gen(function* () {
      const socket = yield* Effect.acquireRelease(
        Effect.sync(() => new Socket()),
        (client) => Effect.sync(() => { client.destroy() }),
      )
      const closed = once(socket, "close").then(() => true, () => false)

      yield* withHtmlListeners((folder, desk, html) => Effect.gen(function* () {
        const stored = yield* uploadBundle(folder, desk)
        const url = listener === "desk"
          ? new URL(`/fixture/state/${stored.reviewId}`, desk)
          : new URL(bundlePath(stored.reviewId, stored.round, "index.html"), html)
        const read = Effect.promise(async () => {
          const response = await fetch(url, { headers: { connection: "close" } })
          expect(response.status).toBe(200)
          return await response.text()
        })
        const body = yield* read
        if (listener === "html") expect(body).toBe(stored.html)
        else expect(body).toContain(stored.reviewId)

        yield* Effect.promise(async () => {
          const connected = once(socket, "connect")
          socket.connect(Number(url.port), url.hostname)
          await connected
          await new Promise<void>((resolve, reject) => {
            socket.write(`GET ${url.pathname} HTTP/1.1\r\nHost: ${url.host}\r\n`, (error) => {
              if (error) reject(error)
              else resolve()
            })
          })
        })
        expect(yield* read).toBe(body)
        expect(socket.destroyed).toBe(false)
      }))

      expect(yield* Effect.promise(() => closed)).toBe(true)
    })))
}
