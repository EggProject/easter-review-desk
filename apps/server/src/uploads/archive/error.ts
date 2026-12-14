import { Schema } from "effect"

const Rule = Schema.Literals(["unsafe-path", "links-forbidden", "missing-entry", "damaged-archive", "filesystem"])

export class ArchiveError extends Schema.TaggedError<ArchiveError>()("ArchiveError", {
  name: Schema.String,
  rule: Rule,
  detail: Schema.String,
}) {
  override get message(): string {
    return `${this.name}: ${this.rule}: ${this.detail}`
  }
}

export const archiveError = (name: string, rule: typeof Rule.Type) => (cause: unknown): ArchiveError =>
  new ArchiveError({ name, rule, detail: cause instanceof Error ? cause.message : String(cause) })
