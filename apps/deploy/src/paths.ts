import { fileURLToPath } from "node:url"
import { config } from "./settings.ts"

// The package root and the repository root, from this file's place in apps/deploy/src.
export const deployRoot = fileURLToPath(new URL("../", import.meta.url))
export const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url))
export const source = (name: keyof typeof config.sources) => deployRoot + config.sources[name]
