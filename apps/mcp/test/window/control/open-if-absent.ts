import { Schema } from "effect"
import { openDeskWindowIfAbsent } from "../../../src/window/control/open.ts"
import { WindowOptions } from "../../../src/window/control/protocol.ts"

const options = Schema.decodeUnknownSync(Schema.fromJsonString(WindowOptions))(process.argv[2])
console.log(JSON.stringify(await openDeskWindowIfAbsent(options)))
