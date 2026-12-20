import { prebuildStdio } from "@easter-review-desk-mcp/test-kit/stdio/bundle-feature"
import "../../build-frame.ts"
import { fileURLToPath } from "node:url"

await Bun.build({
  entrypoints: [
    fileURLToPath(new URL("../../src/main.ts", import.meta.url)),
    fileURLToPath(new URL("./clock-entry.ts", import.meta.url)),
  ],
  naming: "[name].[ext]",
  outdir: fileURLToPath(new URL("../../dist/runtime/", import.meta.url)),
  target: "bun",
  external: ["sharp"],
})

await prebuildStdio(new URL("../../dist/runtime/worker/", import.meta.url), [
  new URL("../../../mcp/src/session/register.ts", import.meta.url),
])
