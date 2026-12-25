import { resolve } from "node:path"
import { ci } from "../config.ts"
import { audit } from "./audit.ts"

const { lines, status } = await audit(resolve(import.meta.dirname, "../../.."), ci.audit)
console.log(lines.join("\n"))
process.exitCode = status
