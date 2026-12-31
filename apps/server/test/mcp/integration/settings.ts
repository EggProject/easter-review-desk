import original from "../../../config.json" with { type: "json" }
import { contractConfig } from "@easter-review-desk/domain-schemas/config"

export function paneFixture(count: number) {
  const taskVersion = "1.2.3-beta.1"
  const settings = { minify: count === 2, skillUri: "skill://fixture/Guide.md" }
  const plugins: Bun.BunPlugin[] = [{
    name: "isolated-settings",
    setup(build) {
      build.onLoad({ filter: /\/packages\/domain-schemas\/config\.json$/ }, () => ({
        loader: "json", contents: JSON.stringify({ ...contractConfig, taskVersion, minHtmlPanes: count, maxHtmlPanes: count }),
      }))
      build.onLoad({ filter: /\/apps\/server\/config\.json$/ }, () => {
        return { loader: "json", contents: JSON.stringify({ ...original, mcp: { ...original.mcp, skillUri: settings.skillUri } }) }
      })
    },
  }]
  return { taskVersion, settings, plugins }
}
