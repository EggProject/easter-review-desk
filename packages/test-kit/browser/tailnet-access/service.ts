import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { statSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { request } from "node:http"
import { createServer } from "node:https"
import { join, resolve } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { startService } from "@easter-review-desk-mcp/test-kit/browser/service"

export const handoff = 15 * 60 * 1000
export const host = process.env.RD_HOST ?? "desk.test"
const port = (name: string, fallback: string) => {
  const value = process.env[name] ?? fallback
  if (!/^[1-9][0-9]{0,4}$/.test(value) || Number(value) > 65535) throw new Error("Invalid " + name)
  return value
}
export const deskPort = port("RD_DESK_PORT", "54297")
export const htmlPort = port("RD_HTML_PORT", "43344")
export const desk = "https://" + host + ":" + deskPort
export const isolated = "https://" + host + ":" + htmlPort

async function acknowledge(folder: string, receipt: object) {
  const file = join(folder, "restarted")
  const check = () => statSync(file, { throwIfNoEntry: false })
  if (check()) throw new Error("Premature restart acknowledgement")
  console.log("Restart the service and create .r88-run/<RD_RUN>/restarted", receipt)
  const start = Date.now()
  const deadline = performance.now() + handoff
  while (performance.now() < deadline) {
    const ack = check()
    if (ack) {
      if (!ack.isFile() || ack.mtimeMs < start) throw new Error("Invalid restart acknowledgement")
      return
    }
    await delay(500)
  }
  throw new Error("Restart acknowledgement expired")
}

export interface Deployment {
  output: string
  certificate?: string
  chromeFlag: string
  restart(receipt: object): Promise<void>
}

export async function withDeployment(folder: string, run: (deployment: Deployment) => Promise<void>) {
  const id = process.env.RD_RUN
  if (process.env.RD_HOST !== undefined || id !== undefined) {
    if (!process.env.RD_HOST || !id || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) throw new Error("Invalid remote selection")
    const root = resolve("../../.r88-run")
    await mkdir(root, { recursive: true, mode: 0o700 })
    const output = join(root, id)
    await mkdir(output, { mode: 0o700 })
    try {
      await run({ output, chromeFlag: "", restart: receipt => acknowledge(output, receipt) })
    } catch (error) {
      await rm(output, { recursive: true, force: true })
      throw error
    }
    return
  }
  const certificate = join(folder, "cert.pem")
  const key = join(folder, "key.pem")
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=" + host, "-addext", "subjectAltName=DNS:" + host, "-keyout", key, "-out", certificate], { stdio: "ignore" })
  const tls = { cert: await readFile(certificate), key: await readFile(key) }
  const spki = new X509Certificate(tls.cert).publicKey.export({ type: "spki", format: "der" })
  const chromeFlag = "--ignore-certificate-errors-spki-list=" + createHash("sha256").update(spki).digest("base64")
  const launch = () => startService("apps/server/src/main.ts", ["--host", "127.0.0.1", "--port", "48051",
    "--html-port", "45873", "--desk-origin", desk, "--html-origin", isolated, "--data-dir", join(folder, "data")])
  let service = await launch()
  const proxies = [48051, 45873].map(port => createServer(tls, (incoming, outgoing) => {
    const upstream = request({ host: "127.0.0.1", port, method: incoming.method, path: incoming.url,
      headers: incoming.headers }, response => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers)
      response.pipe(outgoing)
    })
    upstream.on("error", () => outgoing.destroy())
    outgoing.on("close", () => upstream.destroy())
    incoming.pipe(upstream)
  }))
  try {
    await Promise.all(proxies.map((proxy, index) => new Promise<void>((ready, reject) => {
      proxy.once("error", reject).listen(index === 0 ? Number(deskPort) : Number(htmlPort), "127.0.0.1", ready)
    })))
    const output = await mkdtemp(resolve("../../node_modules/tailnet-"))
    try {
      await run({ output, certificate, chromeFlag, async restart() {
        await service.stop()
        service = await launch()
        console.log("Local service restarted")
      } })
      console.log("Screenshots", output)
    } catch (error) {
      await rm(output, { recursive: true, force: true })
      throw error
    }
  } finally {
    for (const proxy of proxies) {
      proxy.close()
      proxy.closeAllConnections()
    }
    await service.stop()
  }
}
