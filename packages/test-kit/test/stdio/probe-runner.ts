import { basename } from "node:path"
import { config } from "../../src/config.ts"

export function probeRunner(runner: string | undefined) {
  return runner && basename(runner) === basename(config.stdio.runner) ? runner : config.stdio.runner
}
