---
status: 已修
severity: P0
opened: 2026-12-22
---

# BUG-991：validateCompanyHome 遗漏 profiles/skills/attachments/duty-workspace 等权威子目录

> 严重级别：P0（阻断）｜发现：2026-12-22｜状态：已修（ddc9f80d）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent（独立盲审）— 拦截 g-b1 manifest.net 回退与 fix-evidence -c 误伤后修复复验通过
>
> **留痕**：commit ddc9f80d

## 症状
`validateCompanyHome` 仅检查 `company`/`storages`/`sessions` 三个子目录，放行 `profiles`、`skills`、`attachments`、`duty-workspace` 作为公司盘工作区锚点。

## 运行面
host（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# G1 validateCompanyHome profiles: { ok: true }
# G1 validateCompanyHome skills: { ok: true }
# G1 validateCompanyHome attachments: { ok: true }
# G1 validateCompanyHome duty-workspace: { ok: true }
```

## 根因与证据
第 660 行硬编码权威子目录列表不完整（遗漏培养 `profiles/`、技能 `skills/`、附件 `attachments/`、值班 `duty-workspace/`、`llm-deepseek/`、`liveshare/`、`logs/`、`cache/`）。第四轮候选复核确认。

## 失败类与同类排查
安全围栏 / 权威目录隔离缺失（P0）。

## 修复方案与范围
补齐全部 DSH_HOME 权威子目录列表（并尽量从共享常量源派生防漂移）。

## 已修判定
对上述四个子目录调用 `validateCompanyHome` 均返回 `{ ok: false }`。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bootstrap.ts`、`packages/company-pack/src/host/fs/safe-file.ts`
- 红：补齐前 `pnpm exec vitest run tests/host/run-bundle/bootstrap.spec.ts` BUG-991 失败（放行 profiles/skills/attachments/duty-workspace 及 /var 别名子路径）
- 绿：补齐权威子目录并修 canonicalRealPath 祖先回溯后 `pnpm exec vitest run tests/host/run-bundle/bootstrap.spec.ts` 绿
- 提交：commit ddc9f80d
