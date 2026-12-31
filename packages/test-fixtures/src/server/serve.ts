import { Effect } from "effect"
import { HttpServer } from "effect/http"

export const announce = (message: object) =>
  Effect.sync(() => { console.log(JSON.stringify(message)) }).pipe(Effect.andThen(Effect.never))

export const serve = HttpServer.addressFormattedWith(url => announce({ url }))
