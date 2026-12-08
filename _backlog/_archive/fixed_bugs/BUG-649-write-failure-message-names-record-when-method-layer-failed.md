---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-649：采纳/撤回失败时提示「写入培养记录失败」，实际失败的是方法层——用户会误判是哪一半没写成

> 严重级别：P2（文案精确性：同一层接住记录写入与方法层写入，却统一说成"记录"，用户会误判失败面）｜发现：2026-12-09｜状态：已修｜审查：agent — 真浏览器采纳失败复跑 + 用例
>
> 本卡由 BUG-647 的通用文案派生；按仓内 severity 闭集记为 P2（兜底文案把两个失败面说成一个）。

> **留痕**：commit `6900600d`（写入失败文案精度）

## 症状

把方法层置为只读后，在高管班子点「采纳」：错误区显示

```
写入培养记录失败（EACCES）：工作区目录不可写或磁盘已满。修好权限/空间后重试。
```

但这次失败的是**方法层**（`methods/<role>/<slug>/SKILL.md`）的写入，记录本身没被写；文案会让人以为记录写坏了，
进而怀疑"是不是要重提一遍"。邮箱（记录盘只读）场景与它同文案，无法区分。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts`（`cultivationWriteErrnoText`，BUG-647 引入）。

## 复现

```sh
npx tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep
# 先造记录（会话里 /cultivation correct …），再把方法层置只读：
bash -c 'M=$(ls -d runtime/tmp/ui-scene-*/*/company/methods | tail -1); chmod -R a-w "$M"'
# 在对应角色的会话里进 HQ → 高管班子 → 点「采纳」
npx tsx runtime/tmp/explore/AD1-ui-adopt-ro.ts
```

## 根因与证据

BUG-647 的归一函数只有一句文案，面向"记录写入"；而它同时接住方法层写入（`adopt` 部署方法、`revoke` 删方法）。
措辞把"哪一半"说死在了记录上。

## 失败类与同类排查

- 失败类：#2 文案/语义精度。
- 同类排查：`revoke` 已有独立文案（BUG-648 归一为「目录不可写或磁盘已满（EACCES）」），不受影响；
  `correct` 只有记录写入，原文案本身没错；只有"共用这一句"的 adopt 场景会误导。

## 修复方案与范围

文案改为「写入培养数据失败（{code}）：工作区或方法层目录不可写、磁盘已满。修好权限/空间后重试。」
（en 同步），保留 `EACCES` 码与"不回显路径"的约束。

## 已修判定

- 采纳失败时错误区文案为「写入培养数据失败（EACCES）：工作区或方法层目录不可写、磁盘已满…」；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-647 用例同步断言新措辞；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 6900600d

红 = 断言新措辞后旧文案（「写入培养记录失败…工作区目录不可写」）不满足；绿 = 新文案
「写入培养数据失败（EACCES）：工作区或方法层目录不可写、磁盘已满…」通过。
真浏览器：只读方法层下点「采纳」→ 错误区显示新文案且 `hasPath=false`（无 `/Users/`）；`pnpm test` 344 文件 3566 用例全绿。
