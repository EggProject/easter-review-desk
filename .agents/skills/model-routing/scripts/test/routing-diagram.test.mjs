import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../routing-diagram', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-models.json', import.meta.url));

// A fake npx on PATH stands in for mermaid-cli: it logs its arguments and writes the -o file.
// PATH holds only the stub directory, so a real npx can never run. `breaksAfterFirst` makes the stub unrunnable after its first call.
function withStub(fn, { failing = false, stdoutError = false, breaksAfterFirst = false, killed = false, stub = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'routing-diagram-')), log = join(dir, 'npx.log');
  if (stub) {
    writeFileSync(join(dir, 'npx'), `#!/bin/sh
echo "$@" >> "${log}"
${failing ? 'echo "render broke" >&2; exit 1' : ''}
${stdoutError ? 'echo >&2; echo "mmdc stdout error"; exit 1' : ''}
while [ "$#" -gt 0 ]; do if [ "$1" = "-o" ]; then echo rendered > "$2"; fi; shift; done
${killed ? 'kill -TERM $$' : ''}
${breaksAfterFirst ? '/bin/chmod -x "$0"' : ''}
`);
    chmodSync(join(dir, 'npx'), 0o755);
  }
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, PATH: dir } });
  try { return fn({ dir, log, run }); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const table = (dir, change) => {
  const file = join(dir, 'models.json'), data = JSON.parse(readFileSync(fixture, 'utf8'));
  change(data); writeFileSync(file, JSON.stringify(data)); return file;
};
const drawn = (dir, change) => {
  const models = table(dir, change);
  const result = spawnSync(process.execPath, [script, '--models', models, '--out', dir], { encoding: 'utf8', env: { ...process.env, PATH: dir } });
  assert.equal(result.status, 0, result.stderr);
  return readFileSync(join(dir, 'model-routing.mmd'), 'utf8');
};
// The lines of one branch: from its header to the next branch's header.
const branchLines = (chart, title) => {
  const lines = chart.split('\n'), from = lines.findIndex(l => l.startsWith('  start --> ') && l.includes(`["${title}"]`));
  assert.ok(from >= 0, `branch ${title} is drawn`);
  const to = lines.findIndex((l, i) => i > from && l.startsWith('  start --> '));
  return lines.slice(from, to < 0 ? undefined : to);
};
const candidates = lines => lines.flatMap(l => {
  const m = /^  (\w+) --> (\w+)\["(\d+)\. (.*)"\]:::(on|off)$/.exec(l);
  return m ? [{ from: m[1], id: m[2], position: Number(m[3]), label: m[4], style: m[5] }] : [];
});
// The exact model name: the label part before <br/> or " (", without the position prefix, which candidates() already strips.
const nameOf = c => c.label.split('<br/>')[0].replace(/ \(.*$/, '');
// The exact candidate list of a branch: positions 1..n and the model names of its entries, with any [effort] cut off.
const assertBranch = (chart, title, entries) => {
  const found = candidates(branchLines(chart, title));
  assert.deepEqual(found.map(c => c.position), entries.map((_, i) => i + 1), `${title}: positions`);
  assert.deepEqual(found.map(nameOf), entries.map(e => e.replace(/\[.*$/, '')), `${title}: models`);
};
const fallbackAfter = (lines, last) => lines.find(l => l.startsWith(`  ${last.id} -->|`) && l.includes('(["sonnet'));

test('help exits 0 and names every option and the exit codes', () => {
  const result = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  // The options the script reads are the ones its option loop compares args[i] with.
  const loop = readFileSync(script, 'utf8').split('\n').filter(l => l.includes('args[i]')).join('\n');
  const options = new Set(loop.match(/'--[a-z]+'/g).map(x => x.slice(1, -1)));
  for (const option of options) assert.match(result.stdout, new RegExp(`${option}\\b`), option);
  assert.match(result.stdout, /Exit codes: 0 success, 2 on any failure/);
});

test('draws one numbered branch per role, in the order of models.json', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 0, result.stderr);
  const chart = readFileSync(join(dir, 'model-routing.mmd'), 'utf8');
  const data = JSON.parse(readFileSync(fixture, 'utf8'));
  for (const [role, order] of Object.entries(data.orders)) assertBranch(chart, role, order);
  assertBranch(chart, 'erős szint (--strong)', data.strongOrder);
  data.promptReview.forEach((member, i) => assertBranch(chart, `prompt review, ${i + 1}. tag`, member));
  // The dotted edge hangs off the head node of the replaced role and reads "<model> helyett <replacement>".
  const swap = data.expensiveReplacement, head = /^  start --> (\w+)\[/.exec(branchLines(chart, swap.role)[0])[1];
  const edges = chart.split('\n').filter(l => l.includes('drágább időszakban'));
  assert.equal(edges.length, 1, 'one replacement edge');
  assert.match(edges[0], new RegExp(`^  ${head} -\\.->\\|drágább időszakban\\| \\w+\\["${swap.model} helyett ${swap.replacement}"\\]:::fallback$`));
}));

test('the sonnet fallback hangs off the last candidate of a role branch and of the strong branch', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 0, result.stderr);
  const chart = readFileSync(join(dir, 'model-routing.mmd'), 'utf8');
  for (const title of ['review', 'erős szint (--strong)']) {
    const lines = branchLines(chart, title), found = candidates(lines);
    assert.ok(fallbackAfter(lines, found.at(-1)), `${title}: sonnet fallback after candidate ${found.length}`);
    for (const c of found.slice(0, -1)) assert.equal(fallbackAfter(lines, c), undefined, `${title}: only the last candidate links to the fallback`);
  }
}));

