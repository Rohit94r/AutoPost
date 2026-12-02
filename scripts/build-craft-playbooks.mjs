#!/usr/bin/env node
/**
 * Regenerates src/data/craft/playbooks/index.ts from the Markdown playbooks in
 * src/data/craft/playbooks/*.md, which are vendored from the MIT-licensed
 * instagram-agent-skill (see NOTICE).
 *
 *   node scripts/build-craft-playbooks.mjs
 */
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), "src/data/craft/playbooks");
const ids = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".md"))
  .map((f) => f.replace(/\.md$/, ""))
  .sort();

const lines = [
  "/**",
  " * Playbook prompts derived from the MIT-licensed instagram-agent-skill",
  " * (https://github.com/Jakeschincariol/instagram-agent-skill, (c) Jake Schincariol).",
  " * Regenerate with scripts/build-craft-playbooks.mjs. Do not edit by hand.",
  " */",
  "export const PLAYBOOK_TEXT = {",
];

for (const id of ids) {
  let text = fs.readFileSync(path.join(dir, `${id}.md`), "utf8");
  text = text.replace(/^---[\s\S]*?---\s*/, ""); // strip YAML frontmatter
  text = text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
  lines.push(`  ${JSON.stringify(id)}: \`${text.trim()}\`,`);
}

lines.push("} as const;", "export type PlaybookId = keyof typeof PLAYBOOK_TEXT;", "");

fs.writeFileSync(path.join(dir, "index.ts"), lines.join("\n"));
console.log(`wrote ${ids.length} playbooks to src/data/craft/playbooks/index.ts`);
