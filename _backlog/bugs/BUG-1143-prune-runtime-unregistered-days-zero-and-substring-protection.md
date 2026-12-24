---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1143：`prune-runtime --prune-unregistered` 删除集无年龄门槛，保护只靠 tracked markdown 的子串巧合

> 严重级别：P1（备份/凭据文件可被误删）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`--prune-unregistered` 给每个未登记顶层项造 `days: 0` 候选，`selectPrunable` 的新鲜度保护只在 `effectiveDays > 0` 时生效，于是未登记项**不看年龄**即可删。唯一的保护是 `referenced`：把全仓 tracked markdown 拼成一段文本后做 `mdText.includes(relPath)` 子串匹配。实测 dry-run 判定可删 4585 项 / 1441.6M，其中 `runtime/backups`（694M，升级前整 home 备份）与 `runtime/deploy`（含 `s4-local.env` 真 token 与 `backups/`，`restore-local.sh` 缺它即 exit 1）只因为 9 篇 markdown 里出现过这两个字符串才留在 `referenced`——任何一次改写或归档这些文档，下一次 `--apply` 就会无声删掉备份与凭据。

## 运行面
tools/repo（prune-runtime）＋ tools/lib/core（prune-runtime）

## 复现
```sh
node --import tsx/esm tools/repo/prune-runtime.ts --prune-unregistered | head -3
node --import tsx/esm tools/repo/prune-runtime.ts --prune-unregistered | tail -2
git ls-files '*.md' | xargs grep -ln 'runtime/backups\|runtime/deploy' | head -10
du -sh runtime/backups runtime/deploy
# 实测输出：
#   候选 4680 · 可删 4585（1441.6M）· 留 95
#   留人原因：referenced×43 · fresh×52        （dry-run：确认后加 --apply 执行）
#   _backlog/_archive/research/remote-agent-file-collaboration/2026-12-19-s4-local-docker.md … 等 9 篇
#   694M runtime/backups    228K runtime/deploy
```

## 根因与证据
`tools/lib/core/prune-runtime.ts:32-35`：`if (effectiveDays > 0 && !(entry.mtimeMs < cutoff))` —— `days: 0` 直接跳过新鲜度判断；`tools/repo/prune-runtime.ts:162-166` 给未登记项硬编码 `days: 0`；`:87` 的 `referenced: mdText.includes(relPath)` 是子串匹配而非路径 allowlist，命中与否取决于无关文档的措辞。

## 失败类与同类排查
fail-open 删除判据 + 巧合式保护（[failure classes](../../tests/failure-classes.md)）。同类排查：其它「按文档提及判断是否可删/可改」的脚本（`tools/repo/e2e-clean.ts`、`tools/lib/core/prune-runtime.ts` 的登记槽位表）。

## 修复方案与范围
未登记顶层项必须有显式 allowlist（备份 / 部署 / 凭据类永不删），其余要求最小年龄；`referenced` 改为解析真实链接目标而非子串；`--apply` 前打印将被删的顶层项并要求确认。

## 已修判定
`runtime/backups` 与 `runtime/deploy` 在任何文档措辞变化下都不会进入 `--prune-unregistered --apply` 的删除集；未登记项删除前必须有年龄门槛或显式 allowlist 命中。
