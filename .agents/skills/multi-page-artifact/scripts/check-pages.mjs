#!/usr/bin/env node
// Checks the structure of a multi-page artifact: every menu link has exactly one page and the reverse.
// Usage: node check-pages.mjs <index.html> [--json]
// Exit 0: clean. Exit 1: findings. Exit 2: usage error or unreadable file.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const path = args.find(a => !a.startsWith('--'));
if (!path) {
  console.error('usage: node check-pages.mjs <index.html> [--json]');
  process.exit(2);
}
let html;
try {
  html = readFileSync(path, 'utf8');
} catch (error) {
  console.error(`cannot read ${path}: ${error.message}`);
  process.exit(2);
}

const markup = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
const nav = (markup.match(/<nav[\s\S]*?<\/nav>/) || [''])[0];
const menu = [...nav.matchAll(/href="#([^"]+)"/g)].map(m => m[1]);
const pages = [...markup.matchAll(/<section\b[^>]*\sid="([^"]+)"/g)].map(m => m[1]);
const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const links = [...markup.matchAll(/href="#([^"]+)"/g)].map(m => m[1]);

const findings = [];
const add = (rule, detail) => findings.push({ rule, detail });
if (!nav) add('no-menu', 'the page has no <nav> element');
if (!/hashchange/.test(html)) add('no-routing', 'no script listens to hashchange, so every page would show at once');
for (const id of new Set(menu.filter((id, i) => menu.indexOf(id) !== i))) add('duplicate-menu-item', id);
for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) add('duplicate-id', id);
for (const id of menu) if (!pages.includes(id)) add('menu-without-page', id);
for (const id of pages) if (!menu.includes(id)) add('page-without-menu', id);
if (!findings.length && menu.join(' ') !== pages.join(' ')) add('order-mismatch', `menu: ${menu.join(', ')} | pages: ${pages.join(', ')}`);
for (const id of new Set(links)) if (!pages.includes(id)) add('dead-link', id);

if (json) console.log(JSON.stringify({ pages: pages.length, findings }));
else if (findings.length) for (const f of findings) console.log(`${f.rule}: ${f.detail}`);
else console.log(`ok: ${pages.length} pages, each with one menu item`);
process.exit(findings.length ? 1 : 0);
