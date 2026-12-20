import { MessageChannel } from "node:worker_threads"
import { writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// the test reads the started process id here to prove the launcher ended it
writeFileSync(join(tmpdir(), "review-desk-service-non-json.pid"), String(process.pid))
console.log(`not JSON ${String(process.pid)}`)

// Keep the event loop referenced until the launcher sends SIGTERM.
new MessageChannel().port1.ref()
