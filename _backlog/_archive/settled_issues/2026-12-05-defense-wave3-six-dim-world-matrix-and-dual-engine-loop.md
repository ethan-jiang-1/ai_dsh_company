---
status: 已结
opened: 2026-12-05
---

# 推敲：防线重构 Wave 3 — 六维正交世界矩阵、客户端单一作用域缝、双引擎探索纪律与诚实北极星度量

> 立卡：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（两轮 Policy §P5 独立只读盲审，首轮 4 Blocker 全清、二轮 APPROVE 0 Blocker）
>
> **结论/去向**：note — [Wave 3 实施 Note](../../../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md)

**问题与期望结果：** 实证研究 [post-ux-bug-leakage-anatomy](../research/post-ux-bug-leakage-anatomy/README.md) 显示，除了上游契约假替身（Wave 2）与真浏览器缺位（Wave 1），近半数泄漏缺陷源于**「单世界假设」与「缺少不可绕过的客户端单一架构缝」**：① 全仓存在 **11 条跨波次复发链**（路径/软链/`cd`/写闸 19 次、`companySessionPulse` 15 次、双语 14 次、子代理/`fork` 12 次、`HqCultivationWorkshop` 9–12 次、次工作区 8 次、非公司 `standard` 隔离 7 次、运行期热切 `preset`/`cwd` 6 次）——因为每个新功能都在单盘 × 主公司会话 × 静止状态下开发和测试；② 客户端 7 个自定义 `create*Store/Registry` 与众多 UI 槽位没有统一的「作用域主键工厂」和「公司槽位包装入口」，每次新增槽位或状态容器都靠开发者记忆手写 `isCompanySession` / 工作区隔离 / `keepMounted` 重置，一忘就漏；③ [escape-rate-audit.mjs](../../../checks/audit/escape-rate-audit.mjs) 目前只报宏观逃逸率，看不见「14 天跨波次复发链」与「测试类型逃逸存量」，且 [dev-loop.md](../../../docs/guides/dev-loop.md) 与 [close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md) 尚未把「UI/UX 垂直小切片 + 收口前 8 步结构化探索走查单 + 二次复发强制收敛架构缝 + 平台边界红黄绿三区」固化为常态工程纪律。期望通过 Wave 3 建成**长期自免疫的工程体系**：让未来任何新 Host 能力与新 Client 面板从出生起就受 6 维正交世界矩阵与单一架构缝护持，并把诚实北极星指标与双引擎探索飞轮固化到工具与开发环。
**当前情况：** 调研题 [post-ux-bug-leakage-anatomy](../research/post-ux-bug-leakage-anatomy/README.md) 已完成全部定量诊断与长期战略定调；12-05 已在 Host 侧先落成 `injectEachAgent` 监听 `'tools/change'`（[Note](../../../notes/implemented/architecture/2026-12-05-inject-each-agent-live-recompose.md)）与 `resolvePhysicalPath` + `anchorRoot`（[Note](../../../notes/implemented/architecture/2026-12-05-workspace-anchor-and-physical-path-guards.md)）两道示范架构缝。Wave 3 三切片已全部落地、全量验证通过并获两轮独立只读盲审 APPROVE 0 Blocker，连同调研题整目录归档。
**未决问题：** 无未决项（已明确边界与 `doc-budget` 预算红线）。
**下一步：** 由 `/goal` 按 Slice 3A → 3B → 3C 静默自主落地，每切片独立红→绿验证与小步提交，完成后经 Policy §P5 独立只读盲审 0 Blocker 并落 Note 归档；本卡作为调研题 `post-ux-bug-leakage-anatomy` 的末张活消费者，结项归档时按章程同步整目录归档调研题。

---

## 范围与排除项

### 在本卡范围内（三切片，按序实施）

