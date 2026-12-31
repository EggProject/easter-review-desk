import { resolve } from "node:path"
import { startProcess } from "./browser/service.ts"

const repositoryRoot = resolve(import.meta.dirname, "../../..")

export interface StartedService {
  readonly line: unknown
  stop(): Promise<void>
}

export function startService(entry: string, args: readonly string[] = []): Promise<StartedService> {
  return startProcess(repositoryRoot, entry, args)
}
