# llmdoc

[官网](https://llmdoc.tokenroll.ai/) · [English](README.md)

**Detached Engineering Knowledge Base（独立工程知识库）。** llmdoc 保存难以从代码
低成本重建的工程理解，让 Agent 在任务中获得有用上下文，不必每次重新推导相同的设计决策。

Source Git 的提交固定源码快照。Knowledge Git 保存工程理解和验证记录。
使用一篇文档前，先看它对当前源码快照是否仍有依据。

## 在任务中如何发挥作用

| 职责 | 承担者 |
|---|---|
| 当前实现的事实 | Source Git；知识与代码冲突时，以代码为准。 |
| 决策、理由、约束与跨模块契约 | 独立 Knowledge Git 中的标准 Markdown。 |
| 哪些理解值得保存、是否仍然成立 | 正在处理任务的 Agent。 |
| 检索、结构检查与受保护的发布 | llmdoc CLI。 |

每次任务中，Agent 检索相关上下文、检查代码，并自主判断是否获得了值得保存的长期知识。
一次任务可以不写任何知识，新增源码也不自动要求新增文档。相关源码变化触发已有知识的
语义复核，不自动生成知识变更日志。

一个源码 worktree 通过用户级 registry 绑定到一个独立知识 worktree，默认外置存放。
个人知识提交与业务代码协作分开管理。

[设计原则](#设计原则) · [硬边界](#协议硬边界) · [安装](#安装) ·
[日常使用](#日常使用) · [详细参考](#详细参考)

## 设计原则

这些原则用于指导产品取舍：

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

## 安装

### Claude Code

添加 marketplace 并安装插件：

```text
/plugin marketplace add vegetablebird6/llmdoc
/plugin install llmdoc@llmdoc-plugin
```

如果安装摘要提示 `Run /reload-plugins to activate.`，请运行该命令；如果 reload
警告需要重新读取对话，请改用 `/reload-plugins --force`。插件生效后，用
`/llmdoc:init` 初始化仓库。

### Codex

添加 marketplace，然后从仓库目录启动 Codex：

```bash
codex plugin marketplace add vegetablebird6/llmdoc
codex
```

在 Codex 中运行 `/plugins`，打开 `llmdoc-plugin` marketplace 并安装 `llmdoc`。
启用前先审查插件及其 hooks，然后在新会话中要求使用 `llmdoc:init` skill。

### 直接使用 CLI

不需要插件。在目标仓库中查看外部 CLI 帮助：

```bash
npx -y @vegetablebird6/llmdoc --help
```

`@vegetablebird6/llmdoc` 是项目外部工具。不要把它加入消费项目的 `package.json` 或
lockfile，也不要使用会解析到无关第三方包的裸命令 `npx llmdoc`。需要可复现运行时，
请在包名中固定版本：`npx -y @vegetablebird6/llmdoc@<version> <command>`。

## 日常使用

### 首次建立知识库

安装插件后，让 Agent 使用 `llmdoc:init` skill，并指定外置知识目录。该工作流负责
了解项目、建立绑定并形成首批有价值的知识。

CLI 提供其中的建仓步骤，本身不会编写工程理解：

```bash
npx -y @vegetablebird6/llmdoc init --source ./app --knowledge ../app-knowledge
# 或绑定已有的独立知识仓
npx -y @vegetablebird6/llmdoc bind --source ./app --knowledge ../app-knowledge
```

`init` 不覆盖非空目标。只有外层 Git 未跟踪知识子树时才可显式选择 `--nested`。
若外层 Git 把该子树列为未跟踪文件，正式复核仍会被阻止。CLI 不会修改忽略规则。

### 迁移已有知识库

本节只适用于原知识仓和新环境同为兼容的 v3-ng 双仓版本。
移动完整且 clean 的 Knowledge Git worktree（包括 `.git/`），再把新绝对路径绑定到
新的源码 clone。单纯移动目录不使用旧版格式的 `migrate` 命令；旧 V2/V3 知识转入
v3-ng 属于格式迁移，必须改用显式迁移流程。

```bash
npx -y @vegetablebird6/llmdoc bind --source /path/to/new-source --knowledge /path/to/project-knowledge
cd /path/to/new-source
npx -y @vegetablebird6/llmdoc status
npx -y @vegetablebird6/llmdoc validate
npx -y @vegetablebird6/llmdoc delta
```

知识仓默认保持外置；只有放在源码 worktree 内时才使用 `--nested`。新 clone 必须包含
知识台账记录的 source commit，当前 HEAD 最好等于或后继于这些提交。历史缺失或分叉时
知识仍可读取，但会提示复核。若 `bind` 返回 `E_BINDING_CONFLICT`，只清理或更新用户级
registry 中已经失效的路径记录；`bind` 不会自动覆盖旧绑定。

### 按任务检索上下文

根据问题选一个入口，它们是备选关系，不是必做清单：

| 需要 | 接在 `npx -y @vegetablebird6/llmdoc` 后的命令 |
|---|---|
| 了解知识地图 | `tree` |
| 查找概念 | `search "重试策略"` |
| 找到源码变化对应的知识 | `context --files src/api/client.ts` |
| 浏览主题元数据，不读正文 | `index --topic lifecycle` |
| 阅读选中文档 | `show lifecycle/task-recovery.md` |

Agent 将检索结果作为上下文，到代码中核对当前事实。维护知识时可用 `status`、
`delta` 了解复核义务，它们不是检索前的固定步骤。

### 沉淀有价值的理解

Agent 在每次任务中自主判断是否需要新增、纠正或重新验证知识，优先合并到已有的对应文档。
日常知识维护不以人工批准为前置条件。

对于依据充分的理解，Agent 直接维护 Knowledge Git 中的正式 Markdown，再通过复核协议发布：

```bash
npx -y @vegetablebird6/llmdoc validate
npx -y @vegetablebird6/llmdoc review
npx -y @vegetablebird6/llmdoc review --confirm <reviewId>
npx -y @vegetablebird6/llmdoc commit --review <reviewId>
```

Agent 在确认时可用 `--set <id>=<conclusion>` 覆盖建议。语义结论与实际文件变更分开判断。
`changed` 和 `unchanged` 都会接受已审阅的差异，只有 `insufficient` 保留该文档原有
版本和证据。确认后若复核输入变化，需重新 review。

正式复核与 seal 要求有效且全仓 clean 的源码快照，以及没有 staged 内容的知识 index。
验证台账由 CLI 写入，不手工编辑 `.llmdoc/meta.json`。

**需要延后处理时才 capture。** 如果发现值得保留的线索，但暂时无法完成正式维护，例如
源码尚未提交，Agent 可以用 `capture` 将未验证候选保存到 `inbox/`，以后合并到已有
文档，或通过 `update` 晋升。候选不进入正式检索，capture 不是每次知识编辑的必经步骤。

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

精确参数以 `npx -y @vegetablebird6/llmdoc --help` 或 `help <command>` 为准。检索支持
`--json`、`--budget`、`--limit`、`--cursor`。其他 Agent 可使用
[通用接入说明](docs/agent-integration.md)。CLI 界面、诊断和 viewer 使用英文，支持中文
查询和知识正文。

## 开发本仓库

仓库根目录是私有开发工作区；面向消费方的公开产物是 `@vegetablebird6/llmdoc` CLI。

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm run validate:dogfood
npm run check:prompts
```

`npm test` 是日常快速门禁，覆盖协议契约、宿主 surface、选定读取路径和一次真实的
review/seal 冒烟事务。`npm run test:integration` 执行完整双 Git、CAS、锁、迁移、
回滚与故障注入套件；CI 只在 Node 22 完整执行一次，同时在受支持 Node 矩阵运行快速门禁。

请从仓库根目录安装依赖，确保本地 `llmdoc` bin 在校验前已建立链接。CLI 语义变化
必须与两端宿主 surface、双语 README、设计文档和 dogfood knowledge 保持同步。

## 详细参考

- [通用 Agent 接入说明](docs/agent-integration.md)
- [架构与协议](docs/v3-ng-design/architecture.md)
- [Agent 工作规范](skills/llmdoc/SKILL.md)
- 工作流约定：[`init`](skills/init/SKILL.md)、
  [`update`](skills/update/SKILL.md)、[`prune`](skills/prune/SKILL.md) 和
  [`migrate`](skills/migrate/SKILL.md)
- CLI 参考：`npx -y @vegetablebird6/llmdoc --help`
