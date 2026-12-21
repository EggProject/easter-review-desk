import { guideText } from "../i18n/index.ts"
import type { NasConfig } from "../config/nas-config.ts"
import type { Guide } from "./print.ts"
import { containerName, nodeAddress } from "./tailscale.ts"

// There is no public sign-up: the first administrator is created in the running app container.
export const adminGuide = (settings: NasConfig): Guide => ({
  title: guideText("admin"),
  steps: [
    guideText("openTerminal", containerName(settings, "app")),
    guideText("seed"),
    guideText("signInPassword"),
    guideText("signIn", nodeAddress(settings, settings.TS_DESK_HOSTNAME)),
  ],
})
