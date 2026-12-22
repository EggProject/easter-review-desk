import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// Release all dependants before their providers, even when a release fails.
export class Resources {
  private readonly pending: (() => void)[] = []

  defer(action: () => void) {
    this.pending.push(action)
  }

  use<Result>(action: () => Result) {
    let failure: unknown
    try {
      const code = action()
      if (typeof code === "number" && code !== 0) failure = new Error(`Browser run exited ${String(code)}`)
      return code
    } catch (error) {
      failure = error
      throw error
    } finally {
      this.close(failure)
    }
  }

  close(failure?: unknown) {
    const errors: unknown[] = []
    for (const action of this.pending.splice(0).reverse()) {
      try {
        action()
      } catch (error) {
        errors.push(error)
      }
    }
    if (errors.length) {
      if (failure !== undefined) errors.unshift(failure)
      throw new AggregateError(errors, errors.map(String).join("\n"))
    }
  }
}

export function docker(argumentsList: readonly string[], input?: string, config?: string): string {
  const result = spawnSync("docker", argumentsList, {
    encoding: "utf8", input, stdio: ["pipe", "pipe", "inherit"],
    env: config ? { ...process.env, BUILDX_CONFIG: config } : process.env,
  })
  if (result.status !== 0) {
    throw new Error(`docker ${argumentsList.join(" ")} exited ${String(result.status ?? result.signal ?? "without status")}`, { cause: result.error })
  }
  return result.stdout.trim()
}

export function temporaryImage() {
  return `review-desk-test:${randomUUID()}`
}

export function removeImage(reference: string) {
  const owned = docker(["image", "ls", "--quiet", "--filter", `label=${reference.replace(":", "=")}`, reference])
  if (owned) docker(["image", "rm", "--no-prune", reference])
}

export function buildImage(reference: string, platform: string, options: readonly string[], input?: string) {
  const builder = `review-desk-${randomUUID()}`
  const resources = new Resources()
  return resources.use(() => {
    if (docker(["image", "ls", "--quiet", reference])) throw new Error(`Image already exists: ${reference}`)
    const config = mkdtempSync(join(process.env.REVIEW_DESK_BUILDX_TEMP ?? tmpdir(), "review-buildx-"))
    console.error(`Temporary Docker builder ${builder}, image ${reference}, config ${config}`)
    let keepConfiguration = false
    resources.defer(() => {
      if (!keepConfiguration) rmSync(config, { recursive: true, force: true })
    })
    docker(["buildx", "create", "--driver", "docker-container", "--name", builder], undefined, config)
    resources.defer(() => {
      try {
        docker(["buildx", "rm", builder], undefined, config)
      } catch (error) {
        keepConfiguration = true
        throw new Error(`${String(error)}. Retained BUILDX_CONFIG=${config} to recover ${builder}`, { cause: error })
      }
    })
    docker(["buildx", "build", "--builder", builder, "--platform", platform,
      "--load", "--quiet", "--tag", reference, "--label", reference.replace(":", "="), ...options], input, config)
    // Buildx may print a manifest digest. Resolve the loaded tag on this engine and verify its owner.
    const identity = docker(["image", "inspect", "--format",
      '{{.Id}} {{.Os}}/{{.Architecture}} {{index .Config.Labels "review-desk-test"}}', reference])
    const [image] = identity.split(" ")
    const owner = reference.slice(reference.indexOf(":") + 1)
    if (!image || !/^sha256:[a-f0-9]{64}$/u.test(image) || identity !== `${image} ${platform} ${owner}` ||
        docker(["image", "inspect", "--format", "{{.Id}} {{.Os}}/{{.Architecture}}", image]) !== `${image} ${platform}`) {
      throw new Error(`image ID or platform mismatch for ${reference}`)
    }
    return image
  })
}

export function createNetwork(resources: Resources, name: string) {
  const label = `review-desk-network=${randomUUID()}`
  console.error(`Temporary Docker network ${name}, label ${label}`)
  // The daemon can create a network even if the client loses the response.
  let created = ""
  resources.defer(() => {
    const owned = docker(["network", "ls", "--no-trunc", "--format", "{{.ID}} {{.Name}}", "--filter", `label=${label}`])
    if (!owned) return
    const [identifier] = owned.split(" ")
    if (!identifier || !/^[a-f0-9]{64}$/u.test(identifier) || owned !== `${identifier} ${name}` ||
        (created !== "" && created !== identifier)) {
      throw new Error(`Unverified Docker network ${name} with label ${label}`)
    }
    docker(["network", "rm", identifier])
  })
  const identifier = docker(["network", "create", "--label", label, name])
  if (!/^[a-f0-9]{64}$/u.test(identifier)) throw new Error(`Invalid network ID for ${name}`)
  created = identifier
}

export function removeContainers(label: string) {
  const containers = docker(["container", "ls", "--all", "--quiet", "--no-trunc", "--filter", `label=${label}`])
  const resources = new Resources()
  for (const container of containers.split("\n").filter(Boolean)) {
    if (!/^[0-9a-f]{64}$/u.test(container)) throw new Error(`Invalid container ID for ${label}`)
    resources.defer(() => { docker(["container", "rm", "--force", "--volumes", container]) })
  }
  resources.close()
}
