---
name: close-out-definition
description: Use when finishing any non-trivial change before reporting it done, to run the close-out definition of done — prove every changed acceptance path, run the semantic review against the authorization's actual wording, harvest test assets from what really ran, leave the pointer set current, and emit the six-line receipt.
---

# 收尾的完成定义

适用：任何非平凡变更宣布完成前。**本 skill 是收尾次序与六行回执形状的唯一家**；去向规则住 [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)，语义审四输入与拉人四件套住 [policy.md §P5](../../../docs/policy.md)（不复述）。

## 陷阱

机器绿灯只证机制面，**不证「做的是不是这件事」**。收尾必须产出一串可核查的判断，而非「跑完 verify 就报」。

## 步骤

1. **对照授权原文。** 逐条回读用户/条目原话，确认每条验收已实质完成；范围外多做项亦须显式点名。
2. **证据四链点名**（挂得上 / 行为对 / 装得上〔适用时〕/ 批准）：每条点名**实跑检查**并附三列——**层 / 失败类 / 负控（见过红）**（词表 = [tests/failure-classes.md](../../../tests/failure-classes.md)）；未跑如实标「未执行」，无证据的失败类写入「未覆盖」。
   - 涉共享规则、成员增长或同类逃逸时，按[验收设计 §3](../../../_backlog/methods/validation-design.md#3-design-protection-for-a-changing-input-family)核对合同族（输入源与独立期望、适用消费者、互补结果、非空枚举与未来成员见证、实跑负控）；单点机械修正按最窄检查。
   - **发布类声明**：声称 READY/已发布必须贴 `tsx tools/release/release.ts --check` 原始 READY 行 + commit SHA，缺输出不算证据。
3. **语义审（验收权分立，四输入 = [policy.md §P5](../../../docs/policy.md)）**：
   - **提审前 5 项硬自查**：① 全仓 `git grep` 影响面清零（代码/活文档/`README.shipped`/preset/注释）；② 反向/零计数断言带非空前置（`> 0`）；③ 新边界/阻断均有实跑红→绿用例，命令/计数核自真实输出；④ 新改 Note 含 `## 验证` 与 `Supersedes` 双向链；⑤ 改动的 CLI/脚本至少实跑 `--help` 或真入口。
   - **分级执行**：仅机械单步修正可自查；凡**问题卡归档、门禁增改、跨模块/共享原语收口**，严禁作者同上下文自签 `审查：agent`，必须拉起**无历史上下文的只读独立子代理（`research`）盲审**，且**先盲审（blocker=0）再 `git mv` 归档**。
   - **盲审必答三问**：① 验收有否缩水成玩具骨架？② 注释承诺的过滤/判据在代码里真做了吗？③ 有否把未完成验收改写进 Note `## 后果` 销账？输出分 blocker/建议（带缺陷/位置/影响/证据），结论记进收尾 Note 与卡头。
4. **收割三问 + 8 步结构化探索走查单**：
   - **8 步走查**（触及 UI/UX、多工作区、会话生命周期、preset/工具面或手册示例时逐项实核或有自动化真证据；单点纯逻辑标「不适用」）：
     1. **Light + Dark + `390px` 窄屏**：WCAG AA 对比度与零横向溢出（`ui-scene --isolated --audit-layout`）；
     2. **活体 `zh ↔ en` 切换**：不重载切语无残中、无 `t` 冻结（`--lang en` / 真 `SlotRenderer`）；
     3. **非公司 `standard` 隔离**：零公司提示词、工具饮食、Chrome 泄露与 `.dsh-company/` 建盘；
     4. **次工作区（`ws-secondary`）隔离**：命令、`present`、账本、启动配置全锚定次盘，零污染启动盘；
     5. **运行期热切 `preset` 与 `cd`**：守卫/提示词/工具面实时联动，`cd` 越界必拦；
     6. **定时问询消账**：`ask_user_question` 返回 `{ pending: true }` 跨 `tool/result` 保活，仅迟到回复消账；
     7. **跨会话子代理跳转与归档过滤**：`cwd: undefined` 子代理主视图不黑屏、传结构化地址、归档会话不现身；
     8. **Doc-as-Test**：手册/模板/技能示例过真实 parser，无已摘能力口头承诺。
   - **二次复发强制收敛**：14 天内同模块/不变量二次逃逸时，禁止再交局部 patch，须收敛单一架构原语或升级静态/生成守卫（查 `tsx checks/audit/escape-rate-audit.ts --window-days 14`，目标 = 0）。
   - **收割三问**（「无」也须如实答）：① 抓到材料性异常没（[policy §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)——材料性立卡并带 `## 修复证据` 四行，非材料性当场修不建卡）；② 行为值得钉吗（按 [test-asset-definition](../test-asset-definition/SKILL.md) 沉最低 DSH 原生底座并红→绿反证）；③ 撞到运行态事实没（→ 调试阶梯 / Note / 升级 probe）。
5. **指针与改口核销**：核对改动路径/符号在活文档散文与表格中的引用；推翻/收窄旧决定或触碰 `notes/rejected/` 重启条件时，按 [notes/README.md](../../../notes/README.md) 完成 `Supersedes` 双向回链/归档/复活核销，且 `pnpm notes:audit --strict` 硬项为 0。被证伪切片**整片 revert**（代码+测试+docs+Note 同退），不做半退。**backlog 收束**：本次落地 / 修好的 issue、bug 已在同变更归档；它消费的 research 已无活消费者也同次迁走（[_backlog 章程](../../../_backlog/README.md)）。
6. **跑门禁（`push` 绿 ≠ 收口绿）**：`set -o pipefail` 跑 `pnpm verify` + `pnpm test`；涉类型/导入加 `pnpm typecheck`；涉 `src` / 各面 `lib/` / `drivers` 加 `pnpm lint` + `pnpm dup`；非 docs-only 收口前实跑受影响面 `source tools/dev/env.sh && pnpm smoke:surface` 与增量覆盖。代码 commit 正文写 why / what / 验证行；push 后查远程 ci.yml 防残留掩盖红灯。
7. **发六行回执**（非平凡收尾必发）：
   ① 外部行为与影响面（含 owner）；② 四链证据（实跑检查，未跑标「未执行」）；③ 语义审结论（范围/盲审方/发现 N 条与处置）；④ 资产增量；⑤ 未验证面与恢复环境线索；⑥ 下一脚建议（或「无事可做」）。

## 完成判据

- [ ] **绝对铁律：`vendor/dsh/` 零字节改动**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)：仅人类显性指令经 `sync-dsh.ts` 与上游同步；`git diff --name-only vendor/dsh` 与 `git -C vendor/dsh status --porcelain` 均空，`vendor-pin`/`vendor-clean`/`vendor-charter` 绿）。
- [ ] 已逐条对照授权原文（含范围外多做项），原定验收实质完成、无改写销账，缺口已点名。
- [ ] 本次落地 / 修好的 issue、bug 与失活 research 已同变更归档（无活跃残留）。
- [ ] 四链证据均点名实跑检查（未跑标「未执行」）；发布声明附 `release --check` READY 行 + SHA。
- [ ] 已按分级过语义审（5 项自查 + 需盲审项由独立只读子代理盲审且 blocker=0，先审后归档）。
- [ ] 适用面已过 8 步走查单与二次复发检查；收割三问逐问作答；被证伪切片已整片 revert。
- [ ] `pnpm notes:audit --strict` 零硬项，旧决定回链与 `rejected/` 核销齐；归档缺陷卡过 `fix-evidence`。
- [ ] `set -o pipefail` 跑通 `pnpm verify` + `pnpm test` 及受影响面 `typecheck`/`lint`/`dup`/`smoke:surface`；已发完整六行回执。

## 指针（别复述）

去向 = [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾) · 语义审/拉人 = [policy.md §P5](../../../docs/policy.md) · 模拟/无头 P-E-V 盲验 = [pev-verification](../pev-verification/SKILL.md) · Note = [agent-note-definition](../agent-note-definition/SKILL.md) · 门禁 = [gate-change-definition](../gate-change-definition/SKILL.md) · 测试资产 = [test-asset-definition](../test-asset-definition/SKILL.md) · 评测 = [agent-eval-definition](../agent-eval-definition/SKILL.md) · 证据分层 = [testing.md](../../../docs/testing.md)。
