import { restoreArchivedBatch } from "@easter-review-desk/review-operations/batch-archive"
import { reviewMigrations } from "@easter-review-desk/storage/migrations"

export const migrations = reviewMigrations(restoreArchivedBatch)
