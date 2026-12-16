import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterAll, expect, it } from "vitest";

import {
  advanceSource, createKnowledgeFixture, head, initRepo, knowledgeDoc, makeTempDir,
  snapshotWorktree, sourceIndexBytes, writeFile
} from "./knowledge-helpers.js";

const plugin = path.resolve(__dirname, "../../plugins/antigravity");
const cli = path.resolve(__dirname, "../dist/bin/llmdoc.js");
const { version } = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"));
const scratch = makeTempDir("llmdoc agy ");
const registryDir = path.join(scratch, "llmdoc");
const created = [scratch];

afterAll(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

// Replace only npm resolution. The hook and CLI run in separate processes with a real registry.
const windows = process.platform === "win32";
const npx = path.join(scratch, windows ? "npx.cmd" : "npx");
fs.writeFileSync(npx, windows
  ? '@node "%~dp0runtime.cjs" %*\r\n'
  : '#!/bin/sh\nexec node "$LLMDOC_SHIM" "$@"\n', { mode: 0o755 });
writeFile(scratch, "runtime.cjs", `
  const args = process.argv.slice(2);
  require("node:fs").writeFileSync(process.env.LLMDOC_ARGS, JSON.stringify(args));
  if (process.env.LLMDOC_FAILURE) {
    console.error("PRIVATE_STDERR");
    console.log("PRIVATE_STDOUT");
    process.exit(Number(process.env.LLMDOC_FAILURE));
  }
  process.argv = [process.execPath, process.env.LLMDOC_CLI, ...args.slice(args.indexOf("--") + 2)];
  import(require("node:url").pathToFileURL(process.env.LLMDOC_CLI));
`);

function run(input: string, failure = "") {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.toUpperCase() === "PATH") delete env[key];
  const result = spawnSync(process.execPath, ["./scripts/session-start.mjs"], {
    cwd: plugin, input, encoding: "utf8", timeout: 30_000,
    env: {
      ...env, PATH: [scratch, process.env.PATH].join(path.delimiter), XDG_CONFIG_HOME: scratch, APPDATA: scratch,
      LLMDOC_CLI: cli, LLMDOC_SHIM: path.join(scratch, "runtime.cjs"),
      LLMDOC_ARGS: path.join(scratch, "args.json"), LLMDOC_FAILURE: failure
    }
  });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout + result.stderr).not.toContain("PRIVATE_");
  return JSON.parse(result.stdout);
}

function message(payload: object, failure = ""): string {
  return run(JSON.stringify(payload), failure).injectSteps[0].systemMessage.systemMessage;
}

it("registers just the native SessionStart hook and ignores missing workspace input", () => {
  expect(JSON.parse(fs.readFileSync(path.join(plugin, "hooks.json"), "utf8"))).toEqual({
    llmdoc: { SessionStart: [{ type: "command", command: "node ./scripts/session-start.mjs", timeout: 30 }] }
  });
  for (const input of ["", "{", "null", '{"cwd":"."}', '{"workspacePaths":[]}']) expect(run(input)).toEqual({});
});

it("projects an external binding without a source-side llmdoc directory, including changes and blockers", async () => {
  const fixture = await createKnowledgeFixture("llmdoc agy source ", { "src/api/retry.ts": "1" }, [
    { id: "retry.md", content: knowledgeDoc("decision", "PRIVATE_DOCUMENT"), scope: ["src/api/retry.ts"] }
  ], { registryDir });
  created.push(fixture.base);
  const { source, knowledgeRoot } = fixture;
  expect(fs.existsSync(path.join(source, "llmdoc"))).toBe(false);
  const knowledge = snapshotWorktree(knowledgeRoot);
  const index = sourceIndexBytes(source);
  expect(message({ cwd: source, lastUserInput: "PRIVATE_PROMPT" })).toContain("1 current");
  expect(JSON.parse(fs.readFileSync(path.join(scratch, "args.json"), "utf8"))).toEqual([
    "-y", "--prefer-offline", `--package=@vegetablebird6/llmdoc-hook-runtime@npm:@vegetablebird6/llmdoc@${version}`,
    "--", "llmdoc", "hook", "session-start", "--json"
  ]);
  expect(sourceIndexBytes(source)).toEqual(index);
  advanceSource(source, { "src/api/retry.ts": "2" }, "new source revision");
  writeFile(source, "dirty.txt", "PRIVATE_FILE");
  const before = snapshotWorktree(source);
  const status = message({ cwd: path.join(source, "missing"), workspacePaths: [source] });
  expect(status).toContain("1 needs-review");
  expect(status).toContain("1 review obligation");
  expect(status).toContain("source_dirty");
  expect(snapshotWorktree(source)).toEqual(before);
  expect(snapshotWorktree(knowledgeRoot)).toEqual(knowledge);
  expect(head(knowledgeRoot)).toBe(fixture.knowledgeHead);
});

it("does not infer a binding from legacy files or leak runtime errors", () => {
  const source = initRepo(path.join(scratch, "legacy"));
  writeFile(source, "llmdoc/index.md", "PRIVATE_LEGACY");
  const before = snapshotWorktree(source);
  expect(message({ cwd: source, workspacePaths: [scratch] })).toContain("no usable binding");
  expect(snapshotWorktree(source)).toEqual(before);
  for (const failure of ["0", "7"]) expect(message({ cwd: source }, failure)).toContain("unavailable");
});
