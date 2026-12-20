import { fileURLToPath } from "node:url"

await Bun.build({
  entrypoints: [fileURLToPath(new URL("src/html/frame-bootstrap.ts", import.meta.url))],
  outdir: fileURLToPath(new URL("dist/html/", import.meta.url)),
  target: "browser",
  format: "iife",
})
