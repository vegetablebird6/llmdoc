# llmdoc for Antigravity

Retrieve engineering decisions from an independent Knowledge Git and check their
evidence against the current source commit. Requires Git, Node.js 18+, and npm.

## Install

Run from the root of your llmdoc checkout on `v3-ng`.

```sh
agy plugin install ./plugins/antigravity
agy plugin list --json
```

Check that `llmdoc` is enabled with five skills, three
agents, and one hook. Start a new session in the **source** workspace.

| Task | Skill |
|---|---|
| Retrieve decisions, constraints, and context for a file | `/llmdoc` |
| Create and populate a new external Knowledge Git | `/llmdoc-init` |
| Review changes and update durable knowledge | `/llmdoc-update` |
| Consolidate or remove redundant knowledge | `/llmdoc-prune` |
| Explicitly migrate a legacy repository | `/llmdoc-migrate` |

If you already have a compatible Knowledge Git, run these commands in the source
worktree with the actual path to your knowledge repository.

```sh
npx -y @vegetablebird6/llmdoc@ng bind --source . --knowledge ../app-knowledge
npx -y @vegetablebird6/llmdoc@ng status
```

The investigator gathers evidence, the reflector records temporary lessons, and
the recorder maintains reviewed documents. Review and publication require clean
Source Git and a Knowledge Git index matching its HEAD.

## Sandbox access

If [Antigravity's terminal sandbox](https://antigravity.google/docs/sandbox/)
cannot see an existing binding, grant read access to the absolute paths of
the external knowledge worktree and the llmdoc registry directory. On macOS
and Linux the registry is `$XDG_CONFIG_HOME/llmdoc` or `~/.config/llmdoc`.
On Windows it is `%APPDATA%\llmdoc`. Use `write_file` only for the knowledge
directory during maintenance and the registry directory when creating a binding.
For cold installs, allow the configured npm registry via `read_url`.

## SessionStart

The [native hook](https://antigravity.google/docs/hooks/) uses the session's
working directory or the first available workspace path. The CLI resolves the
binding. A source-side `llmdoc/` directory is unnecessary and grants no access.
An unavailable binding yields a diagnostic. Without a usable working directory
the hook returns an empty response.

The hook requests the plugin's exact CLI version through npm. A cold cache can
require network access. Only counts, blocker codes, and operating guidance enter
the session. Runtime failures leave the session usable. For missing status,
check `llmdoc status` in the same workspace and verify that the host can run
Node.js and npx. Use `/llmdoc-update` for review. The plugin never prolongs a
conversation with a Stop hook.
