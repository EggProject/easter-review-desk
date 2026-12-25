import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = fileURLToPath(new URL('../check-pages.mjs', import.meta.url));
const routing = "<script>window.addEventListener('hashchange', show)</script>";
const page = ({ menu = ['a', 'b'], sections = ['a', 'b'], body = '', script: js = routing } = {}) =>
  `<nav>${menu.map(id => `<a href="#${id}">${id}</a>`).join('')}</nav><main>${sections.map(id => `<section id="${id}">${body}</section>`).join('')}</main>${js}`;

function run(html, ...flags) {
  const dir = mkdtempSync(join(tmpdir(), 'check-pages-'));
  try {
    const file = join(dir, 'index.html');
    writeFileSync(file, html);
    const out = spawnSync(process.execPath, [script, file, ...flags], { encoding: 'utf8' });
    return { code: out.status, text: out.stdout + out.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a page per menu item passes', () => {
  const { code, text } = run(page());
  assert.equal(code, 0);
  assert.match(text, /ok: 2 pages/);
});

test('a menu item with no page is reported', () => {
  const { code, text } = run(page({ menu: ['a', 'b', 'c'] }));
  assert.equal(code, 1);
  assert.match(text, /menu-without-page: c/);
});

test('a page with no menu item is reported', () => {
  const { code, text } = run(page({ sections: ['a', 'b', 'c'] }));
  assert.equal(code, 1);
  assert.match(text, /page-without-menu: c/);
});

test('a different order in the menu and the pages is reported', () => {
  const { code, text } = run(page({ menu: ['b', 'a'] }));
  assert.equal(code, 1);
  assert.match(text, /order-mismatch/);
});

test('a duplicate id is reported', () => {
  const { code, text } = run(page({ sections: ['a', 'b', 'b'] }));
  assert.equal(code, 1);
  assert.match(text, /duplicate-id: b/);
});

test('a link inside a page that points at no page is reported', () => {
  const { code, text } = run(page({ body: '<a href="#nowhere">x</a>' }));
  assert.equal(code, 1);
  assert.match(text, /dead-link: nowhere/);
});

test('a page with no hashchange listener is reported', () => {
  const { code, text } = run(page({ script: '' }));
  assert.equal(code, 1);
  assert.match(text, /no-routing/);
});

test('a hash inside a script is not read as a link', () => {
  const { code } = run(page({ script: routing + "<script>var s = 'href=\"#x\"'</script>" }));
  assert.equal(code, 0);
});

test('--json prints the findings as one document', () => {
  const { code, text } = run(page({ menu: ['a'] }), '--json');
  assert.equal(code, 1);
  assert.deepEqual(JSON.parse(text), { pages: 2, findings: [{ rule: 'page-without-menu', detail: 'b' }] });
});

test('a missing argument and an unreadable file exit 2', () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, '/nonexistent/index.html'], { encoding: 'utf8' }).status, 2);
});
