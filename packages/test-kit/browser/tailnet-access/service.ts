import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { statSync, watch } from "node:fs"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { request } from "node:http"
import { createServer } from "node:https"
import { join, resolve } from "node:path"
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
  const watcher = watch(folder)
  const start = Date.now()
  const ack = Promise.withResolvers<undefined>()
  const timeout = setTimeout(() => { ack.reject(new Error("Restart acknowledgement expired")) }, handoff)
  try {
    watcher.once("error", ack.reject)
    watcher.on("change", () => {
      try {
        const entry = check()
        if (!entry) return
        if (!entry.isFile() || entry.mtimeMs < start) throw new Error("Invalid restart acknowledgement")
        ack.resolve(undefined)
      } catch (error) {
        ack.reject(error)
      }
    })
    if (check()) throw new Error("Premature restart acknowledgement")
    console.log("Restart the service and create .r88-run/<RD_RUN>/restarted", receipt)
    await ack.promise
  } finally {
    clearTimeout(timeout)
    watcher.close()
  }
}

export interface Deployment {
  output: string
  certificate?: string
  chromeFlag: string
  restart(receipt: object): Promise<void>
}

export async function withDeployment(folder: string, run: (deployment: Deployment) => Promise<boolean>) {
  async function exercise(deployment: Deployment) {
    let passed = false
    try {
      passed = await run(deployment)
      if (passed && deployment.chromeFlag) console.log("Screenshots", deployment.output)
    } finally {
      if (!passed) await rm(deployment.output, { recursive: true, force: true })
    }
  }
  const id = process.env.RD_RUN
  if (process.env.RD_HOST !== undefined || id !== undefined) {
    if (!process.env.RD_HOST || !id || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) throw new Error("Invalid remote selection")
    const root = resolve("../../.r88-run")
    await mkdir(root, { recursive: true, mode: 0o700 })
    const output = join(root, id)
    await mkdir(output, { mode: 0o700 })
    return exercise({ output, chromeFlag: "", restart: receipt => acknowledge(output, receipt) })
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
  let service = launch()
  await service
  try {
    for (const [index, proxy] of proxies.entries()) {
      await new Promise<void>((ready, reject) => {
        proxy.once("error", reject).listen(index === 0 ? Number(deskPort) : Number(htmlPort), "127.0.0.1", ready)
      })
    }
    const output = await mkdtemp(resolve("../../node_modules/tailnet-"))
    await exercise({ output, certificate, chromeFlag, async restart() {
      // Teardown must also own a replacement still starting when the test times out.
      service = service.then(async current => {
        await current.stop()
        return launch()
      })
      await service
      console.log("Local service restarted")
    } })
  } finally {
    try {
      await Promise.all(proxies.filter(proxy => proxy.listening).map(proxy => new Promise<void>((closed, reject) => {
        proxy.close(error => {
          if (error) reject(error)
          else closed()
        })
        proxy.closeAllConnections()
      })))
    } finally {
      await (await service).stop()
    }
  }
}
