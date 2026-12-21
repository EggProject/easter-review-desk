import { Config } from "effect"
import { Command, Flag } from "effect/cli"
import { deploy } from "../deploy/run.ts"
import { config } from "../settings.ts"

const nas = Command.make("nas", {
  config: Flag.String("config").pipe(
    Flag.withDescription("A NAS-beállítófájl útja (a repón kívül)"),
    Flag.withFallbackConfig(Config.String(config.configVariable)),
  ),
  check: Flag.Boolean("check").pipe(Flag.withDefault(false), Flag.withDescription("Csak belépés és a projekt állapota; nem változtat")),
  noBuild: Flag.Boolean("no-build").pipe(Flag.withDefault(false), Flag.withDescription("A csomag meglévő image-ével")),
  insecureTls: Flag.Boolean("insecure-tls").pipe(Flag.withDefault(false), Flag.withDescription("Üres DSM_CERT_NAME mellett tanúsítvány-ellenőrzés nélkül")),
}, ({ config: file, check, noBuild, insecureTls }) => deploy({ configFile: file, check, build: !noBuild, insecureTls })).pipe(
  Command.withDescription("A Review Desk telepítése vagy frissítése egy Synology NAS Container Managerében"),
)

const root = Command.make("review-desk-deploy").pipe(Command.withSubcommands([nas]))

export const runCli = (args: readonly string[]) => Command.runWith(root, { version: config.version })(args)
