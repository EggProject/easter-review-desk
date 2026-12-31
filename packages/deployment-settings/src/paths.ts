import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { Context } from "effect"
import { exampleHelp } from "./config/help.ts"
import { decodeSettings, type Settings } from "./settings.ts"

export function deploymentSettings(input: unknown, root: URL) {
  const config = decodeSettings(input)
  const deployRoot = fileURLToPath(root)
  const repositoryRoot = fileURLToPath(new URL("../../", root))
  const source = (name: keyof Settings["sources"]) => fileURLToPath(new URL(config.sources[name], root))
  return { config, deployRoot, repositoryRoot, source, keyHelp: exampleHelp(source("nasExample")) }
}

export class Deployment extends Context.Service<Deployment, ReturnType<typeof deploymentSettings>>()(
  "@easter-review-desk/deployment-settings/Deployment",
) {}

export const WorkRoot = Context.Reference<string>("@easter-review-desk/deployment-settings/WorkRoot", {
  defaultValue: () => tmpdir(),
})

// File Station and Container Manager take share-relative paths: /volume1/docker/x is /docker/x.
export const sharePath = (path: string) => path.replace(/^\/volume\d+/, "")
