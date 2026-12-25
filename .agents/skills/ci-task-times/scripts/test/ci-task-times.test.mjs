import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const script = fileURLToPath(new URL('../ci-task-times', import.meta.url));
const fakeGh = fileURLToPath(new URL('fixtures/gh', import.meta.url));
const repo = ['--repo', 'acme/widgets'];
const zipPath = id => `repos/acme/widgets/actions/artifacts/${id}/zip`;

const execution = (seconds, exitCode = 0) => ({ startTime: 1_000_000, endTime: 1_000_000 + Math.round(seconds * 1000), exitCode });
const miss = (taskId, seconds, exitCode) => ({ taskId, cache: { status: 'MISS' }, execution: execution(seconds, exitCode) });
const hit = (taskId, seconds) => ({ taskId, cache: { status: 'HIT' }, execution: execution(seconds) });
const summary = (requested, tasks) => ({ execution: { command: `turbo run ${requested.join(' ')}` }, tasks });

// An artifact is its listing row plus the files in its zip: null means the zip does not exist, a string means
// the zip holds those raw bytes.
const turbo = body => ({ 'agent-native/.turbo/runs/summary.json': JSON.stringify(body), '_temp/ci-only-plan.json': '[]' });
const artifact = (id, run, created, files, expired = false) => ({ listing: { expired, id, run, created }, files });

const defaults = [
  artifact(111, 11, '2026-11-10T13:30:00Z', turbo(summary(['a#test', 'b#test', 'zero#test'],
    [miss('a#test', 100), miss('b#test', 10), miss('dep#build', 900), miss('zero#test', 0)]))),
  artifact(121, 12, '2026-11-11T08:00:00Z', turbo(summary(['a#test', 'b#test'], [miss('a#test', 101, 1), hit('b#test', 500)]))),
  artifact(122, 12, '2026-11-11T09:00:00Z', turbo(summary(['a#test'], [miss('a#test', 40)]))),
  artifact(131, 13, '2026-11-11T08:30:00Z', { '_temp/ci-only-plan.json': '[]' }),
  artifact(141, 14, '2026-11-01T10:00:00Z', null, true),
];

const single = (requested, tasks) => [artifact(1, 1, '2026-11-10T13:30:00Z', turbo(summary(requested, tasks)))];

function sandbox({ withGh = true, isolatedPath = false } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'ci-task-times-test-'));
  const bin = join(directory, 'bin');
  mkdirSync(bin);
  if (withGh) {
    copyFileSync(fakeGh, join(bin, 'gh'));
    chmodSync(join(bin, 'gh'), 0o755);
  }
  if (isolatedPath) symlinkSync(process.execPath, join(bin, 'node'));
  const scratch = join(directory, 'tmp');
  mkdirSync(scratch);
  const calls = join(directory, 'calls.jsonl');
  const env = {
    ...process.env,
    PATH: isolatedPath ? bin : `${bin}:${process.env.PATH ?? ''}`,
    TMPDIR: scratch,
    FAKE_GH_ARTIFACTS: join(directory, 'artifacts.jsonl'),
    FAKE_GH_ZIPS: join(directory, 'zips'),
    FAKE_GH_CALLS: calls,
  };
  return { directory, scratch, calls, env };
}

