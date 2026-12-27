# Agent Note: 升至 dsh-v0.3.0-rc.4 并显式关闭 Computer Use 新默认

Status: implemented

> Owns: `packages/company-pack/cordis.patch.yml#ui-cua`
> Pin: tests/repo/pack/cua-default-off.spec.ts
> Supersedes: 无

> 2026-12-27：`engines.dsh` 下界已抬到 rc.4；本 Note 的“保留 rc.2 下界”决定部分被
> [DSH 兼容窗口下界对齐](./2026-12-27-dsh-compat-floor-and-peer-parity.md) 取代。

## 问题

`vendor/dsh` 从历史 `dsh-v0.3.0-rc.2` 到 `dsh-v0.3.0-rc.4` 是同一 0.3.0 系列的 102 个上游提交：Computer Use 从
rc.3 起默认开启（`ui-cua.enabled` 与 `offerSkill` 默认 true）、user-questions 增加阻塞超时 API、
Chat preset 收窄为 Web 搜索/抓取工具、app-cast/CUA 预览与输入修复、vendor 18 个包仅 patch 版本提升
（含 cordis 4.2.0→4.2.1）。这些变化中，Computer Use 的默认翻转会绕过公司 preset 的自声明工具面，
让未声明 CUA 的六位高管与 support 会话静默获得 `cua_run_code` 与 `computer-use` skill；cordis
patch 版本和 `expectedTag` 又分别被 `pack-engines` 与 `fresh-clone.yml` 的同源断言钉住，使旧 pin
预检与候选适配互斥。升级必须保住既有无 CUA 工具面，并按 policy §P0 走唯一官方同步路径。

## 决定

1. **基线**：用户于 2026-12-18 本会话明确指示将 `vendor/dsh` 升至 `0.3.0-rc.4`；目标为
   `dsh-v0.3.0-rc.4`（`22a53e17f6b4c38096bfa655da76c46f2f9887b3`），由 `tools/repo/sync-dsh.ts`
   以 `--pin ... --process-review ... --staged` 同步。`--staged` 仅因旧 pin 上 `pnpm verify`
   会因 `dist-manual`/`pin-currency` 读取候选目标字面量而红（普通模式还会在写簿记前跑
   `pnpm test`，其中 `tests/repo/pack/pack-engines.spec.ts` 的 expectedTag/cordis peer 断言同样
   必红），因此跳过旧 pin verify；候选 checkout、vendor
   lockfile 安装/构建、`pnpm test`、built `release-smoke`、写入簿记后的最终 `verify` 全部保留。
   `vendor/dsh` 受控内容零字节改动；兼容台账加列目标 tag；`engines.dsh` 保持
   `>=0.3.0-rc.2 <0.4.0`；全部 DSH peers 对齐 `^0.3.0-rc.4`（cordis 为 `^4.2.1`）；
   包版本升 patch 至 `0.14.2` 并按发布环重导手册。0.3.0-rc.4 的 profile preflight 会按 peer
   范围解析可选 browser-use 包；保留 `^0.3.0-rc.2` 会让根锁把可选 peer 解析到 rc.2 并在启动时
   打印 incompatible/禁用警告，故全量对齐 rc.4（`engines.dsh` 窗口不变）。
2. **Computer Use 显式回退**：在 `packages/company-pack/cordis.patch.yml` 用顶层替换行
   `- id: ui-cua` / `config.enabled: false` 保持 rc.2 的无 CUA 默认；`cua-runtime` 组内所有行
   `inject: [cuaEnabled]` 因此不 apply。用户仍可在常规设置中手动打开；`cua-default-off.spec.ts`
   钉住 web-app 确有该 insert 行且本包显式关闭。
3. **其余上游变化的处置**：user-questions 阻塞超时保留上游默认，本包 timed `ask_user_question`
   与 `PendingQuestion` 读取面兼容，不改协议；Chat preset 收窄不适用于公司自声明 preset；
   app-cast/cua-animations 随 `ui-cua` 关闭不进入公司组合；browser-use 两包仅 package.json
  版本号变化、源码零 diff，保留原可选 peer 与四角色预设行；`ctx.appCastOverlays` 为新 seam，
   本包不消费；vendor 18 包 patch 版本提升采纳。货架判收 = 采纳 cordis 4.2.1 / 禁用 ui-cua 新默认 /
   保留 user-questions 上游默认 / 不采纳 CUA 预览与 Chat 收窄；无新增或退役公司包能力。
   `tests/host/index/host-loader-and-testkit.spec.ts` 的 patch 代数同步纳入 web-app 的
   `cua.patch.yml`（先 cua 后 company），否则 `ui-cua` 替换行在单测中会成为无主 patch。
4. **证据**：人审过程声明与四项复核住
   [2026-12-18-pin-review-dsh-v0.3.0-rc.4.json](../../archived/process/2026-12-18-pin-review-dsh-v0.3.0-rc.4.json)，
   已由 `notes:seal --write` 封存。上一轮 0.3.0-rc.2 毕业决定见
   [2026-12-15-dsh-030-pin-graduation-and-release](2026-12-15-dsh-030-pin-graduation-and-release.md)；
   本轮不改其历史事实，只在本篇续接现行 pin。
