import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script = fileURLToPath(new URL('../ci-lint.mjs', import.meta.url));
// The script reads YAML with a pinned npm package through npx. The tests put a fake npx first on
// PATH that replays the responses recorded from that package (test/support/fake-npx.mjs).
const fakeNpx = fileURLToPath(new URL('./support/fake-npx.mjs', import.meta.url));
const responses = fileURLToPath(new URL('./fixtures/ci-lint/yaml-responses.json', import.meta.url));
const fakeBin = mkdtempSync(join(tmpdir(), 'ci-lint-npx-'));
after(() => rmSync(fakeBin, { recursive: true, force: true }));
writeFileSync(join(fakeBin, 'npx'), `#!/bin/sh\nexec "${process.execPath}" "${fakeNpx}" "$@"\n`, { mode: 0o755 });
const env = { ...process.env, PATH: `${fakeBin}${delimiter}${process.env.PATH}`, CI_LINT_YAML_RESPONSES: responses, CI_LINT_REAL_PATH: process.env.PATH };

const good = `
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
jobs:
  test:
    if: github.event_name != 'pull_request' || !github.event.pull_request.draft
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/upload-artifact@v4
        with:
          name: coverage
          overwrite: true
  release:
    if: github.event_name != 'pull_request' || !github.event.pull_request.draft
    uses: ./.github/workflows/release.yml
`;

function lint(t, files, ...args) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-lint-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'wf'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'wf', name), text);
  return spawnSync(process.execPath, [script, join(dir, 'wf'), ...args], { encoding: 'utf8', env });
}
const rules = result => JSON.parse(result.stdout).findings.map(f => `${f.job} ${f.rule}`);

test('a workflow that follows the skill is clean', (t) => {
  const result = lint(t, { 'ci.yml': good, 'notes.txt': 'ignored' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /ci-lint: 1 file\(s\) checked, 0 finding\(s\)/);
});

test('every rule reports its job', (t) => {
  const bad = `
on: [pull_request]
jobs:
  mac:
    runs-on: macos-latest
    steps:
      - uses: actions/upload-artifact@v4
        with:
          name: report-\${{ github.run_attempt }}
  matrix:
    if: \${{ !github.event.pull_request.draft }}
    timeout-minutes: 5
    runs-on: \${{ matrix.os }}
    strategy:
      matrix:
        os: [ubuntu-latest, macos-14]
    steps:
      - uses: actions/upload-artifact@v4
        with:
          name: report-\${{ github.run_attempt }}
          overwrite: true
`;
  const result = lint(t, { 'bad.yaml': bad }, '--json');
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(rules(result), [
    'mac draft-if', 'mac timeout', 'mac macos', 'mac upload-overwrite', 'mac upload-name',
    'matrix macos', 'matrix upload-name', 'matrix upload-name', 'matrix upload-name',
  ]);
});

test('a workflow that never runs on a pull request needs no draft if:', (t) => {
  const push = 'on:\n  push:\n    branches: [main]\njobs:\n  release:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: echo\n';
  assert.deepEqual(rules(lint(t, { 'release.yml': push }, '--json')), []);
  assert.deepEqual(rules(lint(t, { 'pr.yml': push.replace('push', 'pull_request_target') }, '--json')), ['release draft-if']);
});

test('an upload name shared by two jobs is reported once, on the second job', (t) => {
  const twice = good.replace('  release:', `  lint:
    if: github.event_name != 'pull_request' || !github.event.pull_request.draft
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/upload-artifact@v4
        with:
          name: coverage
          overwrite: true
  release:`);
  assert.deepEqual(rules(lint(t, { 'ci.yml': twice }, '--json')), ['lint upload-name']);
});

test('read, parse and usage errors exit 2', (t) => {
  const parse = lint(t, { 'broken.yml': 'jobs: [unclosed' });
  assert.equal(parse.status, 2); assert.match(parse.stderr, /^ci-lint: cannot parse /);
  const missing = spawnSync(process.execPath, [script, join(tmpdir(), 'ci-lint-missing-dir')], { encoding: 'utf8' });
  assert.equal(missing.status, 2); assert.match(missing.stderr, /^ci-lint: cannot read /);
  const usage = spawnSync(process.execPath, [script, '--fix'], { encoding: 'utf8' });
  assert.equal(usage.status, 2); assert.match(usage.stderr, /^ci-lint: unknown option: --fix/);
});

test('a missing npx is named, not hidden', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-lint-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'ci.yml'), good);
  const result = spawnSync(process.execPath, [script, join(dir, 'ci.yml')], { encoding: 'utf8', env: { ...process.env, PATH: dir } });
  assert.equal(result.status, 2); assert.match(result.stderr, /^ci-lint: npx is not installed/);
});

test('help names every long option the script reads', () => {
  const help = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' }).stdout;
  const source = readFileSync(script, 'utf8');
  for (const option of new Set([...source.matchAll(/args\.includes\('(--[a-z]+)'\)/g)].map(m => m[1]))) assert.ok(help.includes(option), option);
});
