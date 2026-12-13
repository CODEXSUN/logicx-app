#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
}

function compare(left, right) {
  const a = left.match(SEMVER), b = right.match(SEMVER);
  if (!a || !b) throw new Error("Versions must use major.minor.patch format.");
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(a[index]) - Number(b[index]);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export function remoteVersions(root = ROOT) {
  const output = execFileSync("git", ["ls-remote", "--tags", "origin"], {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
  });
  return [...new Set(output.split(/\r?\n/u).flatMap((line) => {
    const match = line.match(/\srefs\/tags\/v-(\d+\.\d+\.\d+)$/u);
    return match ? [match[1]] : [];
  }))].sort(compare);
}

export function nextVersion(root = ROOT) {
  const current = JSON.parse(execFileSync("git", ["show", "HEAD:package.json"], {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
  })).version;
  const versions = remoteVersions(root);
  if (!versions.length) return { current, version: "1.0.1", reason: "No version tags exist on origin; using the requested 1.0.1 fallback." };
  const base = compare(current, versions.at(-1)) > 0 ? current : versions.at(-1);
  const [major, minor, patch] = base.split(".").map(Number);
  return { current, version: `${major}.${minor}.${patch + 1}`, reason: `Next patch after ${base}.` };
}

export function bump(root, { title = "Version update", version, notes = [], databaseUpdate = null } = {}) {
  if (!title.trim()) throw new Error("A release title is required.");
  const target = version ?? nextVersion(root).version;
  const args = ["-B", "tools/version.py", "set", "--version", target, "--title", title.trim()];
  for (const note of notes) args.push("--note", note);
  if (databaseUpdate === true) args.push("--database-update");
  if (databaseUpdate === false) args.push("--no-database-update");
  execFileSync(process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3"), args, { cwd: root, stdio: "inherit" });
  return { ...nextVersionAfterBump(root), title: title.trim() };
}

function nextVersionAfterBump(root) {
  return { version: JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version };
}

function options(argv) {
  const result = { notes: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index], value = argv[index + 1];
    if (flag === "--title" || flag === "--version") { result[flag.slice(2)] = value; index += 1; }
    else if (flag === "--note") { result.notes.push(value); index += 1; }
    else if (flag === "--database-update") result.databaseUpdate = true;
    else if (flag === "--no-database-update") result.databaseUpdate = false;
    else if (flag === "--dry-run") result.dryRun = true;
    else throw new Error(`Unknown option: ${flag}`);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const selected = options(process.argv.slice(2));
  const plan = selected.version ? { ...nextVersion(), version: selected.version, reason: "Explicit version." } : nextVersion();
  console.log(`Version ${plan.current} -> ${plan.version}. ${plan.reason}`);
  if (!selected.dryRun) bump(ROOT, { ...selected, version: plan.version });
}
