// Turbo stores this report with the result of a suite, and GitHub verifies it before it skips the job of the suite.
export function browserReport(suite: string) {
  return `packages/test-kit/.turbo/browser-report-${suite}.json`
}

// A job that runs several suites names a report of its own.
export function ownReport(suites: readonly string[], environment: Readonly<Record<string, string | undefined>>) {
  const [suite] = suites
  return suite !== undefined && suites.length === 1 && environment.PLAYWRIGHT_JSON_OUTPUT_FILE === undefined ? "/repo/" + browserReport(suite) : undefined
}

// A shared suite uses every processor, as a hosted job does.
export function sharedOptions(processors: number) {
  return ["--reporter=list,json", "--workers=" + String(processors)]
}

// Set while GitHub asks the cache: a suite that the cache does not hold ends at once without a report and runs in its own job.
export const reuseVariable = "REVIEW_DESK_BROWSER_REUSE"
