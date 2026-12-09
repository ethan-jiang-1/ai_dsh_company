# Agent Note: 仓根目录准入——布局表即唯一清单

Status: implemented

> Owns: `checks/gates/layout-block.ts#run`
> Pin: `tests/checks/gate-mutation.test.ts`
> Supersedes: 无

## 问题

**2026-12-09 用户令**：「扣除不进 GIT 的，根部目录结构已经成熟——得有个 Gate 一类约束，免得今后不了解目录结构的人在根部生产莫名其妙的目录；以后根部要进 GIT 的目录，必须和人商量。」

当时的机械防线只有单向：[`layout-block`](../../../checks/gates/layout-block.ts) 校验 AGENTS.md 布局表里的路径**存在**（表 → 盘），不校验盘上/工作树里的顶层目录**都登记过**（盘 → 表）。后果：任何 agent 在根部建 `out/`、`scratch/`、`tmp-work/`，`pnpm verify` 全绿、`pre-push` 放行，等发现时目录已进 git 历史并被多处引用；清理成本远高于建目录那一刻问一句。同型先例是 `runtime/` 的封闭七槽（[runtime 合同](../../../docs/contracts/runtime.md)）——证明「顶层目录白名单 + 未登记即红」在本仓可机械执行。

## 决定

1. **`layout-block` 双向化**：新增反向校验——工作树（`worktreeFiles`：tracked + untracked 非 ignored）里每个顶层目录都必须在 AGENTS.md `## 布局` 表出现；根级 gitlink（新子模块，`indexGitlinks`）同样按目录算。否则红，失败信息点名 `目录/（项数，例 文件）` 并给出正路（先与维护者商定，再登记）。
2. **布局表 = 唯一准入清单，不另立常量**：声明面直接从表格解析（共享 `repo-markdown` 原语），并删掉原 `KNOWN_TOP` 前缀白名单——它只是同一事实的第二份拷贝，漏改一行即漂移。准入判断因此只有一个来源（`bare-path` 的 `TOP_DIRS` 是裸路径扫描面口径，不是准入清单，见未覆盖轴）。
3. **边界三条**：① ignored 根部目录（`runtime/`、`node_modules/`、pnpm store 等）不参与——不进 git 的树不属于 tracked 契约；② 根部**文件**不在射程（manifest/config 实验不该被判成架构漂移）；③ 枚举失败或空集一律 fail-closed，不把「没看见」当「没有」。
4. **同 diff 补齐地图缺口**：`.githooks/` 与 `.github/` 本来是 tracked 根目录却没进布局表（新校验一上线即会点名）；同时把「新增根部目录须先与维护者商定」写进 `## 布局` 标题，让读者在要加行的位置就看见规则。
5. **不新增门禁文件**：`checks/gates/` 受 `MAX_GATES` 封顶，规则并入既有 owner 门禁（`layout-block` 本来就拥有布局表这一面）。
6. **doc-budget 同桌处理**：AGENTS.md 加两行 + 标题后仍须守住字节上限，同 diff 压缩约 240B 且无事实损失（`ADR 两步` 三件套、bootstrap 前置 install、tsconfig 清单都留在各自家）。

## 备选方案

- **新建独立 `root-layout` 门禁**：撞 72 门封顶，且与 `layout-block` 读同一张表 → 第二本账；否决。
- **在门禁里维护 `ROOT_DIRS` 常量**（照 `RUNTIME_SLOTS` 的样子）：机器清单与 AGENTS.md 地图会双写漂移——本仓刚因同类双清单退掉集中决策台账；否决。
- **只查 git index（`git ls-files`）**：本地「先 verify 再 add」的窗口看不见，要到 push 才红；`worktreeFiles` 同时覆盖 tracked/untracked 非 ignored，提前到编辑当下；否决 index-only。
- **把根部文件一起管（只允许 manifest/config 形状）**：会把一次 `tsconfig.*.json` 试验判成架构漂移，误报大于收益；列入未覆盖轴。
- **靠文档自觉（只在 repo-hygiene 写一条 checklist）**：正是当前失效的机制（文本约定不拦人）；否决。

## 后果

- **买到的保证**：根部新增目录（tracked 或 untracked 非 ignored）在 `pnpm verify` 即红并点名；新增一个根部目录必须同时改 AGENTS.md 布局表（可见 diff，评审与 `git log` 都能追），并把「跟维护者商量」提前成开工动作。
- **代价**：每个合法新根目录都要改 AGENTS.md，而该文件只剩十几字节余量——下一次真需要加行时必须先搬/压内容。
- **未覆盖**：根部文件、空目录、`git add -f` 绕过，以及「商量」本身不可机械证明——门禁证明的是「登记过」，不是「讨论过」；不进 git 的根部目录（ignored）按用户原话「扣除不进 GIT 的」排除，不是缺口（见下节）。

## 未覆盖轴

- [covered] 根部 tracked/untracked 非 ignored 目录准入 → [`checks/gates/layout-block.ts`](../../../checks/gates/layout-block.ts)
- [covered] 不进 git 的根部目录（`runtime/` 等）按用户原话排除，由 ignore 边界负责 → [`docs/contracts/repo-hygiene.md`](../../../docs/contracts/repo-hygiene.md)
- [covered] 根级 gitlink（新子模块）按目录准入 → [`checks/gates/lib/worktree-files.ts`](../../../checks/gates/lib/worktree-files.ts)
- [policy] 根部目录 = 与人商定后的显式登记；门禁只证明「登记过」，讨论过程留给评审与 commit → `AGENTS.md`（布局标题）
- [gap] 根部文件、空目录、`git add -f` 强推 ignored 文件：前者不进射程，后者由 [`no-tracked-ignored`](../../../checks/gates/no-tracked-ignored.ts) 兜
- [gap] 新根部目录若不在 [`bare-path`](../../../checks/gates/bare-path.ts) 的 `TOP_DIRS` 扫描面口径里，其裸路径引用不会被该门禁扫到——准入不受影响，扫描覆盖有洞

## 验证

- `pnpm verify --only layout-block` — 真树临时建 `weird/` + 文件 → 红并点名（红形态 = 「根部有 … 个未登记目录」）；删除 → 绿。
- `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts` — 反向准入负例：未登记红、ignored 豁免、登记后绿、根级 gitlink 未登记红/登记绿；死路径与无布局节仍红。
- `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gate-mutation.test.ts` — 定向变异：把准入过滤阉成恒真，坏夹具必须整套漏过。
- `pnpm verify` — 全量结构门禁（含 `doc-budget` 的 AGENTS.md 字节上限与 `notes-format` 三边）。
- 语义审：无历史上下文的只读子代理盲审（四输入齐全）→ blocker 清零；采纳三条非阻断项（根级 gitlink 准入、枚举失败不吞正向结论、本 Note 口径统一）。
