---
status: 待落地
opened: 2026-12-19
---

# 推敲：远端多角色协作 Part 1 端到端对抗测试与缺陷深挖计划（20+ Bug 战役）

> 立卡：2026-12-19 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：implementation — 按 10 维对抗测试矩阵实跑 Part 1 端到端找 bug 战役，在 `_backlog/bugs/` 立 ≥20 张独立真复现缺陷卡（仅阻塞后续测试的 P0 缺陷当场修复）

**问题与期望结果：** Part 1（[已归档 Part 1 卡](../_archive/settled_issues/2026-12-17-remote-multi-role-collaboration.md)）虽已完成单测、keyless 车道与首屏浏览器检查，但实现者自查存在天然盲区，尚未经过真实容器栈、原始 TCP/HTTP 边界、并发租约、双根同步、冷会话唤醒与六席真浏览器的系统对抗测试。本计划通过 **W1–W10 十维对抗矩阵**（[测试矩阵](../research/remote-agent-file-collaboration/2026-12-19-part1-e2e-test-matrix.md)）开展端到端找 bug 战役：先集中挖出并入账 **≥ 20 张经根因去重的真复现缺陷卡**，为后续集中批次修复与进入 [Part 2](2026-12-19-remote-multi-role-collaboration-stage2.md) 扫清暗坑。

**当前情况：**
- S4-local 七容器（Hub + 六席）与 Part 1 代码基线已就绪；
- [bugs/README.md](../bugs/README.md) 当前活跃缺陷 0 张，`Next BUG ID = 760`；
- Part 2 自包含交接包已落盘：[2026-12-19-part2-handoff.md](../research/remote-agent-file-collaboration/2026-12-19-part2-handoff.md)。

**未决问题：** 战役尚未实跑（待用户通过 `/goal` 启动）；各缺陷最终修复批次排期需等 20+ 张真缺陷卡聚类收口后由用户拍板。

**下一步：** 用户启动 `/goal` 推动按 W1→W10 逐波执行探针、立卡、每波跑 `pnpm verify`，收口时交付根因聚类批次表。

## 范围与排除项

### 纳入范围（4 条战役铁律）

