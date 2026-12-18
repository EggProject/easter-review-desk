import { isIP } from "node:net"
import { resolve } from "node:path"
import { BunServices } from "@effect/platform-bun"
import { Effect, Schema } from "effect"
import { CliConfig, Command, Flag } from "effect/cli"

const validHost = (host: string) =>
  (isIP(host) !== 0 && !host.includes("%")) || (host.length <= 253 &&
    URL.parse(`http://${host}`)?.hostname === host.toLowerCase() && host.split(".").every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))

const published = Schema.UndefinedOr(Schema.String.check(Schema.makeFilter((value: string) => {
  const url = URL.parse(value)
  if (!url || url.origin !== value || !["http:", "https:"].includes(url.protocol)) return false
  const host = url.hostname.replace(/^\[|\]$/g, "")
  return validHost(host) && host !== "0.0.0.0" && host !== "::" && url.port !== "0"
})))

const port = Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(
  Schema.decodeTo(Schema.NumberFromString),
).check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 65_535 }))

const configSchema = Schema.Struct({
  host: Schema.String.check(Schema.makeFilter(validHost)),
  deskOrigin: published,
  htmlOrigin: published,
  extensionId: Schema.UndefinedOr(Schema.String.check(Schema.isPattern(/^[a-p]{32}$/))),
  port,
  htmlPort: Schema.UndefinedOr(port),
  "data-dir": Schema.String.check(Schema.isPattern(/\S/), Schema.makeFilter((folder: string) => !folder.includes("\0"))),
}).check(
  Schema.makeFilter(({ deskOrigin, htmlOrigin }) =>
    !deskOrigin || !htmlOrigin || new URL(deskOrigin).host !== new URL(htmlOrigin).host),
  Schema.makeFilter(({ htmlPort, port, deskOrigin, htmlOrigin }) =>
    htmlPort === undefined || (htmlPort !== port && deskOrigin !== undefined && htmlOrigin !== undefined)),
)

export interface ServerConfig {
  readonly deskOrigin?: string
  readonly htmlOrigin?: string
  readonly extensionId?: string
  readonly host: string
  readonly port: number
  readonly htmlPort?: number
  readonly dataFolder: string
}

const command = Command.make("review-desk", {
  deskOrigin: Flag.String("desk-origin").pipe(Flag.withDefault(undefined)),
  htmlOrigin: Flag.String("html-origin").pipe(Flag.withDefault(undefined)),
  extensionId: Flag.String("extension-id").pipe(Flag.withDefault(undefined)),
  host: Flag.String("host").pipe(Flag.withDefault("127.0.0.1")),
  port: Flag.String("port").pipe(Flag.withDefault("3000")),
  htmlPort: Flag.String("html-port").pipe(Flag.withDefault(undefined)),
  "data-dir": Flag.String("data-dir"),
})

export const runServerCommand = <A, E, R>(
  args: ReadonlyArray<string>,
  run: (config: ServerConfig) => Effect.Effect<A, E, R>,
) => Command.runWith(command.pipe(Command.withHandler((input) =>
  Schema.decodeUnknownEffect(configSchema)(input).pipe(
    Effect.flatMap(({ host, port, htmlPort, "data-dir": folder, deskOrigin, htmlOrigin, extensionId }) => run({
      host, port, dataFolder: resolve(folder),
      ...(htmlPort !== undefined && { htmlPort }),
      ...(deskOrigin && { deskOrigin }),
      ...(htmlOrigin && { htmlOrigin }),
      ...(extensionId && { extensionId }),
    })),
    Effect.asVoid,
  ),
)), { version: "0.0.0" })(args).pipe(
  Effect.provide(CliConfig.layer({ builtIns: [] })),
  Effect.provide(BunServices.layer),
)
