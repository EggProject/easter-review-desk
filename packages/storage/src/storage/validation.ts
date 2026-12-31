import { Effect } from "effect"
import { tables, validateConstraints } from "./constraints.ts"
import { invalidHistory } from "./history.ts"
import { validateData } from "./migration-data.ts"
import type { ReleasedMigration } from "./release.ts"
import { schemaChecksum } from "./schema.ts"

const owned = [...tables.map(table => table.name), "follow_comments", "follow_decision"]

// Signatures of the empty schema and each successive prefix of the released SQL.
const schemas = [
  "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "545113eaa0bbd02a4f337b431717a8e2f51057d3bae8e1211488442c286f54bd",
  "a7d66fb9171115881f4368faaf4cfee50f86d4b37ea535ece9e3935aa62bc9e3",
  "7d8151708cc16f008f59d6e29628455d1a313484f4bf8265ddad947550d798b8",
  "eafe6e1c233c6559733953ac2d0a45902a9adfe9ec5663277ca56ede2a491273",
  "400a69a0b72cf00589d85fa53079316ed8b3e7a6b86efdb009c6ff34adcdd080",
  "2c80810e358c1b28dd767241fcb667dc434d10b78efcb68aeee9186d37a2cf34",
  "110cb998840083d9f728f46349c121aee5549ca8f15296943b4e71430d064a67",
  "5fb6978a335f1b8af1323957d8ab31414469f4c053d9b64c33e5c1bd974113d4",
  "ec32b7e7d791c5aba9fe66fff6138e1fb62aaa16525bb5bae04b1a042efc4b07",
  "ec32b7e7d791c5aba9fe66fff6138e1fb62aaa16525bb5bae04b1a042efc4b07",
  "1aa25192df257767a9ccff12fd55830437536d9b36bc8c8fcc849b5dac49d5cd",
  "1aa25192df257767a9ccff12fd55830437536d9b36bc8c8fcc849b5dac49d5cd",
]

export const validateSchema = Effect.fnUntraced(function* (version: number) {
  const signature = yield* schemaChecksum(owned)
  if (signature !== schemas[version]) return yield* invalidHistory(`Unexpected schema after migration ${String(version)}`)
})

export const validateRows = Effect.fnUntraced(function* (completed: readonly ReleasedMigration[], verified: number | "legacy") {
  yield* validateConstraints(completed.length)
  // New uploads may contain explicit zero regions after the conversion.
  if (verified === "legacy") yield* validateData(completed, true)
  else if (verified < completed.length) yield* validateData(completed.slice(verified), false)
})
