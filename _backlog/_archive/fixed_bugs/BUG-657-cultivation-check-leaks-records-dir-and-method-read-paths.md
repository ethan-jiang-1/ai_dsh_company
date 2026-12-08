---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-657：`/cultivation check|revoke` 的「记录目录不可达」把绝对路径写进回执；读方法失败还拼原始 errno

> 严重级别：P2（用户可见回执泄漏主机绝对路径：记录目录、方法 `SKILL.md` 路径；写入失败家族第八处站点）｜发现：2026-12-09｜状态：已修｜审查：agent — 单测守卫 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `3cd9f17c`（check/revoke 去路径）

## 症状

工作区 `cultivation/records` 读不到时：

```
失败 | cultivation | 记录目录不可达：<home>/company-workspace/.dsh-company/cultivation/records
```

`revoke` 的同款守卫也带 `<home>` 绝对路径；此外 `check` 在逐条读方法失败时把原始 errno 拼进回执：
`（读方法 <slug> 失败：EACCES: permission denied, open '<home>/company/methods/…/SKILL.md'）`。

## 运行面

`packages/company-pack/src/host/cultivation/cultivation.ts`（`commandCheck`、`commandRevoke` 的目录可达性守卫、逐条读方法的 catch）。

## 复现

```sh
npx vitest run tests/host/cultivation/cultivation-command.spec.ts   # BUG-657 用例在本机复现同一形状
# 真浏览器：把 records 目录 chmod 000 后跑 /cultivation check
```

## 根因与证据

三处直接把内部值拼进 `t(...)`：两处 `recordsDir`（绝对路径）、一处 `(error as Error).message`（errno 原文）。
BUG-647/648/650/651/652/653/656 已把「写入失败」与「存法术语」收口，但 **check/revoke 的读取侧守卫** 没接上。

## 失败类与同类排查

- 失败类：#2 文案/内部细节泄漏（同族第八处）。
- 同类排查：`/cultivation archive|purge` 的目录守卫走同一 `loaded.reachable` 判定——本轮一并改为无路径文案；
  `listMethods` 失败仍 `throw`（走命令边界的 errno 归一，但措辞是"写入失败"，见下条已知限制）。

## 修复方案与范围

两处「记录目录不可达」改为带相对位置与动作建议的无路径文案；逐条读方法失败改用 `cultivationFailureReason(error, t)`
（与 BUG-648 同一归一，只留 errno 码/错误类名）。

## 已修判定

- `tests/host/cultivation/cultivation-command.spec.ts` 的 BUG-657 用例：源内不再出现 `记录目录不可达：${recordsDir}`
  与 `读方法 ${slug} 失败：${(error as Error).message}`；`cultivationFailureReason` 对带路径的 EACCES 只给码；
- 真浏览器：records 目录不可读时回执为「记录目录不可达（`.dsh-company/cultivation/records` 读不到）：请检查该目录权限…」；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 已知限制（未在本卡修）

`listMethods` 抛错时仍走命令边界的兜底归一，措辞是「写入培养数据失败」——读失败说成"写入"不精确；属 BUG-649 同族的措辞问题，
留待下一轮确认是否单列。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command.spec.ts`
- 红：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 绿：`npx vitest run tests/host/cultivation/cultivation-command.spec.ts`
- 提交：commit 3cd9f17c

红 = 源内仍有两处 `记录目录不可达：${recordsDir}` 与一处 `读方法 ${slug} 失败：${(error as Error).message}`；
绿 = 三处全部改为无路径文案 + `cultivationFailureReason`，且该函数对带 `<home>` 路径的 EACCES 只返回 errno 码。
`pnpm test` 344 文件 3577 用例、typecheck/lint/dup/verify 全绿。
