import { readFileSync } from "node:fs";
import path from "node:path";

export const CHANGELOG_PATH = path.join("docs", "changelog.md");
const ENTRY = /^### \[v\s+(\d+)\.(\d+)\.(\d+)\]\s+\d{4}-\d{2}-\d{2}(?:\s+(?:[1-9]|1[0-2]):[0-5]\d\s+(?:am|pm))?\s+-\s+(.+)$/m;

export function parseLatestEntry(content) {
  const match = content.match(ENTRY);
  if (!match) throw new Error(`No versioned entry found in ${CHANGELOG_PATH}.`);
  return {
    version: `${match[1]}.${match[2]}.${match[3]}`,
    reference: Number(match[3]),
    title: match[4].trim(),
  };
}

export function readLatestEntry(root) {
  return parseLatestEntry(readFileSync(path.join(root, CHANGELOG_PATH), "utf8"));
}

export function commitSubject(entry) {
  return `#${entry.reference} - ${entry.title}`;
}
