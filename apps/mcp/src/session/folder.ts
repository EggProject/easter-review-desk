import { statSync } from "node:fs"
import { isAbsolute } from "node:path"

export function workingFolder(): string {
  const folder = process.cwd()
  const logical = process.env.PWD
  if (!logical || !isAbsolute(logical) || logical === folder) return folder
  const current = statSync(folder)
  const candidate = statSync(logical, { throwIfNoEntry: false })
  // Keep the launch path when it identifies the same working directory.
  return candidate?.dev === current.dev && candidate.ino === current.ino ? logical : folder
}
