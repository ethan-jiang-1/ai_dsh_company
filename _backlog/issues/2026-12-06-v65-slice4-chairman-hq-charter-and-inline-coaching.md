---
status: 待落地
opened: 2026-12-06
---

# 推敲：V6.5 Slice 4 — 董事长早报总部 HQ、Day 0 底牌与真实红线口径、一句话立规矩（`/cultivation enact`）

> 立卡：2026-12-06 ｜ 状态：待落地 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — `notes/implemented/feature/<日期>-v65-slice4-chairman-hq-charter-and-inline-coaching.md`（待实施落地后填实链接）

**问题与期望结果：** 现行总部 HQ（[`company-hq.tsx`](../../packages/company-pack/src/client/ux/company-hq.tsx)）与培养/策略面仍有四处明显断层：① 首次安装后 `.dsh-company/kb/company.md` 带 `sample: true` 出厂示例标记、`.dsh-company/kb/policy-lines.md` 存着毛利/折扣/支出/并行硬红线，但界面从未给董事长展示或引导更新「公司底牌与红线」；② HQ `StrategyPanel` 直接裸露 `business-software`、`project-services`、`content/wiki-template` 等英文 slug 与内部路径，且 HQ 总览视觉仍偏数据库列表；③ 多工作区隔离（`BUG-563`）防住了串账，但未给「另一工作区有未决红线」留低调防漏提醒；④ 老板想顺口教高管一条规矩时，点击 [`AssistantCultivateAction`](../../packages/company-pack/src/client/ux/contextual-actions.tsx) 必须跳去重型多栏培养工坊且在 CEO 会话下因 `adopt` 角色闸无法直立给 CFO。期望在**零改 `vendor/dsh/`** 与**保持完整可审计/可撤回闭环**的前提下，重塑 HQ 四正交经营空间并落地单人董事长极速「一句话立规矩」（`/cultivation enact`）。

**当前情况：** 前置研究 [chairman-native-company-ux](../research/chairman-native-company-ux/README.md) 已完成三轮实码核验并定性（见 [V6.5 架构研究](../research/chairman-native-company-ux/2026-12-06-v65-chairman-native-company-ux-architecture.md) 与 [7 场景交互原型](../research/chairman-native-company-ux/prototype-chairman-ui.html) Scene 5/6）；用户已于 2026-12-06 拍板确认 **Q4 路径 A（新增人侧 `/cultivation enact <role>` 直立并可撤销）**、**Q5（Day 0 `sample: true` 非阻塞软引导）** 与 **Q6（HQ「公司底牌与规矩」纳入真实红线总览与 `startup.json` 中文映射）**。

**未决问题：** 无方案层未决项；作为 V6.5 收官切片，建议在 Slice 1–3 完成后落地并连同研究题 [chairman-native-company-ux](../research/chairman-native-company-ux/README.md) 整目录归档。

**下一步：** 获得实施授权后，按本卡范围落地 Host `/cultivation enact`、客户端原位 `shell.overlay` 一句话立规矩与 HQ 四正交经营空间重构，补齐双语/多盘隔离/角色闸/撤销回滚单测与真浏览器验收，经 Policy §P5 独立只读盲审 0 Blocker 后落 Note 并连同研究题归档。

---

## 范围与排除项

### 纳入本卡（Slice 4 · 董事长早报总部 HQ、公司底牌与一句话立规矩）

1. **Host 侧新增人侧直立规矩命令 `/cultivation enact`（[`packages/company-pack/src/host/cultivation/cultivation.ts`](../../packages/company-pack/src/host/cultivation/cultivation.ts)）**：
   - 严守 [`docs/contracts/cultivation.md`](../../docs/contracts/cultivation.md) 安全红线：**模型侧零新增工具**（`cultivation_propose` 权限不变，禁止分身运行时自改 skill），`/cultivation enact <role> [--context=…] [--work=…] <期望行为> :: <做法正文>` **仅限人侧命令通道**（经 `remote.commands.execute` 执行并记 `source: user`）；
   - 完整复用既有审计与安全不变量：目标角色须在 6 高管名册、校验 workspace 作用域与防 symlink/穿越、落盘 `cultivation/records/*.md`（记录 `status: adopted` + `methodSlug` + `decidedAt`）、执行 `methodSkillProblem` frontmatter 自检、写入 `<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`（实证运行中会话下一步技能目录刷新可见），且支持既有 `/cultivation revoke <slug>`（或 Toast 一键撤回）原子回滚；
   - **完整保留既有 `correct` / `suggest` / `adopt`（含原 `record.targetRole === face.role` 多人分权闸）/ `reject` / `verify` / `revoke` 全部行为与测试**，零回归。
