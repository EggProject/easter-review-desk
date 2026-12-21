import type { NasConfig } from "../config/nas-config.ts"
import { config } from "../settings.ts"

export const nasTemplateValues = (settings: NasConfig, tag: string): Readonly<Record<string, string>> => ({
  ...settings,
  IMAGE_TAG: tag,
  POSTGRES_PASSWORD_FILENAME: config.output.postgresPassword,
})
