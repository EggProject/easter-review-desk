import { execFileSync } from "node:child_process"
import {
  buildLabel, containsBuilderNode, createBuilder, inspectBuilder, newBuilder, removeBuilder,
} from "@easter-review-desk/image-build/image-build"
import { recordResource } from "./records.ts"

const docker = (args: string[]) => execFileSync("docker", args, { encoding: "utf8" })

export function withBuilder(build: (name: string) => void) {
  const name = newBuilder()
  const released = recordResource("builder", name)
  const errors: unknown[] = []
  let created = false
  try {
    docker(createBuilder(name))
    created = true
    build(name)
  } catch (error) {
    errors.push(error)
  }
  try {
    if (created || containsBuilderNode(docker(inspectBuilder(name)), name)) docker(removeBuilder(name))
    released()
  } catch (error) {
    errors.push(error)
  }
  if (errors.length) throw new AggregateError(errors, `Docker build or cleanup failed for ${name}`)
}

export function removeTag(tag: string, owner: string) {
  if (docker(["image", "ls", "--quiet", "--filter", `reference=${tag}`, "--filter", `label=${buildLabel(owner)}`]).trim()) {
    docker(["image", "rm", "--no-prune", tag])
  }
}