1. **Slice 3A（Host + Client 六维正交世界矩阵生成器）**：
   - **Host 侧新增统一正交矩阵生成器**（放于 `tests/host/contract/`，命名合规且不碰禁词，`shape: generator`）：构建一套真实 Cordis + 真实临时双公司盘的六维测试世界，对全量 Host 核心防线与命令（`workspace-fence`、`compliance-guards`、`prd-gate`、`tool-diet`、`team-seat-guard`、`handbook`、`startup-prompt`、`cultivation`、斜杠命令）统一跑 6 维断言：
     - **D1 非公司 `standard` 会话**：零公司提示词注入、零公司工具泄露、零 `.dsh-company/` 静默建文件；
     - **D2 双工作区（`ws-boot` + `ws-secondary`）**：次盘会话的斜杠命令、`present` 账本/目录、培养与启动配置全部锚定次盘，零污染 `ws-boot`；
     - **D3 多拓扑（`root` + `subagent` + `fork(inheritedEventCount > 0)` + `archived`）**：待办/脉冲/委派统计不丢子代理、不重演 fork 继承前缀、不泄漏已归档会话；
     - **D4 运行期连续热切换**：同一会话内 `agentPresets.select(ceo → worker → vp-eng → standard)` + `working_directory(cd subdir / cd outside)`，验证守卫、工具面、提示词实时联动且 `cd` 越界被阻断；
     - **D5 物理文件系统对抗**：目录 symlink 穿出、文件 symlink 指向 `final.md`、APFS 大小写变体（`FINAL.md` / `Drafts/MRD.md`）、macOS `/tmp`↔`/private/tmp` 别名根、损坏 `bundle.json` + 掉 lease 后 `assertCompanyWritesAllowed()` 全拦；
     - **D6 异常边界输入**：`null`/非对象 JSON、`past cursor -1`、定时超时 `pending: true`、后台 `workflow` 跨 `turn/end`。
   - **Client 侧扩展 [tests/client/company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)**：把 Wave 1 已接通真实 `SlotRenderer` 的全量面板生成器升级为**多维世界种子**（含 `standard` 非公司会话 + 双工作区 `ws-a`/`ws-b` + 带 `parentId`/`cwd:undefined` 的子代理会话 + 已归档会话），自动断言全量已注册公司面板与槽位在 `standard` 下零公司内容泄漏、在切盘/切会话后零旧盘状态残留、在子代理上下文下不崩溃且待办不丢失。
2. **Slice 3B（客户端单一作用域缝与槽位包装收敛 + 平台红区外挂显性登记）**：
   - 审计 `packages/company-pack/src/client/` 下全部 7 个 `create*Store/Registry`，收敛出共用的作用域键抽象（或强制按 `(workspaceRoot, sessionId)` 分桶的辅助原语，防止未来新增 Store 再现 `BUG-451/452/454` 类全局串盘），并确保核心状态源全部走作用域隔离且有单元测试覆盖切盘重置；
   - 收敛客户端公司槽位注册公共包装（或在 [company-tab-registration.ts](../../../packages/company-pack/src/client/tabs/company-tab-registration.ts) / `src/client/ux/` 公共注册点固化）：让新注册的公司面板/chrome 槽位默认获得 `isCompanySession` 守卫、响应式 `kit.t` 透传保护与 HMR 清理；
   - 在 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) 显式登记当前存在的**平台红区外挂清单**（如 `workshop-sessions.ts` 的 `#wk-hidden-workshop-rows` CSS 藏行 + `localStorage` 会话缓存、`DreamTeamHeroMark` 兄弟节点隐藏规则）与上游 DSH 反哺/退役条件（严格守住 `doc-budget` 5% headroom！）。
3. **Slice 3C（诚实北极星度量升级 + 双引擎开发与收口纪律固化）**：
   - 升级 [tools/lib/repo/escape-ledger.mjs](../../../tools/lib/repo/escape-ledger.mjs) 与 [checks/audit/escape-rate-audit.mjs](../../../checks/audit/escape-rate-audit.mjs)（补齐对应 [tests/tools/](../../../tests/tools/) 单测与 `--self-test`）：
     - 在保持原有窗口逃逸率与 13 失败类报表兼容的前提下，新增输出：① **14 天高频复发热点/模块链（命中 `≥ 3` 张卡的文件或主题，目标 = 0）**；② **源码与测试类型逃逸存量快照**（`src/` 与 `tests/` 的 `as never` / `as unknown as` 计数，追踪只降不升）；
   - 在严守 `doc-budget` 5% headroom 的前提下（紧约束文件先压冗余文字再补精炼条款，绝不盲提上限），更新 [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)、[docs/testing.md](../../../docs/testing.md) 与 [.agents/skills/close-out-definition/SKILL.md](../../../.agents/skills/close-out-definition/SKILL.md) 固化四条长期工程纪律：
     1. **平台边界红黄绿三区审问**（新 UX 需动红区外挂时须先论证原生替代，并强制隔离+登记退役条件）；
     2. **UI/UX 垂直小切片纪律**（拒绝单提交跨四层堆数千行大爆炸交付）；
     3. **收口前 8 步结构化探索走查单**（Light+390px / 活体切语 / `standard` 隔离 / 次工作区 / 热切 `preset` / 问询消账 / 子代理跳转 / Doc-as-Test）；
     4. **二次复发强制架构缝收敛法则**（同一模块/不变量 14 天内第 2 次逃逸时，禁交第 3 个局部 `example` 补丁，必须收敛单一原语或升级生成器/适应度函数）。

