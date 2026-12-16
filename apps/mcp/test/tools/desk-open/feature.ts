import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerDeskOpen } from "../../../src/tools/desk-open/register.ts"

export const register: FeatureRegistration = (server, request) => {
  const { STDIO_PROJECT_ADDRESS: address, DESK_PROFILE: profile, DESK_EXTENSION_PATH: extensionPath, CHROME_PATH: executable } = process.env
  if (!address || !profile || !extensionPath || !executable) throw new Error("Missing Desk window fixture configuration")
  registerDeskOpen(server, {
    address, profile, extensionPath, executable,
    chromeArguments: ["--remote-debugging-port=0", "--no-sandbox", "--force-device-scale-factor=2",
      "--window-size=1440,940", "--disable-background-mode"],
  }, request)
}
