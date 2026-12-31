// Reads KEY=value files: the Compose env-file subset that the deployment files use.
// A value with whitespace or # is quoted, as in Compose; a quoted value keeps its text as written.
export interface EnvProblem {
  readonly key: string
  readonly message: string
}

export interface EnvFile {
  readonly values: ReadonlyMap<string, string>
  readonly problems: readonly EnvProblem[]
}

const assignment = /^([A-Z][A-Z0-9_]*)=(.*)$/
const quoted = /^(["'])(.*)\1$/

function unquote(raw: string): string | undefined {
  const match = quoted.exec(raw)
  if (match) return match[2]
  return /[\s#"']/.test(raw) ? undefined : raw
}

export function parseEnvFile(text: string): EnvFile {
  const values = new Map<string, string>()
  const problems: EnvProblem[] = []
  text.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim()
    if (trimmed === "" || trimmed.startsWith("#")) return
    const match = assignment.exec(trimmed)
    const key = match?.[1]
    const raw = match?.[2]
    if (key === undefined || raw === undefined) {
      problems.push({ key: `${String(index + 1)}. sor`, message: "nem KULCS=érték alakú sor" })
      return
    }
    const value = unquote(raw)
    if (value === undefined) problems.push({ key, message: "a szóközt, # jelet vagy idézőjelet tartalmazó értéket tedd idézőjelek közé" })
    else if (values.has(key)) problems.push({ key, message: "kétszer szerepel" })
    else values.set(key, value)
  })
  return { values, problems }
}
