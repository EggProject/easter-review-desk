import { Schema } from "effect"
import { storage } from "../../src/settings.ts"
import { rows } from "../tasks/database.ts"

const [folder, review] = Schema.decodeUnknownSync(Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString]))(Bun.argv.slice(2))
const [intake] = await rows(folder, "SELECT media, decision_id FROM review_intake WHERE review_id = $1 AND n = 1", review)
console.log(JSON.stringify({ intake, directory: storage.media }))
