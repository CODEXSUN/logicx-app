#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { bump, nextVersion } from "./version-bump.mjs";
import { commitSubject, readLatestEntry } from "./changelog.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const VERSION_PATHS = ["package.json", "frontend/package.json", "frontend/package-lock.json", "logicx_app/__init__.py", "docs/changelog.md"];

function gitRaw(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

function git(...args) {
  return gitRaw(...args).trim();
}

function options(argv) {
  const result = { paths: [], notes: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index], value = argv[index + 1];
    if (["--title", "--message", "--version"].includes(flag)) {
      if (!value) throw new Error(`${flag} needs a value.`);
      result[flag.slice(2)] = value; index += 1;
    } else if (flag === "--path") {
      if (!value) throw new Error("--path needs a value.");
      result.paths.push(value); index += 1;
    } else if (flag === "--note") {
      if (!value) throw new Error("--note needs a value.");
      result.notes.push(value); index += 1;
    }
    else if (flag === "--dry-run") result.dryRun = true;
    else if (flag === "--no-bump") result.noBump = true;
    else if (flag === "--yes") result.yes = true;
    else if (flag === "--database-update") result.databaseUpdate = true;
    else if (flag === "--no-database-update") result.databaseUpdate = false;
    else throw new Error(`Unknown option: ${flag}`);
  }
  return result;
}

function covers(file, paths) {
  return paths.some((entry) => file === entry || file.startsWith(`${entry.replace(/\/$/u, "")}/`));
}

function dirtyPaths() {
  return gitRaw("status", "--porcelain=v1", "--untracked-files=all")
    .split(/\r?\n/u).filter(Boolean).map((line) => line.slice(3).split(" -> ").at(-1));
}

function verifyRemote() {
  const remote = new URL(git("remote", "get-url", "origin").replace(/^git@github\.com:/u, "https://github.com/"));
  if (remote.hostname !== "github.com" || remote.pathname.replace(/\.git$/u, "").toLowerCase() !== "/codexsun/logicx-app") {
    throw new Error("origin must be CODEXSUN/logicx-app.");
  }
}

function validateVersions() {
  execFileSync(process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3"), ["-B", "tools/version.py", "check", "--source-only"], { cwd: ROOT, stdio: "inherit" });
}

function renderReview({ version, subject, branch, files }) {
  const rows = ["GitHub Commit Review", `Version: ${version}`, `Branch: ${branch}`, `Subject: ${subject}`, `Files: ${files.length}`];
  const width = Math.max(...rows.map((row) => row.length)) + 4;
  const border = `+${"-".repeat(width)}+`;
  return ["", border, ...rows.map((row) => `| ${row.padEnd(width - 2)} |`), border, "", ...files.map((file) => `  ${file}`), ""].join("\n");
}

async function main() {
  const selected = options(process.argv.slice(2));
  verifyRemote();
  const branch = git("symbolic-ref", "--short", "HEAD");
  const plan = nextVersion(ROOT);
  const version = selected.noBump ? JSON.parse(git("show", "HEAD:package.json")).version : selected.version ?? plan.version;
  const workVersion = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
  const latestEntry = readLatestEntry(ROOT);
  const alreadyBumped = workVersion === version && latestEntry.version === version;
  const paths = [...new Set([...selected.paths, ...(selected.noBump ? [] : VERSION_PATHS)])];
  const currentChanges = dirtyPaths();
  const uncovered = currentChanges.filter((file) => !covers(file, paths));
  if (uncovered.length) throw new Error(`Review and list every intended path with --path: ${JSON.stringify(uncovered)}; approved paths: ${JSON.stringify(paths)}`);
  if (!selected.noBump && !selected.title?.trim()) throw new Error("A release title is required with --title.");
  if (!selected.noBump && !selected.dryRun) {
    for (const file of selected.paths) if (file === ".env" || file.endsWith("/.env")) throw new Error("Private .env files cannot be staged.");
  }
  if (!selected.noBump && alreadyBumped && selected.title?.trim() !== latestEntry.title) throw new Error("The pending changelog title differs from --title.");
  const subject = selected.message ?? (selected.noBump ? commitSubject(latestEntry) : `#${Number(version.split(".")[2])} - ${selected.title.trim()}`);
  const review = renderReview({ version, subject, branch, files: [...new Set([...currentChanges, ...paths])] });
  if (selected.dryRun) { process.stdout.write(`${review}\nDry run only. No files, commits, or remotes changed.\n`); return; }
  if (!selected.yes) throw new Error("Pass --yes after reviewing the exact file list.");

  if (!selected.noBump && !alreadyBumped) bump(ROOT, { ...selected, version });
  validateVersions();
  git("add", "-A", "--", ...paths);
  git("diff", "--cached", "--check");
  const staged = git("diff", "--cached", "--name-only").split(/\r?\n/u).filter(Boolean);
  const outside = staged.filter((file) => !covers(file, paths));
  if (!staged.length || outside.length) throw new Error(`Staged files are empty or outside the reviewed paths: ${outside.join(", ")}`);
  process.stdout.write(review);
  execFileSync("git", ["commit", "-m", subject], { cwd: ROOT, stdio: "inherit" });
  const remoteBranch = git("ls-remote", "--heads", "origin", `refs/heads/${branch}`);
  if (remoteBranch) {
    git("fetch", "--quiet", "origin", branch);
    try { git("merge-base", "--is-ancestor", `origin/${branch}`, "HEAD"); }
    catch { throw new Error(`origin/${branch} advanced independently; commit was kept local and no force push was attempted.`); }
    execFileSync("git", ["push", "origin", branch], { cwd: ROOT, stdio: "inherit" });
  } else {
    execFileSync("git", ["push", "--set-upstream", "origin", branch], { cwd: ROOT, stdio: "inherit" });
  }
  process.stdout.write(`\nPushed ${branch}. No release tag was created; tags trigger the image publication workflow.\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
