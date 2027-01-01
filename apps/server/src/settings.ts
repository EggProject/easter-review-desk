import { StorageSettings } from "@easter-review-desk/storage/settings"
import { Layer, Logger } from "effect"
import settings from "../config.json" with { type: "json" }
import { decodeConfig } from "@easter-review-desk/hyper-transport/config"
import { serverCommand } from "@easter-review-desk/hyper-transport/command"
import { requestTrust as checkTrust, submissionPath as path } from "@easter-review-desk/hyper-transport/request-trust"

export { decodeConfig, isExtensionOrigin } from "@easter-review-desk/hyper-transport/config"
export { ConflictingAuthority, type ListenerRole, apiPrefix } from "@easter-review-desk/hyper-transport/request-trust"
export type { ServerConfig } from "@easter-review-desk/hyper-transport/command"

export const config = decodeConfig(settings)
export const { storage } = config
export const storageLayer = Layer.succeed(StorageSettings, config)
export const fixtureLogs = Logger.layer([Logger.withConsoleError(Logger.formatLogFmt)])
export const runServerCommand = serverCommand(config)
export const requestTrust = checkTrust(config)
export const submissionPath = path(config)
