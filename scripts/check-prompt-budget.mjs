#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const limits = new Map([
  ["skills/llmdoc/SKILL.md", 1_600],
  ["skills/init/SKILL.md", 2_000],
  ["skills/update/SKILL.md", 2_000],
  ["skills/prune/SKILL.md", 2_000],
  ["skills/migrate/SKILL.md", 2_000]
]);

const failures = [];

for (const [relativePath, limit] of limits) {
  const content = fs.readFileSync(path.join(root, relativePath), "utf8");
  const estimated = estimateTokens(content);
  if (estimated > limit) {
    failures.push(`${relativePath}: ~${estimated} tokens exceeds ${limit}`);
  } else {
    process.stdout.write(`${relativePath}: ~${estimated}/${limit} tokens\n`);
  }
}

const hookCases = [
  { mode: "stop", limit: 300, stdin: "{}", json: true },
  { mode: "compact", limit: 300, stdin: "{}", json: true }
];

for (const hookCase of hookCases) {
  const result = spawnSync(
    process.execPath,
    [path.join(root, "cli/dist/bin/llmdoc.js"), "hook", hookCase.mode],
    { cwd: root, encoding: "utf8", input: hookCase.stdin }
  );
  if (result.status !== 0) {
    failures.push(`hook ${hookCase.mode}: exited ${result.status}: ${result.stderr.trim()}`);
    continue;
  }
  const output = result.stdout.trim();
  const estimated = estimateTokens(output);
  if (hookCase.json) {
    try {
      JSON.parse(output);
    } catch {
      failures.push(`hook ${hookCase.mode}: output is not valid JSON`);
    }
  }
  if (estimated > hookCase.limit) {
    failures.push(`hook ${hookCase.mode}: ~${estimated} tokens exceeds ${hookCase.limit}`);
  } else {
    process.stdout.write(`hook ${hookCase.mode}: ~${estimated}/${hookCase.limit} tokens\n`);
  }
}

// The direct dist checks above prove current hook semantics. Execute the actual
// plugin commands too: npm package resolution is a separate launcher boundary,
// and a same-name local/file dependency can otherwise shadow the scoped CLI.
const hookConfig = JSON.parse(fs.readFileSync(path.join(root, "hooks/hooks.json"), "utf8"));
const launcherCases = [
  { event: "SessionStart", mode: "session-start", stdin: JSON.stringify({ source: "startup" }), json: false },
  { event: "Stop", mode: "stop", stdin: "{}", json: true },
  { event: "PreCompact", mode: "compact", stdin: "{}", json: true }
];

// The installed plugin locates the launcher through the plugin root, not the
// consumer cwd. Render that documented convention to this checkout so the
// command can be executed here.
function renderHookCommand(command) {
  const pluginRoot = root.replaceAll("\\", "/");
  return command.replace("${CLAUDE_PLUGIN_ROOT}", pluginRoot);
}

function hookCommand(event) {
  return hookConfig.hooks?.[event]?.flatMap((group) => group.hooks ?? []).map((hook) => hook.command) ?? [];
}

for (const launcherCase of launcherCases) {
  const configured = hookCommand(launcherCase.event);
  if (configured.length !== 1 || typeof configured[0] !== "string") {
    failures.push(`hook launcher ${launcherCase.event}: expected exactly one command`);
    continue;
  }
  const result = spawnSync(renderHookCommand(configured[0]), {
    cwd: root,
    encoding: "utf8",
    input: launcherCase.stdin,
    shell: true,
    timeout: 120_000
  });
  if (result.error) {
    failures.push(`hook launcher ${launcherCase.event}: ${result.error.message}`);
    continue;
  }
  if (result.status !== 0) {
    failures.push(
      `hook launcher ${launcherCase.event}: exited ${result.status}: ${(result.stderr ?? "").trim()}`
    );
    continue;
  }
  const output = result.stdout.trim();
  if (launcherCase.json) {
    try {
      JSON.parse(output);
    } catch {
      failures.push(`hook launcher ${launcherCase.event}: output is not valid JSON`);
      continue;
    }
  }
  process.stdout.write(`hook launcher ${launcherCase.event}: ok\n`);
}

