---
name: llmdoc-init
description: >-
  Explicit bootstrap that creates an independent Knowledge Git and binds it to
  the source repository.
---

# /llmdoc-init

Use this command only when the source repository has no bound Knowledge Git yet.

Load the `llmdoc` skill before broad exploration. CLI commands below run as `npx -y @vegetablebird6/llmdoc@3.7.0-ng <cmd>`.

## Authorization

An explicit `/llmdoc-init` invocation authorizes this run to:

- create a new independent Knowledge Git at the user-chosen `--knowledge` root and bind it to the source
- write `llmdoc.yaml`, `README.md`, `docs/**/*.md`, `inbox/`, and `.llmdoc/meta.json` inside that knowledge repository
- write temporary investigation reports under `.llmdoc-tmp/investigations/`

The source repository stays read-only. Stop instead of improvising when a binding already exists (use `/llmdoc-update`) or when a legacy V3 layout is present (migration requires an explicit request).

## Preconditions

- The target `--knowledge` root must be new or empty; `init` never overwrites a non-empty target.
- Choose external mode by default. Add `--nested` only when the user explicitly wants the knowledge repository inside the source worktree, and the outer Git must ignore that subtree.
- `init` creates the knowledge Git, the layout, the initial knowledge commit, and the user binding. It never modifies the source repository.

## Workflow

1. Inventory the repository surface.
   - Before choosing boundaries, read [Knowledge Topology and Context Floor](../llmdoc/references/knowledge-topology.md). Use its domain/topic tests and Context Floor acceptance contract.
   - Read top-level manifests, README files, entrypoints, test surfaces, and release/config files.
   - Use one or more `investigator` subagents for complementary evidence scopes; keep their write ownership in `.llmdoc-tmp/`.

2. Create the Knowledge Git and binding.
   - Run `init --source <root> --knowledge <new-root>` (add `--nested` only if explicitly chosen).
   - The target is an independent Git repository with `llmdoc.yaml` identity, `docs/`, `inbox/`, and `.llmdoc/meta.json`.

3. Build the first knowledge surface with `recorder`.
   - Define topic boundaries before drafting leaf docs. A topic is the first path segment under `docs/`; deeper directories are allowed.
   - Prefer the smallest sufficient set of high-value owner docs over broad shallow inventory.
   - Every formal document needs `description`, `kind` (architecture | decision | guide | reference), and non-empty `source.paths` (repository-relative files, directories, or globs without `..`).
   - Keep temporary notes out of the Knowledge Git.

4. Validate and review the drafts.
   - Run `validate` and fix structural errors. Keep formal drafts unstaged. Use `capture` only to defer unverified findings.
   - With a valid, clean source HEAD and a clean knowledge index, run `review`. Check every proposed conclusion before `review --confirm <reviewId>`.

5. Publish and check retrieval.
   - Seal with `commit --review <reviewId>`. If `cleanupRequired` is true, inspect `sync` and reconcile the published result without repeating the commit.
   - Test committed knowledge with the Context Floor checks in the topology reference, including natural queries, per-boundary `context --files` probes, and broad-glob precision probes.
   - For host startup guidance, read [Startup Configuration](../llmdoc/references/startup-config.md); do not add optional startup guidance during bootstrap unless the user asks.

## State Invariants

- `init` seeds the binding and the initial knowledge commit only after the target validates.
- Formal retrieval sees only committed documents. Drafts remain outside retrieval until publication.
- A failed init never leaves a half-created target bound; delete only the target it created.

## Result Contract

- `success`: Knowledge Git created, bound, populated, and validated.
- `no_change`: the declared scope was fully checked and no write was needed.
- `dry_run`: investigation or planning completed without writing the Knowledge Git; do not advance state.
- `incomplete`: init was refused or evidence was insufficient. Report any completed steps and outstanding checks.
- `failed`: bootstrap failed. Report the actual binding and publication state. Never reset a published commit.

Always report:

- whether init ran or was refused
- the knowledge root and mode (external or nested)
- the investigation report paths used
- the topics and documents created, with their `source.paths` coverage
- the `validate`, `review --confirm`, and `commit --review` results
- any intentional gaps; an unresolved first-class gap makes init `incomplete`, not `success`
