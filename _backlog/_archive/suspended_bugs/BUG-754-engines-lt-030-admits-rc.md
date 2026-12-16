---
status: 待修
severity: P1
opened: 2026-12-16
---

# BUG-754：启动预检把 `engines.dsh: >=0.2.2-rc.5 <0.3.0` 判为兼容 `dsh 0.3.0-rc.2`，旧公司包不会被禁用

> 严重级别：P1（重要）｜发现：2026-12-16｜状态：待修（挂起 — 上游 `vendor/dsh` `app-boot` 行为，按 P0 禁改 `vendor/dsh`；本包 0.14.1 已用 `>=0.3.0-rc.2 <0.4.0`）｜审查：agent — 已确认上游根因，本仓无改动面
>
> **留痕**：none — 依赖上游 `vendor/dsh` `app-boot` 修复，本仓按 P0 禁改 `vendor/dsh`

## 症状

已经装在 profile 里、声明 `engines.dsh` 为 `>=0.2.2-rc.5 <0.3.0` 的插件，在 `dsh 0.3.0-rc.2` 上启动时不会被兼容性预检禁用。公司包在 `88ff3e64` 之前的发布窗口就是这一行（0.12 / 0.13 一代）。升级计划写明先升 DSH 时，上限仍是 `<0.3.0` 的旧插件会被启动预检禁用而不是继续加载。实跑是预检放行，进程照常打印 `dsh web:` 地址。

影响面：release / 启动预检。当前发布包 0.14.1 的窗口是 `>=0.3.0-rc.2 <0.4.0`，对 `0.3.0-rc.2` 本身判定正确。碰到这个洞的是「只升了 DSH、还留着旧公司包」的家。本轮只证明预检放行，没有拿旧 tarball 的代码去跑。

## 运行面

上游 `app-boot` 启动预检（`prepareProfileEntries` → `evaluatePluginCompatibility`）。比较器在 vendor，本仓不改 `vendor/dsh`。

## 复现

在仓库根执行（Node v24.23.0，2026-12-16 实跑）。这条命令调用与预检相同的 `semver.satisfies(..., { includePrerelease: true })`：

```sh
node --input-type=module << 'EOF'
import { createRequire } from 'node:module'
import { join } from 'node:path'
const require = createRequire(join(process.cwd(), 'vendor/dsh/packages/boot/app-boot/package.json'))
const semver = require('semver')
const opts = { includePrerelease: true }
const rows = [
  ['0.3.0-rc.2', '>=0.2.2-rc.5 <0.3.0'],
  ['0.3.0-rc.2', '>=0.2.2-rc.5 <0.3.0-0'],
  ['0.3.0', '>=0.2.2-rc.5 <0.3.0'],
  ['0.3.0-rc.2', '>=0.3.0-rc.2 <0.4.0'],
]
for (const [version, range] of rows) {
  const ok = semver.satisfies(version, range, opts)
  console.log(`${ok ? 'ACCEPT' : 'REJECT'} ${version} ∈ ${range}`)
}
EOF
```

实跑输出：

```text
ACCEPT 0.3.0-rc.2 ∈ >=0.2.2-rc.5 <0.3.0
REJECT 0.3.0-rc.2 ∈ >=0.2.2-rc.5 <0.3.0-0
REJECT 0.3.0 ∈ >=0.2.2-rc.5 <0.3.0
ACCEPT 0.3.0-rc.2 ∈ >=0.3.0-rc.2 <0.4.0
```

红的是第一行：当前运行时落在旧上限里面。第二行说明同一个预检在上限写成 `<0.3.0-0` 时会拒绝。第三行说明正式版 `0.3.0` 仍会被拒。第四行是当前 0.14.1 窗口，判定正确。

隔离 profile 的启动对照（只改了安装副本的 manifest，没改仓库源码）：把
`runtime/tmp/exploratory-030/r8/home-manual/dsh-home/profiles/company/node_modules/dsh-company-pack/package.json`
的 `engines.dsh` 改成 `>=0.2.2-rc.5 <0.3.0` 后执行 `dsh --profile company -- --port 0 --no-open`。整份 stdout/stderr 只有一行 `dsh web: http://127.0.0.1:58772/?token=…`，没有 `dsh: disabling profile plugin`。日志：`runtime/tmp/exploratory-030/r8/boot-old-engines.log`。

