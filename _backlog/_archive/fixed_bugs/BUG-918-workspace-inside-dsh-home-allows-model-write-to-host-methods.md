---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-918：validateCompanyHome 未拒 workspace 位于 DSH_HOME 之内——选在 DSH_HOME/company 时围栏放行模型写 host 权威 methods/identity

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 76c86465470eb2a8ca2759e7708ba0d289493c73

## 症状
`validateCompanyHome(dshHome, dshHome/company)` 返回 `{ok:true}`（只查「等于/包含 DSH_HOME」，没查「被 DSH_HOME 包含」）。此时 workspace 锚点 = `<DSH_HOME>/company`，而 host 权威目录 `<DSH_HOME>/company/methods`（公司级方法层）、`<DSH_HOME>/company/identity` 就在锚点内：`fenceVerdict` 对 `methods/ceo/x/SKILL.md`、`identity/foo.json` 都返回 `{kind:"allow"}`（不在 `HOST_OWNED_WRITE_FILES` / `HOST_OWNED_WRITE_DIRS` 的判据里）。模型用普通 write 工具就能改公司级方法层与身份权威。

## 运行面
`host`（`packages/company-pack/src/host/run-bundle/bootstrap.ts:656-660`；`host/fs/workspace-fence-rules.ts:344-370` 的 hostOwned 判据）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateCompanyHome } from './packages/company-pack/src/host/run-bundle/bootstrap.ts'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
const base = mkdtempSync(join(tmpdir(), 'lead-dshhome-'))
const dshHome = join(base, 'dsh'); const ws = join(dshHome, 'company')
mkdirSync(join(ws, '.dsh-company'), { recursive: true })
mkdirSync(join(ws, 'methods', 'ceo', 'x'), { recursive: true })
console.log('validateCompanyHome =', JSON.stringify(validateCompanyHome(dshHome, ws)))
console.log('fence write methods =>', JSON.stringify(fenceVerdict({ tool: 'write', args: { file_path: 'methods/ceo/x/SKILL.md' }, cwd: ws, anchorRoot: ws, allowedRoots: [], isCompanySession: true, denyWhenUnanchored: true })))
console.log('fence write identity =>', JSON.stringify(fenceVerdict({ tool: 'write', args: { file_path: 'identity/foo.json' }, cwd: ws, anchorRoot: ws, allowedRoots: [], isCompanySession: true, denyWhenUnanchored: true })))
rmSync(base, { recursive: true, force: true })
EOF
```
实跑输出：
```text
validateCompanyHome = {"ok":true}
fence write methods => {"kind":"allow"}
fence write identity => {"kind":"allow"}
```

## 根因与证据
- `packages/company-pack/src/host/run-bundle/bootstrap.ts:656-660`：`if (canonicalKey === homeKey) ...`、`if (isAncestor(canonicalKey, homeKey)) ...`（「workspace 不能等于/包含 DSH_HOME」）——没有反向 `isAncestor(homeKey, canonicalKey)`。
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:344-370`：`hostOwnedWorkspaceWrite` 只认 `.dsh-company/...` 内的 host 文件与 `overrides/records/recordsArchive/signoffs` 目录；`methods/`、`identity/` 不在判据里。
- 这些是 host 权威：`company/methods/<role>/<slug>/SKILL.md`（`host/cultivation/cultivation.ts:12` 的「方法层」）、`<DSH_HOME>/company/identity`（bundle 身份备份）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（子进程 / 沙箱）与 `#10`（配置 / profile / 组合）。

- 同类排查：其它 `validateCompanyHome` 调用方（`runtime-guard.ts` 启动检查）同判据；`isDangerousRoot` 只挡根/OS home/系统临时根。属第二轮 plan §6 末 P2 候选（「validateCompanyHome 不拒 workspace 位于 DSH_HOME 之内」），本轮实跑确认围栏 allow 并升 P1。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`validateCompanyHome` 补反向包含判据（workspace 不得位于 DSH_HOME 之内，或至少不得与 `company/methods`、`company/identity` 重叠）；或把 `<DSH_HOME>/company` 树纳入 hostOwned 判据。补「workspace=DSH_HOME/company → validateCompanyHome 红」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `validateCompanyHome` 返回 ok:false；workspace 在 DSH_HOME 之外时行为不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bootstrap.ts`、`tests/host/run-bundle/bootstrap.spec.ts`
- 红：修复前 `pnpm test tests/host/run-bundle/bootstrap.spec.ts` 的 BUG-918 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/run-bundle/bootstrap.spec.ts` 通过（绿）。
- 提交：commit 76c86465470eb2a8ca2759e7708ba0d289493c73

- 修正（同轮）：`validateCompanyHome` 的反向包含收窄为「与 host 权威目录重叠（`company` / `storages` / `sessions`）」——原 blanket 拒「workspace 位于 DSH_HOME 之内」会打破 `createTempEnv`（DSH_HOME=dir, workspace=dir/workspace）等 9 条既有测试。commit `82610b0f`；`pnpm test` 415 files / 4430 passed。
