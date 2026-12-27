---
topic: 端到端用户故事第二轮实跑记录：基线、探索、复核与证伪
intent: 逐条记下「跑了什么命令、观察到什么、证据在哪」，让每条缺陷卡都能被重新走到；不把通过当安全
---

# 实跑记录（2026-12-27）

运行面：隔离观察窗 `pnpm window --restart --detach`（`runtime/harness-home/tmp/window/last.json` 里的 URL；token 不入文档），以及 `ui-scene --isolated` 自起实例。全部探针脚本只在 `runtime/tmp/`（gitignored），随意丢弃、不入回归。

## 0. 基线（先证明起点是绿的）

| 命令 | 观察 |
|---|---|
| `source tools/dev/env.sh && pnpm verify` | `verify: ALL PASS`，1 条既有警告 `dist-freshness`（`_dist` 落后，`pnpm release --check` 权威） |
| `pnpm test` | 460 files / 5023 tests 全绿（119s） |
| `source tools/dev/env.sh && pnpm window --restart --detach` | `PASS roster 11/11`、`PASS 真页面（品牌·composer·2 公司页签·console 0·error-ring 已装）`、READY（17.2s） |
| `tsx checks/lanes/ui-scene.entry.ts --isolated --seeded` | `PASS seeded-escape-world`：reload 冷读 46 RPC、aria 稳定、纵滚、390/1024 裁剪、亮暗对比度、推门直聊、WS 断连重连、client-error-chain |
| `tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en` | `en 页面无中文残留（6 个页签/HQ 视图）` ALL PASS |

## 1. 用户故事实跑（自写脚本，runtime/tmp/e2e-explore-*.ts）

| 故事 | 结果 | 证据 |
|---|---|---|
| C-01 空壳 HQ 四空间（`ui-scene --isolated --keep`） | 四空间都有合理空态；无 console error | `runtime/tmp/ui-scene-keep-empty.log`、`e2e-explore-21.ts` |
| C-02 三档数字对账 | 67 / 20 / 47 / 11 与 listitem 数逐档一致（`[role=list]` 只取「成品目录」那只，避免与台账 list 重复） | `e2e-explore-19.ts` / `e2e-explore-20.ts` |
| C-03 搜索 + 打开终稿 | `org-atlas-2026` 命中→点开→右栏 `final.md` 正文含组织全景 | `e2e-explore-04.ts` + `e2e-explore-04-after-open.png` |
| C-05 搜索会话 | 搜 `委派` 只剩 1 条；`zzzzzz` 显示无匹配；Esc 恢复 | `e2e-explore-16.ts` |
| C-06 切工作区 | HQ「当前公司盘」变 rehearsal-workspace；回 company-workspace 回到 67 份 | `e2e-explore-15.ts` |
| C-07 多节点 collaboration.json | 四桶出现；CEO=我的席位·本节点，CFO=其他席位·独立节点，COO=本节点；删文件后回单机 | 写后删掉的 `company-workspace/.dsh-company/collaboration.json`；`e2e-explore-17*.txt` |
| C-09 一句话立规矩 | 打开 dialog；空提交按钮禁用 | `e2e-explore-18.ts` + `.png` |
| C-10 以此角色开会 | 新会话 `data-company-role=vp-sales`、composer 可用 | `e2e-explore-11.ts` |
| C-11 告诉 CEO 真实业务 | CEO 新会话 composer 预填，未发送 | `e2e-explore-10.ts` |
| C-12 培养 CEO | 「返回高管班子 / 培养 CEO」专页出现 | `e2e-explore-12.ts` + `.txt` |
| C-17 窄屏布局（HQ 四空间 × 390/768/1024） | doc overflow 0、clip 0、contrast issue 0（checked 32..629） | `e2e-explore-05.ts` 输出（12 行 JSON） |
| C-27 console 0 error | 主流程 0 error；唯一 404 是 vendor `changes.summary`（有 summary 才服务，404 文档说可见），单列不算本包缺陷 | `e2e-explore-07.ts` |
| C-28 C2 两页签 | 右侧 guide 只有作战室/档案室；--expected 空壳金样 PASS | 基线 lane 输出 |
| 空壳底牌语言 | **观察未立案**：空壳（非 seeded）底牌显示英文 sample 文本（`Dream Team (sample)` / English policy lines），但这是 `content/state/company.md` 的种子文本不是 UI 文案；未见合同要求它本地化 | `e2e-explore-21.ts`；留作观察，不判缺陷 |
| 「未分组」会话出现在 rehearsal-workspace 的 HQ 正式事项 | 源码 `sessionList` 对 `cwd===undefined` 不做过滤（注释：工作区未知时不做假过滤），与合同不冲突；**不判缺陷** | company-hq.tsx:494-500 |

