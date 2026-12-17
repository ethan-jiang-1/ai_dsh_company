# Agent Note: E2E 测试只写独立的 runtime/e2e 专用盘，失败现场保留到显式清理

Status: implemented

> Owns: tools/lib/core/e2e-runtime.ts
> Pin: tests/tools/e2e-runtime.spec.ts
> Supersedes: 无

## 问题

需要已装 pack 的 company profile 做真挂载/真页面的 E2E 车道，此前直接使用 dev home
`runtime/harness-home` 作为 `DSH_HOME`，并把 session、storages、公司状态写进去。它们虽然默认 cwd
在测试 workspace，但会话库按 home 共享：dev home 里因此积累了大量 cwd 为
`runtime/rehearsal-workspace` 的测试会话。观察窗启动后读同一个 home，测试会话就会挤进会话列表。

只在成功时删除测试产物会丢掉失败现场（撞到 bug 时正是最需要它的时候）；只给测试会话加前缀或归档，
仍会把 workspace 文件、公司状态和 storages 留在运行盘，清理面仍散落多处，下一次车道回归也可能再写错 home。

## 决定

1. **一个专用盘**：新增 runtime 槽位 `runtime/e2e/`，下分 `home/`（E2E 专用 `DSH_HOME`）与
   `workspace/`（E2E 会话 cwd 与 `.dsh-company/` 测试状态）。持久 E2E 数据默认只落这里，
   并随目录写一份可读的 README 标记；它不与 `harness-home/` 或 `company-workspace/` 共享 sessions/storages。
2. **共享安装态、不复制密钥**：`e2e/home/profiles` 是指向 dev home 的符号链接，共享已安装的 company
   profile；凭据提供者由 E2E home 生成的 home patch 指向 dev home 的 `.credentials.yaml`。不复制凭据
   文件，也不把 key 写进 git 或测试夹具；凭据刷新仍只有 dev home 一份事实源。
3. **车道统一走入口**：会创建会话/启动真实页面的持久 E2E 车道（preset、probe、delegation、attention-e2e、
   human-loop-e2e、client-load、entry-probe、ui-scene 非隔离档）经
   [e2e-runtime.ts](../../../tools/lib/core/e2e-runtime.ts) 的 `activateE2eRuntime` 切换
   `DSH_HOME`/`DSH_COMPANY_HOME`，默认 workspace 为 E2E workspace。`Dev home` 的观察窗可以同时开着；
   E2E 车道只需自己的 E2E home 独占（`activateE2eRuntime` 集中检查 foreign writer）。
   `explore-evidence-probe --drive` 默认也走 E2E runtime，显式 `--home` 才在给定 home 上现场复现。
   自带一次性临时盘的 `release`/`behavior-eval` 与 `ui-scene --isolated` 保持原边界；E2E home 的 starter
   方法层由 pack 确定性播种，不从可写的 dev home 复制。
4. **不自动删失败现场**：测试结束不删 E2E 盘。清理是显式动作：`pnpm e2e:clean` 默认 dry-run，
   `--apply` 才清理 `runtime/e2e/` 顶层测试数据；自 BUG-758 起默认保留 `runtime/e2e/team-sim/`
   （dev:team 多节点运行态），其余顶层项仍删除；`--legacy` 只清 dev home 里 cwd 属于仓库 `runtime/`（除
   `harness-home/`）下旧测试 workspace 的会话及对应 `session_projcache`；`--all` 两者一起。
   目标 home 有活着的 dsh 时 `--apply` fail-closed。
5. **历史残留的回退边界**：`--legacy` 只删会话与派生投影缓存，不编辑 DSH 的 `workspace.json`、不删
   `company-workspace/` 的真实会话，也不删 rehearsal-workspace 参考盘；缺会话的 workspace 登记由 DSH 启动时
   自行过滤。

## 备选方案

- **成功即删、失败保留**：需要每轮隔离运行目录并判断成功/失败；一旦失败样本被后续跑动覆盖或误删，
  最需要的现场就没了。故选不自动删，改为显式清理。
- **只在会话标题加 E2E 前缀/归档**：会话能隐藏，但测试 workspace、公司状态、storages 与凭据
  仍留在运行盘；清理仍要理解多层数据，不能回答“测试产物在哪”。故不做。
- **每轮新建 home/workspace**：隔离最强，但每轮都要复制/安装 profile、准备凭据，成本高，还会把
  失败现场散成许多临时目录；共用 `runtime/e2e/` 的 home/workspace 已足够隔离运行盘。
- **把 dev home 的 `.credentials.yaml` 符号链接进 E2E home**：实测 DSH 凭据提供者启动时会原子重写文档，
  符号链接会被替换成真实副本，导致凭据分叉（以及 E2E home 里多出一份密钥）。改用 home patch 指向
  同一路径，故否决链接方案。

## 后果

- **买到**：dev home 与真实 `company-workspace/` 不再接收 E2E 会话/状态；观察窗可以与 E2E 车道并行，
  不需要为了跑 preset/probe 停窗；失败现场完整留在可枚举的 `runtime/e2e/`，显式清理会清掉其余顶层测试数据
  （`team-sim/` 默认保留，需先停其节点后单独处理）；凭据不复制，
  token 刷新不会出现两份互不一致的副本。
- **代价与边界**：E2E 盘会随运行增长，清理是手动步骤（不进 prune 自动 TTL）；`team-sim/` 默认保留，
  需先停其节点后单独处理；E2E home 依赖 dev home
  的 profile 与凭据，`DSH_HOME` 指向错误 dev home 时会缺 profile/凭据；历史 test workspace 的
  workspace 登记项与 rehearsal 参考盘不随 `--legacy` 删除；`diagnosis`/tracked `snapshots/probes`
  等证据落点仍按各自 owner 的现行路径，不在 E2E home 内。

## 验证

- E2E home/workspace 的隔离、链接刷新、凭据 home patch 与清理标记：`tests/tools/e2e-runtime.spec.ts`。
- 持久 E2E 车道不得直接使用 dev home、必须经 E2E runtime seam：`tests/repo/structure/runtime-layout.spec.ts`。
- runtime 槽位文档与 `pnpm e2e:clean` 命令表：`pnpm verify`（`runtime-layout`/`command-refs` 等门禁）。
- 真入口行为（不进 keyless）：`preset.entry.ts`、`probe.entry.ts`、`client-load.entry.ts` 实跑时
  dev home 会话数不变、E2E home 新增；`probe.entry.ts` 真模型 ping 验证共享凭据生效。
- 历史残留清理的安全边界：`pnpm e2e:clean --legacy` 只匹配 cwd 落在仓库 `runtime/` 测试 workspace 的
  会话；`--apply` 受活 writer 检查约束（合成 home 实跑验证只删测试会话、保留真实 cwd 会话）。
- `pnpm e2e:clean --apply` 默认保留 `runtime/e2e/team-sim/` 的规划与真删除断言：`tests/tools/e2e-runtime.spec.ts` + CLI 复核（BUG-758）。
