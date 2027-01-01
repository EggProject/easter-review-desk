import type { ArchiveBatch } from "../reviews/batch/migrations/batch-summary.ts"
import type { Migration } from "./migrator.ts"

// Released identifiers, names and SHA-256 digests are append-only.
const releases = [
  [1, "review", "655c178857f02b9e29b44d0b983c4ce5529208577e6845c0af7c573d731fb3e7"],
  [2, "lifecycle", "5accc5639baf281dec9531e262f8feb2f8ba1bb0140309f9be53a24acc1d47c5"],
  [3, "intake", "65f8c876347aa8dffa365f421cb85ebab17abf26553198ed2bcd5b5036a64625"],
  [4, "marks", "85b47fbd40ec61c363283de683137fda9019b442787852978bc103fa228b8c42"],
  [5, "batch", "7f5ee4cc450123f9d93688971e3cb64c3aceb488a5f12b0a019db1cb294b9f37"],
  [6, "tasks", "c3937e9957f12c73565e342d668a0b8e5fc5b5859a7dd8e52d71bc894caefd81"],
  [7, "submissions", "b5411ef67562b066b1672d07defa3b49f9fe9f81fb3bd8a3649cf4948a11c30b"],
  [8, "task-updated-at", "49a71855b44ddc0a3633b362a5a0dba6d7afadb7c4d05208d31066abfca51b72"],
  [9, "sessions", "5f024f6c0a0d4c90f88426c5e6de03821246cc1002d405597cd5224831793f74"],
  [10, "no-option-label", "f46f8e0f7be7c37c3eab7a6f5287fa142081837cd65df9b1725ad22c4a691bb0"],
  [11, "batch-summary", "3468613d1273c1e93723339c99fe5bbb0a8a164abdb93579b3dc5ae133401603"],
  [12, "whole-element-marks", "6a7d6767e95793c5608a61e8bcec775aefbc7f13aa6d47a10f5544e90c1dbe2f"],
  [13, "better-auth", "16bebb1ac47bd1c5af386554625184ce02f6c2acf7459ce59b7ae42bb57bb85d"],
  [14, "login-attempts", "5b5d6c36f7d164938fcfc586e1b0ed0ca42b2ce90bf62aef63ef0db751bae940"],
  [15, "eggproject-theme", "b49dca504124fd19e2bb244cafd600293e9ea02a7eb73cd790761e9c177d9ff9"],
  [16, "extension-connection", "34bb3001941b8034497801cefd026b62cbb508241fd20f1e954caebe364cbe86"],
] as const

export const releasedCount = releases.length
export type MigrationTarget = "prefix" | { readonly restore: ArchiveBatch }

export interface ReleasedMigration extends Migration {
  readonly checksum: string
  readonly restore: ArchiveBatch | undefined
}

// Bind each checksum to its frozen implementation. A copy with a substituted run
// function must fail even if it carries the name and checksum of a released step.
const issued = new WeakSet<ReleasedMigration>()

export function releaseMigration(step: Migration, checksum: string, restore?: ArchiveBatch): ReleasedMigration {
  const migration = Object.freeze({ ...step, checksum, restore })
  issued.add(migration)
  return migration
}

export function matchesRelease(migration: ReleasedMigration, position: number, target: MigrationTarget) {
  const expected = releases[position]
  return expected !== undefined && issued.has(migration) &&
    (target === "prefix" || migration.restore === (migration.id === 11 ? target.restore : undefined)) &&
    migration.id === expected[0] && migration.name === expected[1] && migration.checksum === expected[2]
}
