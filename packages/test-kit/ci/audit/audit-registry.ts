// The registry of the audit tests, which knows one vulnerability.
import { posix } from "node:path"
import { onTestFinished } from "vitest"
import { ci } from "../../../../.github/scripts/config.ts"
import { isRecord } from "../../../../.github/scripts/audit/guards.ts"
import { startServer, type Answer } from "./fake-server.ts"

export const VULNERABLE = "vulnerable-package"
export const VERSION = "1.0.0"
export const REPAIRED = "1.0.1"
export const TITLE = "Runs any command"
export const ADVISORY = "https://github.com/advisories/GHSA-2222-3333-4444"
// A package of which the registry has no other version than VERSION.
export const WITH_ONE_VERSION = "with-one-version"
// The registry knows each version of this package, and does not answer the question about all of them.
export const WITHOUT_LIST = "without-list"
// The packages that bring others with them, and how the registry says so.
export const CONTAINERS = {
  "all-dependencies": { bundleDependencies: true },
  "own-lock-file": { _hasShrinkwrap: true },
  "with-bundle": { bundleDependencies: [VULNERABLE] },
  "with-other-spelling": { bundledDependencies: [VULNERABLE] },
}

// What the registry says about packages besides the version and the archive, by the name and the version, such as tool@1.0.0.
export type Published = Readonly<Record<string, object>>

export interface FakeRegistry {
  readonly address: string
  // The packages with their versions that each question about vulnerabilities names, and the other questions.
  readonly asked: readonly Readonly<Record<string, unknown>>[]
  readonly calls: readonly string[]
  readonly close: () => void
}

const { vulnerablePackage } = ci.audit
const containers = new Map<string, object>(Object.entries(CONTAINERS))

export function advisoryOf(severity: string, url = ADVISORY) {
  return { cvss: { score: 0 }, cwe: [], id: 1, severity, title: TITLE, url, vulnerable_versions: `<${REPAIRED}` }
}

export const addressOf = (name: string, version: string) => `https://registry.npmjs.org/${name}/-/${posix.basename(name)}-${version}.tgz`
export const digestOf = (name: string, version: string) => `sha512-${Buffer.from(`${name} ${version}`).toString("base64")}`

function manifestOf(asked: string, askedVersion: string, others: Published): Answer {
  const version = askedVersion === "latest" ? REPAIRED : askedVersion
  // The registry spells the name in small letters, and answers with an error for what is no name and no version.
  const name = asked.toLowerCase()
  if (!/^(?:@[\w.-]+\/)?\w[\w.-]*$/u.test(name) || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(version)) return { body: {}, status: 404 }
  const dist = { integrity: digestOf(name, version), tarball: addressOf(name, version) }
  return { body: { ...others[`${name}@${version}`], dist, name, version, ...containers.get(name) }, status: 200 }
}

function packageAt(call: string, others: Published): Answer {
  const [name = "", version] = call.replace("GET /", "").split("/").map(decodeURIComponent)
  if (version !== undefined) return manifestOf(name, version, others)
  if (name === WITHOUT_LIST) return { body: {}, status: 500 }
  const versions = name === WITH_ONE_VERSION ? [VERSION] : [VERSION, REPAIRED, vulnerablePackage.version]
  const list = Object.fromEntries(versions.map((known) => [known, manifestOf(name, known, others).body]))
  return { body: { "dist-tags": { latest: REPAIRED }, name, versions: list }, status: 200 }
}

// Knows a vulnerability of the package VULNERABLE, and the one of the package that it is asked about each time.
export async function startRegistry({ advisories = [advisoryOf("high")], failure, published = {} }: {
  readonly advisories?: readonly object[]
  // What it answers instead to the question about vulnerabilities.
  readonly failure?: (names: readonly string[]) => Answer
  readonly published?: Published
} = {}): Promise<FakeRegistry> {
  const asked: Readonly<Record<string, unknown>>[] = []
  const calls: string[] = []
  const known: Readonly<Record<string, readonly object[]>> = { [VULNERABLE]: advisories, [vulnerablePackage.name]: [advisoryOf("critical")] }
  const { address, close } = await startServer((call, body) => {
    if (call !== "POST /-/npm/v1/security/advisories/bulk") {
      calls.push(call)
      return packageAt(call, published)
    }
    const question: unknown = JSON.parse(body)
    if (!isRecord(question)) throw new Error("the question names no package")
    asked.push(question)
    const names = Object.keys(question)
    return failure?.(names) ?? { body: Object.fromEntries(Object.entries(known).filter(([name]) => names.includes(name))), status: 200 }
  })
  onTestFinished(close)
  return { address, asked, calls, close }
}
