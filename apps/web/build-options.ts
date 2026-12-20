import { createLogger, type ConfigEnv, type PluginOption, type UserConfig } from "vite"
import { viteWarningPolicy } from "../../scripts/warnings/vite.mts"
import { config } from "./src/config.ts"
import { webBuild } from "./src/build-options.ts"

export function webBuildConfig(command: ConfigEnv["command"], ...plugins: PluginOption[]): UserConfig {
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
