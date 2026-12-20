import { MessageChannel } from "node:worker_threads"
console.log(JSON.stringify({ kind: "prints-and-waits" }))

// Keep the event loop referenced until the launcher sends SIGTERM.
new MessageChannel().port1.ref()
