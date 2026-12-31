// Validate the review settings before Vite can emit an unusable client.
import "@easter-review-desk/review-state/config"
import { themePlugin } from "@easter-review-desk/theme-boot/vite/plugin"
import { splashPlugin } from "@easter-review-desk/theme-boot/theme-boot"
import { createLogger, type ConfigEnv, type PluginOption, type UserConfig } from "vite"
import { viteWarningPolicy } from "../../scripts/warnings/vite.mts"
import { config } from "./src/config.ts"
import { webBuild } from "./src/build-options.ts"

function createWarningPolicy() {
  const warningLogger = createLogger(config.build.logLevel)
  return viteWarningPolicy(warningLogger.warn.bind(warningLogger))
}

const splash = splashPlugin(() => {
  const policy = createWarningPolicy()
  return {
    logLevel: config.build.logLevel,
    logger: policy.logger(createLogger(config.build.logLevel)),
    onLog: policy.onLog,
  }
})

export function webBuildConfig(command: ConfigEnv["command"], ...extensions: PluginOption[]): UserConfig {
  const plugins = [themePlugin({ boot: "inline", initialMode: config.theme }), splash, ...extensions]
  if (command !== "build") return { build: webBuild, plugins }

  const policy = createWarningPolicy()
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
