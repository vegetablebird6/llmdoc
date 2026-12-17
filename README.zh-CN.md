# llmdoc

[English](README.md) · [设计原则](#设计原则) · [协议硬边界](#协议硬边界) · [架构与协议](docs/v3-ng-design/architecture.md)

llmdoc 让 Agent 在修改代码前查到设计理由、约束和失败语义，在代码变化后知道哪些文档需要复核。

一个源码工作树（Source Git）通过用户级绑定关联一个独立的知识仓（Knowledge Git）。
源码提交固定实现快照，知识仓保存 Markdown 和逐篇验证记录。默认外置存放，源码仓无需新增 `llmdoc/` 目录。

## 安装

需要 Git、Node.js 18+ 和 npm。以下入口指向 `v3-ng` 分支，任选一种。

### Antigravity

在 llmdoc 的 `v3-ng` 仓库根目录执行。

```bash
agy plugin install ./plugins/antigravity
agy plugin list --json
```

确认 `llmdoc` 已启用。在源码工作区开启新会话，使用 `/llmdoc` 检索、`/llmdoc-init` 建仓、
`/llmdoc-update` 复核。启动时只报告绑定、文档状态和复核提示，不向会话注入正文。
[沙箱权限与故障排查](plugins/antigravity/README.md)

### Claude Code

```text
/plugin marketplace add vegetablebird6/llmdoc#v3-ng
/plugin install llmdoc@llmdoc-plugin
```

按安装提示重新加载插件，使用 `/llmdoc:init` 初始化。

### Codex

```bash
codex plugin marketplace add vegetablebird6/llmdoc --ref v3-ng
```

在插件列表打开 `llmdoc-plugin`，安装并启用 `llmdoc`。在新会话里指定 `llmdoc:init` 技能。

### 直接使用 CLI

```bash
npx -y @vegetablebird6/llmdoc@ng --help
```

CLI 是外部工具，无需改项目依赖。裸命令 `npx llmdoc` 会解析到其他包。需要固定版本时将
`@ng` 替换为具体版本。其他宿主见[通用接入说明](docs/agent-integration.md)。

## 日常使用

### 首次建仓或绑定

在源码仓根目录执行。新建与绑定二选一，已有绑定时直接检查状态。

```bash
# 新建独立知识仓，目标目录须为空或不存在
npx -y @vegetablebird6/llmdoc@ng init --source . --knowledge ../app-knowledge
# 或绑定已有知识仓
npx -y @vegetablebird6/llmdoc@ng bind --source . --knowledge ../app-knowledge

npx -y @vegetablebird6/llmdoc@ng status
```

CLI `init` 负责建仓和绑定。需要首批知识时，让 Agent 在建仓前使用初始化技能，指定目标目录。
移动同格式知识仓时保留完整 `.git/`，在新的源码工作树重新 `bind`。新 clone 应包含台账记录的源码提交。
`E_BINDING_CONFLICT` 表示已有绑定冲突，请先核对路径。旧格式转换另用 `migrate`。

显式 `--nested` 要求外层 Git 未跟踪知识子树。若该目录仍显示为未跟踪，正式复核会被阻止。

### 按任务检索

| 目的 | 接在 `npx -y @vegetablebird6/llmdoc@ng` 后的命令 |
|---|---|
| 了解知识地图 | `tree` |
| 查找概念 | `search "重试策略"` |
| 查找文件涉及的知识 | `context --files src/api/client.ts` |
| 浏览主题元数据 | `index --topic lifecycle` |
| 阅读选中文档 | `show lifecycle/task-recovery.md` |
| 检查哪些知识需要复核 | `delta` |

按需选择入口。`context` 返回结果时也要检查 `unmappedFiles`。检索支持 `--json`、`--budget`、`--limit` 和 `--cursor`。

### 复核并发布

先核对源码，在知识仓修改必要的 Markdown，草稿保持未暂存状态。
源码需有有效 HEAD，工作树和索引均干净。

```bash
npx -y @vegetablebird6/llmdoc@ng validate
npx -y @vegetablebird6/llmdoc@ng review
npx -y @vegetablebird6/llmdoc@ng review --confirm <reviewId>
npx -y @vegetablebird6/llmdoc@ng commit --review <reviewId>
```

确认时可用 `--set <id>=<conclusion>` 覆盖建议。`changed` 和 `unchanged` 都接受已审阅的文件差异，
`insufficient` 保留该文档原有版本和证据。确认后若复核输入变化，需重新 `review`。
台账由 CLI 写入，勿手改 `.llmdoc/meta.json`。

## 设计原则

1. **事实与理解分离。** 源码回答“这个版本如何实现”。知识解释设计理由、约束和
   修改时需要注意的事项。知识提交记录内容版本，文档是否经过验证由台账说明。
2. **只沉淀长期工程知识。** 只有同时具备未来决策价值、较高重建成本和跨多个 source
   commit 稳定性的知识才进入正式知识库，包括架构意图、设计决策、约束、不变量、失败
   语义和跨模块契约。文件结构、符号关系、调用图等可从源码重新生成的信息属于索引或
   缓存，而不是持久知识。
3. **源码变化只触发复核。** 理解需要修正时记录 `changed`。确认理解仍成立（包括
   变化与它无关）时记录 `unchanged`，可以刷新基线。无法判断时记录 `insufficient`，
   保留该文档原有版本和证据。
4. **验证依据可追溯。** 正式文档声明源码范围，台账记录验证时的源码版本、正文和
   依赖摘要等证据。检索标明快照与文档状态。结构有效但缺少验证记录的文档标为 `unverified`。
5. **Agent 维护知识，人按需审阅。** Agent 检查事实、修改文档并确认语义结论。
   CLI 检查结构与快照一致性，执行受保护的发布。人可以反馈纠正，日常维护无需人工批准。
6. **知识与执行指令分离。** 知识文档只提供参考。插件提供的技能和 Hook 属于宿主集成，
   文档中的命令、提示或引用不获得执行权限。

## 协议硬边界

发布前任一必要条件不成立，CLI 必须停止发布。已有知识仍可按只读规则检索。

1. **Source Git 只读。** CLI 不改源码文件、外层 Git 的索引、历史、配置或忽略规则。
   默认使用外置知识仓。显式嵌套时，只能写外层未跟踪的独立知识子树。若要求源码目录
   字节级不变，使用外置模式。
2. **知识独立存储。** 建仓、绑定或迁移可以建立用户级绑定。日常知识写入必须有精确绑定
   和独立 Knowledge Git，禁止回退写源码仓。临时文件和缓存也不得写入源码。
   显式指定无 Git 目录时只可查阅内容。
3. **正式复核和 seal 只接受有效且干净的源码提交。** HEAD 必须有效，全仓工作树和
   索引必须干净。源码未提交时可以检索，或用 `capture` 暂存未验证候选。
4. **正式知识在一次 Git 提交中发布。** Review Manifest 绑定版本、内容摘要与范围。
   知识索引必须与基线一致，不能有暂存、未合并或 `git add -N` 条目。CLI 用临时索引构建
   正文、关系与台账，仅当分支仍指向基线时原子更新引用（CAS）。此时发布已生效。
   若随后索引或生成文件同步失败，检查 `cleanupRequired` 和 `sync`，保留外部修改，
   按报告处理，勿重复发布。
5. **正式知识只来自已提交的标准 Markdown。** 只读取固定知识提交中的 `docs/**/*.md`。
   工作树草稿、inbox 候选与缓存不进入正式检索。已提交文档仍可能需要复核或尚未验证。

## 知识布局

```text
knowledge/
├── .git/
├── llmdoc.yaml            # 共享身份与布局版本
├── README.md              # 机器生成的导航区
├── docs/
│   ├── architecture.md
│   └── lifecycle/task-recovery.md
├── inbox/                 # 未验证候选
├── .llmdoc/meta.json      # 每篇文档的验证证据
└── .llmdoc-cache/         # 可重建，由知识仓 .gitignore 排除
```

文档 ID 是相对 docs 的 POSIX `.md` 路径，`docs/` 可以任意层级嵌套。`README.md`
的导航区由标题、description 和路径生成，永远不是知识节点，也不是验证对象。

## 文档格式与源码证据

每篇正式文档都必须声明非空的 `source.paths`，可填写相对源码根目录的文件、目录或
glob。目录 `src/api` 覆盖其子路径，不匹配 `src/api2`。方括号属于 glob 语法，
要覆盖字面目录 `src/app/[slug]` 下的文件，写作 `src/app/[[]slug]/**`。
每一项必须在指定源码提交中有匹配，禁止绝对路径和 `..`。

```yaml
---
kind: decision
description: 任务恢复为什么联合 lease 与 timeout 判断 owner 失效。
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

`kind` 为 `architecture`、`decision`、`guide` 或 `reference`。`relations` 支持
`requires`、`related` 与 `supersedes`。`supersedes` 从新决策指向它替代的旧决策，不
改变任一文档的验证状态。搜索同时命中新旧决策时优先展示替代者。只命中旧术语时，
可沿 `supersededBy` 查阅后继决策。`requires` 构成无环依赖图。上游文档变化并重新 seal 后，其
依赖方会变为 `needs_review`，直到针对新 digest 重新验证。

## 如何理解有效性

检索结果同时返回作为事实快照的 source revision，以及保存文档的 Knowledge Git revision。
每篇文档只有一种状态：

| 状态 | 含义 |
|---|---|
| `unverified` | 尚未记录验证证据。 |
| `current` | 正文与范围匹配验证记录，源码历史可用且兼容、没有相关变化，所依赖知识仍为 current 且 digest 匹配。 |
| `needs_review` | 正文、相关源码、依赖或可用证据已不能支持之前的验证结论。 |

`current` 表示验证依据仍成立。一篇记录历史决策的文档可以是 `current`，判断方案是否
仍在使用还要看 `supersededBy` 和源码。语义判断与覆盖范围仍由 Agent 核实。

`source_dirty`、`invalid_head`、`history_unavailable`、`diverged` 等源码条件单独
报告。未提交源码不进入已验证快照；正式复核受阻时，仍可检索已有知识。

台账保存四项证据：`validatedSourceRevision`、`validatedContentDigest`、
`validatedSourcePaths`、`validatedRequires`。`lastGlobalReviewRevision` 记录显式
全局复核的基线，不代表每篇文档都有效。完整 schema、依赖规则与发布保证见
[架构与协议](docs/v3-ng-design/architecture.md)。

## 按需操作

| 场景 | 入口 |
|---|---|
| 暂存尚未验证的发现 | `capture --title "lease vs timeout" --from notes.md`；使用返回的候选 ID。 |
| 处理候选 | `update --promote <candidateId> --to <newDocId> --kind decision --description "..." --source-path "internal/task/**"`，或 `update --reject <candidateId>`；之后复核、确认并 seal。 |
| 收敛冗余知识 | 先 `prune --report`，由 Agent 判断是否值得删除，再 `prune --remove <id>` 并发布。 |
| 读取旧 V3 知识 | 显式执行 `migrate --dry-run --knowledge <newRoot>`，用户要求迁移时再对同一目标执行 `migrate`。 |
| 浏览已提交知识 | `serve` 在 `127.0.0.1` 启动只读 viewer。 |
| 接入生命周期诊断 | `hook session-start`、`hook stop` 或 `hook compact`；只读且 fail-open。 |

候选 ID 相对 `inbox/`，晋升创建新文档，不覆盖已有文档。`update` 只准备变化，本身不
证明知识已验证。Hook 提供诊断，不承担知识维护或创建绑定。

旧 V3 布局只通过显式迁移读取。迁移复制到新的独立 Knowledge Git，不改动旧仓库，也不
导入旧历史；转换后的文档仍需经新协议验证。

## 开发与验证

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run check:prompts
npm run check:antigravity
```

`npm test` 构建 CLI 并执行快速检查，`test:integration` 覆盖双仓事务、迁移与故障恢复。
修改 `skills/` 或 `agents/` 后同步 Codex 镜像，并执行 `npm run sync:antigravity` 重新生成插件。
安装 `agy` 后，`check:antigravity` 会额外执行原生严格校验。

### 发布 ng 版本

在 `@vegetablebird6/llmdoc` 的 [npm 可信发布设置](https://docs.npmjs.com/trusted-publishers/)中选择
GitHub Actions，仓库填 `vegetablebird6/llmdoc`，工作流文件名填 `release.yml`，
Environment 留空，并允许 `npm publish`。如果标签构建通过，发布时却报 `ENEEDAUTH` 或
`PUT 404`，核对上述设置后在原标签上重跑失败的 Release 任务。用
`npm view @vegetablebird6/llmdoc@ng version` 确认版本与插件一致。Hook 会按插件版本精确下载 CLI。

[Agent 工作规范](skills/llmdoc/SKILL.md) · [初始化](skills/init/SKILL.md) · [更新](skills/update/SKILL.md) · [整理](skills/prune/SKILL.md) · [迁移](skills/migrate/SKILL.md)
