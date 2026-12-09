---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-667：preset-smoke 的角色 skills 冷读偶发 `fetch failed`——发布验收随机红在一条与环境耦合的断言上

> 严重级别：P2（发布验收不可复现：同一棵树、同一命令，`preset-smoke` 有时全绿、有时折在 1–6 个角色上）｜发现：2026-12-09｜状态：已修 ｜ 审查：agent（自审 + 实跑反证，无独立盲审：非材料性 P2 车道前置）
>
> 发现场景：2026-12-09 收口 `release --verify` 与 `verify` WARN 通道改动时各撞到一次。

## 症状

`checks/lanes/preset.entry.ts` 的第 ③ 段「角色 skills 硬隔离」偶发失败，报错恒为连接级：

```
FAIL vp-sales 只看见自己的 skills: fetch failed
FAIL cmo 只看见自己的 skills: fetch failed
```

同一轮里 **9/11 或其他角色照常通过**；重跑失败的角色会换。2026-12-09 实测四轮的失败面：

| 轮次 | 触发方式 | 失败角色 |
|---|---|---|
| 1 | `tools/release/release.ts --verify` | `vp-sales` + `cmo` |
| 2 | 单跑 `checks/lanes/preset.entry.ts` | `cmo` |
| 3 | `tools/release/release.ts --verify` | 全绿 |
| 4 | `tools/release/release.ts --verify` + 单跑 | 6 个高管全红 / 单跑 `vp-sales` + `cmo` |

失败时其余断言（roster、`session/create` 逐个挂载、`--dump-config-schema`、Team 模式、client 闭包 lint）全绿——
即 **server 本身在这一步仍然活着**，只是这 11 路 `skills/list` 里的一部分连接被对端提前关闭。

## 运行面

`checks/lanes/preset.entry.ts` 第 ③ 段（`Promise.all(skillBearing.map(...))`，11 路并发）→
[`tools/lib/probe/probe-web.ts`](../../tools/lib/probe/probe-web.ts) 的 `companyRpc`（裸 `fetch`，无超时、无重试）→ `POST /api/skills/list`。

## 复现

```sh
source tools/dev/env.sh
# A（人值守一次）：另一个 writer 占着 dev home —— 观察窗是最常见的那个
pnpm window --detach --no-probe
pnpm exec tsx checks/lanes/preset.entry.ts     # 红：vp-sales / cmo 的 skills 段 fetch failed（本卡症状原样）
pnpm window --stop                              # 停掉 writer，同一条命令转绿

# B（无人值守，确定复现）：两个车道并发、共用同一个 dev home
pnpm exec tsx checks/lanes/preset.entry.ts & pnpm exec tsx checks/lanes/preset.entry.ts & wait
```

2026-12-09 实测（同一棵树、同一个 dev home）：A 一轮 3 个角色红 / 6 条 `fetch failed`；B 两个进程各 2 个角色红；
独占 home 时连跑 3 轮全绿；空转两次变异跑（去掉前置）全绿——这正是用户看到的那条「有时红有时绿」。

## 根因与证据

**已证根因 = 同一个 home 上有第二个 writer（不是连接层随机抖动，也不是隔离断言失败）**：

- 服务端自己把它写在车道日志第一行：`dsh: company-pack：另一个 writer 正在使用这个 home（pid 976）；公司数据已停写（DSH 会话仍可用），先关掉另一个 writer`
  （[`lease.ts`](../../packages/company-pack/src/host/run-bundle/lease.ts) 的 writer lease；锁 = `<DSH_HOME>/company-pack.lock`，心跳 30s、过期 120s）。
  即：车道把「独占 dev home」写在前置里，但**没有任何东西强制它**，pack 只能降级停写。
- 失败恒为连接级：undici `cause=read ECONNRESET`；隔离断言（「看见了非本角色的 skill」/「本角色 skill 缺席」）
  一次都没出现，同轮 roster、11 路 `session/create`、Team 模式、client 闭包 lint 全绿。
- 触发条件收敛：空闲 home 3/3 绿；加一个 writer 3 次红；两个 writer 并发 2/2 红。
- 角色分布：多轮重现的都是 `vp-sales` / `cmo`——这两个角色合并「包内 + 共享 + 方法层」后的技能集最大，
  `skills/list` 响应体最大；`coo`/`cfo`/`ceo`/`vp-eng` 只有在前一轮压力更大时才一起红。
