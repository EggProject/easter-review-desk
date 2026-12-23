import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export function prepareTests(root: string, configs: string, expected: readonly string[]) {
  const folder = expected[0]?.split("/").slice(0, 2).join("/")
  if (!folder || !expected.every(file => file.startsWith(folder + "/"))) throw new Error("Invalid test owner " + expected.join(", "))
  const pkg = join(root, folder)
  const output = join(configs, randomUUID() + ".json")
  mkdirSync(configs, { recursive: true, mode: 0o700 })
  const config = ["vitest.config.ts", "vite.config.ts"].find(name => existsSync(join(pkg, name)))
  const include = expected.map(file => file.slice(folder.length + 1))
  const options = { include, passWithNoTests: false, reporters: ["default", "json"], outputFile: { json: output } }
  const prefix = config ? `import original from ${JSON.stringify(join(pkg, config))}` : "const original = {}"
  writeFileSync(join(configs, folder.split("/")[1] + ".mjs"), `${prefix}
export default async env => {
  const base = await (typeof original === "function" ? original(env) : original)
  return { ...base, test: { ...base.test, ...${JSON.stringify(options)} } }
}`)
  return output
}