### 排除项（本卡不做）

- 严禁修改 `vendor/dsh/` 任何字节（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不新增 `checks/gates/` 结构门禁文件或 `probes/` 探针文件（守住 `policy §P2` 封顶）；
- 本卡不对 `company-hq.tsx`（1,236 行）与 `styles.ts`（2,034 行）做纯为拆而拆的大规模无需求搬家（遵循 Boy Scout Rule：随下次业务改动触及时渐进拆分，避免纯重构引入回归）；
- 不批量删减现有历史 `BUG-nnn` 测试（保持 `bug-coverage` 只升不降；仅在被新生成器完全覆盖且不丢失 `BUG-nnn` 编号时才允许合并）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**（已查 `notes/rejected/` 目录树 + `docs/testing.md` + `docs/guides/dev-loop.md`）：
  - `notes/rejected/` 5 篇无冲突；
  - [docs/testing.md](../../../docs/testing.md) 当前 `10,511 / 11,136 B`（余 625 B）、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) 当前 `11,090 / 11,776 B`（余 686 B）、[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) 当前 `6,309 / 6,656 B`（余 347 B）——**三份文档均受 `doc-budget` 5% headroom 约束**，写入新规则前须精炼压缩既有重复散文，确保 `doc-budget` 全绿且不盲提预算！
  - [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) 与 `docs/testing.md` 均受 `doc-taxonomy` 约束：**严禁在 `docs/` 中链接到 `_backlog/`**（只链到已落地的 `notes/implemented/` 或 `checks/`/`tests/`）。

---

## 方案与取舍

1. **为什么把「平台红区外挂」先登记治理而不立刻重写 HQ 培养工坊？**
   - 立刻重写 HQ 培养工坊属于高风险产品交互变更（涉及 UX 形态取舍）；先在合同显式标记红区边界、配真契约与六维矩阵锁死不回归、并立下「新 UX 先审红区」的长期纪律，性价比最高且风险可控。
2. **为什么不顺手把 `company-hq.tsx` 和 `styles.ts` 全拆了？**
   - 无业务需求触发的大面积纯文件拆分容易在测试/导入/CSS 级联上引入意外回归；在 Wave 1–3 把真浏览器对比度车道、真契约和六维矩阵全部装好后，后续随业务改动按需拆分才真正安全。

---

## /goal 执行防踩坑手册（静默自主执行保障）

1. **开工必读 Skill**：`.agents/skills/test-asset-definition/SKILL.md`、`.agents/skills/agent-note-definition/SKILL.md` 与 `.agents/skills/close-out-definition/SKILL.md`。
2. **`doc-budget` + `doc-taxonomy` + `nav-count-claims` 三重文档雷区**：
   - 修改 `docs/guides/dev-loop.md`、`docs/testing.md`、`docs/contracts/client-ui.md` 后**第一时间跑 `pnpm verify`** 检查字节余量（5% headroom）与禁止计数词（`nav-count-claims` 禁写「N 篇」「N 个门禁」等静态计数）与禁止链向 `_backlog/`（`doc-taxonomy`）；
   - `close-out-definition/SKILL.md` 不受 `docs/` 预算限制，详细 8 步结构化探索走查单的正文主家可放在 `close-out-definition/SKILL.md`，`docs/guides/dev-loop.md` 与 `docs/testing.md` 只留精炼原则 + 链接，既遵循 One Home Per Fact 又零压力过 `doc-budget`！
3. **Host 六维矩阵的隔离与速度纪律**：
   - 使用 `mkdtempSync` 在临时目录创建 `ws-boot` 与 `ws-secondary`（并在 `afterEach`/`finally` 彻底清理），**严禁读写仓库根 `company-workspace/`**；
   - 测试 macOS symlink 别名与大小写变体时，用真实的 `symlinkSync` 创建目录/文件软链并在真实临时盘验证（跨 OS 兼容处理：在 Linux 区分大小写 FS 上同样要验证路径规范化与规则大小写无关判定，不依赖宿主 OS 恰好是 APFS）；
   - 保持整份 Host 六维矩阵 spec 在 `< 3s` 内跑完，不引入 `sleep` 或子进程（遵守 `layering.spec.ts`）。
