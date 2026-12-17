# Agent Note: 公司盘根由唯一解析面判定，盘外公司会话 fail-closed

Status: implemented

> Owns: `packages/company-pack/src/host/workspace/session-company-root.ts#resolveCompanySessionRoot`
> Pin: `tests/host/workspace/session-company-root.spec.ts`
> Supersedes: 部分 notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md

> （2026-12-14）

## 问题

2026-12-14 的端到端巡检确认：同一个「哪个目录算公司盘根」的问题在七个消费点各写一份，且都信任
裸 `session.header.cwd` 或「任意祖先带 `.dsh-company`」：

- 以 home / 仓库根为 cwd 打开公司角色会话，`workspace-fence` 把该目录当锚点——可读
  `~/.dsh/.credentials.yaml`、`~/.ssh`，可改仓库源码（BUG-694，P0）；
- 公司盘子目录会话绕过 `v99`/`corrupt` 盘的 `targetWorkspaceWriteBlockReason`，并在子目录造第二份
  `.dsh-company/`（BUG-685/686/687）；
- 子目录自造的 `.dsh-company` 劫持 `deliverables/presented` 事件锚点，真盘静默丢事件（BUG-706）；
- 祖先的 `.dsh-company` 把普通子项目放大成公司盘（BUG-689）；
- `handbook` 把启动盘的 `overrides/AGENTS.md` 闭包给所有工作区（BUG-683）；
- 盘外会话找不到 `org.md` 时编制守卫回退默认五席（BUG-699 的锚点侧）。

## 决定

`host/workspace/session-company-root.ts` 是本批写入/边界消费点的**唯一解析面**：围栏锚点、
`commandWorkspace`、`resolveStartupWorkspace`、cultivation 作用域、presented 事件锚点、handbook
override 都消费它。**未迁移的同类锚点**（点名，不假装已清零）：`prd-gate.ts` 的 present 闸门锚、
`verdict-hash-tool.ts` 的会话工作区解析、`compliance-guards.ts` 的 `orgRoot`（组合了
`findCompanyWorkspaceRoot` + boot 回退）仍用 `findCompanyWorkspaceRoot`——它们只读且被围栏挡在
前面（盘外/子目录的越界写在围栏先拒），留作后续同类收敛。判定顺序：

1. `cwd` 是危险落点（`/`、OS home、系统临时根）→ `none` + `dangerous`；
2. `cwd` 自身或最近祖先带 `.dsh-company/bundle.json` → 该盘根（最可信身份清单）；
3. `cwd` 在 boot workspace 内 → boot 盘根（子目录会话锚回启动盘，保留 BUG-676 的不可变锚点语义）；
4. **严格祖先**（不含自身）是已初始化公司盘（`.dsh-company/kb` 或 `deliverables`）→ 该祖先
   （支持无 bundle 的次盘，BUG-444/474/509；子目录自造 kb 抢不到锚）；
5. `cwd` 自身是已初始化盘（无 bundle 的合成盘 / 存量盘）→ 自身；
6. 其余 → `none`，调用方 fail-closed。

围栏对 `source === 'none'` 的公司会话拒绝**带路径**的工具调用（不只是危险根）。完全没有
`session.header.cwd` 的退化载荷不作「盘外」判定（有 boot 时按 boot 锚点，没有则放行——无法判定
时不制造假拒绝）。写入口在解析后仍各自过
`targetWorkspaceWriteBlockReason`，解析与停写是两个判据，不互相顶替。编制守卫在盘外会话回退
boot 盘 `org.md`；boot 也没有（或没有 boot）时用空名册 fail-closed，不再默认五席。

## 备选方案

- **继续在每个消费点补 `findCompanyWorkspaceRoot`**：七处漂移正是本批缺陷的来源，且每加一个
  消费点就多一次漏判，否。
- **只认 `bundle.json`，其余一律拒绝**：会破坏无 bundle 的次盘、合成测试盘与存量盘
  （BUG-444/474/509 明确支持），否。
- **在 `session/create` 拒绝公司 preset + 非公司 cwd**：`session/create` 属 vendor，不能改；
  且用户合法地从启动盘打开子目录会话需要可用——拒绝会话比拒绝越界工具更伤，否。
- **盘外会话回退 boot 盘连写也照做**：把盘外写的设置写回启动盘同样是错盘，否。

## 后果

- 买到：锚点只有一个事实源；盘外公司会话不能借围栏读写宿主机；子目录会话按真盘落账/落设置；
  子目录自造盘不再劫持事件；handbook 不再跨工作区泄漏。
- 付出：无 bundle 的次盘只有在盘根或盘根的严格子目录会话里可用；**子目录自身**的 kb 不再算盘根。
  盘外会话的 fs 工具会被拒到用户回到公司盘根（可操作错误，不是静默）。
- 未覆盖：旧盘里已存在的自造 `.dsh-company` 不会被自动清理，需要人删；残留的跨盘 override
  文本仍需人清理（写面已拒绝再生成）；`prd-gate` / `verdict-hash-tool` 的只读锚点仍是
  `findCompanyWorkspaceRoot`（见「决定」点名），不在本批收敛范围。

## 验证

- 钉住它的检查：`tests/host/workspace/session-company-root.spec.ts`（判定顺序、盘外/危险、
  boot 子目录自造 bundle/kb 不改锚、最外层祖先）· `tests/host/fs/workspace-fence.spec.ts`
  （盘外 fail-closed、present 入栏、越界 present 拒绝）·
  `tests/host/commands/settings-command.spec.ts`（子目录锚根、v99 子目录拦截、盘外不建盘）·
  `tests/host/cultivation/cultivation-command.spec.ts`（无启动盘不写普通/v99 目录）·
  `tests/host/ledger/catalog.spec.ts` 与 `tests/host/startup/startup-watch.spec.ts`（派生写入停写）·
  `tests/host/index/host-loader-composition.spec.ts`（普通子目录事件归位到所属盘根；子目录自造盘
  的事件级负例由上面的盘根解析 spec 与围栏 present 拒绝共同钉住）。
- 红形态：把解析退回「裸 cwd / 任意祖先 `.dsh-company`」或去掉围栏 `denyWhenUnanchored`，
  上述 spec 的盘外读、子目录 v99、自造盘抢锚用例即红。

## 相关

- 交付权威与 present 闸门：[2026-12-14-deliverables-authority-and-present-gate.md](./2026-12-14-deliverables-authority-and-present-gate.md)
- 培养账本读写模型：[2026-12-14-cultivation-ledger-read-model.md](./2026-12-14-cultivation-ledger-read-model.md)
- 守卫的调用覆盖：[2026-12-14-compliance-guard-tool-call-coverage.md](./2026-12-14-compliance-guard-tool-call-coverage.md)
- 语言契约：[2026-12-14-company-language-on-tool-and-gate-receipts.md](./2026-12-14-company-language-on-tool-and-gate-receipts.md)
- 权威文件写拒绝：[2026-12-14-host-owned-workspace-authority-files.md](./2026-12-14-host-owned-workspace-authority-files.md)
- 启动盘/值班盘独立性门禁：[2026-12-18-company-disk-independence-gate.md](./2026-12-18-company-disk-independence-gate.md)
