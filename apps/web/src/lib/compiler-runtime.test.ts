import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { build } from "vite"

it.live("resolves the bare Video.js runtime import and preserves subpaths and directive diagnostics", () => Effect.promise(async () => {
  const root = await mkdtemp(join(tmpdir(), "compiler-runtime-"))
  try {
    const entry = join(root, "entry.js")
    await writeFile(entry, 'import "./directive.js";\n')
    await writeFile(join(root, "directive.js"), '"use memo";\nconsole.log("directive probe");\n')
    const importer = fileURLToPath(import.meta.resolve("@videojs/react/video"))

    await expect(build({
      root,
      configFile: fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
      build: { write: false, rolldownOptions: { input: entry } },
      plugins: [{
        name: "check-compiler-runtime-resolution",
        async buildStart() {
          const reactRuntime = await this.resolve("react/compiler-runtime", importer)
          const bareRuntime = await this.resolve("react-compiler-runtime", importer)
          const subpath = await this.resolve("react-compiler-runtime/dist/index.js", importer)

          expect(reactRuntime?.id).toMatch(/\/react\/compiler-runtime\.js$/)
          expect(bareRuntime?.id).toBe(reactRuntime?.id)
          expect(subpath?.id).toMatch(/\/react-compiler-runtime\/dist\/index\.js$/)
        },
      }],
    })).rejects.toThrow(/\[MODULE_LEVEL_DIRECTIVE\].*"use memo".*directive\.js/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}))
