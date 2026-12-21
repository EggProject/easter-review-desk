import { Config, Effect } from "effect"
import { Command, Flag } from "effect/cli"
import { deploy } from "../deploy/run.ts"
import { config } from "../settings.ts"
import { secretArguments } from "./arguments.ts"

const nas = Command.make("nas", {
  config: Flag.String("config").pipe(
    Flag.withDescription("Választható beállítófájl (a repón kívül); ami hiányzik belőle, azt a telepítő megkérdezi"),
    Flag.withFallbackConfig(Config.String(config.configVariable)),
    Flag.optional,
  ),
  check: Flag.Boolean("check").pipe(Flag.withDefault(false), Flag.withDescription("Csak belépés, a projektmappa és a projekt állapota; nem változtat")),
  insecureTls: Flag.Boolean("insecure-tls").pipe(Flag.withDefault(false), Flag.withDescription("Üres DSM_CERT_NAME mellett tanúsítvány-ellenőrzés nélkül")),
}, ({ config: file, check, insecureTls }) => deploy({ configFile: file, check, insecureTls })).pipe(
  Command.withDescription("A Review Desk telepítése vagy frissítése egy Synology NAS Container Managerében"),
)

const root = Command.make("review-desk-deploy").pipe(Command.withSubcommands([nas]))

export const runCli = (args: readonly string[]) => {
  const refused = secretArguments(args)
  return refused === undefined ? Command.runWith(root, { version: config.version })(args) : Effect.fail(refused)
}
