import { createLogger, type BuildOptions, type ConfigEnv, type PluginOption, type UserConfig } from "vite"
import { viteWarningPolicy } from "../../../scripts/warnings/vite.mts"

const webBuild = {
  rolldownOptions: {
    output: {
      codeSplitting: {
        includeDependenciesRecursively: false,
        groups: [
          { name: "effect", test: /[\\/]node_modules[\\/]effect[\\/]/ },
          { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          { name: "videojs", test: /[\\/]node_modules[\\/]@videojs[\\/]/, entriesAware: true },
          { name: "base-ui", test: /[\\/]node_modules[\\/]@base-ui[\\/]/ },
          // Base UI calls this shim before the application entry initializes.
          { name: "use-sync-external-store", test: /[\\/]node_modules[\\/]use-sync-external-store[\\/]/ },
        ],
      },
    },
  },
} satisfies BuildOptions

export function webBuildConfig(command: ConfigEnv["command"], ...plugins: PluginOption[]): UserConfig {
  if (command !== "build") return { build: webBuild, plugins }

  const policy = viteWarningPolicy()
  const warningLogger = createLogger("warn")
  const report = warningLogger.warn.bind(warningLogger)
  return {
    build: { rolldownOptions: { ...webBuild.rolldownOptions, onLog: policy.onLog } },
    customLogger: policy.logger(createLogger("warn"), report),
    plugins: [{
      name: "build-warning-logger",
      enforce: "pre",
      config({ logLevel, clearScreen }) {
        return { customLogger: policy.logger(createLogger(logLevel, { allowClearScreen: clearScreen }), report) }
      },
    }, ...plugins],
  }
}
