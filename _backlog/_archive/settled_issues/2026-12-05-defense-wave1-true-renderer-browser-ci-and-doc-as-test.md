---
status: 已结
opened: 2026-12-05
---

# 推敲：防线重构 Wave 1 — 真 `SlotRenderer` 生成器、真浏览器视觉/斜杠热路径进 CI 与 Doc-as-Test

> 立卡：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（两轮 Policy §P5 独立只读盲审，首轮 4 Blocker 全清、二轮 APPROVE 0 Blocker）
>
> **结论/去向**：note — [Wave 1 实施 Note](../../../notes/implemented/testing/2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test.md)

**问题与期望结果：** 实证研究 [post-ux-bug-leakage-anatomy](../../research/post-ux-bug-leakage-anatomy/README.md) 对近期 `BUG-400`–`BUG-543`（144 张卡，近 14 天合并后逃逸率 `51.58 bugs/100 commits`，Client UI 占 `51.0%`）的穿透审计暴露了三处立即可止血的活跃漏口：① 12-03 刚落地的 [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts) 绕过了真实 DSH `SlotRenderer`，在 `buildPanelProps` 中手拼 `{ ...injected, ...hookProps, t: options.t }`（与真实 `vendor/dsh` `{ ...kit, ...injected }` 优先级相反），**亲手掩盖了 `BUG-483`（右栏热切语言失灵）**且漏检 `keepMounted` 切会话重置（`BUG-489/517`）；② 真浏览器视觉/几何/斜杠车道 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 在 `pre-push`、[ci.yml](../../../.github/workflows/ci.yml)（仅跑「无报错横幅」的 `client-load`）与 [fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)（`keyless-lane.mjs --ci` 漏 `--browser`）中**自动运行次数 = 0**，直接导致 12 个 Light 对比度/390px 溢出/Modal 缺陷直入主干与 4 条车道静默腐烂（`BUG-531/537/538/539`）；③ `content/` 手册示例与真实解析器脱节（`BUG-519`：`AGENTS.md` 教写 `type:` 而非 `productType:`）且 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 仅做反引号词法扫描，漏掉自然语言承诺已摘除能力（`BUG-496/520`）。期望不增结构门禁总数、零改动 `vendor/dsh/`，一次堵死上述三处高频漏口，为后续 Wave 2（真契约工厂 + 静态适应度函数）与 Wave 3（六维正交世界矩阵 + 双引擎纪律）打下热路径真渲染与真浏览器基础。
**当前情况：** 调研题 [post-ux-bug-leakage-anatomy](../../research/post-ux-bug-leakage-anatomy/README.md) 已定性（含实证解剖、防线穿透审计、战术路线与 Owner 长期战略反思四份材料）；`SlotTestRuntime`、`createClientTest`、`ui-scene.entry.mjs --isolated --audit-layout --slash-check` 均已存在于仓内并可本地实跑。
**未决问题：** 无未决项（已具备可执行实施方案与明确红→绿判据）。
**下一步：** 由 `/goal` 按 Slice 1A → 1B → 1C 静默自主落地，每切片独立红→绿验证与小步提交，完成后经 Policy §P5 无历史上下文独立只读盲审 0 Blocker 并落 Note 归档。

---

## 范围与排除项

### 在本卡范围内（三切片，按序实施）

1. **Slice 1A（修补 `company-panel-contract-generator` 绕壳，接通真 `SlotRenderer` + `keepMounted` 状态重置）**：
   - 重构 [tests/client/company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)：停止手拼 `buildPanelProps` 覆盖 `t: options.t`，改用 `vendor/dsh` 真实 `SlotRenderer` / `ScopedSlot`（或 `SlotTestRuntime` + `installLocale(locale)` 的真实渲染链路）挂载动态发现的全部 `dsh-company-pack/*` 右栏与主区面板，确保真实 `{ ...kit, ...injected }` 优先级生效；
   - **必须先证真红**：临时向 `baseHubInject` 注入静态 `t: data.t`（复现 `BUG-483`），证明新 generator 在 `zh → en` 热切语言时当场变红，还原后变绿；
   - 在同一 generator 中增加 **`keepMounted` 往返切会话/切动议状态重置契约**：在面板处于带筛选/检查态（如输入筛选词、打开子 tab）时切换 `sessionId` / `address` 再切回，断言旧会话筛选词/检查态/报错态零残留（覆盖 `BUG-489/517` 整类问题）。
