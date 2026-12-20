import { contractConfig } from "@easter-review-desk-mcp/contract/config"
import { config, decodeConfig } from "../../src/config.ts"

export function paneFixture(count: number) {
  const taskVersion = "1.2.3-beta.1"
  const settings = decodeConfig({ ...config, minify: count === 2, skillUri: "skill://fixture/Guide.md" })
  const plugins: Bun.BunPlugin[] = [{
    name: "isolated-settings",
    setup(build) {
      build.onLoad({ filter: /\/packages\/contract\/config\.json$/ }, () => ({
        loader: "json", contents: JSON.stringify({ ...contractConfig, taskVersion, minHtmlPanes: count, maxHtmlPanes: count }),
      }))
      build.onLoad({ filter: /\/apps\/mcp\/config\.json$/ }, () => ({
        loader: "json", contents: JSON.stringify(settings),
      }))
    },
  }]
  return { taskVersion, settings, plugins }
}
