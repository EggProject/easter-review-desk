import { fileURLToPath } from "node:url"

const result = await Bun.build({
  entrypoints: [fileURLToPath(new URL("src/html/frame-bootstrap.ts", import.meta.url))],
  target: "browser",
  format: "iife",
})
const [bootstrap] = result.outputs
if (!bootstrap) throw new Error("Missing frame bootstrap")
await Bun.write(new URL("dist/html/frame-bootstrap.json", import.meta.url), JSON.stringify(await bootstrap.text()))
