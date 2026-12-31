import { decodeConfig } from "@easter-review-desk/extension-sign-in/settings"
import settings from "../../config.json" with { type: "json" }

export const config = decodeConfig(settings)
