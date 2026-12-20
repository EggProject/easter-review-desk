import { resolve } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { CliConfig, Command, Flag } from "effect/cli"
import { compatible, hostName, portNumber, publishedOrigin, config as settings } from "../config.ts"

const published = Schema.UndefinedOr(publishedOrigin(settings.protocols, settings.wildcards))
const port = Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(
  Schema.decodeTo(Schema.NumberFromString), Schema.decodeTo(portNumber),
)

const configSchema = Schema.Struct({
  host: hostName,
  deskOrigin: published,
  htmlOrigin: published,
  port,
  htmlPort: Schema.UndefinedOr(port),
  "data-dir": Schema.String.check(Schema.isPattern(/\S/), Schema.makeFilter((folder: string) => !folder.includes("\0"))),
}).check(Schema.makeFilter(compatible))

export interface ServerConfig {
  readonly deskOrigin?: string
  readonly htmlOrigin?: string
  readonly host: string
  readonly port: number
  readonly htmlPort?: number
  readonly dataFolder: string
}

const { listener } = settings
const command = Command.make("review-desk", {
  deskOrigin: Flag.String("desk-origin").pipe(Flag.withDefault(listener.deskOrigin ?? undefined)),
  htmlOrigin: Flag.String("html-origin").pipe(Flag.withDefault(listener.htmlOrigin ?? undefined)),
  host: Flag.String("host").pipe(Flag.withDefault(listener.host)),
  port: Flag.String("port").pipe(Flag.withDefault(String(listener.port))),
  htmlPort: Flag.String("html-port").pipe(Flag.withDefault(listener.htmlPort?.toString())),
  "data-dir": Flag.String("data-dir"),
})

export const runServerCommand = <A, E, R>(
  args: ReadonlyArray<string>,
  run: (config: ServerConfig) => Effect.Effect<A, E, R>,
) => Command.runWith(command.pipe(Command.withHandler((input) =>
  Schema.decodeUnknownEffect(configSchema)(input).pipe(
    Effect.flatMap(({ host, port, htmlPort, "data-dir": folder, deskOrigin, htmlOrigin }) => run({
      host, port, dataFolder: resolve(folder),
      ...(htmlPort !== undefined && { htmlPort }),
      ...(deskOrigin && { deskOrigin }),
      ...(htmlOrigin && { htmlOrigin }),
    })),
    Effect.asVoid,
  ),
)), { version: settings.version })(args).pipe(
  Effect.provide(CliConfig.layer({ builtIns: [] })),
  Effect.provide(BunServices.layer),
)
