---
status: 调查中
severity: P2
opened: 2026-12-09
---

# BUG-667：preset-smoke 的角色 skills 冷读偶发 `fetch failed`——发布验收随机红在一条与环境耦合的断言上

> 严重级别：P2（发布验收不可复现：同一棵树、同一命令，`preset-smoke` 有时全绿、有时折在 1–6 个角色上）｜发现：2026-12-09｜状态：调查中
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
node --import tsx/esm checks/lanes/preset.entry.ts   # 连跑 3–4 次，看角色 skills 段
```

2026-12-09 实测：单跑 4 次里 2 次出现 1–2 个角色 `fetch failed`；`release --verify` 内嵌调用时概率更高
（同一进程刚跑过 `pnpm verify` + `pnpm test`，机器更热）。

## 根因与证据

**已排除**：

- 不是隔离断言失败——失败角色每轮不同，且 `extra`/`missing` 文案（「看见了非本角色的 skill」/「本角色 skill 缺席」）
  一次都没出现；`fetch failed` 是 undici 的连接级 `TypeError`，发生在拿到响应之前。
- 不是 server 死了——同轮后续断言（session/list、Team 模式、client 闭包 lint）全绿。

**2026-12-09 追加取证（本轮已落地的诊断面）**：失败行现在带 undici 的 `cause`，实测为
`fetch failed；cause=read ECONNRESET (ECONNRESET)`（[`checks/lanes/preset.entry.ts`](../../checks/lanes/preset.entry.ts)
的 `failureText`）——即**客户端读响应途中对端 RST**，不是请求没发出去。同时：

- **排除「纯 CPU 负载」**：4 个 CPU hog 压满核再跑车道，仍然全绿；
- **不必然由并发触发**：空闲机器上连续 8 轮全绿（含带 `DSH_LANE_SERVER_LOG=1` 的 4 轮）；
- **环境线索**：`runtime/harness-home/company-pack.lock` 记着一个 2026-12-08 起的长驻 writer
  （pid 91257，cwd `company-workspace`，`kill -0` 存活）——本车道的设计前提是**独占 dev home**，
  而实测它经常与另一个 live writer 共享同一个 home。红/绿与那个 writer 的活动时机高度吻合，
  但未做隔离 home 的对照实验，故只作为首要嫌疑记在这里。

**已收窄（2026-12-09 对照实验）**：并发度是触发条件。同一棵树、同一个 home：


- **11 路并发（现状）**：`release --verify` 4 轮里 3 轮红（1–6 个角色），单跑 4 次里 2 次红；
- **改成 `for..of` 串行（临时实验，已撤回）**：连续 2 轮全绿（单跑 + `release --verify` 内嵌调用）。

串行能绿但**不是修法**（`docs/testing.md` §3.5 掩盖黑名单：整文件串行化 / 加重试都不是修法），
所以实验代码已 revert，只把「并发 → 红、串行 → 绿」作为根因方向留在这里。

**待证**：11 路并发冷读（含 `vp-sales`/`cmo` 这两个技能数最多的角色）时连接被对端关闭。
候选方向（尚未收窄，按可能性排）：

1. 服务端对该 RPC 的响应体较大 + 并发，触发 keep-alive/写超时或连接复用竞态；
2. `runtime/harness-home` 反复跑同一车道后积累状态，抬高冷读延迟；
3. macOS 侧 socket 行为（本轮 `sandbox-exec` 不可用，车道在无围栏模式下跑）。

## 为什么先不修（口径）

- **串行化 / 加重试都踩 `docs/testing.md` §3.5 掩盖黑名单**（「加重试、整文件串行化…都不是修法；retry 只许出现在真模型档」）。
  本轮曾试过 11 路改串行：**确实变绿**，但按黑名单撤回——绿了会盖住「连接为什么被关」这个真问题。
- 修需要先拿到服务端侧证据（哪个 RPC 处理路径关的连接、响应体多大、并发多少才复现），本轮没有该证据。

## 失败类与同类排查

- 失败类：#6 工具链（环境/传输抖动被当成断言失败）+ 可观测性（`fetch failed` 与隔离违例同形同一条 FAIL 行）。
- 同类：`BUG-645`（CDP 拉 Chrome 一次性失败）是同一族「入口态抖动」，但那条的修法是**入口重试**且已判为环境侧；
  本卡的区别是**对端**是自家 server，重试会掩盖产品侧问题，故不照搬。
- 排查入口：车道日志 + `runtime/harness-home` 状态；先证明「响应体大小 / 并发度 → 复现率」的关系，再谈修法。

## 施工建议（给接手者）

1. 先把它做成**可诊断**：把连接级失败与断言失败分成两条文案（不改判据强度），并记录失败请求的 endpoint/角色/耗时——
   这一步不掩盖任何东西，只是让下一次失败能定位。
2. 再定量：固定并发度扫 1/2/4/8/11，记录复现率与角色；若与响应体大小相关，去 server 侧找关闭连接的位置。
3. 修好后把「并发度 → 复现率」表贴进本卡的 `## 已修判定`，再翻 `修复就绪`。