5. **本机构建工作环**：沿用既有 Swift animator 跳过环（`DEVELOPER_DIR=/nonexistent` +
   `runtime/toolchain-bin` 的 cc/clang wrapper），让 vendor build 的上游 `--check-toolchain` 走
   "toolchain not installed" 可选跳过路径；公司 pack 已关闭 `ui-cua`，不消费该 animator。

## 备选方案

- **留在 rc.2 不升**：用户已明确要求 rc.4，且 Computer Use 默认、user-questions 与 CUA 输入等
  上游修复不落地；否决。
- **跟随 rc.4 的 Computer Use 默认开启**：公司 preset 没有声明 CUA，却会继承 `cua_run_code` 与
  `computer-use` skill，工具面静默扩容并破坏 V6.5 极简工作台；否决。
- **只升 cordis peer、其余 DSH peers 留在 `^0.3.0-rc.2`**：rc.4 的 preflight 会按 peer 范围解析
  可选 browser-use 包，根锁把 peer 解析到 rc.2 并触发 incompatible/禁用警告；故全量对齐 rc.4。
- **把 `engines.dsh` 下界也抬到 rc.4**：会无必要地丢弃仍被验证过的 rc.2 兼容窗口；保留窗口、
  仅同步 peers，否决。
- **绕过 `sync-dsh` 手工改 `pin.ts`/AGENTS/子模块**：违反 policy §P0 的唯一官方同步手段；否决。
- **普通模式同步（不传 `--staged`）**：旧 pin 上 `pack-engines` 的 cordis 同源断言与
  `fresh-clone.yml` 的 expectedTag 断言会在候选适配提交后必红，与候选验证互斥；改用显式
  `--staged` 并保留候选侧全部检查，否决普通模式。

## 后果

- **买到**：`vendor/dsh` 追平 0.3.0-rc.4，兼容台账与包版本 0.14.2 同步；全部 DSH peers 对齐
  rc.4，0.3.0-rc.4 的 profile 启动不再因可选 browser-use peer 解析到 rc.2 而报 incompatible
  警告；Computer Use 保持关闭默认，用户可自行开启；`--staged` 事务的候选验证与最终 verify
  仍提供回滚边界；上游变化逐面有判收，过程证据已封存。
- **代价与边界**：rc.4 仍是 RC，真模型行为与全局 CLI `channel-matrix` 未在本轮重新认证；
  窗口内其他 0.3.x 未逐一执行，不能把 keyless 绿灯当行为承诺；CUA 的 rc.4 新默认被本包有意
  偏离，若未来公司角色需要 CUA 需另立决定。本机 vendor build 沿用 Swift animator 跳过环，
  不构建 CUA animator（本包已关闭 `ui-cua`，不消费它）。`engines.dsh` 窗口保留
  `>=0.3.0-rc.2 <0.4.0` 下界，但 peers 已对齐 `^0.3.0-rc.4`（`engines.dsh` 是唯一硬门，peer
  范围只是安装锚）；0.14.2 仅本地发布候选，`npm publish` 仍是人工交接。

## 验证

- 升 pin 事务：`tools/repo/sync-dsh.ts --staged` 的候选 checkout → vendor lockfile 安装/构建 →
  `pnpm test` → built `release-smoke` → 最终 `verify`；`vendor-pin`/`vendor-clean` 与
  `pin-currency` 守零字节与四处簿记。
- 组合面：`tests/repo/pack/cua-default-off.spec.ts`（删 `ui-cua` 行即红）、
  `tests/repo/pack/pack-engines.spec.ts`（cordis peer 与 fresh-clone expectedTag 同源）、
  `checks/lanes/preset.entry.ts` 真挂载。
- 语义/行为：`checks/lanes/replay.e2e.ts` 五组 runnable 场景、`checks/lanes/behavior-eval.entry.ts --mock`、
  `checks/lanes/release.entry.ts` 与 `pnpm release --verify`。
- 收口门禁：`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、
  `pnpm notes:audit --strict` 与 `pnpm release --check`（发布候选点）。

## 发布就绪

- 0.14.2 发布候选点：`release: READY 0.14.2 @ 37ee4813（tgz 136 条目；8 项检查 pass）`。
  `pnpm release --verify --allow-stale-manifest` 8/8 通过（verify / coverage / release-smoke /
  preset / company-entry / client-load / replay / present-catalog）；`market-index.staged.json`
  仍在场 = 未发布哨兵，`npm publish` 归维护者人工。

## 补记（2026-12-19）

- 封存的过程证据 JSON 写于 peer 对齐前，其中「仅更新 cordis peer」与 `--staged` 归因的初稿
  表述以本补记/现行 Note 为准：全部 DSH peers 已对齐 `^0.3.0-rc.4`；旧 pin verify 的实际红点
  是 `dist-manual`/`pin-currency`，`BUG-577/578` 属于 `pnpm test` 阶段，普通模式同样会因
  expectedTag/cordis peer 断言必红。
- 授权原话：用户 2026-12-18 明确要求把 `vendor/dsh` 升级到 0.3.0-rc.4、按本仓流程推动落地，
  最后 git tag / commit / push；`--staged` 是执行该授权时能通过旧 pin 预检的唯一官方入口选择，
  未单独索取旗标名。过程证据 JSON 的封存声明保持不变。