- **未定位**：对端具体在哪一行关的连接。`DSH_LANE_SERVER_LOG=1` 没能捕到服务端 warn/stack（注释里提到的
  「响应头已发出后处理失败 ⇒ res.destroy()」路径没有落到 stderr）。本卡因此只声称已证的那一层，
  不把「响应体大小 → 关闭点」写成结论。

**为什么这不是「加重试/串行化」能修的**：串行确实变绿（本卡早前实验），但那会把「第二个 writer 在抢同一个
home」这个真问题盖住；`docs/testing.md` §3.5 明令 retry 与整文件串行化不是修法。本修法不碰判据、不重试，
只把车道早就写明的前提变成可执行的前置检查。

## 为什么先不修（口径，已被本修法取代）

- 串行化 / 加重试都踩 `docs/testing.md` §3.5 掩盖黑名单——本轮修法两者都不用。
- 修需要先证明触发条件——已由上面的 A/B 复现坐实：**第二个 writer 在场**即触发，不必先定位服务端那一行。

## 失败类与同类排查

- 失败类：#6 工具链（环境前提未强制 ⇒ 断言随机红）+ 可观测性（连接级抖动与隔离违例同形同一条 FAIL 行，后者已由 `failureText` 的 `cause` 后缀分开）。
- 同类：`BUG-645`（CDP 拉 Chrome 一次性失败）修在入口重试——本卡不照搬，因为对端是自家 server，重试会掩盖真问题。
- 需要同款前置的其它车道：凡 `requireDevHome` 且真起 server 的 keyless 车道（`preset.entry` / `client-load` / `smoke:surface`）。
  本轮只修 preset 这条（复现最稳，且位于发布验收路径）；其余车道先留观察，复发即引用本卡。

## 施工建议（给接手者）

1. ~~先把它做成可诊断~~：已完成（`failureText` 带 `cause`；`DSH_LANE_SERVER_LOG=1` 透传服务端 stderr）。
2. ~~再定量~~：已完成——「第二个 writer」= 触发条件，A/B 两种复现都稳定。
3. ~~修好后把「并发度 → 复现率」贴进本卡~~ → 见 `## 已修判定`：修法改为「前置 fail-closed」，不是调并发度。

## 已修判定

- 在「另一个 writer 占着 home」时跑本车道：**立即 exit 2**，stderr 指名 pid 与「先 pnpm window --stop」，
  且**不进入 boot / skills 阶段**——不再出现 `fetch failed`。
- 独占 home 时行为完全不变：`preset-smoke: ALL PASS（6 个角色 + 5 个非角色 preset 全部可挂载）`。
- 判据单测：`readForeignWriterLease` 对「锁缺席 / 畸形 JSON / `schema≠1` / 本进程 pid / 心跳过期 / 死 pid」
  全部返回 `null`，对「活 pid + 新鲜心跳」返回 pid 与 age（[`tests/tools/dev-instance.spec.ts`](../../tests/tools/dev-instance.spec.ts)）。
- 红证：把前置短路（`const foreignWriter = …` 置 `null`）后，同一场景回到 `fetch failed` 红（见 `## 复现` 的 A/B 实测）。
- 非材料性判定：只动 `checks/lanes/preset.entry.ts` 的入口前置与 `tools/lib/core/dev-instance.ts` 的纯判据，
  不触 `docs/` 合同、`company-pack` 公开行为或已记录决定 ⇒ 走 `修复就绪` 自授权。

## 未覆盖（留给后续，不在本卡）

- 让车道自带隔离 home（像 `ui-scene --isolated` 那样在临时 home 装包），彻底不依赖「人记得关窗」。这是更大的改动，另开卡再做。
- 服务端在「响应头发出后失败 ⇒ destroy」路径上的 warn 没进 stderr，仍不可观测；下次复现时值得单独查。

## 修复证据

- 改动面：`checks/lanes/preset.entry.ts`（入口前置）、`tools/lib/core/dev-instance.ts`（`readForeignWriterLease` 纯判据）、`tests/tools/dev-instance.spec.ts`（六种不进 writer 的判据）。
- 红：`pnpm exec tsx checks/lanes/preset.entry.ts`（同一 dev home 上先 `pnpm window --detach --no-probe` 起第二个 writer）→ 修前 `FAIL vp-sales/cmo … fetch failed；cause=read ECONNRESET`，车道 exit 1。
- 绿：同一条命令 `pnpm exec tsx checks/lanes/preset.entry.ts`（同上场景）→ 打印 `preset-smoke: 该 home 已有另一个 writer（pid …）…` 并 exit 2，不进入 boot/skills；停掉 writer 后同一条命令 `preset-smoke: ALL PASS`。
- 提交：commit 0b17deb4
