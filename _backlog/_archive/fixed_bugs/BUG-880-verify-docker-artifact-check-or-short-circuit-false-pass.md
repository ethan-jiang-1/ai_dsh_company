---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-880：`verify-docker` 的 `artifactCheck` 里 `|| command -v bwrap` 短路掉前面所有 `test -s`——0 字节产物也 PASS

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
`verify-docker.ts:239-249` 把 9 条检查 `.join(' && ')` 后交给 `sh -c`，其中沙箱那条是 `test -n "$(find ... landlock-run ...)" || command -v bwrap >/dev/null`。POSIX sh 里 `&&`/`||` 同优先级左结合 → 整串被解析为 `(… 前面所有 test … || command -v bwrap) && verify-sandbox && setup --check`。镜像里 `bubblewrap` 是 apt 必装（`Dockerfile:8`），`command -v bwrap` 恒成功 → 任一 `test -s` / `find system.node` 失败都被 `||` 接住继续跑，`setup --check` 只查存在不查非空 → 0 字节 `index.html` / `bin.js` / pack lib 也一路 PASS 到 `PASS container artifacts & setup --check`。这是修 BUG-832（缺沙箱后端假绿）时新加的 `||` 造成的次级假绿。

## 运行面
`release` / `deploy`（`tools/deploy/verify-docker.ts:239-249`）。

## 复现
```sh
W=$(mktemp -d); mkdir -p "$W/app/vendor/dsh/apps/web/dist" "$W/app/vendor/dsh/apps/cli/lib" "$W/app/packages/company-pack/lib" "$W/app/vendor/dsh/native/system/packages" "$W/bin"
: > "$W/app/vendor/dsh/apps/web/dist/index.html"
echo x > "$W/app/vendor/dsh/apps/cli/lib/bin.js"; echo x > "$W/app/packages/company-pack/lib/index.js"; echo x > "$W/app/packages/company-pack/lib/client.js"
printf '#!/bin/sh\nexit 0\n' > "$W/bin/bwrap"; chmod +x "$W/bin/bwrap"
printf '#!/bin/sh\nexit 0\n' > "$W/bin/pnpm"; chmod +x "$W/bin/pnpm"
CHECK='set -e && test -s APP/vendor/dsh/apps/web/dist/index.html && test -s APP/vendor/dsh/apps/cli/lib/bin.js && test -s APP/packages/company-pack/lib/index.js && test -s APP/packages/company-pack/lib/client.js && test -n "$(find APP/vendor/dsh/native/system/packages -name system.node)" && test -n "$(find APP/vendor/dsh/native/system/packages -name landlock-run -type f -perm -u+x)" || command -v bwrap >/dev/null && pnpm exec tsx tools/deploy/verify-sandbox.ts && pnpm exec tsx tools/dev/setup.ts --check'
STR="${CHECK//APP/$W/app}"; PATH="$W/bin:$PATH" sh -c "$STR"; echo "with bwrap exit=$?"
PATH=/usr/bin:/bin sh -c "$STR" >/dev/null 2>&1; echo "without bwrap exit=$?"
```
实跑输出：
```text
with bwrap exit=0
without bwrap exit=1
```
（同一棵 0 字节 `index.html` 的树，有 bwrap 就 exit 0。）

## 根因与证据
- `tools/deploy/verify-docker.ts:239-249`：数组 join 的 `&&` 链中第 246 行 `|| command -v bwrap >/dev/null` 没有括号。
- `tools/deploy/Dockerfile:8` 安装 bubblewrap → 生产镜像里该兜底恒真。
- `tools/dev/setup.ts:134` / `tools/lib/release/vendor-artifacts.ts:221` 的 `--check` 只看 `existsSync`，不查非空/文件大小，兜不住。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 生成物契约）与 `#8`（容器 / 子进程）。
- 同类排查：全仓 `|| command -v` 只此一处；`setup`/`vendor-artifacts` 的 exists-only 判据让重复检查兜不住。`BUG-832` 是「缺沙箱后端假绿」，本卡是它的修复新引入的 `||` 优先级。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：把 `||` 那句包进 `{ ...; }` 或 `( ... )`（如 `test -n "$(find ... landlock-run)" || command -v bwrap >/dev/null` 单独成组），并给 artifactCheck 加「0 字节文件必须红」的用例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（容器发布验证假绿）。

## 已修判定
- 同一棵 0 字节 `index.html` 的树在 `bwrap` 存在时也 exit≠0；正常镜像仍 PASS；
- `--quick` 与既有 verify-docker spec 不回归。

## 修复证据

- 改动面：`tools/deploy/verify-docker.ts`、`tools/lib/dev/docker-verify.ts`、`tests/tools/docker-verify.spec.ts`
- 红：修复前 `pnpm test tests/tools/docker-verify.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/docker-verify.spec.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
