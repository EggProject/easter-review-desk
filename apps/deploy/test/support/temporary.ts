import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll } from "vitest"

// Includes module-level CLI stubs, archives and temporary folders made by child processes.
const root = mkdtempSync(join(tmpdir(), "review-deploy-"))
const previous = process.env.TMPDIR
process.env.TMPDIR = root
afterAll(() => {
  if (previous === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = previous
  rmSync(root, { recursive: true, force: true })
})
