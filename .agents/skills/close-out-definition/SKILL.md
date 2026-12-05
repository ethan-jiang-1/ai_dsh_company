---
name: close-out-definition
description: Use when finishing any non-trivial change before reporting it done, to run the close-out definition of done — prove every changed acceptance path, run the semantic review against the authorization's actual wording, harvest test assets from what really ran, leave the pointer set current, and emit the six-line receipt.
---

# 收尾的完成定义

适用：任何非平凡变更在**宣布完成之前**。**收尾次序与六行回执形状的唯一家 = 本 skill**；
去向规则住 [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)（整片 revert / `_backlog` 离场 / Note 归属），
语义审四输入住 [policy.md §P5](../../../docs/policy.md)——两边都只链接，不复述本 skill 的步骤。

## 陷阱

机器绿灯只证机制面，**不证「做的是不是这件事」**。本 skill 存在的原因：
「机器通过 ≠ 语义通过」曾长期只有边界声明没有执行形状，导致 entry-probe 历次答卷全标
「语义审阅：未执行」（截至首例前 24 次，grep 实数）——**空转**。
所以收尾不是"跑完 verify 就报"，而是一串**有输出**的判断。

## 步骤

1. **对照授权原文。** 翻回用户/条目的原话读一遍，逐条问「这条做到了吗」。
   机器绿灯不覆盖这一问。范围外多做的东西也要点出来（不是功劳，是没被要求的东西）。