1. **只找不修（Find-First, Freeze-Fixes）**：发现缺陷后立即提取最小确定性红复现命令/脚本与脱敏故障输出，按 [bugs/README.md](../bugs/README.md) 模板从 `Next BUG ID = 760` 起单调建卡（`status: 调查中`；即便根因证据已坐实也暂不改业务代码），同步更新 [bugs/README.md](../bugs/README.md) 活跃清单与 `Next BUG ID`。
2. **唯一先修例外（P0 Test-Blocker Only）**：仅当某缺陷直接卡死后续测试车道、容器栈启动或同步主循环，导致后续波次无法推进时，才允许先行最小化红→绿修复并按 `fix-evidence` 归档；若触碰 [policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 材料性边界，必须在卡上标明并优先用测试侧隔离绕过继续深挖其余面。
3. **去重与反凑数硬门槛（≥ 20 张独立根因真 Bug）**：
   - 同一根因跨 6 个席位或 N 条命令复现只计 **1 张卡**（其余受影响点写入该卡 `## 失败类与同类排查`）；
   - 无运行态可观察故障的纯代码风格或主观优化建议不计入；
   - 每张入账卡必须包含主代理**实跑出的红复现命令与真实输出**，绝不凭静态猜测直接建卡。
4. **破除作者盲区执行法**：按 [测试矩阵](../research/remote-agent-file-collaboration/2026-12-19-part1-e2e-test-matrix.md) 逐波在真实 Docker 栈、真实多进程、原始 socket、真实 SQLite 与真实 Playwright 浏览器上执行探针；可并行拉起无实现上下文的只读对抗子代理补充边界/竞态假设，但入账前一律经主代理实跑复现坐实。

### 明确排除项

- [Part 2 问题卡](2026-12-19-remote-multi-role-collaboration-stage2.md) 已明文延后的范围（`interface.md` 公开勾选、四桶其余三桶 UI、签字通知预填、公司脉搏 UI、S4-cloud 真实主机与域名 TLS）**严禁算作 Part 1 Bug**；
- 严禁修改 `vendor/dsh/` 一字节（[policy.md §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 遵守 [policy.md §P3/§P4](../../docs/policy.md)：单次 keyless 探针硬超时 ≤ 60s、真模型单轮 ≤ 180s；零技术授权弹窗；临时探针脚本放 `runtime/e2e/` 或系统临时目录，不污染业务代码与提交树。

## 方案与取舍

- **选「先找满 ≥20 张再按根因聚类」vs「见一个修一个」**：边找边修容易在第一个局部缺陷上耗尽预算，掩盖协议层/同步层/UI 层的系统性共因；集中找完再聚类能一次看清哪些问题共享同一根因。
- **选「实跑真栈 + 只读盲审提出假设」vs「仅跑已有单测」**：作者自写单测天然绕过自己没想到的失败路径；跨容器、跨分片、双根竞态与真实浏览器点击必须靠真栈探针验证。
- **每波固定收尾**：每完成 1–2 波更新矩阵状态并跑 `source tools/dev/env.sh && pnpm verify`，确保 `_backlog/bugs/BUG-*.md` 格式、`Next BUG ID` 单调水位、相对链接与可移植性常绿。

## 验收标准

| 维度 | 命令 / 检查 | 断言 | 红形态 |
|---|---|---|---|
| **W1–W10 全覆盖** | `rg -n "待测" _backlog/research/remote-agent-file-collaboration/2026-12-19-part1-e2e-test-matrix.md` | W1–W10 全部 10 个维度、45+ 条探针均已实跑并回填实测状态/结果（无残留「待测」） | 任一维度跳过或保留占位「待测」 |
| **≥ 20 张独立真 Bug** | `node -e "const fs=require('fs'); const n=[...fs.readdirSync('_backlog/bugs'),...fs.readdirSync('_backlog/_archive/fixed_bugs')].filter(f=>/^BUG-(7[6-9][0-9]|[8-9][0-9]{2})-/.test(f)).length; console.log(n); if(n<20) process.exit(1)"` | `_backlog/bugs/`（含途中解除阻塞已修复归档至 `_backlog/_archive/fixed_bugs/` 的 P0 卡，编号 ≥ 760）合计 **≥ 20 张**经根因去重且含可执行红复现与真实输出的缺陷卡 | 数量 < 20、重复根因拆卡、把 Part 2 范围混算进来或无实跑红证据 |
| **根因聚类收口** | 人工核查本卡 `## 落地证据` 聚类表 | 产出按共同根因聚类的修复批次表（组 / 卡号 / 共同根因 / 严重级 / 是否材料性），供用户拍板修复顺序 | 只堆平铺卡清单无聚类或未标注材料性边界 |
| **仓库门禁常绿** | `source tools/dev/env.sh && pnpm verify` | `backlog-liveness`、`Next BUG ID` 水位、`md-links`、`bare-path`、`tracked-portability`、`vendor-clean` 全部 0 失败 | 任一门禁报红 |

## 落地证据

- 立项基线：本卡与 [测试矩阵](../research/remote-agent-file-collaboration/2026-12-19-part1-e2e-test-matrix.md) 已落盘；基线门禁命令 = `source tools/dev/env.sh && pnpm verify`。
- Round 1（2026-12-19，完成 W1–W2）：实跑 live S4-local 容器探针与 Hub HTTP/原始 TCP/SQLite 对抗脚本，已入账 **13 张独立根因缺陷卡**（`BUG-760`..`BUG-772`，见 [bugs/README.md](../bugs/README.md)；含 1 张 P0：`BUG-760` 容器重建后 5/6 席位永久 `dataBlocked=true`，W10 前需处理或绕过）；零生产代码改动；剩余波次 W3–W10 待续。
- 待回填产生物：W3–W10 实跑记录、≥ 20 张 `_backlog/bugs/BUG-*.md` 卡（当前 13/20）、根因聚类修复批次建议表。

## 关闭条件

- W1–W10 全部探针执行完毕、≥ 20 张独立根因真复现缺陷卡入账、根因聚类表完成且 `pnpm verify` 全绿；
- 经无历史上下文只读子代理盲审确认无重复凑数、无 Part 2 混入、每张卡均带真复现红证据后，再按流程归档本卡并呈报修复批次请示。