function publish(box, artifacts, { listing = true } = {}) {
  if (listing) writeFileSync(box.env.FAKE_GH_ARTIFACTS, artifacts.map(item => JSON.stringify(item.listing)).join('\n'));
  mkdirSync(box.env.FAKE_GH_ZIPS);
  for (const { listing: row, files } of artifacts) {
    if (files === null) continue;
    const zip = join(box.env.FAKE_GH_ZIPS, `${row.id}.zip`);
    if (typeof files === 'string') { writeFileSync(zip, files); continue; }
    const content = join(box.directory, 'content', String(row.id));
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(dirname(join(content, path)), { recursive: true });
      writeFileSync(join(content, path), body);
    }
    const made = spawnSync('zip', ['-q', '-r', zip, '.'], { cwd: content, encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
  }
}

// With `measurements` (the file's raw text), the run gets --measurements <file> and returns the file's text after it.
// `fileMode` sets the mode of that file; `files` lists the directory next to it, where a temporary file would appear.
// `replaceWithDir` points FAKE_GH_REPLACE_WITH_DIR at that file, so a download replaces it with a directory.
function run(args, { artifacts = defaults, listing = true, measurements, measurementsName = 'measurements.json', fileMode, nodeArguments = [], replaceWithDir = false, ...options } = {}) {
  const box = sandbox(options);
  try {
    publish(box, artifacts, { listing });
    const file = join(box.directory, measurementsName);
    if (replaceWithDir) box.env.FAKE_GH_REPLACE_WITH_DIR = file;
    if (measurements !== undefined) writeFileSync(file, measurements);
    if (fileMode !== undefined) chmodSync(file, fileMode);
    const extra = measurements === undefined ? [] : ['--measurements', file];
    const result = spawnSync(process.execPath, [...nodeArguments, script, ...args, ...extra], { encoding: 'utf8', env: box.env });
    const recorded = existsSync(box.calls) ? readFileSync(box.calls, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
    const written = measurements === undefined || replaceWithDir ? undefined : readFileSync(file, 'utf8');
    const files = readdirSync(box.directory);
    return { ...result, calls: recorded, leftovers: readdirSync(box.scratch), written, files };
  } finally {
    rmSync(box.directory, { recursive: true, force: true });
  }
}

function tasksOf(artifacts) {
  const result = run(repo, { artifacts });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).tasks;
}

test('help names every long option the script reads', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0, result.stderr);
  const parser = readFileSync(script, 'utf8').split('function parseArgs')[1].split('function listArtifacts')[0];
  const options = [...new Set(parser.match(/'--[a-z-]+'/g).map(option => option.slice(1, -1)))];
  assert.deepEqual(options.sort(), ['--help', '--markdown', '--measurements', '--repo']);
  for (const option of options) assert.ok(result.stdout.includes(option), `${option} is missing from --help`);
});

test('help names every top-level JSON field, the exact maximum and the tools it runs', () => {
  const help = run(['--help']).stdout;
  const report = JSON.parse(run(repo).stdout);
  assert.deepEqual(Object.keys(report), ['repo', 'artifact', 'runs', 'artifacts', 'from', 'to', 'tasks']);
  for (const field of Object.keys(report)) assert.match(help, new RegExp(`^  ${field} `, 'm'), `${field} is missing from --help`);
  for (const text of ['exact', 'unzip', 'gh api']) assert.ok(help.includes(text), `${text} is missing from --help`);
});

test('usage errors exit 2 without calling gh', () => {
  for (const args of [[], ['--repo'], ['--repo', 'acme'], [...repo, '--run', '1'], [...repo, '--measurements']]) {
    const result = run(args);
    assert.equal(result.status, 2, `${args.join(' ')}: ${result.stderr}`);
    assert.deepEqual(result.calls, [], args.join(' '));
  }
});

test('measures only the requested uncached executions of every unexpired artifact, both attempts of a run included', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.from, '2026-11-10 14:30');
  assert.equal(report.to, '2026-11-11 10:00');
  assert.deepEqual(report.tasks, [
    { task: 'a#test', executions: 3, median: 100, p95: 101, max: 101, limitMinutes: 10 },
    { task: 'b#test', executions: 1, median: 10, p95: 10, max: 10, limitMinutes: 5 },
    { task: 'zero#test', executions: 1, median: 0, p95: 0, max: 0, limitMinutes: 5 },
  ]);
  assert.deepEqual(result.leftovers, []);
});

test('every download names the artifact id, an expired artifact is not downloaded', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  const downloads = result.calls.filter(call => call[0] === 'api' && call[1].endsWith('/zip'));
  assert.deepEqual(downloads.map(call => call[1]).sort(), [111, 121, 122, 131].map(zipPath));
  assert.equal(result.calls.filter(call => call[0] === 'run').length, 0);
  const listing = result.calls.find(call => call.includes('--paginate'));
  assert.match(listing[listing.indexOf('--jq') + 1], /[{,]\s*id\s*[,}]/);
});

test('runs counts the runs and artifacts the artifacts that contributed a Turbo summary', () => {
  const report = JSON.parse(run(repo).stdout);
  assert.equal(report.runs, 2, 'runs 11 and 12; the artifact of run 13 has no .turbo/runs file');
  assert.equal(report.artifacts, 3, 'artifacts 111, 121 and 122; 131 contributes nothing and 141 is expired');
});