4. **客户端作用域重构零破坏**：
   - 抽共用作用域抽象或槽位包装时，先检查所有现有消费者与 `tests/client/` 单测（特别是 `pack-exports.spec.ts` 与 `src-layering.mjs` 方向：`client → lib`，禁 `client → host`）；
   - 每改动一组源码文件立即跑 `pnpm typecheck && pnpm lint && pnpm vitest run tests/client/`。
5. **`escape-rate-audit.mjs` 兼容与自测**：
   - 保留原有 JSON/文本输出字段向后兼容，新增字段同步更新 `escape-rate-audit.mjs --self-test` 与对应 `tests/tools/` spec，并实跑 `node checks/audit/escape-rate-audit.mjs --window-days 14` 与 `--self-test` 确认绿灯。
6. **调研题随末张活卡整目录归档**：
   - 若本卡结项时 Wave 1 与 Wave 2 均已归档（本卡为 [post-ux-bug-leakage-anatomy](../research/post-ux-bug-leakage-anatomy/README.md) 最后一个活跃消费者），按 `_backlog/README.md` 与 `_backlog/_archive/research/README.md` 规程将 `post-ux-bug-leakage-anatomy/` 整目录 `git mv` 进 `_backlog/_archive/research/`，补 `> 归档：YYYY-MM-DD` 行并同步两张索引（`research/README.md` 与 `_archive/research/README.md`）！

---

## 事实与读者

- 事实（新增/修改）：`tests/host/contract/` Host 六维正交世界矩阵生成器、`tests/client/company-panel-contract-generator.spec.ts` 多维世界扩展、`packages/company-pack/src/client/` 作用域 Store 与公司槽位包装、`docs/contracts/client-ui.md` 平台红区外挂登记、`tools/lib/repo/escape-ledger.mjs` + `checks/audit/escape-rate-audit.mjs` 北极星指标、`docs/guides/dev-loop.md` + `docs/testing.md` + `.agents/skills/close-out-definition/SKILL.md` 双引擎工程纪律。
- 唯一入口：`tests/host/contract/`、`tests/client/company-panel-contract-generator.spec.ts`、`checks/audit/escape-rate-audit.mjs`、`.agents/skills/close-out-definition/SKILL.md`。
- 读载体 / 写载体：`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`node checks/audit/escape-rate-audit.mjs`。
- 环境坏法：修改 `docs/` 踩爆 `doc-budget` 5% headroom 或误链 `_backlog/`；Host 六维矩阵忘记清理临时目录或误用子进程触发 `layering.spec.ts`；调研题随末张卡归档时漏更新两张索引导致 `backlog-liveness` 红。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm vitest run tests/host/contract/ tests/client/company-panel-contract-generator.spec.ts` | Host 六维正交世界矩阵（D1–D6 全覆盖）与 Client 多维世界生成器全绿；临时破环任一维度（如放行 `standard` 注入或允许 `cd` 出盘或破坏次盘隔离）时对应矩阵用例即红 | 矩阵缺少 6 维任一维，或破坏对应不变量后用例仍绿 |
| `pnpm vitest run tests/client/ tests/repo/pack/pack-exports.spec.ts` | 客户端作用域 Store 与公司槽位公共包装生效，跨工作区/切会话零串台，导出形态与 `src-layering` 全绿 | 切盘残留旧态或破坏导出/分层 |
| `node checks/audit/escape-rate-audit.mjs --self-test && node checks/audit/escape-rate-audit.mjs --window-days 14` | exit 0，输出包含窗口逃逸率、13 失败类分布、**14 天跨波次复发热点链**与 **`src/`/`tests/` 类型逃逸存量**，且对应 `tests/tools/` 单测全绿 | `--self-test` 失败或缺失复发链/类型逃逸统计 |
| 核对 `docs/contracts/client-ui.md`、`docs/guides/dev-loop.md`、`docs/testing.md`、`.agents/skills/close-out-definition/SKILL.md` | 平台红区外挂已显式登记；垂直小切片、8 步结构化探索走查单、二次复发强制收敛架构缝已落位；`pnpm verify` 中 `doc-budget`/`doc-taxonomy`/`nav-count-claims`/`md-links` 全绿 | 任一文档超预算、违规链 `_backlog/`、写死计数或缺失四条纪律 |
| `set -o pipefail && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm coverage:ratchet` | 全链 exit 0，`checks/gates/` 与 `probes/` 零新增，`vendor/dsh/` 0 字节改动 | 任一检查/覆盖率棘轮失败 |
| Policy §P5 独立只读子代理盲审 | 0 Blocker（核验 6 维矩阵真红证、客户端作用域无旁路、文档预算与 Note 三边齐全） | 存在未清零 Blocker |

