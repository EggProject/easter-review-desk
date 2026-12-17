import { isIP } from "node:net"
import { resolve } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { CliConfig, Command, Flag } from "effect/cli"

const configSchema = Schema.Struct({
  host: Schema.String.check(Schema.makeFilter((host: string) =>
    isIP(host) !== 0 || (host.length <= 253 && host.split(".").every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))),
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

const command = Command.make("review-desk", {
  host: Flag.String("host").pipe(Flag.withDefault("127.0.0.1")),
  port: Flag.String("port").pipe(Flag.withDefault("3000")),
  "data-dir": Flag.String("data-dir"),
})

export const runServerCommand = <A, E, R>(
  args: ReadonlyArray<string>,
  run: (config: ServerConfig) => Effect.Effect<A, E, R>,
) => Command.runWith(command.pipe(Command.withHandler((input) =>
  Schema.decodeUnknownEffect(configSchema)(input).pipe(
    Effect.flatMap(({ host, port, "data-dir": folder }) => run({ host, port, dataFolder: resolve(folder) })),
    Effect.asVoid,
  ),
)), { version: "0.0.0" })(args).pipe(
  Effect.provide(CliConfig.layer({ builtIns: [] })),
  Effect.provide(BunServices.layer),
)
