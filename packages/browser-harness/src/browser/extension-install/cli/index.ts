import { runInstallCheck } from "./check.ts"
import { resolveConfig } from "./config.ts"
import { describeFailure } from "./install-error.ts"

try {
  await runInstallCheck(resolveConfig(process.env), console.log)
} catch (error) {
  console.error(`install-check failed: ${describeFailure(error)}`)
  process.exitCode = 1
}
// The fixture origins and Chrome are stopped by now, so leaving explicitly only guards against a leftover handle.
process.exit()
