import { execFileSync } from "node:child_process"
import { resolve } from "node:path"
import { suite } from "../../../packages/test-kit/browser/inbox/config.ts"
import { bundleArgs } from "../../../packages/test-kit/browser/inbox/bundle.ts"

execFileSync("bun", bundleArgs(resolve("dist"), suite), { stdio: "inherit" })
