---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1143：`prune-runtime --prune-unregistered` 删除集无年龄门槛，保护只靠 tracked markdown 的子串巧合

> 严重级别：P1（备份/凭据文件可被误删）｜发现：2026-12-24｜状态：已修（fbb987136e9bc4b44857a98e7596b0e94a453211）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 fbb98713）— PASS（blocker 0；首轮 1 blocker 边界修复于 5476fe88，两轮新 blocker 修复于 6bb9d45c/fbb98713 复核清零；主修复 87eb4242）
>
> **留痕**：commit fbb987136e9bc4b44857a98e7596b0e94a453211
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
fail-open 删除判据 + 巧合式保护（[failure classes](../../../tests/failure-classes.md)）。同类排查：其它「按文档提及判断是否可删/可改」的脚本（`tools/repo/e2e-clean.ts`、`tools/lib/core/prune-runtime.ts` 的登记槽位表）。

## 修复方案与范围

实际落地（commit fbb987136e9bc4b44857a98e7596b0e94a453211）：prune-runtime 未登记顶层项：显式保护名单（backups/deploy/credentials/secrets）跳过 + 最小年龄门槛（--unregistered-days 默认 30）；referenced 改 markdownReferencesPath 路径边界（仅后边界 (?![A-Za-z0-9_-])，前边界不限，真实仓 214 token old→new 0 回归）；runtime-layout FIXTURE_ALLOW 补测试夹具。


## 已修判定
`runtime/backups` 与 `runtime/deploy` 在任何文档措辞变化下都不会进入 `--prune-unregistered --apply` 的删除集；未登记项删除前必须有年龄门槛或显式 allowlist 命中。

## 修复证据

- 改动面：`tools/lib/core/prune-runtime.ts`、`tools/repo/prune-runtime.ts`、`tests/repo/structure/prune-policy.spec.ts`、`tests/repo/structure/runtime-layout.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1143 的回归测试）运行 `pnpm exec vitest run tests/repo/structure/prune-policy.spec.ts` 实测非零退出（未登记项 days:0 无年龄门槛、backups/deploy 只靠 md 子串巧合保护（新 helper 缺失））
- 绿：修复后运行同一条 `pnpm exec vitest run tests/repo/structure/prune-policy.spec.ts` 实测通过（prune-policy.spec.ts 全绿（保护名单/最小年龄/路径边界引用；runtime-layout 守卫绿））
- 提交：commit fbb987136e9bc4b44857a98e7596b0e94a453211
