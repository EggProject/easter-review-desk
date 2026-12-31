import { guideText } from "../i18n/index.ts"
import type { Settings } from "../settings.ts"
import type { NasConfig } from "../config/nas-config.ts"
import type { Guide } from "./print.ts"

// The Compose names of the two node containers and of the app, as the Container Manager lists them.
export const containerName = (settings: NasConfig, service: string) => `${settings.PROJECT_NAME}-${service}-1`

export const nodeAddress = (settings: NasConfig, host: string) => `https://${host}.${settings.TAILNET}`

export const keyGuide = (config: Settings, settings: NasConfig): Guide => ({
  title: guideText("keys"),
  steps: [
    guideText("tagOwner", settings.TS_TAG),
    guideText("generateKeys", settings.TS_TAG),
    guideText("saveKeys", settings.NAS_DIR, config.output.tailscaleEnv),
  ],
})

export const tailscaleGuide = (config: Settings, settings: NasConfig): Guide => ({
  title: guideText("checkNodes", settings.TS_DESK_HOSTNAME, settings.TS_HTML_HOSTNAME, settings.TAILNET),
  steps: [
    guideText("dns", settings.TAILNET),
    ...(settings.ACCESS === "public"
      ? [guideText("policy", settings.TS_TAG)]
      : []),
    guideText("logs", containerName(settings, "tailscale-desk"), containerName(settings, "tailscale-html")),
    guideText("loginFailure", settings.NAS_DIR, config.output.tailscaleEnv, settings.TS_TAG),
    guideText("machines", settings.TS_DESK_HOSTNAME, settings.TS_HTML_HOSTNAME),
  ],
  note: settings.ACCESS === "public"
    ? guideText("retry")
    : guideText("restart", nodeAddress(settings, settings.TS_DESK_HOSTNAME), nodeAddress(settings, settings.TS_HTML_HOSTNAME)),
})
