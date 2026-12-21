import type { NasConfig } from "../config/nas-config.ts"

// The template values of one package: the NAS settings and the dated image tag.
export const nasTemplateValues = (settings: NasConfig, tag: string): Readonly<Record<string, string>> => ({
  ...settings,
  IMAGE_TAG: tag,
})