## 2. 缺陷复核（每个都重跑过，红）

| 卡 | 复核命令（在仓库根跑） | 观察 |
|---|---|---|
| BUG-1184/1186/1187 | `npx vitest run runtime/tmp/hunt-ops-attention-own.spec.ts runtime/tmp/hunt-ops-more.spec.ts --config runtime/tmp/hunt-ops-vitest.config.ts --reporter=verbose` | 5/5 passed（探针断言**固化当前错误观察** → 通过 = 复现成立，**不是**回归门）：AttentionTab 旧 pending 不出现且未对 lead 调 pageHistory；共享 attention-source 能读出同一条；seat unavailable→done；in-flight 假全清；resolveSignoffReason 返空 |
| BUG-1188/1189/1190/1191 | `npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-candidate1.spec.ts runtime/tmp/hunt-hq-candidate2.spec.tsx` | 4 failed / 4（断言正确行为）：dated slug ledgered=false；bucket1 文本 `待你亲自回答ceoNeed owner...`；company.md eof=false 无截断提示；切盘后 `OLD WORKSPACE ITEM` 仍在 |
| BUG-1192 | `npx tsx runtime/tmp/hunt-chrome-live-06b.ts` | 填 wiki → 第一次点 productType：`select.disabled=true expanded=false menu=0`；等 950ms 再点：`expanded=true menu=1`；wiki 已恢复 |
| 实测 `/api/session/page` 窗口 | `runtime/tmp/hunt-ops-live-12.ts` | maxMessages=50 → records 343 hasMore=true；maxMessages=800 → 659 hasMore=false（lead session） |

基线外的新失败：无（`pnpm test` 5023 全绿；`pnpm verify` ALL PASS）。

## 3. 证伪留痕（不立案）

- 成品三档计数与列表一致（67/20/47/11）——**证伪**“计数错”。
- HQ 四空间在 390/768/1024 无溢出/无 clip/无对比度问题——**证伪**“窄屏破”。
- 会话搜索 / 清空、HQ 搜索 / 过滤器 / 清空——**证伪**“搜索不可用”。
- 多节点 collaboration 的基本座位映射（self/local/remote/unlisted）正确——**证伪**“座位标错”。
- `changes.summary` 404：vendor 文档明说 summary 不保留时 404；不是本包缺陷。
- 空壳底牌英文：是 `content/state/company.md` 的种子文本，不是 UI 文案；不立案（观察）。
- 之前 scout 提到但未证实的（本轮不立案）：`rulesFilterRole` 未跨 scope 重置、`highlightedTarget` 反复 scroll、guide 待办 callout 不选 attention 子视图、quote selection child slot、CuratedPresetSeatController.select race——均列为下一轮 lead。


## 4. 收口（2026-12-27）

- 定稿：28 条 Story Charter，实跑新增 **28 张缺陷卡**（`BUG-1184..1211`；22 P1 + 6 P2），**只报不修**（P1/材料性修复待用户授权）。
- 源簇：attention/角标一致 7 张（1184/1186/1187/1196/1197/1198/1199）· 跨 scope/多节点 3 张（1189/1194/1195）· HQ 数据/状态 5 张（1185/1188/1190/1191/1192）· signoff/question 5 张（1193/1200/1201/1202/1203）· 卷宗/角色档案 4 张（1204/1205/1206/1207）· preset/策略 4 张（1208/1209/1210/1211）。
- 复核：每条卡都带「一条可重复执行的命令 + 实跑输出」；`pnpm verify` ALL PASS（只余既有 dist-freshness 警告）；本轮只动 `_backlog/`（+ 一次性探针在 `runtime/tmp/`，gitignored）。
