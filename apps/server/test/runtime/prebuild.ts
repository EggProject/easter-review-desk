import "../../build-frame.ts"
import "../mcp/integration/prebuild.ts"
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