2. **Slice 1B（激活真浏览器视觉/对比度/斜杠 CI 热路径 + 看门人心跳）**：
   - 升级 [.github/workflows/ci.yml](../../../.github/workflows/ci.yml) 的 `macos-test-and-mount`（仅 `run_mount == 'true'` 时触发）：在已装好 Chromium 的同一 job 中，保留 `preset.entry.mjs` 与 `client-load.entry.mjs` 或将真页面检查升级为实跑 `node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check`（同时在隔离态跑 `--lang en` 零中文残留检查或验证合并参数可行性）；
   - 核查并增强 [checks/lanes/ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 与 [probes/browser-visual/cdp-probe.mjs](../../../probes/browser-visual/cdp-probe.mjs) 的 `--audit-layout`：确认覆盖 **Light + Dark 双主题**下的计算色对比度（`getComputedStyle` WCAG AA `>= 4.5:1`，含侧栏脉冲悬停卡、Tag、Modal）、**`390px` 窄屏 + 桌面宽屏**水平溢出与输入框吸底/品牌省略，并在失败时输出结构化诊断（出错元素选择器、实测对比度/溢出像素）；
   - 修复 [.github/workflows/fresh-clone.yml](../../../.github/workflows/fresh-clone.yml) 第 84 行，使每周巡检真实执行真浏览器隔离车道（`--browser` 或显式 `ui-scene.entry.mjs --isolated --audit-layout --slash-check`），彻底清零「真浏览器 0 自动运行」盲区；
   - 为 `attention-e2e.entry.mjs` / `human-loop-e2e.entry.mjs` 依赖的关键 UI 导航选择器（如 `OpsHubTab`「作战室」→ `role="tab"`「待办」）建立无模型快速选择器心跳（并入 `ui-scene` 或 `tests/client/` 真实渲染断言），杜绝右栏改版后 E2E 选择器静默失效一周（`BUG-538`）。
3. **Slice 1C（Doc-as-Test 可执行文档契约 + 自然语言已摘工具守卫）**：
   - 在 `tests/content/` 下新增可执行文档契约 spec（遵守镜像/命名约定，不碰禁词），自动扫描 `packages/company-pack/content/AGENTS.md` 与 `packages/company-pack/content/` 模板中的 `meta.md` / `prd.md` / `req.md` 围栏示例块，**直接喂给真实的 `parseMeta` / `checkReq` / `checkPrd` 校验**（fail-closed：前置断言抽取到的有效示例块数量 `> 0`，杜绝空扫假绿）；
   - **必须先证真红**：临时把 `content/AGENTS.md` 中 `productType:` 改为 `type:`（复现 `BUG-519`），证明该 spec 毫秒级变红，还原后绿；
   - 扩展 [tests/presets/tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts)：在精确反引号工具扫描之外，增加面向**全局已摘除能力**的自然语言/命令模式守卫（在未挂 `tool-bash` 的 preset 与技能中拦截可执行 `node ... .mjs` / `sh` / `curl` 命令指导；在未挂 `session_search` 的 preset 中拦截 `search past sessions` 类承诺），并带局部否定窗口防误报与负例留证（覆盖 `BUG-496/520` 整类问题）。

### 排除项（本卡不做）

- 严禁修改 `vendor/dsh/` 任何字节（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不新增 `checks/gates/` 结构门禁文件（守住 `policy §P2` 封顶），不把真浏览器车道塞回 `.githooks/pre-push` 热路径（遵守 `notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md`）；
- 本卡不改造 R3/R4/R5 静态审计规则、不迁移 Top 6 热点测试文件去除 `as never`（归 Wave 2）；
- 本卡不新建 Host 六维正交世界矩阵、不改 `dev-loop.md` 流程文档与 `escape-rate-audit.mjs`（归 Wave 3）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**（已查 `notes/rejected/` 目录树 + `pnpm notes:for`）：
  - `notes/rejected/` 现存 5 篇（Redis 锁 / 运行时自改技能 / DSH 账号权限层 / worker workflow profile / 平行 ADR 目录），均与本卡无冲突；
  - `pnpm notes:for tests/client/company-panel-contract-generator.spec.ts` 命中主 owner [2026-12-03-front-loaded-escape-prevention.md](../../../notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md)——本卡直接升级其 `Owns` 资产，结项 Note 须声明 `Supersedes: 部分 notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md` 并同步更新回链；
  - 严守 [2026-11-27-prepush-fast-path-and-test-budget.md](../../../notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md)：真浏览器只进 `ci.yml` / `fresh-clone.yml` / `smoke:surface`，绝不放回 `pre-push`。
- **关键实测事实**：
  - `tests/client/company-panel-contract-generator.spec.ts:284` 将 `t: options.t` 置于 `...injected` 之后，反转了 `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx:639` 的 `{ ...kit, ...injected }` 展开顺序；
  - `fresh-clone.yml:84` 运行 `node checks/lanes/keyless-lane.mjs --ci`，而 `checks/lanes/keyless-lane.mjs:44` 在无 `--browser` 时跳过全部 `kind === 'browser'` 资产。

---

## 方案与取舍

1. **为什么把 `ui-scene --isolated --audit-layout --slash-check` 放进 `ci.yml` 的 `run_mount == 'true'` 分支而不是 `pre-push`？**
   - `pre-push` 必须保持秒级确定性，否则会重演 `BUG-406/407` 诱发 `--no-verify`；而 `ci.yml` 的 `macos-test-and-mount` 已经在改动 `packages/company-pack/**` 或 `checks/lanes/**` 时安装了 Chromium，在同一 job 内顺手跑隔离态 `ui-scene` 只增加 ~35–45 秒，零环境脏态，即可把真浏览器从「0 自动运行」变成每次 UI/车道改动的强护栏。
2. **为什么 Doc-as-Test 放 `tests/content/` 而不是 `checks/gates/`？**
   - 直接导入 `packages/company-pack/src/lib/` 的真实 TS 解析器（`parseMeta` / `checkReq` / `checkPrd`），零影子契约且不消耗 `MAX_GATES` 配额。

---

## /goal 执行防踩坑手册（静默自主执行保障）

1. **开工必读 Skill**：`.agents/skills/test-asset-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **Slice 1A 真 `SlotRenderer` 避坑**：
   - 先读 `tests/support/company-slot-runtime.ts` 与 `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx:303-317, 635-660`，确认 `SlotRenderer` 如何在 `LocaleRuntime` `setLocale()` 时触发重渲染并按 `{ ...kit, ...injected }` 合并 props；
   - 切勿在测试里用 `t: options.t` 或手写 `...injected` 兜底覆盖 `kit.t`；确认真实 `SlotTestRuntime` 挂载每个发现的槽位后，手动往 `company-tab-registration.ts` 临时注入 `t: data.t` 验证**真红**，再撤回验证**真绿**！
   - 保留原 `company-panel-contract-generator.spec.ts` 覆盖的全部 4 项既定契约（切语、异步 RPC 竞态、空态/只读/归档态、HMR 两半 `dispose()`），严禁缩水任何既有断言。
3. **Slice 1B `ui-scene` 避坑**：
   - 在本机修改完 `ui-scene.entry.mjs` / `cdp-probe.mjs` / `ci.yml` / `fresh-clone.yml` 后，**必须先重建 client bundle**（`node tools/dev/build-client.mjs`），再本机实跑 `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check` 与 `--isolated --lang en` 确认双绿！
   - 检查 `ui-scene.entry.mjs` 标志位互斥约束（例如 `--slash-check` 与 `--steps` 互斥、`--lang en` 与 `--expected` 互斥），确保 `ci.yml` 中的命令参数组合合法且每步带 `set -o pipefail`。
   - 改动 `checks/lanes/**` 或 `probes/**` 时，确保不破坏 `script-triggers` / `script-status` / `cli-entry-smoke.test.mjs` / `asset-lanes.spec.ts`（`--help` 无副作用退出 0）。
4. **Slice 1C Doc-as-Test 避坑**：
   - 新建 spec 文件名严禁包含 `naming-contract` 禁词（`golden`/`util`/`misc`/`helper`/`common`/`tmp`/`temp`/`new`/`old`/`copy`/`backup`），用例名用现在时行为命题（不写 `"should"`），并确保被 `tsconfig.test-company.json`（`tests/content/**`）覆盖；
   - 若实跑 Doc-as-Test 时发现 `content/` 下还有其他隐藏的过期示例（如类似 `BUG-519` 的漂移），按事实同步修复 `content/` 示例并记入 `## 落地证据`（同时确认 `replay-fixture-freshness` 若受影响需同 diff 刷新）；
   - 严守 `tests-literals` 门禁与 `guard-red-record` 门禁（凡标题含 `BUG-nnn` 必须配同文件 `// 负例留证 日期：...`）。
5. **收口纪律**：
   - 若新增或调整测试资产登记，同步跑 `node tools/repo/test-census.mjs --write` 与 `node tools/repo/bug-coverage.mjs --write`；
   - 收口前必须经**无历史上下文只读独立子代理盲审（Policy §P5）**，0 Blocker 后再落 Note（含 `Owns`/`Pin`/`Supersedes`）并同 diff 归档本卡。

---

## 事实与读者

- 事实（新增/修改）：`tests/client/company-panel-contract-generator.spec.ts` 真 `SlotRenderer` 与 `keepMounted` 重置契约、`ci.yml`/`fresh-clone.yml` 真浏览器热路径接线、`ui-scene.entry.mjs`/`cdp-probe.mjs` 双主题对比度与选择器心跳、`tests/content/` Doc-as-Test 可执行文档契约、`tests/presets/tool-surface-consistency.spec.ts` 自然语言已摘能力守卫。
- 唯一入口：`tests/client/company-panel-contract-generator.spec.ts`、`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、`checks/lanes/ui-scene.entry.mjs`、`tests/presets/tool-surface-consistency.spec.ts`。
- 读载体 / 写载体：`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm test:checks`、`node checks/lanes/ui-scene.entry.mjs`。
- 环境坏法：未先执行 `node tools/dev/build-client.mjs` 导致 `ui-scene` 报 client bundle 过期（exit 2）；`ui-scene` 隔离盘未在退出前清理导致残留污染 `runtime/tmp/`；`Doc-as-Test` 抽取到 0 个示例块产生真空假绿（必须前置断言 `> 0`）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm vitest run tests/client/company-panel-contract-generator.spec.ts` | 全量公司面板经真实 `SlotRenderer` 挂载，通过活体 `zh↔en` 切换、`keepMounted` 切会话重置、异步 RPC 竞态、空/只读/归档态与 HMR 两半 `dispose()`；且有实跑红证（向 `baseHubInject` 注入静态 `t` 时必红） | 临时注入静态 `t` 仍绿（绕壳），或任一面板切语/切会话残留/HMR 失败 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 隔离态 exit 0：Light + Dark 对比度、390px + 桌面几何零溢出、5 命令斜杠走查全过、`OpsHub`→`Attention` 选择器可达、`en` 零中文残留、`pageerror=0` | 任一对比度/溢出/斜杠步骤/选择器/中文残留或 `pageerror` 失败 |
| 核对 `.github/workflows/ci.yml` 与 `.github/workflows/fresh-clone.yml` | `ci.yml`（`run_mount == 'true'`）与 `fresh-clone.yml` 均显式运行 `ui-scene.entry.mjs --isolated --audit-layout --slash-check`（无 `--browser` 静默跳过） | `ui-scene` 仍未被自动 CI 调用或被 `keyless-lane` 无 `--browser` 跳过 |
| `pnpm vitest run tests/content/ tests/presets/tool-surface-consistency.spec.ts` | `Doc-as-Test` 抽取示例块数 `> 0` 并直通真实 `parseMeta`/`checkReq`/`checkPrd`；自然语言已摘能力守卫拦截未挂 bash 的 shell/node 命令与 `search past sessions`（带真实红→绿留证） | 将 `AGENTS.md` `productType:` 改为 `type:` 或向 bashless skill 塞入 `node foo.mjs` 时不红 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet` | 全链 exit 0，`checks/gates/` 总数保持 `≤ 72`（零新增门禁），`vendor/dsh/` 0 字节改动 | 任一门禁、类型、静态审计、测试或覆盖率棘轮红 |
| Policy §P5 独立只读子代理盲审 | 0 Blocker（核验真 `SlotRenderer` 无绕壳、CI 命令合法、Doc-as-Test 无真空假绿、Note 完整） | 存在未清零 Blocker |

---

## 落地证据

- **改了哪些系统面（路径）**：
  - Slice 1A：`tests/client/company-panel-contract-generator.spec.ts`（迁入生产 `SlotTestRuntime` + 真 `SlotRenderer` 共享真实 `LocaleRuntime`，零 `t` 覆写、零手工重渲染，`observedT` 验 `enT !== zhT`，`mountCounts === 1` 真 `keepMounted` 往返切会话/切动议重置）；
  - Slice 1B：`.github/workflows/ci.yml`（`run_mount` 含 `probes/browser-visual/` 并实跑 `ui-scene --isolated --audit-layout --slash-check` 与 `--isolated --lang en`）、`.github/workflows/fresh-clone.yml`（实跑双隔离 `ui-scene` 并撤空转 `--browser`）、`probes/browser-visual/cdp-probe.mjs`（`OpsHub → Attention/Inbox` `role="tab"` 选择器心跳 + 双主题全解色 WCAG AA 对比度 `>= 4.5:1` 且 `checkedCount >= 8`）、`packages/company-pack/src/client/ui/styles.ts`（新对比度审计现场抓出并根治 `.wk-meta` `3.71:1` 与 `.wk-turn-tail-meta [data-tone='info']` `3.75:1` 两处浅色模式真实对比度违规）；
  - Slice 1C：`tests/content/doc-examples-contract.spec.ts`（`AGENTS.md` / `templates/{meta,mrd,strs,prd}.md` / 全量 `content/**/*.md` 围栏示例直通真解析器，动态枚举 `content/product-types/`）、`tests/presets/tool-surface-consistency.spec.ts`（`findRemovedCapabilityPromises` 扫描正文及 shell/无标签围栏并带局部否定窗口与负控自测）；
  - 指针/生成物/Note：`notes/implemented/testing/2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test.md`、`notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md`（回链）、`docs/testing.md`、`tests/failure-classes.md`、`tests/BUG-COVERAGE.generated.md`、`tests/CENSUS.generated.md`。
- **实跑命令与结果**：
  - Slice 1A 红→绿：`pnpm vitest run tests/client/company-panel-contract-generator.spec.ts`（临时注入 `t: data.t` 报 `received stale constant t reference` 红；注释 `company-resources.tsx` `setCheckState(null)` 报 `CONFIRMED_RED_BUG_489`；注释 `workspace-text.ts` + `DeliverablesTab.tsx` 重置报 `CONFIRMED_RED_BUG_517`；还原后 `6/6 PASS`）；
  - Slice 1B 真浏览器实跑：`node tools/dev/build-client.mjs && source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en`（39s 双全绿：21/21 斜杠步、Light/Dark WCAG AA 对比度 10/10 零违规零未解色、`e2e-selector-heartbeat` `attentionPanelReady=true`、`client-error-chain` 与 `en` 零中文全绿）；
  - Slice 1C 红→绿：`pnpm vitest run tests/content/doc-examples-contract.spec.ts tests/presets/tool-surface-consistency.spec.ts`（临时将 `AGENTS.md` `productType` 改回 `type` 在 29ms 红；还原后 `10/10 PASS`）；
  - 全量门禁：`set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit --strict && pnpm test` 全绿（`verify 72/72`、`typecheck 0 error`、`lint 0/0/0`、`dup 0`、`test:checks 18/18`、`test 308 files / 3224 tests PASS`；`vendor/dsh/` 0 字节改动；`checks/gates/` 维持 72；另记全量 `coverage:ratchet` 存在 60 项 `0bfc0c90..f38009fb` 历史跨 65 提交存量基线债，Wave 1 改动面增量覆盖退化为 0）；
  - Policy §P5 盲审：首轮独立只读盲审指出 4 项 Blocker（`keepMounted` 假证、shell 围栏跳过、对比度仅 3 节点且漏 `color(srgb)`、`fresh-clone` 空转 `--browser` 与 `failure-classes.md` 未同步）全部清零；二轮独立只读盲审结论 = `APPROVE (0 Blockers)`。

---

## 关闭条件

- Slice 1A–1C 与 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/testing/` 产出 Wave 1 实施 Note（含 `Owns`/`Pin`/`Supersedes: 部分 notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md`、实跑红→绿记录与盲审结论），并同步更新 `docs/testing.md` 与 `tests/failure-classes.md` 对应指针；
- 回填本卡 `## 落地证据`、填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档。
