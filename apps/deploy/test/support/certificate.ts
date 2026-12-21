import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A throwaway self-signed certificate for the fake DSM, made with the local openssl.
export const fakeDsmName = "dsm.test"

export function makeCertificate() {
  const folder = mkdtempSync(join(tmpdir(), "fake-dsm-tls-"))
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${fakeDsmName}`,
      "-addext", `subjectAltName=DNS:${fakeDsmName}`, "-keyout", join(folder, "key.pem"), "-out", join(folder, "cert.pem")],
    { stdio: "ignore" })
    return { key: readFileSync(join(folder, "key.pem"), "utf8"), cert: readFileSync(join(folder, "cert.pem"), "utf8") }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