test('from and to are the creation times of the oldest and newest artifacts that held a Turbo summary', () => {
  const measured = summary(['a#test'], [miss('a#test', 10)]);
  const report = JSON.parse(run(repo, { artifacts: [
    artifact(1, 1, '2026-11-09T10:00:00Z', { '_temp/ci-only-plan.json': '[]' }),
    artifact(2, 2, '2026-11-10T10:00:00Z', turbo(measured)),
    artifact(3, 3, '2026-11-12T10:00:00Z', turbo(measured)),
    artifact(4, 4, '2026-11-13T10:00:00Z', { '_temp/ci-only-plan.json': '[]' }),
  ] }).stdout);
  assert.equal(report.from, '2026-11-10 11:00');
  assert.equal(report.to, '2026-11-12 11:00');
});

test('the limit is three times the maximum, rounded up to a 5-minute step', () => {
  const report = JSON.parse(run(repo).stdout);
  const limits = Object.fromEntries(report.tasks.map(task => [task.task, task.limitMinutes]));
  assert.equal(limits['a#test'], 10, '3 x 101 s is 5.05 min, so 10');
  assert.equal(limits['b#test'], 5, '3 x 10 s is 0.5 min, so 5');
});

test('an even number of executions has the mean of the two middle values as its median', () => {
  const [task] = tasksOf(single(['even#test'], [miss('even#test', 10), miss('even#test', 20)]));
  assert.deepEqual(task, { task: 'even#test', executions: 2, median: 15, p95: 20, max: 20, limitMinutes: 5 });
});

test('with 20 executions the p95 is the 19th smallest value', () => {
  const tasks = Array.from({ length: 20 }, (_, i) => miss('many#test', 20 - i));
  const [task] = tasksOf(single(['many#test'], tasks));
  assert.equal(task.executions, 20);
  assert.equal(task.p95, 19);
  assert.equal(task.median, 11, 'the mean of the 10th and 11th values is 10.5, rounded to 11');
  assert.equal(task.max, 20);
});

test('values are rounded to whole seconds, the limit comes from the exact maximum', () => {
  const tasks = tasksOf(single(['up#test', 'down#test'], [miss('up#test', 100.6), miss('down#test', 100.4)]));
  const byName = Object.fromEntries(tasks.map(task => [task.task, task]));
  assert.deepEqual(byName['up#test'], { task: 'up#test', executions: 1, median: 101, p95: 101, max: 101, limitMinutes: 10 });
  assert.deepEqual(byName['down#test'], { task: 'down#test', executions: 1, median: 100, p95: 100, max: 100, limitMinutes: 10 },
    '3 x 100.4 s is 5.02 min, so 10, though the rounded 100 s would give 5');
});

test('--markdown prints the table', () => {
  const result = run([...repo, '--markdown']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Runs: 2, artifacts: 3, from 2026-11-10 14:30 to 2026-11-11 10:00 \(Europe\/Budapest\)\./);
  assert.match(result.stdout, /\| `a#test` \| 3 \| 100 \| 101 \| 101 \| 10 \|/);
});

test('a failed artifact listing exits 1', () => {
  const result = run(repo, { listing: false });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /gh api failed/);
});

test('a missing gh exits 1 with a named error', () => {
  const result = run(repo, { withGh: false, isolatedPath: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ci-task-times: gh api failed/);
  assert.doesNotMatch(result.stderr, /TypeError|\n\s+at /);
});

test('no unexpired artifact exits 1 without downloading', () => {
  const result = run(repo, { artifacts: [defaults[4]] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no unexpired ci-task-summaries-ci-only artifact/);
  assert.equal(result.calls.filter(call => call[1]?.endsWith('/zip')).length, 0);
});

test('a failed download exits 1 and removes the download directory', () => {
  const result = run(repo, { artifacts: defaults.map(item => (item.listing.id === 121 ? { ...item, files: null } : item)) });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /download failed:\n121: gh api: no artifact 121/);
  assert.deepEqual(result.leftovers, []);
});

test('a corrupt zip exits 1 with an unzip error and removes the download directory', () => {
  const result = run(repo, { artifacts: single(['a#test'], []).map(item => ({ ...item, files: 'not a zip' })) });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /download failed:\n1: unzip: /);
  assert.deepEqual(result.leftovers, []);
});

