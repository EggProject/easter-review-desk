import type { BuildOptions } from "vite"

export const webBuild = {
  rolldownOptions: {
    output: {
      codeSplitting: {
        includeDependenciesRecursively: false,
        groups: [
          { name: "effect", test: /[\\/]node_modules[\\/]effect[\\/]/ },
          { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          { name: "videojs", test: /[\\/]node_modules[\\/]@videojs[\\/]/, entriesAware: true },
        ],
      },
    },
  },
} satisfies BuildOptions
