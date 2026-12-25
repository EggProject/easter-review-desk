import { join } from "node:path"
import { ci } from "../config.ts"
import { cleanEnvironment, runProgram, type Run } from "./program.ts"

// Runs npm without the settings of the user, of the computer and of the environment: a setting such as omit or offline would leave packages out without an error.
// The directory belongs to this program: npm works in it, and keeps its cache there.
export async function runNpm(directory: string, args: readonly string[]): Promise<Run> {
  return runProgram(ci.root.npm, [
    ...args,
    // Two files that do not exist, in the place of those of the user and of the computer.
    `--userconfig=${join(directory, "user")}`,
    `--globalconfig=${join(directory, "global")}`,
    // The cache of npm keeps every advisory, also after its severity has changed.
    `--cache=${join(directory, "cache")}`,
  ], { directory, environment: cleanEnvironment() })
}
