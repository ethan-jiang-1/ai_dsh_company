---
name: gate-change-definition
description: Use when adding or changing a gate in checks/gates/ (assembled by run-gates.ts) — place the rule in its single owning gate, record rationale next to the check, and drive it red on the real target before trusting green.
---

# 加/改门禁的完成定义

适用：`checks/gates/` 门禁增改（装配 = `checks/run-gates.ts`）。权威 = [AGENTS.md](../../../AGENTS.md) 纪律表；本 skill 只管次序与判据。

## 为什么必须先造红

- 已退役 `ledger-routing` 首版只查「行数 ≥ 20」且正则无表头锚——删表头仍解析 34 行全绿，未跑红即上线。
- `doc-budget` 原直接 `readFileSync`，受管文件缺失时抛异常打断整个 `run-gates`。

所以：**先破坏真东西造红，再信绿。**

## 步骤

1. **总量封顶，先并后加。** 无复发不建、可复用现成载体不自造、仅可机械判断进 gate（[policy.md §P2](../../../docs/policy.md)）。`checks/gates/` 文件数受只降不升棘轮约束：优先并入既有 owner 门禁，确需新建须先合并/退役重叠旧门禁。
2. **唯一家 + 禁裸解析。** 一规则一门禁，注释头写明为何存在。**禁在门禁或 `tools/lib`、`checks/lib`、`probes/lib` 手写裸 Markdown 节切分（`/^##\s+/`）、裸 YAML frontmatter 正则或裸 `.dsh-company` 拼接**——统一复用 `vendor/dsh` `mdast` + `js-yaml` / `markdown-shape-core` / `company-root`。
3. **精准报错。** 失败信息须点名具体位置（文件:行 / 清单），让实施者不看对话可修。
4. **加形状锚。** 锚住表头或结构标记，禁依赖可被无关内容满足的弱行数条件。
5. **破坏真东西造红**：
   - 删被检文件 → 红且报「缺失」，不抛异常中断。
   - 注入被禁形状 → 红并点名。
   - 若分档（硬/观察、日期前后），**双向实跑**：该红的红，豁免的仍绿。
6. **还原留证。** 还原即绿，并将「负例留证 <日期>：<怎么破的> → 红」写入门禁块注释头。
7. **同 diff 补测试与 Note。** 核心/高风险门禁新增拒绝与静默跳过分支（如 shallow-clone）须补 `tests/checks/` conformance 及 `gate-mutation.test.ts` 定向变异断言（`pnpm test:checks` 绿）；Note `## 验证` 只留检查名与红形态指针。

## 完成判据

- [ ] 遵守 [policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)。
- [ ] 总量封顶已守住，无手写裸 Markdown/YAML/路径解析正则。
- [ ] 双向（若分档）/ 缺文件不崩 / 形状锚 / 精准报错 / 负例留证均已在真东西上验证。
- [ ] 核心/高风险门禁已补 `tests/checks/` + `gate-mutation.test.ts`（`pnpm test:checks` 绿）。
- [ ] 同 diff Note `## 验证` 指向本门禁与红形态；`pnpm verify` 全绿。

## 指针

[checks/gates/](../../../checks/gates/)（门禁清单唯一源） · [ledger-routing Note](../../../notes/archived/process/2026-10-09-ledger-routing-table.md) · [docs-tier-taxonomy Note](../../../notes/archived/process/2026-10-09-docs-tier-taxonomy.md) · [testing.md](../../../docs/testing.md)
