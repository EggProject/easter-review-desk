// A stand-in for npx in the ci-lint tests: it answers the pinned yaml CLI with
// responses recorded from the real tool, keyed by the SHA-256 of the YAML on
// stdin, so no test reaches the npm registry or cache. With CI_LINT_RECORD=1
// it runs the real npx (from CI_LINT_REAL_PATH) and stores the new response.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const EXPECTED = ['--yes', 'yaml@2.9.1', '--json', '--single', '--strict']
const args = process.argv.slice(2)
if (args.join(' ') !== EXPECTED.join(' ')) {
  process.stderr.write(`fake-npx: unexpected arguments ${JSON.stringify(args)}, expected ${JSON.stringify(EXPECTED)}\n`)
  process.exit(3)
}
const table = process.env.CI_LINT_YAML_RESPONSES
const input = readFileSync(0, 'utf8')
const key = createHash('sha256').update(input).digest('hex')
const responses = JSON.parse(readFileSync(table, 'utf8'))
if (process.env.CI_LINT_RECORD === '1' && !responses[key]) {
  let response
  try {
    const stdout = execFileSync('npx', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PATH: process.env.CI_LINT_REAL_PATH, npm_config_ignore_scripts: 'true' } })
    response = { status: 0, stdout, stderr: '' }
  } catch (error) {
    const parseError = /YAML\w*Error[^\n]*/.exec(String(error.stderr))
    if (!parseError) throw error
    response = { status: error.status, stdout: String(error.stdout), stderr: `${parseError[0]}\n` }
  }
  responses[key] = response
  writeFileSync(table, `${JSON.stringify(Object.fromEntries(Object.entries(responses).sort()), null, 2)}\n`)
}
const response = responses[key]
if (!response) {
  process.stderr.write(`fake-npx: no recorded yaml response for this input; rerun the test with CI_LINT_RECORD=1\n`)
  process.exit(3)
}
process.stdout.write(response.stdout)
process.stderr.write(response.stderr)
process.exit(response.status)
