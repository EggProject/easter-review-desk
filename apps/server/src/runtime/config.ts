import { isIP } from "node:net"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { Effect, Schema } from "effect"

const configSchema = Schema.Struct({
  host: Schema.String.check(Schema.makeFilter((host: string) =>
    isIP(host) !== 0 || /^(?=.{1,253}$)[a-z0-9]+(?:[.-][a-z0-9]+)*$/i.test(host),
  )),
  port: Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(
    Schema.decodeTo(Schema.NumberFromString),
  ).check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 65_535 })),
  "data-dir": Schema.String.check(Schema.isPattern(/\S/), Schema.makeFilter((folder: string) => !folder.includes("\0"))),
})

export interface ServerConfig {
  readonly host: string
  readonly port: number
  readonly dataFolder: string
}

export const readConfig = (args: string[]) => Effect.try({
  try: () => parseArgs({
    args,
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string", default: "3000" },
      "data-dir": { type: "string" },
    },
  }).values,
  catch: (cause) => new Error("Invalid server arguments", { cause }),
}).pipe(
  Effect.flatMap(Schema.decodeUnknownEffect(configSchema)),
  Effect.map(({ host, port, "data-dir": folder }): ServerConfig => ({ host, port, dataFolder: resolve(folder) })),
)
