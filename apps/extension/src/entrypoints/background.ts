import { startBackground } from "@easter-review-desk/chrome-integration/chrome-integration"
import { defineBackground } from "wxt/utils/define-background"
import { config } from "../config/settings.ts"

export default defineBackground(() => { startBackground(config) })
