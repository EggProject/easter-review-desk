import { spawn } from "node:child_process"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { launchChromeApp } from "../../../src/window/launch/chrome.ts"

const [, , address, profile, extensionPath, executable] = process.argv
if (!address || !profile || !extensionPath || !executable) throw new Error("Missing browser fixture arguments")

const app = await launchChromeApp({ address, profile, extensionPath, executable }, (binary, args, options) =>
  spawn(binary, [...args, "--remote-debugging-port=0", "--no-sandbox", "--force-device-scale-factor=2",
    "--window-size=1440,940", "--disable-background-mode"], options))
if ("isError" in app) throw new Error(app.content[0].text)
try {
  const [port] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")
  if (!port || !/^\d+$/.test(port)) throw new Error("Chrome did not publish its test DevTools port")
  console.log(JSON.stringify({ endpoint: `http://127.0.0.1:${port}`, extensionId: app.extensionId }))
  const signal = () => { void app.close() }
  process.once("SIGTERM", signal)
  await app.closed
  process.removeListener("SIGTERM", signal)
} finally {
  await app.close()
}
