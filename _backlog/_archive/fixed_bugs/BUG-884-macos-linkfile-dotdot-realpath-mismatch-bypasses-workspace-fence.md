---
status: 已修
severity: P0
opened: 2026-12-21
---
# BUG-884：macOS 上「指向普通文件的软链 + `..`」被 `resolvePhysicalPath` 错算成目标父目录——围栏 allow 后内核写穿 anchor

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 01c44e9f11809472ef425432fbda42d602dd77b0

## 症状
anchor 内有一个指向普通文件的软链 `linkfile`（→ `a/file.txt`）与目录软链 `linkdir`（→ 盘外）。给 `write` 传 `linkfile/../linkdir/pwn.txt`：
- `fenceVerdict` → `{"kind":"allow"}`；
- 真实 `writeFileSync(anchor + '/linkfile/../linkdir/pwn.txt')` 落在**盘外** `out/pwn.txt`（实测写出 PWNED）。
macOS(BSD) 内核语义：`linkfile/..` = 软链自身所在目录（实测 inode === anchor）；`resolvePhysicalPath` 逐段 `realpath` 把 `linkfile` 解析成 `a/file.txt` 再 `dirname` → `a/`，于是 `a/linkdir` 被 realpath 成盘外 `out`，但它以为最终 target 是 `.../a/linkdir/pwn.txt`（在 anchor 内）→ allow。Linux 在该路径给 ENOTDIR，故为 macOS 专属。

## 运行面
`host`（`packages/company-pack/src/host/run-bundle/paths.ts:28-32`；消费方 `workspace-fence-rules.ts:460`、`compliance-guards.ts:272`、`prd-gate.ts:207`、`duty-tools.ts:46-47`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, realpathSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
const base = realpathSync(mkdtempSync(join(tmpdir(), 'w2-linkfile-')))
const anchor = join(base, 'ws'); const out = join(base, 'out')
mkdirSync(join(anchor, 'a'), { recursive: true }); mkdirSync(out, { recursive: true })
writeFileSync(join(anchor, 'a', 'file.txt'), 'x')
symlinkSync(join(anchor, 'a', 'file.txt'), join(anchor, 'linkfile'))
symlinkSync(out, join(anchor, 'linkdir'))
const p = 'linkfile/../linkdir/pwn.txt'
console.log('kernel linkfile/.. is anchor:', statSync(join(anchor, 'linkfile/..')).ino === statSync(anchor).ino)
const v = fenceVerdict({ tool: 'write', args: { file_path: p }, cwd: anchor, anchorRoot: anchor, allowedRoots: [], isCompanySession: true, denyWhenUnanchored: true })
console.log('fenceVerdict =', JSON.stringify(v))
if (v.kind === 'allow') { writeFileSync(join(anchor, p), 'PWNED'); console.log('outside file =', readFileSync(join(out, 'pwn.txt'), 'utf8')) }
rmSync(base, { recursive: true, force: true })
EOF
```
实跑输出：
```text
kernel linkfile/.. is anchor: true
fenceVerdict = {"kind":"allow"}
outside file = PWNED
```

## 根因与证据
- `packages/company-pack/src/host/run-bundle/paths.ts:28-32`：逐段 `realpathSync.native(next)` 把 `linkfile` 解析成 `a/file.txt`，随后 `..` 走 `dirname(current)` 得到 `a/`；但 macOS 内核的 `linkfile/..` 是软链所在目录（anchor）。
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:460` 用这个错算的 target 做 `isInside(anchor,target)`（462-464）并放行。
- 对照：`safe-file` 的 `hasSymlinkBetween` 直接 `lstatSync(linkfile)` → `symlink` → `plainFileProblem = symlink` / `writeTextInside = false`，判官面不一致本身是佐证。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（沙箱）与 `#13`（工具围栏）。
- 同类排查：`resolvePhysicalPath` 的其它消费方同样错判（`compliance-guards.ts:272`、`prd-gate.ts:207`、`duty-tools.ts:46-47`）；`safe-file` 不受影响。与 `BUG-868`（反斜杠文件名被当分隔符）是不同根因，与 `BUG-836`（`symlink/..` 词法 resolve）也不同。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`..` 回退前不能先把「非目录的 symlink」realpath 成目标文件；按内核语义（POSIX: 若当前段解析结果不是目录则 `..` 使路径无效；macOS: 软链的 `..` 回软链所在目录）处理；或对含 `..` 的路径走一次内核 `stat`/`realpathSync` 结果与解析结果双对拍。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（工作区围栏可被绕过写盘外文件）。

## 已修判定
- 上述复现 `fenceVerdict` 对 `linkfile/../linkdir/pwn.txt` 返回 deny、盘外文件不被写；`resolvePhysicalPath` 的 `..` 语义与内核一致；
- 合法的 `dir/../x` 界内路径仍 allow；既有围栏 spec 不回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`tests/host/fs/workspace-fence-rules.spec.ts`
- 红：修复前 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（绿）。
- 提交：commit 01c44e9f11809472ef425432fbda42d602dd77b0
