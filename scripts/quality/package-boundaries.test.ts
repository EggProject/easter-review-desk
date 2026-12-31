import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { boundaryViolations, verifyBoundaries } from "./package-boundaries.ts"

const root = mkdtempSync(join(tmpdir(), "package-boundaries-"))
const files = new Set<string>()
function write(file: string, value: string) {
  files.add(file)
  mkdirSync(join(root, dirname(file)), { recursive: true })
  writeFileSync(join(root, file), value)
}

const folders = ["apps/web", "apps/extension", "packages/button", "packages/dialog", "packages/test-kit"]
const entry = "packages/dialog/src/index.ts"
const source = 'export type { Label } from "@desk/button/label"'
const inspect = () => boundaryViolations(root, folders, [...files])
const check = (file: string, text: string, problem: RegExp) => {
  write(file, text)
  assert.throws(() => { verifyBoundaries(inspect(), []) }, problem)
  write(file, file === entry ? source : "")
}

try {
  for (const folder of folders) {
    const name = "@desk/" + folder.slice(folder.indexOf("/") + 1)
    write(folder + "/package.json", JSON.stringify({
      name, exports: { "./label": "./src/label.ts" },
      dependencies: folder === "packages/dialog" ? { "@desk/button": "workspace:*" } : {},
    }))
    write(folder + "/src/label.ts", "export type Label = string")
  }
  write("packages/dialog/tsconfig.json", JSON.stringify({
    compilerOptions: { paths: { "private/*": ["../button/src/*"] } },
  }))
  write(entry, source)
  write("packages/dialog/test/setup.ts", "export const test = true")
  write("packages/dialog/test/verify.test.ts", 'import "./setup.ts"')
  verifyBoundaries(inspect(), [])
  write("packages/button/src/label.svg", "<svg/>")
  check(entry, 'import icon from "private/label.svg"', /private module/)
  check(entry, 'export type { Label } from "private/label"', /private module/)
  check(entry, 'import type { Label } from "../../button/src/label.ts"', /private module/)
  check(entry, 'export * from "@desk/button/src/label"', /private module/)
  check(entry, 'import "@desk/web/label"', /package to application/)
  check("apps/extension/src/view.ts", 'import("@desk/web/label")', /application to application/)
  check(entry, 'import "../test/setup.ts"', /production to test/)
  check(entry, 'import "@desk/test-kit/label"', /production to test/)
  check("packages/dialog/test/entry.ts", 'const script = `import "@desk/web/label"`', /package to application/)
  check("packages/dialog/test/entry.ts", 'const script = new URL("../../../apps/web/src/label.ts", import.meta.url)', /package to application/)
  check("packages/dialog/test/entry.ts",
    'run([`import "./src/label.ts"`], { cwd: new URL("../../../apps/web", import.meta.url) })',
    /package to application/)
  check("packages/button/src/button.css", '@import "../../../apps/web/src/app.css";', /package to application/)
  check("packages/button/src/button.css", 'body{background:url("../../dialog/src/icon.svg")}', /private module/)
  check("packages/button/src/button.css", '@plugin "../../../apps/web/src/plugin.ts";', /package to application/)
  const definition = "packages/button/package.json"
  write(definition, JSON.stringify({ name: "@desk/button", exports: { "./*": "./src/*.ts" } }))
  assert.throws(() => { verifyBoundaries(inspect(), []) }, /wildcard export/)
  write(definition, JSON.stringify({ name: "@desk/button", exports: { "./label": "./src/absent.ts" } }))
  assert.throws(() => { verifyBoundaries(inspect(), []) }, /missing public entry/)
  write(definition, JSON.stringify({ name: "@desk/button", exports: { "./label": "./src/label.ts" } }))
  const edge = 'import "@desk/web/label"'
  write(entry, edge)
  const recorded = inspect()
  assert.ok(recorded.length)
  verifyBoundaries(inspect(), recorded)
  write(entry, source)
  assert.throws(() => { verifyBoundaries(inspect(), recorded) }, /obsolete/)
  write("packages/button/package.json", JSON.stringify({
    name: "@desk/button", exports: { "./label": "./src/label.ts" },
    devDependencies: { "@desk/dialog": "workspace:*" },
  }))
  assert.throws(() => { verifyBoundaries(inspect(), []) }, /cycle/)
} finally {
  rmSync(root, { recursive: true, force: true })
}
