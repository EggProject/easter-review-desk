import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { arrivalDeadlineMs } from "../../../server/src/events/arrival.ts"
import { openProcess } from "../../../server/test/runtime/process.ts"
import { instant } from "../tools/follow/stimuli.ts"
import { withMcp, type Rpc } from "./wire.ts"

const pending = Schema.Struct({ pending: Schema.Array(Schema.Int) })
const decodeTick = Schema.decodeUnknownSync(Schema.Struct({ timestamp: Schema.Int, after: Schema.Array(Schema.Int) }))
export const start = Effect.fnUntraced(function* (folder: string, minute: number, entry: URL) {
  let now = Date.parse(instant(minute))
  let tick = Promise.withResolvers<unknown>()
  let scheduled = Promise.withResolvers<readonly number[]>()
  const { url, child } = yield* openProcess(folder, entry, [String(now)], (message) => {
    if (Schema.is(pending)(message)) {
      if (message.pending.includes(now + arrivalDeadlineMs)) scheduled.resolve(message.pending)
    } else tick.resolve(message)
  })
  const setTime = async (timestamp: number) => {
    tick = Promise.withResolvers<unknown>()
    child.send(timestamp)
    const reply = decodeTick(await tick.promise)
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
      expect(await scheduled.promise).toContain(deadline)
      scheduled = Promise.withResolvers<readonly number[]>()
      now = deadline
      await setTime(now)
      return await call
    },
  }
})

export async function mcpCall(address: string, folder: string, run: (rpc: Rpc) => Promise<void>, mcp?: string) {
  await withMcp(address, folder, "worker-27", run, mcp)
}
