import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = fileURLToPath(new URL('../ci-step-times', import.meta.url));
const fakeGh = fileURLToPath(new URL('fixtures/gh', import.meta.url));
const repo = ['--repo', 'acme/widgets'];

const at = seconds => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString();
const step = (name, start, end) => ({ name, started_at: at(start), completed_at: at(end) });
const job = (name, conclusion, length, steps = []) => ({ name, conclusion, started_at: at(0), completed_at: at(length), steps });
const path = (id, attempt = 1) => `repos/acme/widgets/actions/runs/${id}/attempts/${attempt}/jobs?per_page=100`;
const body = (...jobs) => ({ total_count: jobs.length, jobs });

const bodies = {
  [path(1)]: body(job('Main', 'success', 100, [step('Run actions/checkout@abc', 1, 9), step('Validate', 9, 14)]), job('Other', 'success', 5)),
  [path(1, 2)]: body(job('Main', 'success', 90, [step('Run actions/checkout@abc', 1, 8), step('Validate', 8, 12)])),
  [path(2)]: body(job('Main', 'success', 80, [step('Run actions/checkout@abc', 1, 12)])),
  [path(3)]: body(job('Main', 'failure', 10, [step('Run actions/checkout@abc', 1, 31)])),
  [path(4)]: body(job('Main', 'success', 70, [step('Run actions/checkout@abc', 1, 14)])),
  [path(5)]: { total_count: 101, jobs: [job('Main', 'success', 1)] },
};

function run(args) {
  const directory = mkdtempSync(join(tmpdir(), 'ci-step-times-'));
  try {
    const executable = join(directory, 'gh');
    copyFileSync(fakeGh, executable);
    chmodSync(executable, 0o755);
    const jobs = join(directory, 'jobs.json');
    writeFileSync(jobs, JSON.stringify(bodies));
    const calls = join(directory, 'calls.jsonl');
    const env = { ...process.env, PATH: `${directory}:${process.env.PATH ?? ''}`, FAKE_GH_JOBS: jobs, FAKE_GH_CALLS: calls };
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
    const recorded = existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
    return { ...result, calls: recorded };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('help names every long option the script reads', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0, result.stderr);
  const parser = readFileSync(script, 'utf8').split('function parseArgs')[1].split('function parseRun')[0];
  const options = [...new Set(parser.match(/'--[a-z-]+'/g).map(option => option.slice(1, -1)))];
  assert.ok(options.length >= 6, options.join(' '));
  for (const option of options) assert.ok(result.stdout.includes(option), `${option} is missing from --help`);
});

test('usage errors exit 2 without calling gh', () => {
  const cases = [
    [],
    ['--run', '1'],
    [...repo],
    ['--repo', 'acme', '--run', '1'],
    [...repo, '--run', 'x'],
    [...repo, '--run', '1:0'],
    [...repo, '--run', '1', '--step', 'checkout'],
    [...repo, '--run', '1', '--step', 'job=x'],
    [...repo, '--run', '1', '--job', '('],
    [...repo, '--run', '1', '--unknown', 'x'],
    [...repo, '--run'],
  ];
  for (const args of cases) {
    const result = run(args);
    assert.equal(result.status, 2, `${args.join(' ')}: ${result.stdout}${result.stderr}`);
    assert.equal(result.calls.length, 0, args.join(' '));
  }
});

test('reads each attempt and times the job and the first matching step', () => {
  const result = run([...repo, '--run', '1', '--run', '1:2', '--job', '^Main$', '--step', 'checkout=^Run actions/checkout', '--step', 'plan=^Validate$', '--step', 'missing=^Nope$']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls.map(call => call[1]), [path(1), path(1, 2)]);
  const out = JSON.parse(result.stdout);
  assert.deepEqual(out.runs, [
    { run: '1:1', job: 'Main', conclusion: 'success', seconds: { job: 100, checkout: 8, plan: 5, missing: null } },
    { run: '1:2', job: 'Main', conclusion: 'success', seconds: { job: 90, checkout: 7, plan: 4, missing: null } },
  ]);
  assert.deepEqual(out.summary.runs.Main.checkout, { n: 2, median: 7.5, min: 7, max: 8 });
  assert.equal(out.summary.runs.Main.missing, undefined);
});

test('the summary counts only successful jobs, apart for runs and baseline', () => {
  const result = run([...repo, '--run', '1:2', '--baseline', '2', '--baseline', '3', '--baseline', '4', '--step', 'checkout=checkout']);
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.baseline.length, 3);
  assert.deepEqual(out.summary.baseline.Main.checkout, { n: 2, median: 12, min: 11, max: 13 });
  assert.deepEqual(out.summary.runs.Main.checkout, { n: 1, median: 7, min: 7, max: 7 });
});

test('without --job every job is kept', () => {
  const out = JSON.parse(run([...repo, '--run', '1']).stdout);
  assert.deepEqual(out.runs.map(row => row.job), ['Main', 'Other']);
});

test('a failed gh call exits 1 with the path', () => {
  const result = run([...repo, '--run', '9']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /runs\/9\/attempts\/1\/jobs/);
  assert.match(result.stderr, /404/);
});

test('a run with more jobs than one page exits 1 instead of a partial answer', () => {
  const result = run([...repo, '--run', '5']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /has 101 jobs, only 1 were read/);
});
