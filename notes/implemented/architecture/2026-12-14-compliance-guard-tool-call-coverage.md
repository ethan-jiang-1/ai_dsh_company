# Agent Note: 合规守卫按工具调用的全部路径候选判定，丢字段不得成为放行理由

Status: implemented

> Owns: `packages/company-pack/src/host/delegation/compliance-guards.ts#extractWritePaths`
> Pin: `tests/host/delegation/compliance-guards.spec.ts`
> Supersedes: 无

> （2026-12-14）

## 问题

P0（BUG-688）：真实 `@deepseek-ai/dsh-tool-fs` 的 `write`/`edit` 只消费 `args.file_path`，而 DSH 的
工具参数 schema 是开放对象根（不设 `additionalProperties: false`）。守卫却按
`record.path ?? record.file_path ?? record.filePath` 取**单个**候选：

- 模型传 `{ path: 'notes.md', file_path: '.dsh-company/deliverables/<slug>/final.md' }` 时，守卫只查
  `notes.md` 并放行，tool-fs 真实写 `final.md`；
- 同样遮蔽可绕过跨角色代笔与先 MRD 后 PRD 两道硬守卫；
- 这是真实工具管线实测（`executeModelToolFixture` + 真 tool-fs），不是构造假设。

根因不是某个字段名写错，而是「一个工具调用只对应一个路径」的错误前提。

## 决定

`write`/`edit` 的写路径提取改为**收集全部候选**：按 `file_path`（真实契约键，优先）→ `path` →
`filePath` 收集非空字符串，去重后返回数组；判据循环对每一条逐项过 final 独占、代笔归属与
MRD 先行，**任一条命中即 deny**（沿用原文案）。`apply_patch` 仍只从补丁正文提取路径。

同一原则适用于守卫的其余入口（BUG-700/701，同批落地）：

- **spawn 通道按族识别**：`subagent` / `subagent_fork` / `subagent_research` 都是同 schema 的通用
  子代理通道；具名 VP 工具（`cfo` 等）的开放 `name` 参数同样要查——点名另一个公司职能即冒名，
  点自己的职能或工作名放行；`vp-eng` 的 `<role>-<slug>` 自指分叉例外保留。名字先 NFKC、去零宽、
  去点号再归一：`Chief Financial Officer`、`C.F.O.`、全角 `ｃｆｏ`、零宽 `cfo` 与中文「财务总监」
  都按同一职能拦。
- **代笔 owner 表补全**：`drafts/ceo.md`（CEO 派活 brief）、`drafts/cmo.md` 入表；`<role>-review.md`
  按角色前缀解析 owner。未知 `drafts/*.md` 仍放行（收敛维护者例外，留作后续）。
- **编制名全称**：org.md 用 `Chief Financial Officer` / `首席财务官` / `财务总监` 等全称写在编席位时，
  编制解析与具名委托按同一角色识别（只认「主语是角色」，不因全称误杀）。

## 备选方案

- **只认 `file_path`**：会掉历史手写夹具与别名（本仓既有 spec 用 `path` 构造），且第二次修正时
  又要扩；全候选更窄且兼容，否。
- **对任何未知字符串字段都判**：`write`/`edit` 的 content 也是字符串，会把正文当路径误杀，否。
- **要求 vendor 把工具 schema 改成 `additionalProperties: false`**：`vendor/dsh` 零字节铁律禁改，
  且改上游参数契约超出本包授权，否。
- **只修 final.md 一条判据**：代笔与 MRD 用的是同一提取函数，同洞仍在，否。

## 后果

- 买到：P0 遮蔽旁路关闭；守卫对「真实落盘路径」而不是模型声明的某个无害字段负责。
- 付出：任何字符串别名键指进受保护目标都会被拒（只在 `write`/`edit` 分支生效）；未来若工具新增
  路径键，需要同处登记（未见今天契约）。
- 未覆盖：owner 表是守卫侧镜像，不是从 `content/generic/collaboration.md` 机械派生（内容再加新
  角色文件时需同处登记；`<role>-review.md` 模式已覆盖主流写法）；未知 `drafts/*.md` 与 `meta.md`
  仍放行（收敛维护者例外）。

## 验证

- 钉住它的检查：`tests/host/delegation/compliance-guards.spec.ts`（真 Cordis `ToolRuntime` +
  真 `tools.guard()`：final 独占/代笔/MRD 三种遮蔽负例、两候选全无害正向对照、三条 spawn 通道的
  冒名负例、ceo/cmo/review 代笔负例）。
- 红形态：把 `extractWritePaths` 退回单字段短路，遮蔽用例立即放行（`isError:false`）而红；把
  `subagent_research` 从通道集合删掉或去掉具名 `name` 检查，冒名用例即红。