---

## 落地证据

- **改动系统面（提交 `fd3a74fb`、`1e99be60`、`fe2b9e8e` + 终态收口提交）**：
  - Slice 3A（六维正交世界矩阵）：新建 `tests/host/contract/host-world-matrix.spec.ts`（`shape: generator`，0 类型逃逸，接入 `tsconfig.test-vendor-bridge.json` 与 `checks/lanes/generative.e2e.mjs`），真实 Cordis + DSH 服务双盘实测 D1–D6 并现场抓修生产级 D1 `standard` 越界拦截缺陷（`packages/company-pack/src/host/delegation/compliance-guards.ts` `isCompanyScopedPreset`）；扩展 `tests/client/company-panel-contract-generator.spec.ts` 补齐 `standard` 隔离、HQ 活跃审批正例、`ws-alpha → ws-beta` 切换零串盘、subagent（`cwd: undefined` + `parentId`）+ 0 事件 `past cursor -1` 兄弟会话 + 归档过滤矩阵。
  - Slice 3B（客户端作用域缝与红区登记）：新建 `packages/company-pack/src/client/data/scoped-store.ts`（`createScopedStore` / `scopeKeyOf`，接入 `startup-store.ts` 与 `company-identity.ts`）与 `packages/company-pack/src/client/wiring/company-slot-register.ts`（`registerCompanySlot` / `withCompanySessionGuard` / `InjectWithoutStaticT`，接入 `company-tab-registration.ts` 与 `CommandScopeHint.tsx`），补齐 `tests/client/data/scoped-store.spec.ts` 与 `tests/client/wiring/company-slot-register.spec.ts`；在 `docs/contracts/client-ui.md` 显性登记平台红区外挂（`workshop-sessions.ts`、`DreamTeamHeroMark`）与退役条件。
  - Slice 3C（诚实北极星度量与双引擎纪律）：升级 `tools/lib/repo/escape-ledger.mjs` 与 `checks/audit/escape-rate-audit.mjs` 输出去重后的 `recurrenceHotspots`（≥ 3 缺陷/模块，目标 = 0）与 `typeEscapeInventory`（并更新 `tests/tools/escape-ledger.spec.ts`、`tests/checks/audit-scripts.test.mjs`）；在 `.agents/skills/close-out-definition/SKILL.md`、`docs/guides/dev-loop.md`、`docs/testing.md` 固化四条双引擎工程纪律（全部守住 `doc-budget` 5% headroom）；产出 `notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md` 并同步挂链。
- **实跑命令与结果**：
  - `node tools/dev/build-client.mjs && node tools/repo/bug-coverage.mjs --write && pnpm verify && pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm notes:audit --strict && pnpm test` → 全部 exit 0（`verify` 72/72、`typecheck` 5/5、`lint` 0/0/0、`dup` 0、`notes:audit --strict` 0 issues、`pnpm test` 312 files / 3243 tests PASS）；
  - `node checks/lanes/generative.e2e.mjs` 与 `node checks/audit/escape-rate-audit.mjs --self-test && node checks/audit/escape-rate-audit.mjs --window-days 14` → exit 0；
  - Policy §P0/§P2 核验：`git diff vendor/dsh` 空、`checks/gates/*.mjs` = 72、`probes/` = 6、基线零下调/零上调；
  - Policy §P5 独立只读盲审：R1 报 4 Blocker 全数修复并复验，R2 实跑验证并返回 `VERDICT: APPROVE (0 Blockers)`；随末张活卡整目录归档调研题 `post-ux-bug-leakage-anatomy/`。

---

## 关闭条件

- Slice 3A–3C 与 `## 验收标准` 全绿，独立只读盲审 0 Blocker；
- 在 `notes/implemented/architecture/` 产出 Wave 3 实施 Note（含 `Owns`/`Pin`、六维矩阵红→绿证、作用域缝收敛说明与盲审结论），并同步挂链所属活合同页；
- 回填本卡 `## 落地证据`、填实卡顶 `结论/去向` 链接、补 `审查：` 记录、翻 `status: 已结` 并 `git mv` 归档；若为调研题 `post-ux-bug-leakage-anatomy` 末张活消费者，同变更整目录归档该调研题并同步索引。
