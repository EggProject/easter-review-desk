import { config } from "../settings.ts"
import { loadStatic as load } from "@easter-review-desk/hyper-transport/static"

export const bundle = new URL(config.static.web, import.meta.url)
export const document = new URL(config.static.document, import.meta.url)
export const loadStatic = (web = bundle, description = document, htmlOrigin?: string) =>
  load(config, web, description, htmlOrigin)
