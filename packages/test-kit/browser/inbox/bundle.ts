import { execFileSync } from "node:child_process"

const webFolder = new URL("../../../../apps/web/", import.meta.url)

export function buildInboxBundle(directory: string): void {
  execFileSync(
    "bun",
    ["run", "build", "--configLoader", "native", "--outDir", directory, "--emptyOutDir"],
    { cwd: webFolder, stdio: "inherit" }
  )
}
