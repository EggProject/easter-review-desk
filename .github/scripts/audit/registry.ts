import { inspect } from "node:util"
import { isOptionalString, isRecord } from "./guards.ts"

// What the registry says about a version of a package.
export interface Manifest extends Readonly<Record<string, unknown>> {
  readonly dist: { readonly integrity?: string | undefined, readonly tarball: string }
  readonly name: string
  readonly version: string
}

// The status, and what the registry says when it knows the version.
export interface Answer {
  readonly manifest?: Manifest
  readonly status: number
}

export interface Registry {
  readonly address: string
  readonly ask: (name: string, version: string) => Promise<Answer>
}

// The registry of npm answers so when it does not know the version, or when the version is no version. Every other error says nothing about the package.
const UNKNOWN_VERSION = [404, 405]

export function isManifest(value: unknown): value is Manifest {
  return isRecord(value) && typeof value.name === "string" && typeof value.version === "string" &&
    isRecord(value.dist) && typeof value.dist.tarball === "string" && isOptionalString(value.dist.integrity)
}

async function fetchManifest(address: string): Promise<Answer> {
  const response = await fetch(address)
  const { status } = response
  const answer = await response.text()
  if (UNKNOWN_VERSION.includes(status)) return { status }
  const manifest: unknown = response.ok ? JSON.parse(answer) : undefined
  if (!isManifest(manifest)) throw new Error(`The registry answers ${status}: ${answer}`)
  return { manifest, status }
}

async function askRegistry(name: string, version: string, registry: string): Promise<Answer> {
  try {
    return await fetchManifest(`${registry}${[name, version].map(encodeURIComponent).join("/")}`)
  } catch (error) {
    throw new Error(`The registry gave no usable answer about ${name} ${version}. Run the check again. The cause: ${inspect(error)}`, { cause: error })
  }
}

// Several lockfiles have the same packages, and each question is asked once.
export function connectTo(address: string): Registry {
  const answers = new Map<string, Promise<Answer>>()
  return {
    address,
    ask: async (name, version) => {
      const question = JSON.stringify([name, version])
      const answer = answers.get(question) ?? askRegistry(name, version, address)
      answers.set(question, answer)
      return answer
    },
  }
}
