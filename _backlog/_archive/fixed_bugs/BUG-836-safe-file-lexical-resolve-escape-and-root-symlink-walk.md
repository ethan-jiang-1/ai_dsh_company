---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-836：`safe-file.ts` 词法 `resolve` 折叠 `symlink/..` 致盘外建档，且 `listPlainTextFilesInside` 漏根软链校验

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
1. `writeTextInside(root, path, text)` 与 `hasSymlinkBetween(root, target)` 均对 `target` 先执行词法 `path.resolve(target)`，在 `lstatSync` 前就把 `<symlink>/..` 折叠掉，却把原始未规范化 `path` 传给 `renameSync(tmp, path)`；当 `root` 内存在指向盘外子目录的软链 `sub -> outside/nested` 时，传入原始字符串 `<root>/sub/../escaped.txt` 可直接在盘外原子建档 `outside/escaped.txt`。
2. `listPlainTextFilesInside(root, dir)` 仅调用 `isInside(root, dir)`（对 `root` 与 `dir` 双双 `realpath` 后相等比较），漏掉了 `BUG-803` 的根软链校验（`hasSymlinkBetween` / `lstatSync(root)`），当 `root` 本身是指向盘外的软链时仍遍历读取盘外 `.dsh-company/**`（并被 `hub-docs.ts:87` 直接读入推送至 Hub）。

## 运行面
`host`（`packages/company-pack/src/host/fs/safe-file.ts` 及全部调用方含 `hub-docs.ts`）。

## 复现
使用原始未折叠模板字符串（不经 `path.join`）：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, symlinkSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeTextInside, listPlainTextFilesInside } from './packages/company-pack/src/host/fs/safe-file.ts'
const base = mkdtempSync(join(tmpdir(), 'sf-'))
const sfRoot = join(base, 'ws'); const out = join(base, 'outside'); const nested = join(out, 'nested')
mkdirSync(sfRoot); mkdirSync(nested, { recursive: true }); symlinkSync(nested, join(sfRoot, 'sub'))
const wrote = writeTextInside(sfRoot, `${sfRoot}/sub/../escaped.txt`, 'pwn')
console.log({ wrote, escapedExists: existsSync(join(out, 'escaped.txt')) })
// 根软链遍历
mkdirSync(join(out, '.dsh-company', 'kb'), { recursive: true })
writeFileSync(join(out, '.dsh-company', 'kb', 'secret.md'), 'secret')
const linkWs = join(base, 'link-ws'); symlinkSync(out, linkWs)
console.log(listPlainTextFilesInside(linkWs, join(linkWs, '.dsh-company')).map(f => f.path))
EOF
```
实跑结果：`writeTextInside` 返回 `{ wrote: true, escapedExists: true }`；`listPlainTextFilesInside(linkWs, join(linkWs, '.dsh-company'))` 返回 `['.dsh-company/kb/secret.md']`。（注：同输入测 `removeTextInside` 在 `sub/../victim.txt` 上返回 `{ removed: false, victimSurvived: true }`，未逃逸，故本卡不声称 `removeTextInside` 可删盘外文件。）

## 根因与证据
- `packages/company-pack/src/host/fs/safe-file.ts:30-98`：`hasSymlinkBetween` 内 `const resolvedTarget = resolve(target)` 在逐段 `lstatSync` 前词法折叠了 `sub/..`；`plainFileProblem` 在 `lstatSync` 抛 `ENOENT` 时直接返回 `'missing'` 而未验 `isInside`。
- `packages/company-pack/src/host/fs/safe-file.ts:215-232`：`writeTextInside` 用 `resolve(path)` 校验相对路径并调用 `hasSymlinkBetween`，随后将原始未折叠 `path` 交给 `renameSync(tmp, path)`；OS 内核沿 `sub` 软链解析 `..` 后落盘至盘外。
- `packages/company-pack/src/host/fs/safe-file.ts:176-195`：`listPlainTextFilesInside` 仅做 `if (!isInside(root, dir)) return []`，未做 `lstatSync(root)`/`hasSymlinkBetween(root, dir)`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（文件系统 / 软链逃逸）与 `#1`（纯路径规范化边界）。
- 同类排查：直接绕过 `BUG-803`（软链防逃逸）；需同步复核 `safe-file.ts` 内所有接收原始 `path` 的读写删枚举入口（`readFileInsideState`、`writeTextInside`、`removeTextInside`、`listPlainTextFilesInside`）是否均基于无 `..` 且逐段 `lstatSync` 后的物理目标操作。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：在 `hasSymlinkBetween` 与 `writeTextInside` 中拒绝原始路径含 `..` 段或逐段按原始组件 `lstatSync`（不得先 `resolve()` 折叠再传原始路径给 OS），并在 `renameSync` 后/前使用已规范化且确认物理驻留 `root` 内的目标；为 `listPlainTextFilesInside` 补齐 `root` 自身及 `root→dir` 的逐段非软链校验。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（突破 `BUG-803` 实现任意盘外原子建档与根软链枚举外泄）。

## 已修判定
- `writeTextInside` 面对原始 `<root>/sub/../escaped.txt` 返回 `false` 且盘外无文件创建；
- `listPlainTextFilesInside` 面对软链 `root` 或软链子目录返回 `[]`；
- 正常盘内读写与枚举单测保持通过。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/safe-file.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/fs/safe-file.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/fs/safe-file.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
