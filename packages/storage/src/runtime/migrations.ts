import { createHash } from "node:crypto"
import { batchMigration } from "../reviews/batch/migrations/batch.ts"
import { type ArchiveBatch, batchSummaryMigration } from "../reviews/batch/migrations/batch-summary.ts"
import { intakeMigration } from "../reviews/intake/migrations/intake.ts"
import { wholeElementMarksMigration } from "../reviews/intake/migrations/whole-element-marks.ts"
import { lifecycleMigration } from "../reviews/lifecycle/migrations/lifecycle.ts"
import { noOptionLabelMigration } from "../reviews/lifecycle/migrations/no-option-label.ts"
import { marksMigration } from "../reviews/marks/migrations/marks.ts"
import { sessionsMigration } from "../sessions/migrations/sessions.ts"
import { attemptMigration } from "../storage/attempt-migration.ts"
import { extensionConnectionMigration } from "../storage/extension-connection-migration.ts"
import { identityMigration } from "../storage/identity-migrations.ts"
import { reviewMigration } from "../storage/migrations/review.ts"
import { migrationChecksum } from "../storage/checksum.ts" with { type: "macro" }
import { releaseMigration, type ReleasedMigration } from "../storage/release.ts"
import { themeMigration } from "../storage/theme-migration.ts"
import { submissionsMigration } from "../submissions/migrations/submissions.ts"
import { taskUpdatedAtMigration } from "../tasks/migrations/task-updated-at.ts"
import { tasksMigration } from "../tasks/migrations/tasks.ts"

export const reviewMigrations = (restore: ArchiveBatch, archiveChecksum: string): readonly ReleasedMigration[] => [
  releaseMigration({ id: 1, name: "review", run: reviewMigration }, migrationChecksum("./migrations/review.ts")),
  releaseMigration({ id: 2, name: "lifecycle", run: lifecycleMigration }, migrationChecksum("../reviews/lifecycle/migrations/lifecycle.ts")),
  releaseMigration({ id: 3, name: "intake", run: intakeMigration }, migrationChecksum("../reviews/intake/migrations/intake.ts", "./sql/trigger.ts")),
  releaseMigration({ id: 4, name: "marks", run: marksMigration }, migrationChecksum("../reviews/marks/migrations/marks.ts", "./sql/json.ts")),
  releaseMigration({ id: 5, name: "batch", run: batchMigration }, migrationChecksum("../reviews/batch/migrations/batch.ts", "./sql/json.ts", "./sql/trigger.ts")),
  releaseMigration(tasksMigration, migrationChecksum("../tasks/migrations/tasks.ts", "../reviews/batch/migrations/owner-marks.ts", "./sql/json.ts", "./sql/trigger.ts")),
  releaseMigration(submissionsMigration, migrationChecksum("../submissions/migrations/submissions.ts")),
  releaseMigration(taskUpdatedAtMigration, migrationChecksum("../tasks/migrations/task-updated-at.ts", "../tasks/migrations/tasks.ts", "./sql/json.ts", "./sql/trigger.ts")),
  releaseMigration(sessionsMigration, migrationChecksum("../sessions/migrations/sessions.ts")),
  releaseMigration(noOptionLabelMigration, migrationChecksum("../reviews/lifecycle/migrations/no-option-label.ts")),
  releaseMigration(batchSummaryMigration(restore), createHash("sha256").update(
    migrationChecksum("../reviews/batch/migrations/batch-summary.ts", "./sql/json.ts") + archiveChecksum,
  ).digest("hex"), restore),
  releaseMigration(wholeElementMarksMigration, migrationChecksum("../reviews/intake/migrations/whole-element-marks.ts")),
  releaseMigration({ id: 13, name: "better-auth", run: identityMigration },
    migrationChecksum("./identity-migrations.ts", "./identity-schema.ts", "./schema.ts", "./constraints.ts")),
  releaseMigration({ id: 14, name: "login-attempts", run: attemptMigration },
    migrationChecksum("./attempt-migration.ts", "./schema.ts")),
  releaseMigration({ id: 15, name: "eggproject-theme", run: themeMigration }, migrationChecksum("./theme-migration.ts")),
  releaseMigration({ id: 16, name: "extension-connection", run: extensionConnectionMigration },
    migrationChecksum("./extension-connection-migration.ts", "./schema.ts")),
]