2. **客户端原位「一句话立规矩」（[`contextual-actions.tsx`](../../packages/company-pack/src/client/ux/contextual-actions.tsx) · [`register-s1-ux.ts`](../../packages/company-pack/src/client/ux/register-s1-ux.ts)）**：
   - `AssistantCultivateAction` 在普通轻聊态静默返回 `null`（不打扰微信轻感），仅在正式推进/终稿态或阅卷台露出轻量「记成规矩」入口；
   - 点击后在 `shell.overlay` 原位浮出轻卡片（不跳离当前会审室）：默认选中当前回复高管且可一键切换 6 高管，输入一句话即调用 `/cultivation enact <role> ...`（附带当前上下文引用），成功后广播 `CULTIVATION_CHANGED_EVENT` 实时刷新 HQ 并弹出带「撤销」按钮的 Toast（点击撤销直调 `/cultivation revoke <slug>`）。
3. **董事长早报总部 HQ 四正交经营空间重构（[`company-hq.tsx`](../../packages/company-pack/src/client/ux/company-hq.tsx) · [`StrategyPanel.tsx`](../../packages/company-pack/src/client/startup/StrategyPanel.tsx)）**：
   - **① 今日早报（`briefing`）**：
     - 顶栏标明当前聚焦公司盘；若其他已打开公司盘有未决红线，右上仅显低调计数提示（「另 N 个工作区有 M 项待处理」），**严格守住 `BUG-563` 多盘隔离不串账**；
     - 读取 `.dsh-company/kb/company.md` `sample: true`：仅在仍为出厂示例时展示一条非阻塞建账软提示（Hero 绝不弹向导），引导 1 分钟告诉 CEO 真实业务或编辑底牌；
     - 置顶「待您处理（红线拍板 / 缺材料）」（支持原位展开高管立场摘要，一键跳决策桌）+ 素净简报风「进行中重大事项」列表行（12px 角色徽标组 + 唯一当前卡点 + 耗时，零花哨大色块进度条）。
   - **② 高管班子（`bench`）**：6 位高管实态卡（忙闲状态、在手事项、生效规矩条数、职责边界），自带「直聊 / 查看档案 / 立规矩」；底部保留进入既有原生内嵌对话培养工坊（`HqCultivationWorkshop`）的低调入口。
   - **③ 决策档案（`outcomes`）**：按业务事项、最终拍板结论与关键数字沉淀归档，直达阅卷台与终稿文件。
   - **④ 公司底牌与规矩（`charter`）**：首次一屏收齐三项真实公司基石——
     - 直读 `.dsh-company/kb/company.md`（公司底牌）与 `.dsh-company/kb/policy-lines.md`（签字红线摘要：毛利/折扣/固定支出/并行上限，直读文件不硬编码数值，守住 `content-single-home` 门禁！）并提供「打开原文件编辑 / 让 CEO 协助更新」；
     - `StrategyPanel` 真实三字段（`productType` / `deliveryMode` / `wiki`）接入中英文人话显示映射表（覆盖 `business-software` / `hardware-software` / `project-services` / `managed-service`），消除裸英文 slug 与 `content/wiki-template` 路径暴露；
     - 生效中与待确认高管规矩库（支持按高管筛选、验证回填与一键撤回）。

### 明确排除项

