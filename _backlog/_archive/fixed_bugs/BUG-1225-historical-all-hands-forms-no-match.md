---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1225：BUG-1206 修后只认精确「全员五人 / 全员六人」：其它历史写法不再匹配任何角色

> 严重级别：P2（旧盘兼容：`全员+交叉核对`、`CEO+全职能` 等历史写法除 CEO alias 外无人匹配）｜发现：2026-12-27｜状态：已修（71b54bc9）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 b487f1fc → 71b54bc9 复验）— PASS（BLOCKER=0；首轮 4 blocker 全修后 delta 复验通过）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 71b54bc905da6ab98d936a7066a9398a28af7366

## 症状

BUG-1206 的修法只认精确 `全员五人` / `全员六人` 两个标签。台账里其他合法的历史合写（如 `全员+交叉核对`、`CEO+全职能`；见 converge-rules.spec 与 cfo 草稿）除 CEO 走 alias 外谁都不匹配 → 老盘角色档案的参与史再漏。当前 live 台账已规整（58 行 0 mismatch），只影响旧 / 归档盘。

## 运行面

client 资源面板：角色档案走 `row.roles` 的参与判定。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1225" --reporter=verbose
# 修复前（红）：全员+交叉核对 / CEO+全职能 除 CEO 外无人匹配；修复后（绿）：全员+…=六人，全职能=五人，全员五人仍只五人。
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:1474-1475` 只含 `ALL_SIX_ROLES_LABEL` / `ALL_FIVE_ROLES_LABEL` 的精确 `includes`（`ALL_*_LABEL` 由码点构造）。
- 旧写法在 content/generic/work-handoff.md 与 converge-rules.spec 中仍出现。

## 失败类与同类排查

失败类 1（匹配过窄）。同族 BUG-1206（已修）的反向边界。

## 最低层下沉

client 纯函数。载体：`tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

把「全员」类写法归一为集合判定（注意 2026-11-05 前五人 curation）；不要精确等同两串。补旧写法负例。

## 已修判定

`全员+交叉核对` 等旧「全员…」写法按日期 curation：2026-11-05 前只匹配历史五人、之后匹配六人；`全员六人` 仅六人；`全员五人` 与 `全职能` 只匹配历史五人。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-resources.tsx`、`tests/client/ux/company-resources.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1225 的回归测试）运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1225"` 实测 1 failed | 22 skipped (23)（旧全员写法未匹配；且扩编日前应有五人分档）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-resources.spec.ts -t "BUG-1225"` 实测 1 passed | 22 skipped (23)；同批受影响 spec 与 typecheck/lint/dup 绿，`pnpm test` 全量 5096 passed。
- 提交：commit 71b54bc905da6ab98d936a7066a9398a28af7366
