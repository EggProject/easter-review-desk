import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerReviewSend } from "../../../src/tools/review-send/register.ts"

export const register: FeatureRegistration = (server, request) => {
  const { STDIO_PROJECT_ADDRESS: address, DESK_PROFILE: profile, DESK_EXTENSION_PATH: extensionPath, CHROME_PATH: executable } = process.env
  if (!address || !profile || !extensionPath || !executable) throw new Error("Missing send fixture configuration")
  registerReviewSend(server, { address, profile, extensionPath, executable }, request)
}
