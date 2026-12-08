---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-647：只读工作区下 `/cultivation correct` 把 Node 原始错误串 + 绝对路径 + 临时文件名渲染进用户回执

> 严重级别：P2（用户可见回执里夹英文 errno、主机绝对路径与内部临时文件名；无行动建议）｜发现：2026-12-09｜状态：已修｜审查：agent — 真浏览器只读盘复跑 + 用例
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `7cf97bb3`（写入 errno 归一）

## 症状

把工作区的 `cultivation/records` 置为不可写后执行 `/cultivation correct …`，回执是：

```
失败 | cultivation | EACCES: permission denied, open '<home>/company-workspace/.dsh-company/cultivation/records/20261209-024154-m6u5.md.<uuid>.tmp'
```

三处都不该出现在产品面：① 未本地化的英文 errno；② **主机绝对路径**；③ 内部临时文件名（含 UUID）。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts`（`cultivationCommandHandler` 的错误边界）。

## 复现

```sh
# 1) 起一个隔离实例并拿到 URL（--keep 保留）
npx tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --keep

# 2) 把该实例工作区的记录目录置为不可写（<instance> 取日志里打印的 runtime/tmp/ui-scene-*）
bash -c 'R=$(ls -d runtime/tmp/ui-scene-*/*/company-workspace/.dsh-company/cultivation/records | tail -1); chmod a-w "$R"'

# 3) 连上实例，在公司会话里发：/cultivation correct 只读盘写入失败验证 :: 验证失败态文案
npx tsx runtime/tmp/explore/AB0-write-fail.ts   # 探针脚本（SEEDED_URL 指向该实例）

# 4) 复原
bash -c 'R=$(ls -d runtime/tmp/ui-scene-*/*/company-workspace/.dsh-company/cultivation/records | tail -1); chmod u+w "$R"'
```

## 根因与证据

命令边界 `cultivationCommandHandler` 只把三类 typed error 转成可读回执（`UnsafeCultivationPathError`、
`UnsafeCompanyPathError`、`CompanyWriteBlockedError`），其余**原样 rethrow**；文件系统写入失败（`EACCES`/`ENOSPC`/
`EROFS`）不属于这三类，于是 Node 的原始 `Error.message` 一路冒到命令面并进回执。

旁证：同一命令面的其它失败（记录不存在、验证缺依据、子命令未知）都走 `t(zh, en)` 本地化文案；
只有"写入失败"这条路径绕过了它。

## 失败类与同类排查

- 失败类：#2 client/host UI 文案（内部细节泄漏）、#6 工具链（只读盘场景没进夹具）。
- 同类排查：`/deliverables audit`、`/prd check`、`/cultivation adopt` 的失败回执都已本地化且不带路径（本轮逐一验过）；
  `revoke`/`archive`/`purge` 的删除失败走同一 catch，本卡一并覆盖。

## 修复方案与范围

新增纯函数 `cultivationWriteErrnoText(error, t)`：只认 `EACCES/EPERM/EROFS/ENOSPC/EDQUOT`，给本地化的一句话建议，
**不回显路径**；命令边界在既有三类之后接住它。其它未知异常仍原样抛出（保持 fail-loud，不被"友好文案"盖住真实 bug）。

## 已修判定

- 只读工作区下同一命令的回执变为「写入培养记录失败（EACCES）：工作区目录不可写或磁盘已满。修好权限/空间后重试。」
  （无路径、无临时文件名）；
- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-647 用例覆盖三种写入 errno + 三种非写入输入（返回 `undefined`）+ 命令边界接线；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 7cf97bb3

红 = 把 `cultivationWriteErrnoText` 从命令边界去掉后，只读工作区下的回执是
`EACCES: permission denied, open '<home>/…/records/2026…md.<uuid>.tmp'`（英文 errno + 绝对路径 + 临时文件名）；
绿 = 用例覆盖三种写入 errno（含"不回显路径/临时文件名"断言）与三种非写入输入（返回 `undefined`，保持 fail-loud），
真浏览器只读盘复跑回执为「写入培养记录失败（EACCES）：工作区目录不可写或磁盘已满。修好权限/空间后重试。」
`pnpm test` 344 文件 3564 用例、typecheck/lint/dup/verify 全绿。
