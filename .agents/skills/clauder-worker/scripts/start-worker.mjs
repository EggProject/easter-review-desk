#!/usr/bin/env node
// Munkást indít a clauder paranccsal a saját worktree-jében. Leírás: ../SKILL.md
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `Használat: start-worker.mjs --name <feladatnév> --branch <ág> --brief <feladatfájl> [--author <modell>] [--print]
  --author  a vizsgált kód szerzője; review-nál a másik modell indul
  --print   csak kiírja a parancsot, semmit nem hoz létre és nem indít`;

const skill = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const quote = (text) => (/^[\w./:=@-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

function readOptions() {
  const { values } = parseArgs({
    options: {
      name: { type: "string" }, branch: { type: "string" }, brief: { type: "string" },
      author: { type: "string" }, print: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.help) { console.log(USAGE); process.exit(0); }
  for (const key of ["name", "branch", "brief"]) if (!values[key]) throw new Error(`hiányzik: --${key}\n${USAGE}`);
  return values;
}

// Minden indítás egy sort fűz a naplóhoz, és a sor helye adja a modellt, így az egyszerre indulók is felváltva kapják.
function chooseModel(models, { name, author, print }) {
  if (author) {
    const others = models.filter((model) => model !== author);
    if (others.length === models.length) throw new Error(`ismeretlen modell: ${author}; lehet: ${models.join(", ")}`);
    return others[0];
  }
  const folder = join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "clauder-worker");
  const file = join(folder, "starts");
  const lines = () => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);
  if (print) return models[lines().length % models.length];
  mkdirSync(folder, { recursive: true });
  const line = `${name} ${process.pid} ${process.hrtime.bigint()}`;
  appendFileSync(file, `${line}\n`);
  return models[lines().indexOf(line) % models.length];
}

function findWorktree(branch) {
  const main = dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir"));
  const entry = git("worktree", "list", "--porcelain").split("\n\n").find((block) => block.split("\n").includes(`branch refs/heads/${branch}`));
  const known = entry?.split("\n")[0].slice("worktree ".length);
  if (known === main) throw new Error(`a(z) ${branch} ág a fő checkoutban van, ott munkás nem indul`);
  const folder = readJson(join(main, ".agents", "config", "folders.json"))["worktree-folder"];
  return { main, known, path: known ?? resolve(main, folder, branch) };
}

function prepareWorktree({ main, known, path }, branch, config) {
  if (!known) {
    git("-C", main, "fetch", "--quiet", "origin");
    const exists = git("-C", main, "branch", "--list", branch) !== "";
    git("-C", main, "worktree", "add", "--quiet", ...(exists ? [path, branch] : ["--no-track", "-b", branch, path, config.base]));
  }
  for (const [command, ...args] of config.prepare) execFileSync(command, args, { cwd: path, stdio: ["ignore", 2, 2] });
}

try {
  const options = readOptions();
  const config = readJson(join(skill, "worker-config.json"));
  const prompt = [join(skill, "references", "worker-rules.md"), options.brief].map((path) => readFileSync(path, "utf8")).join("\n");
  const worktree = findWorktree(options.branch);
  const model = chooseModel(config.models, options);
  const args = [
    "-p", "--name", `${options.name}-${model}`, "--model", model, "--effort", config.effort,
    "--permission-mode", "dontAsk", "--settings", join(skill, "worker-settings.json"),
  ];
  console.error(`cd ${quote(worktree.path)}\nMISE_TRUSTED_CONFIG_PATHS="$PWD" clauder ${args.map(quote).join(" ")} '<munkásszabályok + ${options.brief}>'`);
  if (!options.print) {
    prepareWorktree(worktree, options.branch, config);
    // A clauder lehet héjfüggvény, ezért interaktív héj hívja. A set +m egy folyamatcsoportban tartja a gyerekeit, így együtt állnak le.
    const child = spawn(process.env.SHELL || "/bin/sh", ["-ic", 'set +m; clauder "$@"', "clauder", ...args, prompt], {
      cwd: worktree.path, detached: true, stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, MISE_TRUSTED_CONFIG_PATHS: worktree.path },
    });
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.kill(-child.pid, signal));
    child.on("error", (error) => { console.error(`hiba: ${error.message}`); process.exitCode = 1; });
    child.on("exit", (code) => { process.exitCode = code ?? 1; });
  }
} catch (error) {
  console.error(`hiba: ${error.message}`);
  process.exitCode = 2;
}
