interface Consumer {
  readonly owner: string
  readonly file: string
}

// Expectations come from the scenario. Neither a plan nor a passing report
// can prove that a consumer absent from both was unnecessary.
export function compareCoverage(expected: readonly Consumer[], planned: readonly Consumer[], executed: readonly Consumer[]) {
  const identity = ({ owner, file }: Consumer) => owner + " " + file
  const required = new Set(expected.map(identity))
  const differences: string[] = []
  function compare(stage: string, entries: readonly Consumer[]) {
    const seen = new Set<string>()
    for (const entry of entries.map(identity)) {
      if (!required.has(entry)) differences.push(stage + " unexpected " + entry)
      if (seen.has(entry)) differences.push(stage + " duplicate " + entry)
      seen.add(entry)
    }
    for (const entry of required) if (!seen.has(entry)) differences.push(stage + " missing " + entry)
  }
  compare("plan", planned)
  compare("report", executed)
  if (differences.length) throw new Error(differences.join("\n"))
}
