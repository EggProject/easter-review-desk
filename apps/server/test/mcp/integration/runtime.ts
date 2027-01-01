import { config } from "../../../src/settings.ts"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { arrivalDeadlineMs } from "@easter-review-desk/event-delivery/arrival"
import { openDeskProcess, openProcess } from "../../runtime/process.ts"
import { instant } from "../tools/follow/stimuli.ts"


const pending = Schema.Struct({ pending: Schema.Array(Schema.Int) })
const decodeTick = Schema.decodeUnknownSync(Schema.Struct({ timestamp: Schema.Int, after: Schema.Array(Schema.Int) }))
const startWith = (open: typeof openDeskProcess) => Effect.fnUntraced(function* (folder: string, minute: number, entry: URL) {
  let now = Date.parse(instant(minute))
  let tick = Promise.withResolvers<unknown>()
  let scheduled = Promise.withResolvers<readonly number[]>()
  const { url, child, credentials } = yield* open(folder, entry, [String(now)], (message) => {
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
    address: { protocolVersion: config.mcp.protocolVersion, origin: url.origin, cookie: credentials.deskCookie, token: credentials.token },
    advance: async (to: number) => {
      now = Date.parse(instant(to))
      await setTime(now)
    },
    // review_send waits for a Desk report until the arrival deadline on the server clock, which moves only
    // when the test moves it: wait for that timeout to be scheduled, then move past it.
    settle: async <A>(call: Promise<A>) => {
      const deadline = now + arrivalDeadlineMs
      expect(await Promise.race([scheduled.promise, call.then((value) => { throw new Error(JSON.stringify(value)) })])).toContain(deadline)
      scheduled = Promise.withResolvers<readonly number[]>()
      now = deadline
      await setTime(now)
      return await call
    },
  }
})

export const start = startWith(openProcess)
export const startTransient = startWith(openDeskProcess)
