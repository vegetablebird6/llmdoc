// Build a standalone plugin from the shared skills and roles. --check never writes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";

const root = fileURLToPath(new URL("../", import.meta.url));
const plugin = path.join(root, "plugins/antigravity");
const check = process.argv.includes("--check");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n");
const cli = JSON.parse(read("cli/package.json"));
const files = new Map();

const manifest = {
  $schema: "https://antigravity.google/schemas/v1/plugin.json",
  name: "llmdoc",
  displayName: "llmdoc",
  version: cli.version,
  description: "Retrieve and review engineering decisions in an independent Knowledge Git bound to your source worktree.",
  author: { name: cli.author, url: cli.homepage },
  homepage: cli.homepage,
  repository: cli.homepage,
  logo: "assets/logo.svg",
  suggestedPrompts: [
    "Use llmdoc to find the decisions behind my changes.",
    "Check which documents need review against the current source commit.",
    "Explain the constraints on this change using the bound knowledge repository."
  ],
  keywords: ["llmdoc", "engineering", "knowledge", "documentation"]
};
files.set("plugin.json", JSON.stringify(manifest, null, 2) + "\n");
files.set("assets/logo.svg", read("website/public/favicon.svg"));

function adapt(content) {
  return content.replaceAll("/llmdoc:", "/llmdoc-")
    .replaceAll(`npx -y ${cli.name}@ng `, `npx -y ${cli.name}@${cli.version} `);
}

for (const skill of ["llmdoc", "init", "update", "prune", "migrate"]) {
  const { data, content } = matter(read(`skills/${skill}/SKILL.md`));
  const name = skill === "llmdoc" ? skill : `llmdoc-${skill}`;
  const header = { name, description: data.description };
  if (data["disable-model-invocation"]) header["disable-model-invocation"] = true;
  files.set(`skills/${name}/SKILL.md`, matter.stringify(adapt(content), header));
}
for (const file of fs.readdirSync(path.join(root, "skills/llmdoc/references"))) {
  const rel = `skills/llmdoc/references/${file}`;
  files.set(rel, adapt(read(rel)));
}
for (const name of ["investigator", "recorder", "reflector"]) {
  const rel = `agents/${name}.md`;
  const { data, content } = matter(read(rel));
  files.set(rel, matter.stringify(adapt(content), {
    name, description: data.description, model: "inherit",
    mainAgent: false, subagent: true, commandExecutionPolicy: "sandbox"
  }));
}

for (const [file, content] of files) {
  const target = path.join(plugin, file);
  if (check) {
    assert.equal(read(`plugins/antigravity/${file}`), content, `${file} differs. Run npm run sync:antigravity`);
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}
if (check) {
  const names = (dir) => fs.readdirSync(path.join(plugin, dir)).sort();
  assert.deepEqual(names("skills"), ["llmdoc", "llmdoc-init", "llmdoc-migrate", "llmdoc-prune", "llmdoc-update"]);
  assert.deepEqual(names("agents"), ["investigator.md", "recorder.md", "reflector.md"]);
  const validation = spawnSync("agy", ["plugin", "validate", "--strict", "--json", plugin], {
    encoding: "utf8", timeout: 30_000
  });
  if (validation.error?.code === "ENOENT") {
    console.log("agy not installed. Native validation skipped.");
  } else {
    if (validation.error) throw validation.error;
    assert.equal(validation.status, 0, validation.stderr || validation.stdout);
    assert.deepEqual(JSON.parse(validation.stdout).findings, []);
    console.log("agy strict validation passed.");
  }
}
console.log(check ? "Antigravity plugin is in sync." : "Antigravity plugin synchronized.");
