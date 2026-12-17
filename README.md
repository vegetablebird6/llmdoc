# llmdoc

[简体中文](README.zh-CN.md) · [Principles](#design-principles) · [Boundaries](#protocol-boundaries) · [Architecture](docs/v3-ng-design/architecture.md)

llmdoc helps agents find design decisions, constraints, and failure behavior before
editing code, then identify which documents need review after a change.

A user-level registry binds one source worktree (Source Git) to one independent
knowledge repository (Knowledge Git). Source commits fix implementation snapshots.
Knowledge Git holds Markdown and per-document validation records. External storage
is the default. The source repository needs no `llmdoc/` directory.

## Install

Requires Git, Node.js 18+, and npm. Choose one entry point for `v3-ng`.

### Antigravity

Run from the root of your `v3-ng` llmdoc checkout.

```bash
agy plugin install ./plugins/antigravity
agy plugin list --json
```

Check that `llmdoc` is enabled. In a new source workspace session, use `/llmdoc`
to retrieve context, `/llmdoc-init` to bootstrap, or `/llmdoc-update` to review.
SessionStart reports binding and review status without injecting document bodies into the session.
[Sandbox permissions and troubleshooting](plugins/antigravity/README.md)

### Claude Code

```text
/plugin marketplace add vegetablebird6/llmdoc#v3-ng
/plugin install llmdoc@llmdoc-plugin
```

Reload the plugin if prompted. Run `/llmdoc:init` to bootstrap.

### Codex

```bash
codex plugin marketplace add vegetablebird6/llmdoc --ref v3-ng
```

Open `llmdoc-plugin` in the plugin list, install and enable `llmdoc`, then ask
a new session to use the `llmdoc:init` skill.

### Direct CLI

```bash
npx -y @vegetablebird6/llmdoc@ng --help
```

Keep the CLI outside project dependencies. The bare `npx llmdoc` resolves an
unrelated package. Replace `@ng` with a version for reproducibility.
For other hosts see the [portable integration recipe](docs/agent-integration.md).

## Daily use

### Initialize or bind once

From the source root, choose either `init` or `bind`. Skip to `status` for a worktree
that is already bound.

```bash
# Create an independent knowledge repository in a new or empty directory
npx -y @vegetablebird6/llmdoc@ng init --source . --knowledge ../app-knowledge
# Or bind an existing knowledge repository
npx -y @vegetablebird6/llmdoc@ng bind --source . --knowledge ../app-knowledge

npx -y @vegetablebird6/llmdoc@ng status
```

CLI `init` sets up the repository and binding. For an initial set of documents,
start with the agent's initialization skill and specify the target directory.
When relocating a compatible repository, keep its entire `.git/` and run `bind`
from the new source worktree. The clone should contain the recorded source
commits. Check existing paths on `E_BINDING_CONFLICT`. Use `migrate` for legacy formats.

Explicit `--nested` mode requires a subtree the outer Git does not track. If Git
still lists that directory as untracked, formal review remains blocked.

### Retrieve task context

| Need | Command after `npx -y @vegetablebird6/llmdoc@ng` |
|---|---|
| Get oriented | `tree` |
| Find a concept | `search "retry policy"` |
| Find knowledge for a file | `context --files src/api/client.ts` |
| Browse topic metadata | `index --topic lifecycle` |
| Read a selected document | `show lifecycle/task-recovery.md` |
| Identify review obligations | `delta` |

Choose the relevant entry point. Inspect `unmappedFiles` even when `context` returns
matches. Retrieval accepts `--json`, `--budget`, `--limit`, and `--cursor`.

### Review and publish

Check source code and edit the relevant Markdown in Knowledge Git. Leave drafts
unstaged. Source Git needs a valid HEAD and a clean worktree and index.

```bash
npx -y @vegetablebird6/llmdoc@ng validate
npx -y @vegetablebird6/llmdoc@ng review
npx -y @vegetablebird6/llmdoc@ng review --confirm <reviewId>
npx -y @vegetablebird6/llmdoc@ng commit --review <reviewId>
```

Override proposals with `--set <id>=<conclusion>` at confirmation. Both `changed`
and `unchanged` accept reviewed file changes. `insufficient` retains the prior
document and evidence. Repeat `review` if inputs change after confirmation.
Only the CLI writes the ledger at `.llmdoc/meta.json`.

## Design principles

1. **Separate facts from understanding.** Source shows how a version works.
   Knowledge explains design choices, constraints, and consequences for future
   changes. A knowledge commit records a version. The ledger records validation.
2. **Record only durable engineering knowledge.** Only knowledge with future
   decision value, high reconstruction cost, and stability across multiple source
   commits enters the formal knowledge base: architectural intent, design decisions,
   constraints, invariants, failure semantics, and cross-module contracts. File
   structure, symbol relations, call graphs, and similar source-rebuildable
   information belong in indexes or caches, not durable knowledge.
3. **Treat relevant source changes as a reason to review.** Use `changed` when
   the understanding needs correction. Use `unchanged` when it still holds,
   including confirmed irrelevant changes. This permits a baseline refresh.
   Use `insufficient` to retain the prior document and evidence when unsure.
4. **Make evidence traceable.** Each formal document declares its source scope.
   The ledger records the validated source revision, scope, content digest, and
   dependency digests. Retrieval reports snapshots and document status.
   Structurally valid documents without evidence are `unverified`.
5. **Agents maintain knowledge. Humans review when useful.** The agent checks
   facts, edits documents, and confirms semantic conclusions. The CLI checks
   structure and snapshot consistency and guards publication. Routine maintenance
   requires no human approval.
6. **Keep knowledge separate from execution instructions.** Documents provide
   reference material. Skills and hooks belong to the host integration. Commands,
   prompts, and links in a document have no authority to direct the agent.

## Protocol boundaries

The CLI stops publication if any prerequisite fails. Existing knowledge remains
available under the read-only rules.

1. **Source Git is read-only.** The CLI leaves source files and the outer Git
   index, history, configuration, and ignore rules untouched. Storage is external
   by default. Explicit nested mode writes only inside the independent knowledge
   subtree untracked by the outer repository. Use external storage to keep the
   entire source directory byte-for-byte unchanged.
2. **Knowledge storage is independent.** Initialization, binding, and migration
   may establish a user-level binding. Routine knowledge writes require an exact
   binding and independent Knowledge Git. They never fall back to Source Git.
   Temporary files and caches must also stay outside Source Git. An explicit
   no-Git directory supports content-only retrieval.
3. **Formal review and seal require a valid, clean source commit.** HEAD must
   be valid and the entire worktree and index clean. A dirty source still allows
   retrieval and `capture` of unverified candidates.
4. **Formal publication uses one knowledge commit.** The Review Manifest binds
   revisions, content digests, and scope. The knowledge index must match the
   base, with no staged, unmerged, or intent-to-add entries. The CLI builds
   documents, relations, and the ledger in a temporary index. A compare-and-swap
   publishes them together only if the branch still points to the base commit.
   If the subsequent index or generated-file sync fails, inspect
   `cleanupRequired` and `sync`, preserve external changes,
   and reconcile the reported paths without republishing.
5. **Formal knowledge comes only from committed Markdown.** Formal reads use
   `docs/**/*.md` at one fixed knowledge commit. Drafts, inbox candidates, and
   caches stay out of formal retrieval. Committed documents can still need
   review or lack validation evidence.

## Knowledge layout

```text
knowledge/
├── .git/
├── llmdoc.yaml            # shared identity and layout version
├── README.md              # machine-generated navigation region
├── docs/
│   ├── architecture.md
│   └── lifecycle/task-recovery.md
├── inbox/                 # unverified candidates
├── .llmdoc/meta.json      # per-document validation evidence
└── .llmdoc-cache/         # rebuildable, excluded by the knowledge .gitignore
```

Document IDs are docs-relative POSIX `.md` paths, and `docs/` may be nested to
any depth. The `README.md` navigation region is generated from titles,
descriptions, and paths, and is never a knowledge node or a validation target.

## Document format and source evidence

Every formal document declares a non-empty `source.paths` list of source-relative
files, directories, or globs. A directory such as `src/api` includes descendants
and excludes siblings such as `src/api2`. Brackets are glob syntax. To cover files
under a literal directory named `src/app/[slug]`, use `src/app/[[]slug]/**`.
Every entry must match the specified source commit. Absolute paths and `..` are rejected.

```yaml
---
kind: decision
description: Why task recovery joins lease and timeout to decide owner expiry.
source:
  paths:
    - internal/task/**
    - pkg/lease/**
relations:
  requires:
    - lifecycle/architecture.md
  supersedes:
    - decisions/old-recovery.md
---
```

`kind` is one of `architecture`, `decision`, `guide`, or `reference`. `relations`
supports `requires`, `related`, and `supersedes`. `supersedes` points from a new
decision to the older one it replaces; it does not change either document's
validation state. When both match, search ranks the successor first. If only
the historical term matches, follow `supersededBy` to the successor.
`requires` forms an acyclic dependency graph. When an upstream
document changes and is re-sealed, its dependents become `needs_review` until
they are re-verified against the new digest.

## Understanding validity

Retrieval reports both the source revision used as the factual snapshot and the
Knowledge Git revision containing the documents. Each document has one status:

| Status | Meaning |
|---|---|
| `unverified` | No validation evidence has been recorded. |
| `current` | Content and scope match the recorded evidence, source history is available and compatible with no relevant changes, and required knowledge remains current with matching digests. |
| `needs_review` | Content, relevant source, dependencies, or available evidence no longer support the previous verification. |

`current` means the recorded evidence still holds. A historical decision can be
`current` even after its replacement. Check `supersededBy` and source code to
identify the active design. The agent still verifies meaning and coverage.

Source conditions such as `source_dirty`, `invalid_head`,
`history_unavailable`, and `diverged` are reported separately. Uncommitted
source does not become part of the verified snapshot. Existing knowledge can
still be retrieved while formal review is blocked.

The ledger stores four evidence fields: `validatedSourceRevision`,
`validatedContentDigest`, `validatedSourcePaths`, and `validatedRequires`.
`lastGlobalReviewRevision` records an explicit global review baseline, not the
validity of every document. See the [protocol](docs/v3-ng-design/architecture.md)
for schemas, dependency rules, and publication guarantees.

## Operations when needed

| Situation | Entry point |
|---|---|
| Save an unverified finding for later | `capture --title "lease vs timeout" --from notes.md`; use the returned candidate ID. |
| Process a candidate | `update --promote <candidateId> --to <newDocId> --kind decision --description "..." --source-path "internal/task/**"`, or `update --reject <candidateId>`; then review, confirm, and seal. |
| Consolidate redundant knowledge | Start with `prune --report`; the agent judges whether removal is warranted before `prune --remove <id>` and publication. |
| Read legacy V3 knowledge | Explicit `migrate --dry-run --knowledge <newRoot>`, then `migrate` with the same target when requested. |
| Browse committed knowledge | `serve` starts a read-only viewer on `127.0.0.1`. |
| Integrate lifecycle diagnostics | `hook session-start`, `hook stop`, or `hook compact`; read-only and fail-open. |

Candidate IDs are relative to `inbox/`; promotion creates a new document and does
not overwrite an existing one. `update` prepares changes, never verifies them by
itself. Hooks report diagnostics; they do not maintain knowledge or create bindings.

Legacy V3 layouts are read only by explicit migration. Migration copies into a new
independent Knowledge Git without changing the old repository or importing its
history; converted documents must be verified through the new protocol.

## Develop and verify

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run check:prompts
npm run check:antigravity
```

`npm test` builds the CLI and runs fast checks. `test:integration` covers dual Git
transactions, migration, and recovery. After editing `skills/` or `agents/`, update
the Codex mirrors and regenerate the plugin with `npm run sync:antigravity`.
With `agy` on PATH, `check:antigravity` also runs strict native validation.

### Publish an ng release

For `@vegetablebird6/llmdoc`, configure an [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/)
for GitHub Actions, repository `vegetablebird6/llmdoc`, workflow `release.yml`,
and no environment. Allow `npm publish`. If a tag build passes but publishing
returns `ENEEDAUTH` or `PUT 404`, check these settings and rerun the failed
Release job on the same tag. Verify `npm view @vegetablebird6/llmdoc@ng version`
matches the plugin version. Hooks request that exact version.

[Operating protocol](skills/llmdoc/SKILL.md) · [Initialize](skills/init/SKILL.md) · [Update](skills/update/SKILL.md) · [Prune](skills/prune/SKILL.md) · [Migrate](skills/migrate/SKILL.md)
