# Agent Note: 机械剥除源码 `BUG-NNN` 注释、影子字节常数、一刀切禁 `void` 与同模型辩论充当实证证明

Status: rejected — 否决机械剥除 `src/` 中 `BUG-NNN` 注释、在门禁中维护与运行态脱节的影子字节常数、一刀切禁止 `void <err>` 清理兜底，以及把同家族模型辩论当作实证 EVOI 证明

## 问题

在推进散文卫生、静态审计收紧与提示词/规则瘦身时，存在四条表面整洁但会破坏可追溯性、制造假绿或诱发 Goodhart 绕过的快捷路径：

1. 全仓剥除 `packages/company-pack/src/` 内的 `BUG-NNN` 注释并新增第 59 道正则门禁扫注释风格；
2. 继续在 `checks/gates/handbook-budget.ts` 手写宿主注入段的影子字节常数，而不是消费运行时同源纯构建器；
3. 对 `catch (err) { void err }` 做一刀切禁令，将合法非掩盖清理与真静默吞错混为一谈；
4. 把同家族模型 Fresh-Context 红蓝对抗的共识直接当作删除运行态提示词或宣称正收益的经验验证。

## 提案

1. 将 `src/` 中存量 `BUG-NNN` 注释批量删改掉，并在 `checks/gates/` 新增第 59 道注释卫生正则门禁；
2. 在 `handbook-budget.ts` 内靠人工估算常量维护 `languagePolicyText`、`startupSettingsText`、`buildCapabilityHeader` 等宿主注入字节上限；
3. 在 `company-static-audit.ts` 中无差别封禁所有 `void <err>` 写法；
4. 以多智能体只读对抗论证替代 `behavior-eval` 非劣效统计检验与字节级 replay 核对，直接删减运行态重复提示词。

## 否决理由与证据

1. **剥除 `src/` `BUG-NNN` 破坏冷库溯源锚点且触及门禁封顶**：虽然 `guard-red-record` 仅扫 `tests/`，但 `src/` 内的 `BUG-NNN` 注释在 `git blame` 断链后仍是经 `pnpm backlog:history -- BUG-NNN` 精确找回攻击载荷与根因的唯一低成本锚点；真正污染外部面的是用户/Agent 可见报错字符串里的内部编号（已精准剥除，保留源码注释）。同时 `docs/policy.md §P2` 封顶 58 道门禁，拒绝为低信噪比注释风格新增第 59 道正则门禁。
2. **影子字节常数必然与运行时漂移并制造假绿**：`handbook-budget.ts` 旧影子常数同时漏计了 `governanceInvariantsText`、`formatHandbookText` 包装头以及死条件导致的 `retry.md`，在 `vp-eng` 真实常驻超旧上限的情况下仍输出 PASS。只有从零 vendor 的 `src/lib/prompt/host-prompt-text.ts` 单源消费并按真实分量拆表，预算门禁才具备判别力。
3. **一刀切禁 `void <err>` 会误伤合法非掩盖清理并诱发变相绕过**：`safe-file.ts` 的 `onCleanupError` 回调异常与不可写 `cleanupError` 槽赋值失败在物理上没有 errno 谓词，也不得掩盖外层主写/rename 异常；直接封禁会迫使实现写出 `if (error instanceof Error) return undefined` 式形式合规绕过。相反，`picker-store.ts` 属真静默吞错，改为可选 `onComposedError` 上报后接入客户端错误环。
4. **同家族模型辩论只是 L0 证伪滤网，不提供经验效应量**：Fresh-Context 红蓝对抗善于发现源码矛盾、协议失配与事前验尸风险，但无法测出删减某段提示词后的通过率变化、雷区命中率或 token/重试增量；未经 S1 修复后的 `behavior-eval`（Pooled Newcombe-Wilson + Exact Rule-of-Three）定向非劣效消融，不得仅凭辩论共识删减运行态提示词。

## 备选方案

- **已采用（分平面精准治理 + 单源尺子 + 四面 EVOI 口径）**：仅清除用户可见报错串中的内部编号并收口结构化 `isImeComposing`（压低 lint 抑制）；以纯零 vendor `src/lib/prompt/host-prompt-text.ts` 单源驱动 `handbook-budget.ts`；将 `safe-file.ts` 清理收口为具名 `ignoreCleanupSecondaryError` 并退役高假阳性 `failOpenUndefined`；将对抗评审严格归类为轨 0 滤网，经验结论归轨 2（replay）与轨 3a/3b（eval 与校准），详见 [implemented Note](../../implemented/process/2026-12-27-three-plane-rulers-single-source-and-hygiene.md)。

## 重启条件

- 仅当出现可机械证明 `src/` `BUG-NNN` 注释已造成实质误导且存在替代的 O(1) 溯源索引时，方可重议注释迁移；
- 仅当 `packages/company-pack/src/lib/prompt/host-prompt-text.ts` 被上游原生预算导出取代时，方可移除本仓共享纯模块；
- 仅当有静态类型或效果系统能区分“不得掩盖主异常的二次清理”与“吞没业务错误”时，方可重议更严 `void` 禁令；
- 若出现独立于同家族模型的经验基准能够直接取代线上行为评估，则可重议轨 3a 门槛。

## 历史出处

- 政策锚点：[docs/policy.md](../../../docs/policy.md) · [docs/testing.md](../../../docs/testing.md)
- 同批实施决定：[three-plane-rulers-single-source-and-hygiene](../../implemented/process/2026-12-27-three-plane-rulers-single-source-and-hygiene.md)
- 归档推敲与研究材料：`settled_issue: 2026-12-27-three-plane-prose-and-agent-control-hygiene` · `research: three-plane-prose-and-agent-control-hygiene`
