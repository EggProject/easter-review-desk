import { expect, it } from "@effect/vitest"
import { Client, Pool } from "pg"
import { afterEach, vi } from "vitest"
import { writeUser } from "../src/auth/preferences/interrupt-update.ts"

afterEach(() => {
  vi.restoreAllMocks()
})

// Only the promise overloads are used by the control connection.
const client: {
  connect(): Promise<unknown>
  query(text: string, values: number[]): Promise<unknown>
  end(): Promise<void>
} = Client.prototype

for (const outcome of ["cancelled", "control disconnected"]) {
  it(`keeps the active connection checked out through cleanup when ${outcome}`, async () => {
    const logs = (["error", "warn", "log"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined))
    const pool = new Pool()
    const controller = new AbortController()
    const update = Promise.withResolvers<string>()
    const started = Promise.withResolvers<Client>()
    const command = Promise.withResolvers<undefined>()
    const closing = Promise.withResolvers<undefined>()
    const closed = Promise.withResolvers<undefined>()
    const events: string[] = []
    vi.spyOn(client, "connect").mockResolvedValue(undefined)
    const query = vi.spyOn(client, "query").mockImplementation(function (this: Client) {
      started.resolve(this)
      return command.promise
    })
    vi.spyOn(client, "end").mockImplementation(async () => {
      closing.resolve(undefined)
      await closed.promise
      events.push("closed")
    })
    const writing = writeUser(controller.signal, pool, 9001, () => update.promise)
      .finally(() => { events.push("released") })
    controller.abort()
    const control = await started.promise
    const failure = new Error("control disconnected")
    try {
      expect(query).toHaveBeenCalledExactlyOnceWith("SELECT pg_cancel_backend($1)", [9001])
      if (outcome === "cancelled") {
        command.resolve(undefined)
        update.reject(new Error("active write cancelled"))
      } else {
        expect(control.emit("error", failure)).toBe(true)
        command.reject(failure)
        update.resolve("saved")
      }
      await closing.promise
      expect(events).toEqual([])
      closed.resolve(undefined)
      if (outcome === "cancelled") await expect(writing).rejects.toThrow("active write cancelled")
      else await expect(writing).resolves.toBe("saved")
      expect(events).toEqual(["closed", "released"])
      expect(() => { controller.signal.throwIfAborted() }).toThrow()
      for (const log of logs) expect(log).not.toHaveBeenCalled()
    } finally {
      command.resolve(undefined)
      update.resolve("released")
      closed.resolve(undefined)
      await Promise.allSettled([writing, pool.end()])
    }
  })
}
