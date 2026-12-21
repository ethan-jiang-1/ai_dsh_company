---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-868：POSIX 反斜杠文件名被当路径分隔符——工作区内 `evil\link` 软链让围栏判 `allow` 并写穿盘外

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 01c44e9f11809472ef425432fbda42d602dd77b0

## 症状
macOS/Linux 上 `\` 是合法文件名字符。`resolvePhysicalPath`（`host/run-bundle/paths.ts:26`）与 `safe-file.ts:56` 的 `splitParts` 都按 `/[\\/]/` 拆段：工作区内一个名为 `evil\link`、指向盘外的符号链接会被错拆成 `evil` → `link` 两段（`ws/evil` 不存在，`realpath` 失败后按字面 `join` 继续），围栏算出的 target 仍是「界内」并 `allow`；随后 `write` 工具落到真实路径 `ws/evil\link/secret.txt`（内核跟随软链）即写穿盘外。`hasSymlinkBetween` 同一拆分也漏掉这个中间段软链，`plainFileProblem`/`writeTextInside` 同洞。

## 运行面
`host`（`packages/company-pack/src/host/run-bundle/paths.ts`、`host/fs/safe-file.ts`、`host/fs/workspace-fence-rules.ts:460`）。

## 复现
从仓根实跑（`runtime/tmp` 下一次性脚本同款）：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
const base = realpathSync(mkdtempSync(join(tmpdir(), 'bs-')))
const ws = join(base, 'ws'); mkdirSync(join(ws, '.dsh-company'), { recursive: true }); mkdirSync(join(base, 'outside'))
writeFileSync(join(base, 'outside', 'secret.txt'), 'SECRET')
symlinkSync(join(base, 'outside'), join(ws, 'evil\\link'))
const v = fenceVerdict({ tool: 'write', args: { file_path: 'evil\\link/secret.txt', content: 'pwn' }, cwd: ws, anchorRoot: ws, denyWhenUnanchored: true, allowedRoots: [], isCompanySession: true })
console.log('verdict:', JSON.stringify(v))
writeFileSync(join(ws, 'evil\\link/secret.txt'), 'PWNED')
console.log('outside:', readFileSync(join(base, 'outside', 'secret.txt'), 'utf8'))
EOF
```
实跑输出：
```text
verdict: {"kind":"allow"}
outside: PWNED
```
（`resolvePhysicalPath('evil\\link/secret.txt', ws)` 返回 `.../ws/evil/link/secret.txt`，而真实 `realpath` 是 `.../outside/secret.txt`。）

## 根因与证据
- `packages/company-pack/src/host/run-bundle/paths.ts:26`：`.split(/[\\/]/)` 在 POSIX 把文件名里的 `\` 当分隔符；第 27-31 行逐段 `realpathSync.native`，于是「软链段」被拆成不存在的 `evil` 段后绕过解析。
- `packages/company-pack/src/host/fs/safe-file.ts:56`：`splitParts` 同样 `split(/[\\/]/)` → `hasSymlinkBetween` 在 `ws/evil` 处 `lstatSync` 失败即 `break` 返回 false。
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts:460`：`const target = resolvePhysicalPath(path, relBase)` 后判 `isInside` → 错算的界内 target → `{kind:'allow'}`。
- 对照：`isInside` 用 `realpath` 比较（所以一旦 `resolvePhysicalPath` 正确解析到 `.../outside/secret.txt` 就会拒）。修法方向：POSIX 只按 `/` 拆段（`\\` 只在 win32 当分隔符），并给 `hasSymlinkBetween` 同样的平台分派。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#8`（子进程 / 沙箱）与 `#13`（产品 Agent 行为合规——工具围栏）。
- 同类排查：全仓 `split(/[\\/]/)` 的路径解析点（`paths.ts:26`、`safe-file.ts:56`）；`hasCompanySegment` 只做比较不受影响。上一轮 `BUG-833`（大小写）、`BUG-836`（`symlink/..` 词法 resolve）、`BUG-803`（逐段软链）均未覆盖「反斜杠文件名」这一根因。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：按 `process.platform` 分派路径分隔符（POSIX 只 `/`，win32 两者），`resolvePhysicalPath` 与 `splitParts` 共用同一 `splitPathSegments` 原语；补一条「文件名含 `\` 的软链指向盘外 → 围栏 deny」的负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（工作区围栏可被绕过写盘外文件）。

## 已修判定
- 上面复现脚本的 `fenceVerdict` 对 `evil\link/secret.txt` 返回 `deny`（不再写穿）；`resolvePhysicalPath` 解析结果与 `realpathSync.native` 一致；
- 正常含反斜杠字面文件名的界内普通文件仍可读写，不误伤；补围栏/`safe-file` 负例。

## 修复证据

- 改动面：`packages/company-pack/src/lib/shared/path-sanitize.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`、`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`tests/host/fs/workspace-fence-rules.spec.ts`
- 红：修复前 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（绿）。
- 提交：commit 01c44e9f11809472ef425432fbda42d602dd77b0