2. **证据四链点名**（挂得上 / 行为对 / 装得上〔适用时〕/ 批准）：每条点名**实跑的检查**，并带三列——**层 / 失败类 / 负控（见过红）**；
   没跑的**如实标「未执行」**——不混入"应该跑了"的暗示；一类失败没证据就写进「未覆盖」（词表 = [tests/failure-classes.md](../../../tests/failure-classes.md)）。
   涉共享规则、成员增长或同类逃逸时，核对[验收设计的合同族检查](../../../_backlog/methods/validation-design.md#3-design-protection-for-a-changing-input-family)：输入来源与独立期望、所有适用消费者、触发/互补结果、非空枚举及未来成员见证、实跑负控与自动执行命令。报告删掉的重复维护义务与仍需人工维护的事实；缺原定证据即未完成，不能用总测试数或BUG关联数代替。单点机械修改按原最窄检查，不强加全族矩阵。
   **发布类声明另加**：声称 READY/已发布，必须贴 `node tools/release/release.mjs --check` 的原始 READY 行 + commit SHA；
   没有输出行的 READY 不算证据（2026-11-03 0.8.2 A- 收口的实况：Note 写了 READY，`--check` 实际红）。
3. **语义审（验收权分立，四输入 = [policy.md §P5](../../../docs/policy.md)）**：
   - **提审前 60 秒 5 项硬自查**（先把低级遗漏清零，把盲审算力留给逻辑盲区）：
     ① 全仓 `git grep` 影响面清单清零（代码/活文档/`README.shipped`/preset/守卫注释）；
     ② 所有反向/零计数断言均有非空前置（`> 0`，fail-closed）；
     ③ 每条新修边界或盲审阻断均有实跑红→绿用例，命令/路径/计数均核对自真实输出；
     ④ 新写/变更 Note 含 `## 验证` 指针与旧决定 `Supersedes` 双向链接；
     ⑤ 改动的 CLI/脚本至少实跑过一次 `--help` 或真入口。
   - **谁来审**：仅机械单步修正允许作者自查；凡**问题卡归档、门禁增改、跨模块或共享原语收口**，严禁同上下文作者自查顶替 `审查：agent`，必须拉起一个**无历史上下文的只读独立子代理（`research`）盲审**。
   - **先盲审后归档**：**必须先过盲审且 blocker = 0 再执行 `git mv` 归档**（杜绝先归档再连续打修补 commit）。
   - **输入集 = [policy §P5](../../../docs/policy.md)**（当前 diff + 四样判据）；本 skill 只链接，不复述清单。
   - **盲审必答三问**：① 验收项有否缩水成玩具骨架（如拿固定模板冒充语法生成器、只测读不测写）？② 代码注释承诺的过滤/判据在实现里真做了吗？③ 有否把未完成的原定验收改写成 `## 后果` 的「已完成」措辞卸责？
   - 输出 finding 带「缺陷/位置/影响/证据」，blocker 与建议分开；**blocker 未清零一律回修重审，严禁带病归档**。审过什么、由谁盲审、发现 N 条及处置，写进收尾 Note 与归档卡头。
4. **收割三问 + 收口前 8 步结构化探索走查单**（资产从运行里长出来，不从想象里写）：
   - **收口前 8 步结构化探索走查单**（凡触及 UI/UX、多工作区、会话生命周期、preset/工具面或文档示例的变更，宣布完成前逐项实核或有对应自动化真证据；单点纯逻辑修改标「不适用」）：
     1. **Light + Dark + `390px` 窄屏**：真实对比度 WCAG AA 与零横向溢出（`ui-scene --isolated --audit-layout`）；
     2. **活体 `zh ↔ en` 切换**：不重载切语后无残中、无 `t` 冻结（`--lang en` / 真 `SlotRenderer`）；
     3. **非公司 `standard` 会话隔离**：零公司提示词、零工具饮食、零公司 Chrome 泄露、零 `.dsh-company/` 自动建盘；
     4. **次工作区（`ws-secondary`）隔离**：斜杠命令、`present`、账本、启动配置全锚定次盘，零污染启动盘；
     5. **运行期热切 `preset` 与 `working_directory(cd)`**：同会话切角后守卫/提示词/工具面实时联动，`cd` 越界必拦；
     6. **定时问询消账**：`ask_user_question` 返回 `{ pending: true }` 跨 `tool/result` 保活，仅在迟到 `user-question-reply` 消账；
     7. **跨会话子代理跳转与归档过滤**：`cwd: undefined` 子代理主视图待办不黑屏、点击传结构化地址、归档会话不现身；
     8. **Doc-as-Test**：手册/模板/技能示例过真实 parser，且无已摘能力口头承诺。
   - **二次复发强制架构缝收敛法则**：同一模块或同一不变量在 14 天内发生第 2 次逃逸时，**禁止再交第 3 个局部 `example` 补丁**，必须收敛单一架构原语或升级生成器/静态适应度函数（查 `node checks/audit/escape-rate-audit.mjs --window-days 14` 复发热点链，目标 = 0）。
   - **收割三问**：这次运行——①抓到异常没——**材料性**的才立 BUG 卡 + 红绿修复
   （判据 = [policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)；**归档卡必须带 `## 修复证据`：
   改动面 / 红 / 绿（同一条命令）/ 提交（HEAD 祖先且改到改动面）**；这也是「手上有个 bug 先分诊」的入口）——
   非材料性当场修掉，commit 写根因与影响面，不建卡
   ②行为值得钉吗（判据「变了我们要不要知道」→ 按 [test-asset-definition](../test-asset-definition/SKILL.md) 选最低 DSH 原生底座沉淀，不把探索脚本留成慢 E2E；钉之前反证一次：把被测函数改成返回 null，断言仍绿 = 这条没钉住）
   ③撞到运行态事实没（→ 调试阶梯 / Note / 升级 probe）。**三问全「无」也是合法答案，如实记。**
5. **指针收口。** 改过的路径/符号/默认值，在所有**活文档**里的引用是否都指到现行家
   （门禁 `bare-path` / `md-links` 查得到的部分交给门禁，查不到的——散文里的描述、表格里的行——自己过一遍）。
6. **改口与 `rejected/` 复活核销检查。** 本轮若推翻/收窄了既有决定：旧 Note 是否已加「被…取代」指针（或 `git mv` 到
   archived）、新 Note 的「输掉的方案」是否载明旧决定？同时核对本轮是否打破了受影响合同页挂出的 `notes/rejected/` 禁区或满足其 `## 重启条件`——若全量复活，必须吸收独有理由进新 `implemented/` Note、删除旧 `rejected/` 并同 diff 摘掉合同链；若局部复活，须收窄旧 `rejected/` 范围并互链。只有新文、没有旧文回链或复活核销 = 未收口
   （规则 = notes/README §三/§五/§九）。机械面 = `pnpm notes:audit --strict`（硬项含取代缺回链 / 孤儿 implemented / 零活 docs 入链 rejected / 状态行）。
7. **反向检查**：被证伪的已落地切片**整片 revert**（实现+测试+docs+Note 同退），修正另起新条目。
   不做半 revert 的外科修补——半退留「文档说 A、代码是 B」的漂移态，结构门禁查 HEAD 不查语义一致，抓不住。
8. **跑门禁（`push` 绿 ≠ 收口绿）**：`pnpm verify` + `pnpm test`（`set -o pipefail` 链；裸 `cmd | tail` 取的是 tail 的
   退出码 = 假绿）。改动面涉类型/导入签名时加 `pnpm typecheck`；涉 `src` / 各面 `lib/`（`tools/lib`、`checks/lib`、`probes/lib`）/ `drivers` 时加
   `pnpm lint` + `pnpm dup`（pre-push 也强制）。非 docs-only 改动宣布完成前，**必须实跑并贴出受影响面的 `source tools/dev/env.sh && pnpm smoke:surface`（命中真入口面时）与改动面增量覆盖**（不把验证/覆盖率欠账推给发版前 `release --verify`）。提交体写 why / what / 验证行——本仓代码 commit 的现行形状，别只写标题。
9. **发轮次回执**（非平凡收尾必发——交接的标准形状，驾驶座可见面）。固定六行：
   ① 外部行为与影响面（含改动 owner）；
   ② 四链证据（挂得上 / 行为对 / 装得上〔适用时〕 / 批准：各点名**实跑**的检查，未跑如实标「未执行」）；
   ③ 语义审结论（四输入过了一遍、发现 N 条及处置）；
   ④ 资产增量（场景/夹具/门禁/语料涨了什么，没涨如实写）；
   ⑤ 未验证面与恢复所需环境线索；
   ⑥ 下一脚建议（给用户的最小动作，或「无事可做」）。

## 完成判据

- [ ] **绝对铁律：`vendor/dsh/` 零字节改动**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)：仅人类显性指令可经 `sync-dsh.mjs` 与上游同步；`git diff --name-only vendor/dsh` 与 `git -C vendor/dsh status --porcelain` 均为空，`vendor-pin`/`vendor-clean`/`vendor-charter` 与 `.githooks/pre-commit` 全绿）。
- [ ] 授权原文逐条对照过，**范围外的多做也点出来了**。
- [ ] 四链证据每条点名实跑检查；未跑的显式标「未执行」（不写成绿）。
- [ ] 语义审**按分级真跑过**（提审前已过 5 项硬自查；问题卡归档/门禁增改/跨模块收口已由**独立只读子代理盲审**且 blocker=0；先盲审再 `git mv` 归档），写出了审了什么、发现 N 条与处置——不是作者自签"已阅"。
- [ ] 原定验收标准全部实质完成，**没有任何未完成验收项被改写进 Note `## 后果` 销账**；未覆盖缺口必须点名。
- [ ] 触及 UI/UX、多工作区、会话生命周期或手册示例的变更已过「收口前 8 步结构化探索走查单」；若属 14 天内二次复发模块已收敛单一架构缝/生成器而非打第 3 个局部补丁。
- [ ] 收割三问逐问有答案（「无」也是答案，但必须回答）。
- [ ] 改口与 `rejected/` 复活核销检查过：若推翻/收窄旧决定或复活 `rejected/` 禁区，旧文有回链/复活核销或已归档；`pnpm notes:audit --strict` 硬项为 0。
- [ ] 被证伪的切片整片 revert（或明确说明为何不 revert）。
- [ ] `pnpm verify` + `pnpm test` 全绿，且命令链用了 `set -o pipefail`（非 docs-only 已跑 `typecheck`/`lint`/`dup` + 受影响面 `pnpm smoke:surface` + 改动面增量覆盖，不留欠账）。
- [ ] 发布类声明贴了 `release --check` 原始 READY 行 + commit SHA；没有就标「未发布/未执行」。
- [ ] 六行回执已发，且每行都有内容（「未执行」「无」也是内容）。
- [ ] 若本轮归档缺陷卡：`## 修复证据` 四行齐、红/绿同一条命令、证据提交在 HEAD 历史且改到改动面——
      `pnpm verify` 的 `fix-evidence` 绿；只翻状态 + `git mv` = 未收口。

## 指针（别复述）

去向规则（整片 revert / `_backlog` 离场 / Note 归属）= [dev-loop §5](../../../docs/guides/dev-loop.md#5-记录与收尾)；语义审四输入与拉人四件套 = [policy.md §P5](../../../docs/policy.md)；
**本 skill 是收尾次序与六行回执形状的唯一家**（§5 与 orient 只链接，不复述）；
Note 侧的完成定义 = [agent-note-definition](../agent-note-definition/SKILL.md)；
门禁侧 = [gate-change-definition](../gate-change-definition/SKILL.md)；
测试资产沉淀侧 = [test-asset-definition](../test-asset-definition/SKILL.md)；
产品 Agent 行为评估侧 = [agent-eval-definition](../agent-eval-definition/SKILL.md)；
证据分层 = [testing.md](../../../docs/testing.md)。
