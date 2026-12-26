---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1205：列表式 meta.md（`- 一句话结论: …`）解析为 0 字段 → 成品无日期/类型/摘要，台账兜底也被空串压掉

> 严重级别：P1（静默丢字段：`mindsleap-fundraising-bp` 的 list 卡显示「日期未记 · 未分型」「（未填写摘要结论）」，台账明明有 2026-12-08 / 生产 / 摘要）｜发现：2026-12-27｜状态：已修（9c3118a0）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 9c3118a0）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 卷宗分支
>
> **留痕**：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29

## 症状

live `2026-12-08-mindsleap-fundraising-bp/meta.md` 的字段写成 `- 一句话结论: …` 列表式：`parseMeta` 得到 0 个字段 → 列表显示 `日期未记 · 未分型`、`元信息异常`、`（未填写摘要结论）`（不止一份：live 有 3 处该占位）。卷宗里也没有「一分钟老板摘要」块。台账 tab 同一 slug 却有「2026-12-08 · 生产（对外融资材料）/ 主线收敛为…」。

## 运行面

client / lib：`parseMeta`（`deliverables-catalog.ts:105`）→ `buildDeliverablesCatalog` → HQ 决策与成品列表 + MotionDossierTab 头部。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-resources-vitest.config.ts runtime/tmp/hunt-resources-meta.spec.ts --reporter=verbose
# 1 passed（固化当前错误观察）：
# parseMeta fields count= 0 summary= ""
# ledger row= 2026-12-08 生产（对外融资材料） 主线收敛为「AI 原生组织转型的产业化交付网络」…
```

```sh
grep -c '一分钟老板摘要' runtime/tmp/hunt-resources-body2.txt   # 0
grep -c '主线收敛为' runtime/tmp/hunt-resources-body2.txt        # 0
grep -c '日期未记 · 未分型' runtime/tmp/hunt-resources-body1.txt # 1
```

## 根因与证据

- `packages/company-pack/src/lib/deliverables/deliverables-catalog.ts:105`：行解析 regex `/^([\w一-鿿]+)\s*[:：]\s*(.*)$/` 对一个 `- 一句话结论: …` 行不匹配（前有 `- `）。
- `:31` 的 legacy map 只有「类型/结果/一句话结论」，没有这个文件的「启动日期/产品类型」词。
- `company-resources.tsx:1386-1389` 用 `catEntry.x ?? ledgerRow.x`——空串是 present，**把台账的兜底也压掉**（应 `||` 或空串视缺）。
- 同 regex 的双胞胎 `tools/lib/company/deliverables.ts:127` 也同病。
- 现有 spec 没有 list-form meta fixture。

## 失败类与同类排查

失败类 1（纯逻辑 / 数据变换）→ 下游 UI 空字段。同类：`parseMeta` 的两份实现同步 + legacy 别名表；`deliverableSlug` fallback。去重：BUG-568（legacy meta）、BUG-1159（bad quote）不是 list-form。

## 最低层下沉

最低层 = 纯函数 `parseMeta` 单测 + `buildDeliverablesCatalog`。载体 `tests/lib/deliverables/*`。

## 修复方案与范围

让 `parseMeta` 接受 list-form（先剥 `- ` / `* ` / `1. ` 再走同一 regex），同步两实现；补 `启动日期/产品类型` 等 legacy 词映射；`catEntry.x ?? ledgerRow.x` 改「空串也算缺」。补 list-form 用例与 ledger fallback 负控。

## 已修判定

同一 meta.md → parseMeta >0 字段；成品 list 显示日期/类型/摘要；dossier 出现「一分钟老板摘要」。

## 修复证据

- 改动面：`packages/company-pack/src/lib/deliverables/deliverables-catalog.ts`、`tools/lib/company/deliverables.ts`、`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/lib/deliverables/deliverables-catalog.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1205 的回归测试）运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 failed（BUG-1205：列表式 meta 解析 0 字段、空串压住台账兜底）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/lib/deliverables/deliverables-catalog.spec.ts tests/client/tabs/deliverables-tab-states.spec.ts tests/client/ux/company-resources.spec.ts -t "BUG-1188|BUG-1205|BUG-1199|BUG-1204|BUG-1206|BUG-1207"` 实测 6 passed；同批 6 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 9c3118a05949d0671d1d8fbd1c761ec719134e29