- **严禁改动 `vendor/dsh/` 任何字节**；
- **严禁违反 [`notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md`](../../notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md)**（分身模型绝不允许自改方法层，`/cultivation enact` 只走人侧命令通道）；
- **严禁在代码或文案中硬编码 `policy-lines.md` 里的政策数字**（须动态读盘渲染，严守 `content-single-home` 门禁）；
- **严禁引入不存在的 `rigor` 开关**（只配置真实的 `startup.json` 三字段与真实盘上文档）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[client-ui.md](../../docs/contracts/client-ui.md)、[cultivation.md](../../docs/contracts/cultivation.md)；
  - `pnpm notes:for packages/company-pack/src/client/ux/company-hq.tsx`：已核对 [`2026-12-04-manager-friendly-session-ux.md`](../../notes/implemented/feature/2026-12-04-manager-friendly-session-ux.md)、[`2026-11-28-flagship-ux-ui-dsh-showcase.md`](../../notes/implemented/feature/2026-11-28-flagship-ux-ui-dsh-showcase.md)、[`2026-11-26-dsh-native-ux-upgrade.md`](../../notes/implemented/architecture/2026-11-26-dsh-native-ux-upgrade.md)、[`2026-11-12-startup-settings.md`](../../notes/implemented/feature/2026-11-12-startup-settings.md)；
  - `notes/rejected/` 重点护栏核对：[`2026-09-24-runtime-self-modifying-skills.md`](../../notes/rejected/feature/2026-09-24-runtime-self-modifying-skills.md)（已严格遵守：仅人侧命令可写方法层，模型侧零写权）；[`2026-09-26-dsh-user-account-and-permission-layer.md`](../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)（不引入伪用户登录/权限层）。

---

## 方案与取舍

- **新增人侧 `/cultivation enact <role>` vs 放松 `adopt` 角色闸**：保留 `adopt` 原有多人分权角色闸不变（零破坏既有契约与单测），通过显式独立动词 `enact` 承接「单人董事长直立规矩」语义，同样走完整 `records/*.md` + frontmatter 自检 + `revoke` 撤回链路，既保审计严谨又实现 2 秒极速体验。
- **动态读盘展示 `company.md` 与 `policy-lines.md` vs 代码硬编码红线**：动态经 `remote.workspaceFiles` 读盘既保证每家公司修改后实时反映，又严格遵守仓内 `content-single-home` 门禁。

---

## 事实与读者

