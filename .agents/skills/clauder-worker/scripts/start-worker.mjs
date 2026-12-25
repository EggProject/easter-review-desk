#!/usr/bin/env node
// Munkást indít a clauder paranccsal a saját worktree-jében. Leírás: ../SKILL.md
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `Használat: start-worker.mjs --name <feladatnév> --branch <ág> --brief <feladatfájl> [--author <modell>] [--reviewed] [--print]
  --author  a vizsgált kód szerzője; review-nál a másik modell indul
  --reviewed  az eltérő eszközbeállító fájlokat átnézted, a sandboxon kívüli telepítés mehet
  --print   csak kiírja a parancsot, semmit nem hoz létre és nem indít`;

const skill = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
// A közös .git mappát a munkás is írhatja, ezért a sandboxon kívül hook nem fut.
const git = (...args) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const quote = (text) => (/^[\w./:=@-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

function readOptions() {
  const { values } = parseArgs({
    options: {
      name: { type: "string" }, branch: { type: "string" }, brief: { type: "string" },
      author: { type: "string" }, reviewed: { type: "boolean" }, print: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.help) { console.log(USAGE); process.exit(0); }
  for (const key of ["name", "branch", "brief"]) if (!values[key]) throw new Error(`hiányzik: --${key}\n${USAGE}`);
  return values;
}

// Minden indítás egy sort fűz a naplóhoz, és a sor helye adja a modellt, így az egyszerre indulók is felváltva kapják.
function chooseModel(rows, { name, author, print }) {
  const candidates = rows.filter((row) => row.available && row.model !== author);
  if (candidates.length === 0) throw new Error("nincs elérhető munkásmodell a models.json szerint");
  if (candidates.length === 1) return candidates[0];
  const folder = join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "clauder-worker");
  const file = join(folder, "starts");
  const lines = () => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
  if (print) return candidates[lines().length % candidates.length];
  mkdirSync(folder, { recursive: true });
  const line = `${name} ${process.pid} ${process.hrtime.bigint()}`;
  appendFileSync(file, `${line}\n`);
  return candidates[lines().indexOf(line) % candidates.length];
}

function findWorktree(branch) {
  const main = dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir"));
  const entry = git("worktree", "list", "--porcelain").split("\n\n").find((block) => block.split("\n").includes(`branch refs/heads/${branch}`));
  const known = entry?.split("\n")[0].slice("worktree ".length);
  if (known === main) throw new Error(`a(z) ${branch} ág a fő checkoutban van, ott munkás nem indul`);
  const folder = readJson(join(main, ".agents", "config", "folders.json"))["worktree-folder"];
  return { main, known, path: known ?? resolve(main, folder, branch) };
}

// A telepítés a sandboxon kívül fut, ezért egy munkás által átírt eszközbeállítás itt kódot futtathatna.
function refuseChangedTools(path, { base, toolFiles }) {
  const changed = git("-C", path, "diff", "--name-only", "--merge-base", base);
  const untracked = git("-C", path, "ls-files", "--others", "--exclude=node_modules/");
  const pattern = new RegExp(toolFiles);
  const found = `${changed}\n${untracked}`.split("\n").filter((file) => pattern.test(file));
  if (found.length) throw new Error(`eltér a(z) ${base} ágtól: ${found.join(", ")}\nNézd át a változást, és ha rendben van, indítsd újra --reviewed kapcsolóval.`);
}

function prepareWorktree({ main, known, path }, { branch, reviewed }, config) {
  if (!known) {
    git("-C", main, "fetch", "--quiet", "origin");
    // A csak távoli ágból a git worktree add magától követő helyi ágat készít.
    const refs = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`];
    const exists = git("-C", main, "for-each-ref", "--format=%(refname)", ...refs).split("\n").some((ref) => refs.includes(ref));
    git("-C", main, "worktree", "add", "--quiet", ...(exists ? [path, branch] : ["--no-track", "-b", branch, path, config.base]));
  }
  if (!reviewed) refuseChangedTools(path, config);
  for (const [command, ...args] of config.prepare) execFileSync(command, args, { cwd: path, stdio: ["ignore", 2, 2] });
}

try {
  const options = readOptions();
  const config = readJson(join(skill, "worker-config.json"));
  const prompt = [join(skill, "references", "worker-rules.md"), options.brief].map((path) => readFileSync(path, "utf8")).join("\n");
  const worktree = findWorktree(options.branch);
  const table = readJson(join(worktree.main, ".agents", "config", "models.json")).models;
  const { model, efforts } = chooseModel(table.filter((row) => config.models.includes(row.model)), options);
  const args = [
    "-p", "--name", `${options.name}-${model}`, "--model", model, "--effort", efforts[0].effort,
    "--permission-mode", "dontAsk", "--settings", join(skill, "worker-settings.json"),
  ];
  console.error(`cd ${quote(worktree.path)}\nMISE_TRUSTED_CONFIG_PATHS="$PWD" clauder ${args.map(quote).join(" ")} '<munkásszabályok + ${options.brief}>'`);
  if (!options.print) {
    prepareWorktree(worktree, options, config);
    // A feliratkozás megelőzi az indítást, különben a kettő közt érkező jel a munkás nélkül állítaná le ezt a folyamatot.
    // A Node a jelet csak a futó kód visszatérése után adja át, így a kezelő futásakor a gyerek már megvan.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.kill(-child.pid, signal));
    // A clauder lehet héjfüggvény, ezért interaktív héj hívja. A set +m egy folyamatcsoportban tartja a gyerekeit, így együtt állnak le.
    const child = spawn(process.env.SHELL || "/bin/sh", ["-ic", 'set +m; clauder "$@"', "clauder", ...args, prompt], {
      cwd: worktree.path, detached: true, stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, MISE_TRUSTED_CONFIG_PATHS: worktree.path },
    });
    child.on("error", (error) => { console.error(`hiba: ${error.message}`); process.exitCode = 1; });
    child.on("exit", (code) => { process.exitCode = code ?? 1; });
  }
} catch (error) {
  console.error(`hiba: ${error.message}`);
  process.exitCode = 2;
}
