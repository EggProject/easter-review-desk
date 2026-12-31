import { batchMigration } from "../reviews/batch/migrations/batch.ts"
import { type ArchiveBatch, batchSummaryMigration } from "../reviews/batch/migrations/batch-summary.ts"
import { intakeMigration } from "../reviews/intake/migrations/intake.ts"
import { wholeElementMarksMigration } from "../reviews/intake/migrations/whole-element-marks.ts"
import { lifecycleMigration } from "../reviews/lifecycle/migrations/lifecycle.ts"
import { noOptionLabelMigration } from "../reviews/lifecycle/migrations/no-option-label.ts"
import { marksMigration } from "../reviews/marks/migrations/marks.ts"
import { sessionsMigration } from "../sessions/migrations/sessions.ts"
import { reviewMigration } from "../storage/migrations/review.ts"
import type { Migration } from "../storage/migrator.ts"
import { submissionsMigration } from "../submissions/migrations/submissions.ts"
import { taskUpdatedAtMigration } from "../tasks/migrations/task-updated-at.ts"
import { tasksMigration } from "../tasks/migrations/tasks.ts"

export const reviewMigrations = (restore: ArchiveBatch): readonly Migration[] => [
  { id: 1, name: "review", run: reviewMigration },
  { id: 2, name: "lifecycle", run: lifecycleMigration },
  { id: 3, name: "intake", run: intakeMigration },
  { id: 4, name: "marks", run: marksMigration },
  { id: 5, name: "batch", run: batchMigration },
  tasksMigration,
  submissionsMigration,
  taskUpdatedAtMigration,
  sessionsMigration,
  noOptionLabelMigration,
  batchSummaryMigration(restore),
  wholeElementMarksMigration,
]
