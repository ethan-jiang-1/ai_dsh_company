---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-885：BUG-837 修复残留——`blockedCodes` 只认 5 个 code，外层 schema 损坏的 bundle 仍被内层合法 v3 抢锚

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3

## 症状
外层 `.dsh-company/bundle.json` 是 schema 损坏（`missing-created-at` / `bad-created-at` / `missing-pack` / `bad-run-bundle`），内层 child 有合法 v3 bundle（有 `kb/`）。`resolveCompanySessionRoot({cwd: child})` 返回 **child**，而不是外层受阻根；同时 `readBundleManifestState(outer)` = `corrupt`。`pack.name` 不匹配（`pack-mismatch`）也漏，因为 `validateBundleManifestValue(parsed)` 没传 `expectedPack`。→ 外层停写/根锚点被绕开，inner 可写。

## 运行面
`host`（`packages/company-pack/src/host/workspace/session-company-root.ts:40-48`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveCompanySessionRoot } from './packages/company-pack/src/host/workspace/session-company-root.ts'
import { readBundleManifestState } from './packages/company-pack/src/host/run-bundle/bundle-manifest.ts'
const base = realpathSync(mkdtempSync(join(tmpdir(), 'w2-outer-corrupt-')))
for (const [label, outerManifest] of [
  ['missing-createdAt', { v: 3, id: 'ok' }],
  ['bad-createdAt', { v: 3, id: 'ok', createdAt: 'yesterday', pack: { name: 'x', version: '1' }, runBundle: { schema: 1 } }],
  ['missing-pack', { v: 3, id: 'ok', createdAt: '2026-01-01T00:00:00.000Z', runBundle: { schema: 1 } }],
  ['bad-run-bundle', { v: 3, id: 'ok', createdAt: '2026-01-01T00:00:00.000Z', pack: { name: 'x', version: '1' }, runBundle: { schema: 2 } }],
]) {
  const outer = join(base, label); const child = join(outer, 'child')
  mkdirSync(join(outer, '.dsh-company'), { recursive: true }); writeFileSync(join(outer, '.dsh-company/bundle.json'), JSON.stringify(outerManifest))
  mkdirSync(join(child, '.dsh-company', 'kb'), { recursive: true }); writeFileSync(join(child, '.dsh-company/bundle.json'), JSON.stringify({ v: 3, id: 'c', createdAt: '2026-01-01T00:00:00.000Z', pack: { name: 'x', version: '1' }, runBundle: { schema: 1 } }))
  const res = resolveCompanySessionRoot({ cwd: child })
  console.log(label, 'outerState=', readBundleManifestState(outer)?.status, '-> root=', res.root === outer ? 'OUTER(blocked)' : res.root === child ? 'CHILD(bypassed)' : res.root, 'source=', res.source)
}
rmSync(base, { recursive: true, force: true })
EOF
```
实跑输出：
```text
missing-createdAt outerState= corrupt -> root= CHILD(bypassed) source= session
bad-createdAt outerState= corrupt -> root= CHILD(bypassed) source= session
missing-pack outerState= corrupt -> root= CHILD(bypassed) source= session
bad-run-bundle outerState= corrupt -> root= CHILD(bypassed) source= session
```

## 根因与证据
- `packages/company-pack/src/host/workspace/session-company-root.ts:46-48`：`blockedCodes = new Set(['not-object','bad-version','unsupported-version','unsupported-exact-version','bad-id'])` 少了 `missing-created-at`、`bad-created-at`、`missing-pack`、`bad-run-bundle`（以及 `pack-mismatch`）。
- 单源判据：`host/run-bundle/bundle-manifest.ts:238-239` 与 `host/fs/safe-file.ts:216` 都是「任何 `!validation.ok && legacyVersion === undefined` 即 corrupt/停写」——两边不一致。
- BUG-837 的已修判定明写「与停写判据一致，无死代码分支」，实际未一致；现有 spec 只覆盖 v1 / bad-id / 目录 / 软链。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（配置 / 组合）与 `#12`（契约门禁）。
- 同类排查：`blockedCodes` 与 `validateBundleManifestValue` 的 code 集合、`expectedPack` 的传入；`BUG-837` 已修但漏了这些分支（不是重复，是残留）。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`isUnsupportedOrUnparseableBundle` 改用与 `bundle-manifest.ts`/`safe-file.ts` 同一判据（`!validation.ok && legacyVersion === undefined` → blocked），并传 `expectedPack`；补四个 code 的负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（外层 corrupt 停写锚点被 inner 绕过）。

## 已修判定
- 上面四个外层损坏的 case `resolveCompanySessionRoot` 都锚回 outer（blocked）；正常 v3 外层仍锚 outer；既有 BUG-837 正例不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/session-company-root.ts`、`tests/host/workspace/session-company-root.spec.ts`
- 红：修复前 `pnpm test tests/host/workspace/session-company-root.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/workspace/session-company-root.spec.ts` 通过（绿）。
- 提交：commit e3c3eecaed503513db6d3fa0a227c1b0cb8db7a3
