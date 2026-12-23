import { themePlugin } from "@easter-review-desk/theme/vite/plugin"
import { splashStyles } from "@easter-review-desk/theme/vite/splash"
import { readFile } from "node:fs/promises"
import { createLogger, type ConfigEnv, type Plugin, type PluginOption, type UserConfig } from "vite"
import { viteWarningPolicy } from "../../scripts/warnings/vite.mts"
import { config } from "./src/config.ts"
import { webBuild } from "./src/build-options.ts"

const splash: Plugin = {
  name: "review-desk-splash",
  transformIndexHtml: {
    order: "post",
    async handler(html) {
      // Only the application entry opts in. Other fixtures use the same build configuration.
      if (!html.includes("<!-- splash -->")) return
      const [overlay, colors] = await Promise.all([
        readFile(new URL("./src/splash.html", import.meta.url), "utf8"),
        readFile(splashStyles, "utf8"),
      ])
      return html.replace("<!-- splash -->", () => overlay.replace("/* brand */", () => colors))
    },
  },
}

export function webBuildConfig(command: ConfigEnv["command"], ...extensions: PluginOption[]): UserConfig {
  const plugins = [themePlugin({ boot: "inline", initialMode: config.theme }), splash, ...extensions]
  if (command !== "build") return { build: webBuild, plugins }

  const warningLogger = createLogger(config.build.logLevel)
  const policy = viteWarningPolicy(warningLogger.warn.bind(warningLogger))
  return {
    build: { rolldownOptions: { ...webBuild.rolldownOptions, onLog: policy.onLog } },
    customLogger: policy.logger(createLogger(config.build.logLevel)),
    plugins: [{
      name: "build-warning-logger",
      enforce: "pre",
      configResolved({ build }) {
        policy.usePluginWarnings(build.rolldownOptions)
      },
      config({ logLevel, clearScreen }) {
        return { customLogger: policy.logger(createLogger(logLevel, { allowClearScreen: clearScreen })) }
      },
    }, ...plugins],
  }
}
