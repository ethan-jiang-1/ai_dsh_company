---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-712：`/cultivation check` 只对当前角色对账并静默吞掉 `--role`：CEO 刚 enact 的 cfo/cmo 规矩从未核对却报「一致（0 条）」

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— d-f-g1-blind-review 4+2 blocker 已逐条收口（208b4e7f）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

CEO 会话 `/cultivation enact cfo ...` + `enact cmo ...` 后：`check` 报「ceo 方法层与已采纳记录一致（0 条）」，两条 cross-role adopted 记录从未被核对；`check --role=cfo` 与 `check` 逐字相同（静默忽略 `--role`）；手动删掉 `methods/cfo` 后 CEO check 仍绿；只有 CFO 会话 check 才能发现「记录缺方法」。

## 运行面

host/cultivation（command dispatch + `commandCheck`）。

## 复现

```sh
./node_modules/.bin/tsx runtime/tmp/e2e-2026-12-14/cultivation-hunt/repro.ts
```

关键输出（§5）：CEO check 两次「一致（0 条）」；删 cfo 方法后 CEO 仍绿；CFO check 报缺方法。

## 根因与证据

1. `cultivation.ts:390-392` 的 dispatch 不把 tokens 传给 check；`:1190` 的 `commandCheck` 无参数。
2. `:1207/1235/1244-1245` 只按 `face.role` 过滤 adopted 记录与 live 方法；人侧 `enact --role` 产生的 cross-role 记录被排除。
3. `revoke`/`verify` 支持 `--role`，check 不支持且不报错，用户会以为核对了。

## 失败类与同类排查

- **失败类**：#13 对账口径单侧；#10 命令行静默吞参数。
- **同类排查**：`archive`/`purge` 也不看 cross-role；HQ 规矩库的 adopted 列表；`/cultivation check` 的文案「一致（0 条）」。

## 修复方案与范围

- **改动面**：`cultivation.ts`：check 接受 `--role`/全角色模式（至少不静默吞），对账跨角色 adopted 记录与 live 方法；回执区分“本角色”与“全公司”。
- **不改面**：单角色 check 的合法语义；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 对账漏报让“检查通过”失去意义。

## 已修判定

- `check --role=cfo` 真核 cfo；CEO 全量 check 能发现 cfo/cmo 的 adopted 记录缺方法；不认的参数明确报错。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-storage.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：把本卡的迁移 symlink/slug 文法/重复键收敛/归档跳过/跨角色 check 任一处退回 → 该 spec 对应断言红 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/cultivation/cultivation-regressions.spec.ts` 全绿
- 提交：commit 2704e0a0
