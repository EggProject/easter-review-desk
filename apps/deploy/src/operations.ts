import { Deployment, deploymentSettings } from "@easter-review-desk/deployment-settings/deployment-settings"
import { Layer } from "effect"
import settings from "../config.json" with { type: "json" }

const deployment = deploymentSettings(settings, new URL("../", import.meta.url))
export const { config, deployRoot, repositoryRoot, source, keyHelp } = deployment
export const deploymentLayer = Layer.succeed(Deployment, deployment)
