---
name: close-out-definition
description: Use when finishing any non-trivial change before reporting it done, to run the close-out definition of done — prove every changed acceptance path, run the semantic review against the authorization's actual wording, harvest test assets from what really ran, leave the pointer set current, and emit the six-line receipt.
---

# 收尾的完成定义

适用：任何非平凡变更宣布完成前。**本 skill 是收尾次序与六行回执形状的唯一家**；去向规则住 [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)，语义审与拉人四件套住 [policy.md §P5](../../../docs/policy.md)。

## 派活与写码前置（精简 Kickoff Bar）

- **Kickoff Bar 即全部 Bar**：派子代理只在启动 brief 写目标、边界与验收，禁私加额外仪式；子代理遇可逆实现细节自决，仅遇 **4 类不可逆决策**暂停上报：① 公开契约/数据模型破坏性变更 ② 外部不可逆副作用 ③ 权限/安全边界调整 ④ 目标与范围歧义。
- **写码前拍两套互斥 `named data shape`**：涉跨层数据流或新持久化形态时，主控先给两套互斥具名数据结构定型，再写实现与测试。

## 步骤

1. **对照授权原文。** 逐条回读用户/条目原话，确认验收实质完成；范围外多做项亦须显式点名。
2. **证据四链点名**（挂得上 / 行为对 / 装得上〔适用时〕/ 批准）：每条点名**实跑检查**并附 **层 / 失败类 / 负控（见过红）**（[tests/failure-classes.md](../../../tests/failure-classes.md)）；未跑标「未执行」，无证据写「未覆盖」。涉共享规则/成员增长按[验收设计 §3](../../../_backlog/methods/validation-design.md#3-design-protection-for-a-changing-input-family)核对合同族；发布声明须贴 `pnpm release:check` READY 行 + SHA。
3. **语义审（验收权分立，[policy.md §P5](../../../docs/policy.md)）**：
   - **提审前自查**：① 全仓 `git grep` 影响面清零；② 反向/零计数断言带非空前置（`> 0`）；③ 新边界/阻断有实跑红→绿用例；④ 新改 Note 含 `## 验证` 与 `Supersedes` 双向链；⑤ 改动 CLI 实跑 `--help` 或真入口。
   - **分级执行**：机械单步可自查；凡**问题卡归档、门禁增改、跨模块/共享原语收口**，须派**无历史上下文只读子代理（`research`）盲审至 `BLOCKER=0` 再归档**。
   - **盲审四问**：① 验收有否缩水成骨架？② 注释承诺的判据在代码里真做了吗？③ 有否把未完验收塞进 `## 后果` 销账？④ **反口号审计**：Note 与方案引用的命名原则是否写明了具体改变的决策（禁稻草人备选）？
4. **适用面走查、二次复发与收割三问**：
   - **适用面走查**（纯单点逻辑标「不适用」）：UI/UX 与双语/窄屏/隔离走 [company-ui-change-definition](../company-ui-change-definition/SKILL.md) 6 轴；非公司 `standard` 与次盘隔离、热切 `preset`/`cd`、定时问询消账、跨会话子代理跳转及 Doc-as-Test 须有真证据。
   - **二次复发收敛**：14 天内同模块/不变量二次逃逸禁再交局部 patch，须收敛单一架构缝（`pnpm audit:escape -- --window-days 14`）。
   - **收割三问**（「无」也如实答）：① 抓到材料性异常没（[policy §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）；② 行为值得沉进最低 DSH 原生测试底座吗（[test-asset-definition](../test-asset-definition/SKILL.md)）；③ 撞到运行态事实没。
5. **指针、改口与 backlog 收束**：更新活文档引用；改口/复活 `notes/rejected/` 完成 `Supersedes` 回链或归档（`pnpm notes:audit --strict` 零硬项）；被证伪切片整片 revert。本次结案的 issue/bug 及失活 research **同变更归档**（`pnpm backlog:close` / `pnpm notes:archive`）。
6. **跑门禁**：`set -o pipefail` 跑 `pnpm verify` + `pnpm test`，按改动面补 `typecheck` / `lint` / `dup` / `test:checks` / `coverage:ratchet` 与 `source tools/dev/env.sh && pnpm smoke:surface`。
7. **发六行回执**：① 外部行为与影响面（含 owner）；② 四链证据（未跑标「未执行」）；③ 语义审结论（范围/盲审方/发现与处置）；④ 资产增量；⑤ 未验证面与恢复线索；⑥ 下一脚建议（或「无事可做」）。

## 完成判据

- [ ] **绝对铁律：`vendor/dsh/` 零字节改动**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)：仅人类显性指令经 `sync-dsh.ts` 同步；`vendor-pin`/`vendor-clean`/`vendor-charter` 绿）。
- [ ] 对照授权原文实质完成；结案 issue/bug 与失活 research 已同变更归档。
- [ ] 分级语义审通过（需盲审项已由独立只读子代理盲审至 `BLOCKER=0` 且过反口号审计），四链证据均点名实跑检查。
- [ ] `pnpm notes:audit --strict` 零硬项；`set -o pipefail` 跑通全套受影响门禁/测试并已发完整六行回执。

## 指针

去向 = [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾) · 语义审 = [policy.md §P5](../../../docs/policy.md) · P-E-V = [pev-verification](../pev-verification/SKILL.md) · Note = [agent-note-definition](../agent-note-definition/SKILL.md) · 门禁 = [gate-change-definition](../gate-change-definition/SKILL.md) · 测试 = [test-asset-definition](../test-asset-definition/SKILL.md) · 评测 = [agent-eval-definition](../agent-eval-definition/SKILL.md) · 宪法 = [testing.md](../../../docs/testing.md)。
