---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1144：`release --stamp` 无条件写 `manifest.dirty = false` 且全脚本零 flag 校验 → 脏树可拿到 READY

> 严重级别：P1（发布溯源失真）｜发现：2026-12-24｜状态：已修（87eb42422d87941c091537183dbf944966b34163）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 fbb98713）— PASS（blocker 0；首轮 1 blocker 边界修复于 5476fe88，两轮新 blocker 修复于 6bb9d45c/fbb98713 复核清零；主修复 87eb4242）
>
> **留痕**：commit 87eb42422d87941c091537183dbf944966b34163
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`stamp()` 先 `sourceCheck()`（`allowDirty` 来自 `has('--allow-dirty')`，而该 flag 不在 `--help` 里、也没有 `exitOnUnknownFlags` 拦它），然后无条件 `manifest.dirty = false`。唯一按真实工作树算 `dirty` 的是 `writeManifest()`，而 `--stamp` 不走它。于是「manifest 记录的是脏树」这条 `readinessProblems` 判据可被绕过：脏工作树（含未提交的 `checks/`、`tests/`、`tools/lib/dev` 等不在源指纹/管线指纹内的面）也能拿到 `READY`。同脚本还把未知/拼错 flag 静默接受，`mode` 兜底为 `check`（`pnpm release --stemp` 静默跑 `--check`）。

## 运行面
tools/release（release.ts）＋ tools/lib/release（readiness.ts）

## 复现
```sh
grep -n "exitOnUnknownFlags\|allowDirty = has\|manifest.dirty = false\|const mode" tools/release/release.ts
grep -n "rec.dirty" tools/lib/release/readiness.ts
# 实测输出：
# 72:const allowDirty = has('--allow-dirty')          ← 静默接受，不在 --help
# 429:  manifest.dirty = false                        ← 无条件
# 470:const mode = has('--all')                       ← 三元兜底 check
# 105:  if (rec.dirty !== false) problems.push('manifest 记录的是脏树（…）')
# （grep -c exitOnUnknownFlags tools/release/release.ts → 0）
```
写盘路径未实跑（`--stamp` 会改 `_dist/release-manifest.json`）；判据 = 上述代码路径 + flag 接受性。

## 根因与证据
`tools/release/release.ts:416-431`：`stamp()` 把 `manifest.dirty` 当成「只挪 gitSha」的附带字段写成 `false`；`:340` 的 `dirty: worktreeDirtyForManifest() !== ''` 才是真判据，但 `--stamp` 不经过；`:66-72` 只有 `has` / `valueOf`，无 `exitOnUnknownFlags`（仓内其它 7 个 CLI 都有，`tests/checks/meta-gate-fail-closed.test.ts` 自称守这条）；`tools/lib/release/readiness.ts:105` 的 `dirty !== false` 守卫因此可被伪造。

## 失败类与同类排查
发布判据可被静默绕过（[failure classes](../../../tests/failure-classes.md)）。同类：`tools/release/*` 其它入口的 flag 白名单、`tools/lib/release/pin-transaction.ts` 的原子性与回滚。

## 修复方案与范围

实际落地（commit 87eb42422d87941c091537183dbf944966b34163）：release.ts 接入 exitOnUnknownFlags（boolean 白名单 + --bump valueFlags；未知/拼错 flag exit 2）；stamp() 用 worktreeDirtyForManifest() !== "" 写真实 dirty。


## 已修判定
脏工作树下 `pnpm release --stamp` 不会把 manifest 记成 `dirty: false`；未知 / 拼错 flag 一律 exit 2。

## 修复证据

- 改动面：`tools/release/release.ts`、`tests/repo/release/docs-only.spec.ts`、`tests/checks/round7-r8-ops.test.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1144 的回归测试）运行 `pnpm exec vitest run tests/repo/release/docs-only.spec.ts` 实测非零退出（release --stamp 无条件写 dirty=false，全脚本无 exitOnUnknownFlags（拼错 flag 静默跑 check））
- 绿：修复后运行同一条 `pnpm exec vitest run tests/repo/release/docs-only.spec.ts` 实测通过（docs-only.spec.ts 全绿（源码断言）+ round7-r8-ops.test.ts BUG-1144 用例（--stemp exit 2））
- 提交：commit 87eb42422d87941c091537183dbf944966b34163
