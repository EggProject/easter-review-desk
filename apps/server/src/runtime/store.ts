import { Context } from "effect"
import { archiveChecksum } from "@easter-review-desk/review-operations/batch-archive-checksum" with { type: "macro" }
import { restoreArchivedBatch } from "@easter-review-desk/review-operations/batch-archive"
import { reviewMigrations } from "@easter-review-desk/storage/migrations"

export const migrations = Object.freeze(reviewMigrations(restoreArchivedBatch, archiveChecksum()))
export const startup = Object.freeze({ restore: restoreArchivedBatch })

export const MigrationPlan = Context.Reference<typeof migrations>("server/runtime/MigrationPlan", {
  defaultValue: () => migrations,
})