test('a disabled model is drawn grey and marked', () => withStub(({ dir, run }) => {
  const file = table(dir, d => { d.models.find(m => m.model === 'minimax-m3.1-flash').available = false; });
  const result = run('--models', file, '--out', dir);
  assert.equal(result.status, 0, result.stderr);
  const nodes = readFileSync(join(dir, 'model-routing.mmd'), 'utf8').split('\n').filter(l => l.includes('. minimax-m3.1-flash'));
  assert.ok(nodes.length > 1, 'the model is drawn in several branches');
  for (const node of nodes) {
    assert.match(node, /KIKAPCSOLVA/);
    assert.match(node, /:::off$/);
  }
}));

test('a disabled prompt review entry without an effort is drawn off and marked, as pick-model excludes it', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.promptReview[1][0] = 'gpt-6.1-sol'; d.models.find(m => m.model === 'gpt-6.1-sol').available = false; });
  const node = candidates(branchLines(chart, 'prompt review, 2. tag'))[0];
  assert.match(node.label, /^gpt-6\.1-sol<br\/>effort nélkül · .* · model<br\/>KIKAPCSOLVA/);
  assert.equal(node.style, 'off');
}));

test('a Claude name without a table row is drawn off in a role order and under --strong, as pick-model builds candidates from table rows only', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.orders.review.push('sonnet'); d.strongOrder.push('sonnet[high]'); });
  const role = candidates(branchLines(chart, 'review')).at(-1), strong = candidates(branchLines(chart, 'erős szint (--strong)')).at(-1);
  assert.equal(nameOf(role), 'sonnet');
  assert.equal(nameOf(strong), 'sonnet');
  for (const c of [role, strong]) {
    assert.equal(c.style, 'off', c.label);
    assert.match(c.label, /nincs sora a táblában, a pick-model kihagyja/);
  }
}));

test('a role shows only the effort rows that carry it, lowest first', () => withStub(({ dir, run }) => {
  const file = table(dir, d => {
    d.models.find(m => m.model === 'minimax-m3.1-flash').efforts = [
      { effort: 'high', maxParallel: 1, roles: ['keresés'] }, { effort: 'low', maxParallel: null, roles: ['keresés', 'kódolás'] },
    ];
  });
  const result = run('--models', file, '--out', dir);
  assert.equal(result.status, 0, result.stderr);
  const chart = readFileSync(join(dir, 'model-routing.mmd'), 'utf8');
  // keresés is on both rows, kódolás only on the low one.
  assert.match(chart, /minimax-m3\.1-flash<br\/>low, high max 1 ·/);
  assert.match(chart, /minimax-m3\.1-flash<br\/>low ·/);
}));

