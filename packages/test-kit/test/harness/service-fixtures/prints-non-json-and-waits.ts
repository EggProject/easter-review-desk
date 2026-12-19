import { config } from "../../../src/config.ts"
import { writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// the test reads the started process id here to prove the launcher ended it
writeFileSync(join(tmpdir(), "review-desk-service-non-json.pid"), String(process.pid))
console.log(`not JSON ${String(process.pid)}`)

// the timer keeps the process alive until the launcher ends it
setInterval(() => {}, config.fixtures.keepAliveIntervalMs)
