import { randomUUID } from "node:crypto"

// No --use. Other clients keep their current builder. Removing this instance also releases its state volume.
export const newBuilder = () => `rd-${randomUUID()}`
export const createBuilder = (name: string) =>
  ["buildx", "create", "--driver", "docker-container", "--driver-opt", "default-load=true", "--name", name]
export const removeBuilder = (name: string) => ["buildx", "rm", name]

export const buildLabelName = "org.eggproject.review-desk.build"
export const buildLabel = (builder: string) => `${buildLabelName}=${builder}`
export const inspectBuilder = (name: string) => ["buildx", "inspect", name]
export const containsBuilderNode = (output: string, name: string) =>
  output.split("\n").some(line => /^Name:\s+/.test(line.trim()) && line.trim().split(/\s+/)[1] === name + "0")
