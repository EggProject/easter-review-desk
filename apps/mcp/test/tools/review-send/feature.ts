import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerReviewSend } from "../../../src/tools/review-send/register.ts"

export const register: FeatureRegistration = (server, request) => {
  const { STDIO_PROJECT_ADDRESS: address } = process.env
  if (!address) throw new Error("Missing send fixture configuration")
  registerReviewSend(server, address, request)
}