test('a missing unzip exits 1 with a named error', () => {
  const result = run(repo, { isolatedPath: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /download failed:\n\d+: unzip: .*ENOENT/);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
  assert.deepEqual(result.leftovers, []);
});

test('a malformed summary exits 1 with a named error and removes the download directory', () => {
  const result = run(repo, { artifacts: [artifact(1, 1, '2026-11-10T13:30:00Z', { 'agent-native/.turbo/runs/summary.json': '{not json' })] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ci-task-times: cannot parse .*[/]1[/]agent-native[/]\.turbo[/]runs[/]summary\.json: /);
  assert.doesNotMatch(result.stderr, /\n\s+at /);
  assert.deepEqual(result.leftovers, []);
});

test('artifacts without any Turbo summary exit 1 and remove the download directory', () => {
  const result = run(repo, { artifacts: [defaults[3]] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ci-task-times: no \.turbo\/runs summary/);
  assert.deepEqual(result.leftovers, []);
});

test('SIGTERM during the downloads stops gh, removes the download directory and exits non-zero', { timeout: 30_000 }, async () => {
  const box = sandbox();
  try {
    publish(box, defaults);
    const blocked = join(box.directory, 'blocked');
    mkdirSync(blocked);
    const child = spawn(process.execPath, [script, ...repo], { env: { ...box.env, FAKE_GH_BLOCK: blocked }, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    const exited = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal })));
    const unexpired = defaults.filter(item => !item.listing.expired).length;
    for (let i = 0; i < 500 && readdirSync(blocked).length < unexpired; i += 1) await sleep(20);
    const pids = readdirSync(blocked).map(Number);
    assert.equal(pids.length, unexpired, 'every download should be running');
    child.kill('SIGTERM');
    const { code, signal } = await exited;
    assert.equal(signal, null, 'the script handled SIGTERM itself');
    assert.notEqual(code, 0);
    assert.match(stderr, /interrupted by SIGTERM/);
    assert.deepEqual(readdirSync(box.scratch), []);
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, `gh ${pid} is still running`);
  } finally {
    rmSync(box.directory, { recursive: true, force: true });
  }
});

const budapestToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());

test('--measurements rewrites the measured tasks and keeps every entry the measurement does not cover', () => {
  const before = budapestToday();
  const result = run(repo, { measurements: JSON.stringify({
    measuredAt: '2026-11-01',
    source: 'old',
    tasks: {
      'a#test': { manualTimeoutSeconds: 120 },
      'b#test': { maxSeconds: 400, runs: 9 },
      'new#test': { manualTimeoutSeconds: 600 },
      'gone#test': { maxSeconds: 3, runs: 11 },
    },
  }) });
  assert.equal(result.status, 0, result.stderr);
  const written = JSON.parse(result.written);
  assert.ok([before, budapestToday()].includes(written.measuredAt), written.measuredAt);
  assert.equal(written.source, '2 CI runs, 3 ci-task-summaries-ci-only artifacts, 2026-11-10 14:30 through 2026-11-11 10:00 '
    + '(Europe/Budapest); uncached executions of the tasks each turbo run names; every artifact of a run, reruns included');
  assert.deepEqual(written.tasks, {
    'a#test': { maxSeconds: 101, runs: 3 },
    'b#test': { maxSeconds: 10, runs: 1 },
    'zero#test': { maxSeconds: 0, runs: 1 },
    'new#test': { manualTimeoutSeconds: 600 },
    'gone#test': { maxSeconds: 3, runs: 11 },
  });
  assert.match(result.stderr, /^ci-task-times: kept without a new measurement: new#test, gone#test$/m);
  assert.ok(result.written.endsWith('}\n'));
  assert.deepEqual(result.files.filter(name => name.endsWith('.tmp')), []);
  assert.deepEqual(JSON.parse(result.stdout).tasks[0], { task: 'a#test', executions: 3, median: 100, p95: 101, max: 101, limitMinutes: 10 });
});

test('--measurements writes the exact maximum, so the limit computed from the file matches limitMinutes', () => {
  const result = run(repo, {
    artifacts: single(['down#test'], [miss('down#test', 100.4)]),
    measurements: JSON.stringify({ tasks: {} }),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.written).tasks, { 'down#test': { maxSeconds: 100.4, runs: 1 } });
  assert.equal(JSON.parse(result.stdout).tasks[0].limitMinutes, 10, 'the rounded 100 s would give 5');
});

test('--measurements exits 1 when no task was measured and leaves the file unchanged', () => {
  const content = JSON.stringify({ measuredAt: '2026-11-01', tasks: { 'a#test': { maxSeconds: 5, runs: 1 } } });
  const artifacts = single(['a#test'], [hit('a#test', 5)]);
  const measured = run(repo, { artifacts, measurements: content });
  assert.equal(measured.status, 1, measured.stderr);
  assert.match(measured.stderr, /^ci-task-times: no task was measured in .*[/]measurements\.json$/m);
  assert.equal(measured.written, content, 'the file is left as it was');
  const reported = run(repo, { artifacts });
  assert.equal(reported.status, 0, reported.stderr);
  assert.deepEqual(JSON.parse(reported.stdout).tasks, []);
});

test('an unreadable measurement file exits 1 before any gh call', () => {
  for (const [content, message] of [['{not json', /cannot read measurement file .*measurements\.json: /], ['{"tasks": []}', /measurement file .* has no "tasks" object/], ['null', /has no "tasks" object/]]) {
    const result = run(repo, { measurements: content });
    assert.equal(result.status, 1, content);
    assert.match(result.stderr, message, content);
    assert.deepEqual(result.calls, [], content);
    assert.equal(result.written, content, 'the file is left as it was');
  }
});

test('a missing measurement file exits 1 before any gh call', () => {
  const result = run([...repo, '--measurements', join(tmpdir(), 'ci-task-times-no-such-dir', 'measurements.json')]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /cannot read measurement file .*ENOENT/);
  assert.deepEqual(result.calls, []);
});

test('a failed download leaves the measurement file unchanged', () => {
  const content = JSON.stringify({ measuredAt: '2026-11-01', tasks: { 'a#test': { maxSeconds: 5, runs: 1 } } });
  const result = run(repo, { artifacts: defaults.map(item => (item.listing.id === 121 ? { ...item, files: null } : item)), measurements: content });
  assert.equal(result.status, 1);
  assert.equal(result.written, content);
});

test('--measurements keeps an entry whose task name is an Object.prototype key', () => {
  const result = run(repo, { measurements: JSON.stringify({ tasks: { constructor: { manualTimeoutSeconds: 60 } } }) });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.written).tasks.constructor, { manualTimeoutSeconds: 60 });
  assert.match(result.stderr, /^ci-task-times: kept without a new measurement: constructor$/m);
});

