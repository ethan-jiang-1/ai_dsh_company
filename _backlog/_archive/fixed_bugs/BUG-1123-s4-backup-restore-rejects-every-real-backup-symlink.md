---
status: 已修
severity: P0
opened: 2026-12-23
---

# BUG-1123：backup-local.sh + restore-local.sh 100% 拒绝每一份真实 S4 备份（node-entry.ts 建软链）

> 严重级别：P0（阻断）｜发现：2026-12-23｜状态：已修（ab488e9e）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：2682e7f4 (3 BLOCKERs + NITs fixed: restore-local.sh RESTORING=0 guard & per-item exit aggregation & real failing-mv rollback test; host-observability/dev-instance/dev-tab-diag opposite-quote credential redaction & authority-bounded URL_USERINFO; team.ts try/finally around hubServer.close(); feedback-trace Basic prose non-FP & JSON Cookie; non-vacuous BUG-1132 assertion; BUG-1123 sibling survival check)
>
> **留痕**：commit ab488e9e
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`node-entry.ts` 在 6 个持久 `*-home` 卷内创建 `profiles/company/node_modules/dsh-company-pack` 软链，`backup-local.sh` 原样打包进 tar，而 `restore-local.sh`（`BUG-847` 后）无条件拒绝任何软链归档项，导致所有真实 S4 备份永远无法恢复。

## 运行面
tools（deploy）

## 复现
```sh
grep -n 'symlinkSync\|tar czf\|refusing archive entry with symlink' tools/deploy/node-entry.ts tools/deploy/backup-local.sh tools/deploy/restore-local.sh
# node-entry.ts:86,90 建目录软链；backup-local.sh:66 tar czf 原样打包；restore-local.sh:79 拒绝任何软链
```

## 根因与证据
`tools/deploy/node-entry.ts`（行 86,90）、`tools/deploy/backup-local.sh:66`、`tools/deploy/restore-local.sh`（行 74-80,128-131）（另 `S4_CLOUD=1` 漏备份 `caddy-data`/`caddy-config` 卷）。

## 失败类与同类排查
备份↔恢复契约分裂 / 模拟漂移（RE-51 Ch.04：`deploy-scripts.test.ts` 用纯文件 mock 归档从未测真实卷布局）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`backup-local.sh` 排除可重建包软链（`--exclude='profiles/company/node_modules/dsh-company-pack'`，启动时由 `node-entry.ts` 重建）并在恢复往返测试中使用真实卷布局。

## 已修判定
用真实 `node-entry.ts` 卷布局执行 `backup-local.sh` → `restore-local.sh --yes` 成功往返且无任意软链逃逸。

## 修复证据

- 改动面：`tools/deploy/backup-local.sh`、`tests/checks/deploy-scripts.test.ts`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/deploy-scripts.test.ts` backup-local.sh 原样打包 node-entry.ts 的 dsh-company-pack 软链导致 restore-local.sh 100% 拒绝真实备份
- 绿：修复后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/deploy-scripts.test.ts` 10/10 passed（--exclude 排除可重建软链，真实布局往返成功且同级 package.json 完好）
- 提交：commit ab488e9e
