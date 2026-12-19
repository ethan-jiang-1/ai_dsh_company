# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 773；已分配 BUG-001..716 与 BUG-754..772（717–753 本轮预留、尚未建卡）。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-760](BUG-760-container-recreate-writer-lease-pid-collision.md) | P0 | 修复就绪 | 容器重建后 writer lease 残留与 PID 复用导致 5/6 席位永久 dataBlocked |
| [BUG-761](BUG-761-docker-image-missing-linux-system-node.md) | P1 | 修复就绪 | S4-local Linux 镜像缺 linux-arm64 system.node，6 席 team-mode 自动启用跳过 |
| [BUG-762](BUG-762-node-entry-overwrites-collaboration-json-on-boot.md) | P1 | 修复就绪 | node-entry 每次启动无条件覆盖 collaboration.json，抹除已同步 Hub 席位快照 |
| [BUG-763](BUG-763-compose-no-healthcheck-and-hub-duty-tight-retry.md) | P2 | 修复就绪 | compose 缺 Hub healthcheck 且 hub-duty 固定 100ms 紧循环报错 |
| [BUG-764](BUG-764-hub-entry-resets-seat-epoch-to-1-on-restart.md) | P1 | 修复就绪 | hub-entry 启动硬编码 seatEpoch: 1，重启回退轮换纪元并复活旧 token |
| [BUG-765](BUG-765-hub-server-url-hardcoded-loopback.md) | P2 | 修复就绪 | startHubServer 绑定非 loopback 地址时 server.url 仍硬编码 127.0.0.1 |
| [BUG-766](BUG-766-hub-pulse-unvalidated-seats-and-open-caller.md) | P2 | 修复就绪 | Hub /pulse 未校验 pulseSeats 角色且非白名单席位可读全局 finalDocs |
| [BUG-767](BUG-767-hub-readjson-chunk-utf8-corruption-and-limit-bypass.md) | P1 | 修复就绪 | Hub readJson 逐块 String(chunk) 损坏跨分片中文并绕过 2MB 字节上限 |
| [BUG-768](BUG-768-hub-put-doc-rejects-empty-text-and-delete.md) | P1 | 修复就绪 | Hub PUT /docs 拒绝空文本 ""，空文件与 deleted: true 均返回 400 |
| [BUG-769](BUG-769-hub-malformed-uri-500-and-lenient-parseint.md) | P1 | 修复就绪 | Hub 畸形 percent 编码返回 500 且 If-Match/query 宽松 parseInt 放行脏值 |
| [BUG-770](BUG-770-hub-missing-seat-and-target-validation.md) | P1 | 修复就绪 | Hub 缺角色与目标席位校验，放行 ghost-role、自问及不存在目标 |
| [BUG-771](BUG-771-hub-listdocs-unescaped-sql-like-wildcards.md) | P1 | 修复就绪 | Hub listDocs 将 prefix 未转义拼入 SQL LIKE，_/% 通配符越界匹配 |
| [BUG-772](BUG-772-hub-long-poll-ignores-client-disconnect.md) | P1 | 修复就绪 | Hub 长轮询忽略客户端断连，中止后仍每 25ms 空转查询 SQLite |

### 本轮修复批次交接（BUG-760..772，2026-12-19 用户授权全批清零）

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 留痕与验证 |
|---|---|---|---|---|---|
| A | BUG-760 / BUG-761 | 容器锁身份仅看 `(pid, mtime<=120s)` 误撞低 PID；镜像带宿主 `darwin-arm64/system.node` 且 `--ignore-scripts` | `lease.ts` 增加 `procStartToken`（Linux `/proc` + `hostname`，可注入）；`.dockerignore` 排除 `packages/*/bin/`，`Dockerfile` 调上游 `build.ts --host-addon-only` | 1 | `commit`；`lease.spec.ts` + `deploy-assets.spec.ts` |
| B | BUG-764 / BUG-762 / BUG-763 | 部署入口重启覆写权威状态 + 无健康检查/退避 | `registerSeat` 禁纪元回退且 `hub-entry` 仅初始化缺失席位；`node-entry` 保留既有 `seats`；`compose.yaml` 补 `/health`、`hub-duty` 指数退避 | 2 | `BUG-764` 同步 `2026-12-18-company-hub.md`，余 `commit`；`hub-store.spec.ts` + `deploy-assets.spec.ts` + `hub-duty.spec.ts` |
| C | BUG-767 / BUG-768 / BUG-769 | `hub-server.ts` 入站缺字节流累积与严格标量解析 | `readJson` 累积 `Buffer[]` 并按真实字节限 2MB；`PUT /docs` 允许 `""` 且 `deleted: true` 可省 `text`；`URIError`→400、`/^\d+$/u` 严检 | 3 | `commit`；`hub-server.spec.ts` |
| D | BUG-770 / BUG-771 | `hub-store.ts` 写入口与前缀查询缺边界校验 | 三写入口校验 `isRoleId`/已注册目标/禁自咨询；`listDocs` 转义 `\`/`%`/`_` 并用 `ESCAPE` | 4 | `BUG-770` 同步 `2026-12-18-company-hub.md`，余 `commit`；`hub-store.spec.ts` + `hub-server.spec.ts` |
| E | BUG-772 / BUG-765 / BUG-766 | 长轮询断连泄漏、硬编码 `127.0.0.1` URL、`/pulse` 未校角色/白名单 | 长轮询绑 `close`/`shutdown` `AbortSignal`；按真实 `address` 派生 `url`；`pulseSeats` 校 `isRoleId` 且非白名单 403；重建 S4-local 七容器总验 | 5 | `BUG-766` 同步 `2026-12-18-company-hub.md`，余 `commit`；`hub-server.spec.ts` + `hub-pulse.spec.ts` + 真栈 |

> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；修复进行中可在本页「活跃清单」下暂记本轮交接，全批结案迁入归档池后随卡移出本页（不长期累积历史流水），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