// Deterministic fail-open proof: shadow `npx` with an always-failing shim on PATH
// so the launcher's scoped runtime launch cannot start. No network outage needed.
const failureDir = fs.mkdtempSync(path.join(os.tmpdir(), "llmdoc-hook-fail-"));
try {
  writeFailingNpxShim(failureDir);
  const failureEnv = { ...process.env };
  for (const key of Object.keys(failureEnv)) {
    if (key.toUpperCase() === "PATH") delete failureEnv[key];
  }
  const failurePath = [failureDir, process.env.PATH ?? ""].join(path.delimiter);
  failureEnv.PATH = failurePath;
  failureEnv.Path = failurePath;
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

  for (const launcherCase of launcherCases) {
    failureEnv.LLMDOC_TEST_ARGS = path.join(failureDir, `${launcherCase.event}.txt`);
    const configured = hookCommand(launcherCase.event);
    if (configured.length !== 1 || typeof configured[0] !== "string") {
      failures.push(`hook launcher failure ${launcherCase.event}: expected exactly one command`);
      continue;
    }
    const result = spawnSync(renderHookCommand(configured[0]), {
      cwd: root,
      encoding: "utf8",
      input: launcherCase.stdin,
      shell: true,
      timeout: 120_000,
      env: failureEnv
    });
    if (result.error) {
      failures.push(`hook launcher failure ${launcherCase.event}: ${result.error.message}`);
      continue;
    }
    if (result.status !== 0) {
      failures.push(
        `hook launcher failure ${launcherCase.event}: exited ${result.status} instead of fail-open: ${(result.stderr ?? "").trim()}`
      );
      continue;
    }
    const args = fs.existsSync(failureEnv.LLMDOC_TEST_ARGS)
      ? fs.readFileSync(failureEnv.LLMDOC_TEST_ARGS, "utf8").trim().split(/\s+/)
      : [];
    const runtime = `--package=@vegetablebird6/llmdoc-hook-runtime@npm:@vegetablebird6/llmdoc@${version}`;
    if (!args.includes("--prefer-offline") || !args.includes(runtime) || args.at(-1) !== launcherCase.mode) {
      failures.push(`hook launcher ${launcherCase.event}: expected ${launcherCase.mode} using cached plugin version ${version}`);
    }
    const output = result.stdout.trim();
    if (launcherCase.json) {
      try {
        const parsed = JSON.parse(output);
        if (parsed.continue !== true || typeof parsed.systemMessage !== "string" || parsed.systemMessage.length === 0) {
          throw new Error("missing continue/systemMessage");
        }
      } catch (error) {
        failures.push(`hook launcher failure ${launcherCase.event}: invalid fail-open JSON: ${error.message}`);
        continue;
      }
    } else if (output.length === 0 || output.startsWith("{")) {
      failures.push(`hook launcher failure ${launcherCase.event}: expected a plain-text diagnostic, got: ${output}`);
      continue;
    }
    process.stdout.write(`hook launcher failure ${launcherCase.event}: fail-open ok\n`);
  }
} finally {
  fs.rmSync(failureDir, { recursive: true, force: true });
}

function writeFailingNpxShim(dir) {
  if (process.platform === "win32") {
    fs.writeFileSync(path.join(dir, "npx.cmd"), '@echo %* > "%LLMDOC_TEST_ARGS%"\r\n@exit /b 7\r\n');
  } else {
    const shim = path.join(dir, "npx");
    fs.writeFileSync(shim, '#!/bin/sh\necho "$@" > "$LLMDOC_TEST_ARGS"\nexit 7\n');
    fs.chmodSync(shim, 0o755);
  }
}

if (failures.length > 0) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.exit(1);
}

function estimateTokens(text) {
  let count = 0;
  for (const segment of text.match(/[\p{Script=Han}]|[A-Za-z0-9_]+|[^\s]/gu) ?? []) {
    count += /[\p{Script=Han}]/u.test(segment) ? 1 : Math.max(1, Math.ceil(segment.length / 4));
  }
  return count;
}