## 根因与证据

假设：

1. 预检没读到改过的安装副本，所以没印禁用行。**不成立为这次放行的解释：** 同一个比较器对这个 range 返回兼容，预检在 `issue === undefined` 时不禁用。禁用行只有不兼容时才写到 stderr。
2. 旧包代码在 `0.3.0-rc.2` 上会崩或写坏公司盘。**未证实。** 本轮改的是 0.14.1 安装副本的 manifest，加载的仍是 0.14.1 的代码。
3. **成立：** `includePrerelease: true` 下，`0.3.0-rc.2 < 0.3.0`，所以 `<0.3.0` 包住当前 RC。

确认证据：

- 比较器：[plugin-compatibility.ts](../../../vendor/dsh/packages/boot/app-boot/src/plugin-compatibility.ts) 的 `satisfies` 使用 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`。兼容时 `evaluatePluginCompatibility` 返回 `undefined`。
- 禁用只发生在不兼容：[compatibility-preflight.ts](../../../vendor/dsh/packages/boot/app-boot/src/compatibility-preflight.ts) 第 105–106 行，`issue === undefined || issue.exempted` 时不拒；拒绝时写 `dsh: disabling profile plugin`。
- 旧窗口是发布过的：`git log -L` 显示 `71c5ae62` 把 `engines.dsh` 改成 `>=0.2.2-rc.5 <0.3.0`，`88ff3e64` 才改成现在的 `>=0.3.0-rc.2 <0.4.0`。
- 升级说明把这个上限当成会被禁用：上游参考资料 `~/deepseek-harness/_misc/plugin-migration-0.2.2-to-0.3.0/00-index.md` 写「上限仍是 `<0.3.0` 的插件会被启动预检直接禁用」。同一份说明的 01 章另外写明预发布参与比较，并建议上限写成 `<0.4.0-0`。被实际拦住的本机插件用的是 `<0.3.0-0`，不是 `<0.3.0`。

## 失败类与同类排查

失败类 10（profile 组合：启动预检决定 bundle 行禁用与否）。比较本身是上游纯函数（类 1）。同类：

- `<0.3.0-0` 对 `0.3.0-rc.2` 返回 REJECT，预检开关本身有效。
- 正式版 `0.3.0` 对 `<0.3.0` 返回 REJECT。洞只在预发布运行时。
- 当前包 `>=0.3.0-rc.2 <0.4.0` 接受 `0.3.0-rc.2`。`0.4.0-rc.1` 也落在这个窗口里；那是另一个方向，当前 pin 不触发，本卡不收。
- 本轮 `release.entry` 与 channel-matrix 对 0.14.1 的安装、名册、卸载保数据都是 PASS，不是这个洞。

## 修复方案与范围

本轮不修。比较器在 vendor：`satisfies` 的 `includePrerelease: true` 是上游写明的行为，不得改 `vendor/dsh`。已经发出去的 0.12 / 0.13 tarball 不能靠改仓库里现在的 `package.json` 追回。若修，正路是上游把「排除型上限 `<X.Y.Z`」对该版本的预发布也算不满足；本仓能做的是把升级说明里「`<0.3.0` 会被禁用」改成与比较器一致：只有 `<0.3.0-0` 这种上限会拦住 `0.3.0-rc.2`，旧公司包要先换成 0.14.1 再当它已经禁用。材料性：启动安全网对已发布的旧窗口失效，修复要留痕。

## 已修判定

`dsh 0.3.0-rc.2` 启动一个已安装、`engines.dsh` 为 `>=0.2.2-rc.5 <0.3.0` 的 profile 插件时，stderr 出现 `dsh: disabling profile plugin`，该行 `disabled`，公司包不进入组合。上面的 node 命令对第一行打印 `REJECT`。当前 0.14.1 窗口对 `0.3.0-rc.2` 仍然是 `ACCEPT`。

## 修复证据
