# Agent Note: 节点与值班盘必须是独立公司根，仓根 `.dsh-company` 不得回驻

Status: implemented

> Owns: `packages/company-pack/src/host/workspace/company-disk-independence.ts#companyDiskIndependenceProblem`
> Pin: `tests/host/workspace/company-disk-independence.spec.ts`
> Supersedes: 无

> （2026-12-18）

## 问题

`resolveCompanySessionRoot` 是会话定位器：boot 包含优先、否则取最外层已初始化公司盘（`kb` /
`deliverables`），再退 seed。它故意让公司盘子目录会话锚回盘根，不能用它来批准“这个盘能作为
节点/值班盘启动”。S1 验证 V5/E3b 实测：仓根有 `.dsh-company` 时，仓内值班投影盘会被锚到
仓根，读到本不该跨节点看到的内容；`validateCompanyHome` 只查危险根，不查公司盘祖先。

独立校验之外还有一个卫生缺口：全量测试中 `host-composition` 的无 workspace 用例未控制 cwd，
回退到仓库根并重新生成 `.dsh-company`。只移走根盘一次不能解决，测试与启动路径必须被挡住。

## 决定

1. **为启动身份引入独立判据 `companyDiskIndependenceProblem`**，不复用 resolver 作放行：
   盘必须是真实目录且自带普通文件 `.dsh-company/bundle.json`；不得位于 bootWorkspace 内
   （boot=self 的节点盘除外）；严格祖先链上不得存在已初始化公司盘（`.dsh-company/kb` 或
   `deliverables`，含仅 kb 的盘）；最后用 `resolveCompanySessionRoot` 断言它仍锚回自身。
   任一条件失败即给稳定 code 与可读 reason。S1 `dev:team` 启动前必须调用，S4 部署启动器复用；
   S1 第一条退出条件包含这条实际接线（用户 2026-12-18 确认）。
2. **resolver 的会话语义不动**：子目录会话仍锚回启动盘；独立判据只回答“能否作为独立根启动”。
   两者不互相替代。
3. **仓根 `.dsh-company` 是硬禁项**：历史盘按用户决定移出仓库祖先链归档（不删除）；
   `company-skeleton` 门禁在 `pnpm verify` 中拒绝仓根 `.dsh-company` 回驻；无 workspace 的
   测试用不可用 cwd（DSH_HOME）并断言不建盘，不再回退到仓库根。

判据按物理路径：symlink 别名经 `canonicalPath` 指向独立真盘时通过；需要禁止别名的部署在
启动器层另行收紧。`bundle-only` 且无 `kb`/`deliverables` 的祖先不触发已初始化祖先分支；
自带 bundle 的子盘由 resolver 自锚，因而通过。

## 备选方案

- **直接让 `resolveCompanySessionRoot` 拒绝嵌套盘**：会破坏合法的公司盘子目录会话与既有
  测试，且 resolver 回答的是“会话属于哪个盘”，不是“这个盘能否启动”；否。
- **只检查启动盘自身有没有 bundle**：不能发现 `boot` 包含或外层已初始化盘的劫持，V5 已实测；
  否。
- **发现问题只 warn，不阻止启动**：值班隔离是节点隐私边界，warn 在无人值守时等于放行；否。
- **直接删除仓根 `.dsh-company`**：用户要求保留历史数据、不自动删除；移出祖先链归档 +
  verify 门禁能同时保数据与防回驻，否删除。
- **只在测试里改 cwd，不加门禁**：测试改动只修本次来源，不能阻止下一次同形回退；门禁保留
  作为机械反证。

## 后果

- 买到：节点/值班盘若嵌在 boot 或任何已初始化公司盘下，启动器会在拉起前 fail-closed；仓根
  根盘被移出祖先链且 verify 会拒绝它重新出现；测试不再把仓库根当隐式 cwd 落盘。
- 付出：所有新的节点/值班盘必须自带 bundle 并落在独立根；仓根一旦有 `.dsh-company`，
  `pnpm verify` 即红；`bundle-only` 祖先和 symlink 物理根按上面口径接受，不能靠口头假设。
- 未覆盖：S1 `dev:team` 真实调用、S4 部署前的节点拓扑与逐节点 `.env`/home 装配；它们属于
  S1/S4 验收，本 Note 只固定判据与门禁 owner。根盘归档文件仍在本机 runtime 下，属操作残留
  而非 Git 资产。

## 验证

- `tests/host/workspace/company-disk-independence.spec.ts`（独立盘、boot 内、kb-only 与
  bundle+kb 祖先、缺 bundle/盘/非目录、boot=self、bundle-only 祖先）
- `tests/checks/gates-negative.test.ts`（company-skeleton：仓根 `.dsh-company` → 红）
- `tests/host/index/host-composition.spec.ts`（空 DSH_COMPANY_HOME + 不可用 cwd：不建盘）
- 红形态：去掉严格祖先扫描/ boot 包含检查 / 缺 bundle 检查，或删掉 company-skeleton 的根盘
  分支，对应测试或 `pnpm verify --only company-skeleton` 即红。根盘移出仓库根后该门转绿。
- 相关旧决定：[公司盘根由唯一解析面判定](2026-12-14-session-company-root-resolution.md) ·
  [工作区不可变锚点与逐段物理路径](2026-12-05-workspace-anchor-and-physical-path-guards.md)。
