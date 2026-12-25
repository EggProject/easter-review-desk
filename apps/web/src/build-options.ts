import type { BuildOptions } from "vite"

export const webBuild = {
  rolldownOptions: {
    output: {
      codeSplitting: {
        // Each group follows the entries, so a page loads only its own part of a package, and an update of one
        // package leaves the files of the others in the cache.
        groups: [
          { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, entriesAware: true },
          { name: "effect", test: /[\\/]node_modules[\\/]effect[\\/]/, entriesAware: true },
          { name: "base-ui", test: /[\\/]node_modules[\\/]@base-ui[\\/]/, entriesAware: true },
          { name: "videojs", test: /[\\/]node_modules[\\/]@videojs[\\/]/, entriesAware: true },
          { name: "vendor", test: /[\\/]node_modules[\\/]/, entriesAware: true },
        ],
      },
    },
  },
} satisfies BuildOptions