- **事实（新增/修改）**：Host `/cultivation enact <role>` 人侧直立命令、客户端 `shell.overlay` 原位立规矩浮层与轻聊静默门控、`company-hq.tsx` 四正交经营空间、Day 0 `sample: true` 软提示、跨盘未决计数提示、`company.md`/`policy-lines.md` 动态只读卡片、`StrategyPanel` 枚举人话映射。
- **唯一入口**：`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/client/cultivation/cultivation-actions.ts`、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`。
- **读载体 / 写载体**：读盘经 `remote.workspaceFiles`（带 `eof`/坏文件诚实降级）；立规矩与撤回、策略修改全部走既有唯一人侧写通道 `remote.commands.execute`。
- **环境坏法**：① 切工作区/切会话时 `company.md`/`policy-lines.md` 必须立刻刷新防串盘（守住 `BUG-394`/`BUG-563`）；② 断连或命令超时时「一句话立规矩」遵循 `DEFAULT_ACTION_TIMEOUT_MS` 明确报错，不假装生效；③ `enact` 写 `SKILL.md` 后更新记录失败必须原子回滚删除方法目录（与 `adopt` 同等事务保障）；④ `revoke` 需走既有 `revoke-journal` 崩溃恢复保护。

---

## 抽象度

- **换公司要改吗？** → 不会（公司底牌与签字红线全从当前工作区 `.dsh-company/kb/` 活读，`sample: true` 标记驱动通用建账引导）。
- **换产品类型要改吗？** → 不会（`StrategyPanel` 人话映射对未知新增类型 id 自动回退展示原 id，不破坏扩展性）。
- **换做法要改吗？** → 不会（规矩库动态读写 `<DSH_HOME>/company/methods/<role>/`）。
- **只有机制本身变才改吗？** → 是。
- **第二消费者**：`/cultivation enact` 命令同时供客户端原位轻卡片、HQ 规矩库与 CLI/命令行人侧操作共享单一入口。
- **搬家成本**：低（集中于 `host/cultivation/`、`client/cultivation/`、`client/ux/company-hq.tsx` 与 `client/startup/`）。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `git diff --name-only vendor/dsh && git -C vendor/dsh status --porcelain` | 均为空，`vendor/dsh/` 零字节改动 | 任一输出非空 |
| `pnpm vitest run tests/host/cultivation/ tests/client/cultivation/` | ① `/cultivation enact <role>` 从 CEO 会话可直立规矩给任意 6 高管、落 `records/*.md` + 部署 `SKILL.md` + 可被 `revoke` 撤回；② `enact` 拒绝未知角色/非法路径/写盘失败原子回滚；③ 模型侧工具 `cultivation_propose` 仍无采纳/直立权（守住 `rejected` 护栏）；④ 原有 `adopt` 角色闸单测 100% 全绿 | 角色闸回归、模型拿到写权、失败留半截文件或 `revoke` 失效 |
| `pnpm vitest run tests/client/ux/ tests/client/startup/ tests/client/company-panel-contract-generator.spec.ts tests/client/ui/client-css.spec.ts` | ① 轻聊态 `AssistantCultivateAction` 返回 `null`，推进/成品态触发 `shell.overlay` 原位卡片并带 Toast 撤销；② HQ 四栏（`briefing`/`bench`/`outcomes`/`charter`）在 `sample: true`/`false`、多工作区隔离（不串账 + 跨盘低调计数）、`StrategyPanel` 双语人话映射（含未知 id 回退）下全部通过；③ `en` 模式零中文残留、0 裸 hex、0 `<select>` | 轻聊泄漏培养按钮、跨盘串账、英文模式漏中文、硬编码政策数字或 CSS 违规 |
| `node tools/dev/build-client.mjs && pnpm typecheck && pnpm lint && pnpm dup` | 构建、类型、oxlint、static-audit、jscpd 全部 exit 0 | 任一项失败 |
| `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated --audit-layout --slash-check && node checks/lanes/ui-scene.entry.mjs --isolated --lang en` | 真 Chromium 双主题多视口（960px HQ & 390px 窄屏）下早报、底牌红线、策略映射与原位立规矩零溢出、WCAG AA 达标、`en` 零中文残留、`pageerror=0` | 布局溢框、对比度失败或 `pageerror > 0` |
| `source tools/dev/env.sh && pnpm verify && pnpm test` | 72/72 门禁（含 `content-single-home`、`backlog-liveness`、`vendor-clean`）与全量 keyless 测试全绿 | 任一门禁或既有单测回归 |

---

## 落地证据

- **立卡基线（2026-12-06 只读实证；待实施落地后回填真实改动面、红→绿实证与盲审结论）**：
  - 基线验证：`pnpm verify`（72/72 ALL PASS）、`rg -n "record\.targetRole !== face\.role" packages/company-pack/src/host/cultivation/cultivation.ts` 命中第 609 行角色闸、`rg -n "sample: true" packages/company-pack/content/state/company.md` 命中第 6 行出厂示例标记；
  - 计划改动系统面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/client/cultivation/cultivation-actions.ts`、`packages/company-pack/src/client/ux/contextual-actions.tsx`、`packages/company-pack/src/client/ux/register-s1-ux.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/startup/StrategyPanel.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/styles.ts`、`docs/contracts/cultivation.md`、`docs/contracts/client-ui.md`。

---

## 关闭条件

- `## 验收标准` 全绿，经 Policy §P5 无历史上下文独立只读子代理盲审 0 Blocker；
- 同步更新 `docs/contracts/client-ui.md`、`docs/contracts/cultivation.md`、`packages/company-pack/src/README.md`，落盘实施 Note（含 `Owns`/`Pin`）；
- 回填 `## 落地证据`、填实卡顶 `结论/去向` 链接与 `审查：` 记录，翻 `status: 已结` 并 `git mv` 归档；若 Slice 1–3 亦已全部结项，随本卡（末张活消费者）同步将 [chairman-native-company-ux](../research/chairman-native-company-ux/README.md) 整目录迁入 `_backlog/_archive/research/`。
