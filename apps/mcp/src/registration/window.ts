import { createHash } from "node:crypto"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { checkServerAddress } from "../config/server.ts"
import type { WindowOptions } from "../window/control/protocol.ts"

const extensionPath = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3", import.meta.url))

export function windowOptions(args: readonly string[]): WindowOptions {
  const flag = args.indexOf("--server")
  const address = flag < 0 ? "" : args[flag + 1] ?? ""
  const origin = checkServerAddress(address) === undefined ? new URL(address).origin : ""
  const profileKey = createHash("sha256").update(JSON.stringify([homedir(), origin])).digest("hex").slice(0, 20)
  return { address, extensionPath, profile: join(homedir(), ".cache", "review-desk", `desk-${profileKey}`) }
}
