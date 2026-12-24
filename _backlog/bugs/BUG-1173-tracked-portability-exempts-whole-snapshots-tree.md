---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1173：`tracked-portability` 的 `ALLOW_PREFIXES` 整树豁免 `snapshots/`，且 `scanned` 无零断言

> 严重级别：P1（可移植性检查在契约数据面完全失效）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`ALLOW_PREFIXES` 把 `snapshots/` 整树排除：绝对 home 路径、CRLF、macOS 专属命令可以在 `snapshots/**`（含 replay 夹具与金样）自由落盘，而 `snapshots/**` 在 pre-push 又归 docs-only 面（BUG-1137）。实测：只有 `snapshots/replay/scene/leak.md`（含一条 `/Users/<user>/secret/path/` 绝对家目录路径与 `sed -i`）加合法 `.gitattributes` 的树 → `OK tracked-portability ×1`。附带：`:67-77` 的 `scanned` 无零断言（`ok(×0)` 可能），`:73` 的 `statSync` 失败（悬空 symlink）静默 `continue` 不计数。

## 运行面
checks/gates（tracked-portability）＋ snapshots

## 复现
```sh
node --import tsx/esm -e "
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const r = mkdtempSync(join(tmpdir(), 'r8-snap-'))
writeFileSync(join(r, '.gitattributes'), '* text=auto eol=lf\n', 'utf8')
mkdirSync(join(r, 'snapshots/replay/scene'), { recursive: true })
const homePath = '/Us' + 'ers/bowhead/secret/path/'
writeFileSync(join(r, 'snapshots/replay/scene/leak.md'), 'see ' + homePath + ' and run sed -i\n', 'utf8')
const g = (...a) => execFileSync('git', a, { cwd: r, encoding: 'utf8' })
g('init','-q'); g('add','-A'); g('-c','user.email=p@l','-c','user.name=p','commit','-qm','snap')
const { run } = await import('./checks/gates/tracked-portability.ts')
const out = []
run({ root: r, ok: (m) => out.push('OK ' + String(m).slice(0, 70)), fail: (n, d) => out.push('FAIL ' + n + ': ' + String(d).slice(0, 70)), warn: () => {} })
console.log(out.join(' | '))"
# 实测输出：
# OK tracked-portability ×1（working-tree tracked + untracked 非 ignored；LF/无 home 路径/无大小写冲突/无 macOS 专属命令）
```

## 根因与证据
`checks/gates/tracked-portability.ts:30-35`（`ALLOW_PREFIXES = ['notes/archived/', '_backlog/_archive/', 'snapshots/', 'checks/lib/ci-security-gates/fixtures/']`）、`:70`（在 `scanned++` 之前 `continue`，既不扫也不计数）、`:67-77`（`scanned` 无零断言）、`:73`（`statSync` 失败静默 continue）。

## 失败类与同类排查
豁免面过大 + 0 扫描对象当通过（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1137（`snapshots/**` 零写锁）、BUG-1172（尺寸超限即盲）。

## 修复方案与范围
把整树豁免改为逐条带理由的登记（`snapshots/**` 里只有真机录制的 replay 夹具可豁免，且需登记理由与复核日期）；`scanned === 0` fail-closed。

## 已修判定
`snapshots/**` 内的绝对 home 路径与 macOS 专属命令会让 `tracked-portability` FAIL（或该文件被逐条登记豁免）。
