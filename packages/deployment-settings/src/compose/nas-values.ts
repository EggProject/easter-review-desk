import type { NasConfig } from "../config/nas-config.ts"
import type { Settings } from "../settings.ts"

export const nasTemplateValues = (config: Settings, settings: NasConfig, tag: string): Readonly<Record<string, string>> => ({
  ...settings,
  AUTH_FILENAME: config.output.authEnv,
  FUNNEL: String(settings.ACCESS === "public"),
  IMAGE_TAG: tag,
  POSTGRES_PASSWORD_FILENAME: config.output.postgresPassword,
  TAILSCALE_FILENAME: config.output.tailscaleEnv,
})