test('under --strong a model that is not erős is drawn off with the reason', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.strongOrder.splice(1, 0, 'deepseek-v4.1-flash'); });
  const found = candidates(branchLines(chart, 'erős szint (--strong)'));
  const weak = found[1];
  assert.match(weak.label, /^deepseek-v4\.1-flash</);
  assert.equal(weak.style, 'off');
  assert.match(weak.label, /nem erős szintű, --strong alatt kimarad/);
  assert.doesNotMatch(weak.label, /max \d/);
  assert.deepEqual(found.filter(c => c !== weak).map(c => c.style), ['on', 'on', 'on']);
}));

test('under --strong a row without minden lists its roles and a row with minden lists none', () => withStub(({ dir }) => {
  const data = JSON.parse(readFileSync(fixture, 'utf8')), chart = drawn(dir, () => {});
  const found = candidates(branchLines(chart, 'erős szint (--strong)')), byName = Object.fromEntries(found.map(c => [nameOf(c), c]));
  // gpt-6.1-sol[high] is a single row without minden, so exactly its roles are listed.
  const sol = data.models.find(m => m.model === 'gpt-6.1-sol').efforts.find(e => e.effort === 'high');
  assert.ok(!sol.roles.includes('minden'));
  assert.ok(byName['gpt-6.1-sol'].label.includes(`high max 2 (${sol.roles.join(', ')})`), byName['gpt-6.1-sol'].label);
  for (const name of ['fable', 'gemini-4-argon']) {
    const row = data.models.find(m => m.model === name).efforts;
    assert.ok(row.every(e => e.roles.includes('minden')), name);
    assert.doesNotMatch(byName[name].label, /[()]/, `${name}: no roles listed`);
  }
}));

test('a role branch does not list the roles of its rows', () => withStub(({ dir }) => {
  const chart = drawn(dir, () => {});
  for (const c of candidates(branchLines(chart, 'review'))) assert.doesNotMatch(c.label, /\(.*biztonsági review.*\)/, c.label);
}));

test('a prompt review entry without an effort is drawn as pick-model assigns it: call model, no effort, no parallel limit', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.promptReview[1][0] = 'gpt-6.1-sol'; });
  const node = candidates(branchLines(chart, 'prompt review, 2. tag'))[0];
  assert.match(node.label, /^gpt-6\.1-sol<br\/>effort nélkül · .* · model$/);
  assert.doesNotMatch(node.label, /codex-delegate|max \d|medium|high/);
}));

test('a Claude entry is drawn without a stray space or bare line when it has no effort', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.promptReview[1][1] = 'sonnet'; });
  assert.equal(candidates(branchLines(chart, 'prompt review, 1. tag'))[0].label, 'opus<br/>high (Claude)');
  assert.equal(candidates(branchLines(chart, 'prompt review, 2. tag'))[1].label, 'sonnet (Claude)');
}));

test('a Claude name without a table row stays on in prompt review, where pick-model calls it as a model', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.promptReview[1][1] = 'sonnet'; });
  const node = candidates(branchLines(chart, 'prompt review, 2. tag'))[1];
  assert.equal(node.style, 'on');
  assert.doesNotMatch(node.label, /nincs sora/);
}));

