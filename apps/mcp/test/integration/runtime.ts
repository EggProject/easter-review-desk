import { expect } from "@effect/vitest"
import { Effect } from "effect"
import { arrivalDeadlineMs } from "../../../server/src/events/arrival.ts"
import { openProcess } from "../../../server/test/runtime/process.ts"
import { instant } from "../tools/follow/stimuli.ts"
import { withMcp, type Rpc } from "./wire.ts"

const clockEntry = new URL("../../../server/test/runtime/clock-entry.ts", import.meta.url)
export const start = Effect.fnUntraced(function* (folder: string, minute: number = 0, entry: URL = clockEntry) {
  let tick = Promise.withResolvers<unknown>()
  const { url, child } = yield* openProcess(folder, entry, [String(Date.parse(instant(minute)))], (message) => { tick.resolve(message) })
  let now = Date.parse(instant(minute))
  const setTime = async (timestamp: number) => {
    tick = Promise.withResolvers<unknown>()
    child.send(timestamp)
    const reply = await tick.promise
    expect(reply).toMatchObject({ timestamp })
    return reply
  }
  return {
    address: url.origin,
    advance: async (to: number) => {
      now = Date.parse(instant(to))
      await setTime(now)
    },
    // review_send waits for a Desk report until the arrival deadline on the server clock, which moves only
    // when the test moves it: wait for that timeout to be scheduled, then move past it.
    settle: async <A>(call: Promise<A>) => {
      const deadline = now + arrivalDeadlineMs
      await expect.poll(async () => (await setTime(now) as { after: Array<number> }).after).toContain(deadline)
      now = deadline
      await setTime(now)
      return await call
    },
  }
})

export async function mcpCall(address: string, folder: string, run: (rpc: Rpc) => Promise<void>, mcp?: string) {
  await withMcp(address, folder, "worker-27", run, mcp)
}
