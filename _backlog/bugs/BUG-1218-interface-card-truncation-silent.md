---
status: 修复就绪
severity: P1
opened: 2026-12-27
---

# BUG-1218：interface.md 读至 120 行上限（eof=false）被当「没有名片」静默丢卡，无截断边界

> 严重级别：P1（静默丢内容：与已修 BUG-1190 同族，半份 interface 被当不存在）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

多节点四桶里每位高管的 `interface.md` 只读 `INTERFACE_CARD_READ_LIMIT`（120 行）；读到 eof=false 时 `company-hq` 的表达式 `res.ok && res.eof ? parseRoleInterfaceCard(res.text) : null` 把整张卡静默变 null（当「没有名片」），`interfaceCards` 也没留截断边界，UI 无任何提示。与 BUG-1190 的 company.md 截断同族。

## 运行面

client HQ：高管 interface 名片读取（`interfaceCards`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/ux/company-hq-round3.spec.tsx -t "BUG-1218" --reporter=verbose
# 修复前（红）：interface.md eof=false（120 行上限）被当无名片 → 整张卡消失、无 boundary；修复后（绿）：仍出名片 + truncated 提示。

cd "$(git rev-parse --show-toplevel)"
grep -n "INTERFACE_CARD_READ_LIMIT" packages/company-pack/src/client/contract/read-limits.ts
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:630-632`：`res.ok && res.eof ? parseRoleInterfaceCard(res.text) : null`（eof=false 走 null）。
- `packages/company-pack/src/client/contract/read-limits.ts:28`：`INTERFACE_CARD_READ_LIMIT`（120）。
- 对照 BUG-1190 的修法（`CharterLoadState.charterTruncated`）。

## 失败类与同类排查

失败类 9 / 边界静默；同族 BUG-1190。去重：不同文件（interface.md vs company.md/policy）。

## 最低层下沉

client Slot 级（HQ 多节点 interface 读取 effect）。载体：`tests/client/ux/company-hq.spec.ts` + 探针。

## 修复方案与范围

eof=false 时不丢卡：用已读前缀渲染并显示截断边界；`interfaceCards` 加 truncated 状态 / 文案。

## 已修判定

120+ 行 interface.md：名片仍出现（带截断提示），不得变空；完整文件照旧。
