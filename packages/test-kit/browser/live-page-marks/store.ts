import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:https"
import { config } from "@easter-review-desk/browser-harness/config"

export const storeHost = "chromewebstore.google.com"

export async function startStore() {
  const pem = execFileSync("openssl", [
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
    "-subj", "/CN=" + storeHost, "-addext", "subjectAltName=DNS:" + storeHost, "-keyout", "-", "-out", "-",
  ], { stdio: ["ignore", "pipe", "ignore"] })
  const spki = new X509Certificate(pem).publicKey.export({ type: "spki", format: "der" })
  const server = createServer({ key: pem, cert: pem }, (_, response) => {
    response.writeHead(200, { "content-type": "text/html" })
    response.end("<!doctype html><title>Review Desk fixture</title>")
  })
  server.listen(config.fixtures.port, config.fixtures.host)
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Missing store address")
  return {
    args: [
      `--host-resolver-rules=MAP ${storeHost} ${address.address}:${String(address.port)}`,
      "--ignore-certificate-errors-spki-list=" + createHash("sha256").update(spki).digest("base64"),
    ],
    async [Symbol.asyncDispose]() {
      server.closeAllConnections()
      await server[Symbol.asyncDispose]()
    },
  }
}