test('--measurements replaces a read-only target file', () => {
  const result = run(repo, { measurements: JSON.stringify({ tasks: {} }), fileMode: 0o444 });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.written).tasks, {
    'a#test': { maxSeconds: 101, runs: 3 },
    'b#test': { maxSeconds: 10, runs: 1 },
    'zero#test': { maxSeconds: 0, runs: 1 },
  });
});

// A write that fails after it has created the file, as on a full disk. A read-only directory cannot stand in for it,
// because root writes into one too.
const failingWrite = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const write = fs.writeFileSync;
fs.writeFileSync = (path, ...rest) => {
  write(path, ...rest);
  if (String(path).endsWith('.tmp')) throw new Error('ENOSPC: no space left on device');
};
syncBuiltinESMExports();
`)}`;

test('a failed write of the measurement file exits 1 and leaves no temporary file', () => {
  const content = JSON.stringify({ tasks: { 'a#test': { manualTimeoutSeconds: 60 } } });
  const result = run(repo, { measurements: content, nodeArguments: ['--import', failingWrite] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ci-task-times: cannot write measurement file .*measurements\.json: ENOSPC/);
  assert.equal(result.written, content, 'the file is left as it was');
  assert.deepEqual(result.files.filter(name => name.endsWith('.tmp')), []);
});

// The temporary name is longer than the file name, so here the write and also the removal of the temporary file fail.
test('a failed removal of the temporary file does not hide why the write failed', () => {
  const content = JSON.stringify({ tasks: { 'a#test': { manualTimeoutSeconds: 60 } } });
  const result = run(repo, { measurements: content, measurementsName: `${'m'.repeat(250)}.json` });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^ci-task-times: cannot write measurement file \S+: ENAMETOOLONG.*; cannot remove \S+\.tmp: ENAMETOOLONG.*\n$/);
  assert.equal(result.written, content, 'the file is left as it was');
});

test('a failed rename exits 1 and removes the temporary file it had written', () => {
  const content = JSON.stringify({ tasks: { 'a#test': { manualTimeoutSeconds: 60 } } });
  const result = run(repo, { artifacts: single(['a#test'], [miss('a#test', 10)]), measurements: content, replaceWithDir: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ci-task-times: cannot write measurement file .*measurements\.json: /);
  assert.deepEqual(result.files.filter(name => name.endsWith('.tmp')), []);
});
