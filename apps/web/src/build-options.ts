import { config } from "./config.ts"
import type { BuildOptions } from "vite"

export const webBuild = {
  rolldownOptions: {
    output: {
      codeSplitting: {
        includeDependenciesRecursively: config.build.includeDependenciesRecursively,
        groups: [
          { name: "i18next", test: /[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/ },
          { name: "catalogues", test: /[\\/]packages[\\/]i18n[\\/]locales[\\/]/ },
          { name: "effect", test: /[\\/]node_modules[\\/]effect[\\/]/ },
          { name: "react-resizable-panels", test: /[\\/]node_modules[\\/]react-resizable-panels[\\/]/ },
          { name: "sonner", test: /[\\/]node_modules[\\/]sonner[\\/]/ },
          { name: "lucide-react", test: /[\\/]node_modules[\\/]lucide-react[\\/]/ },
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