test('quotes and angle brackets in a note cannot break the chart', () => withStub(({ dir, run }) => {
  const file = table(dir, d => { d.models[0].notes = ['say "hi" <b>']; });
  const result = run('--models', file, '--out', dir);
  assert.equal(result.status, 0, result.stderr);
  const chart = readFileSync(join(dir, 'model-routing.mmd'), 'utf8');
  assert.match(chart, /say #quot;hi#quot; #lt;b#gt;/);
}));

test('a two-line note stays one statement and an entity-like note shows literally', () => withStub(({ dir }) => {
  const chart = drawn(dir, d => { d.models[0].notes = ['first\r\nsecond', 'keep #35; and #quot; as typed']; });
  assert.match(chart, /first<br\/>second/);
  assert.match(chart, /keep #35;35; and #35;quot; as typed/);
  for (const line of chart.split('\n').filter(Boolean)) assert.match(line, /^(%%|flowchart|  )/, `a statement per line: ${line}`);
}));

test('renders SVG and PNG with the pinned mermaid-cli', () => withStub(({ dir, log, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 0, result.stderr);
  const calls = readFileSync(log, 'utf8').trim().split('\n'), base = join(dir, 'model-routing');
  assert.deepEqual(calls, [
    `-y -p @mermaid-js/mermaid-cli@12.2.0 mmdc -i ${base}.mmd -o ${base}.svg`,
    `-y -p @mermaid-js/mermaid-cli@12.2.0 mmdc -i ${base}.mmd -o ${base}.png --size 6000`,
  ]);
  for (const ext of ['mmd', 'svg', 'png']) assert.ok(existsSync(`${base}.${ext}`), ext);
  assert.deepEqual(result.stdout.trim().split('\n'), ['mmd', 'svg', 'png'].map(ext => `${base}.${ext}`));
}));

test('a table pick-model rejects is not drawn', () => withStub(({ dir, log, run }) => {
  const file = table(dir, d => { d.orders.review.push('no-such-model'); });
  const result = run('--models', file, '--out', dir);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /pick-model rejected .*unknown model "no-such-model"/);
  assert.equal(existsSync(log), false);
}));

test('a missing --models file stops with exit 2 and pick-model\'s message', () => withStub(({ dir, log, run }) => {
  const result = run('--models', join(dir, 'missing.json'), '--out', dir);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^Error: pick-model rejected .*missing\.json: Error: cannot read the model table .*missing\.json/);
  assert.equal(existsSync(log), false);
}));

test('a nested --out directory that does not exist yet is created', () => withStub(({ dir, run }) => {
  const out = join(dir, 'a', 'b');
  const result = run('--models', fixture, '--out', out);
  assert.equal(result.status, 0, result.stderr);
  for (const ext of ['mmd', 'svg', 'png']) assert.ok(existsSync(join(out, `model-routing.${ext}`)), ext);
}));

test('an --out that is an existing file stops with exit 2 and Error:', () => withStub(({ dir, log, run }) => {
  const occupied = join(dir, 'occupied');
  writeFileSync(occupied, 'a file');
  const result = run('--models', fixture, '--out', occupied);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /^Error: .*occupied/);
  assert.equal(existsSync(log), false);
}));

test('a failing renderer stops with exit 2 and its message', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /mmdc failed for svg: render broke/);
}, { failing: true }));

test('a whitespace-only stderr does not hide the error on stdout', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 2);
  assert.equal(result.stderr, 'Error: mmdc failed for svg: mmdc stdout error\n');
}, { stdoutError: true }));

test('a renderer killed by a signal with no output names the signal', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^Error: mmdc failed for svg: killed by SIGTERM\n$/);
}, { killed: true }));

test('a PATH without npx stops with exit 2', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^Error: npx could not run for svg: /);
}, { stub: false }));

test('an npx that cannot start for the png call names the format', () => withStub(({ dir, run }) => {
  const result = run('--models', fixture, '--out', dir);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^Error: npx could not run for png: /);
}, { breaksAfterFirst: true }));

test('an unknown option stops with exit 2', () => {
  const result = spawnSync(process.execPath, [script, '--colour', 'red'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /invalid option or missing value: --colour/);
});

test('every option is checked before --help, so an unknown option after it exits 2', () => {
  const result = spawnSync(process.execPath, [script, '--help', '--colour'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.equal(result.stderr, 'Error: invalid option or missing value: --colour\n');
  assert.equal(result.stdout, '');
});

test('the real models.json can be drawn', () => withStub(({ dir, run }) => {
  const result = run('--out', dir);
  assert.equal(result.status, 0, result.stderr);
}));
