---
topic: 用户故事驱动的轻量端到端探索第一轮 —— 实跑记录与证据
intent: 记下 2026-12-25 这一轮跑了哪些 Story Charter、哪些通过、哪些异常、证据在哪、哪些只是观察没立卡
---

# 实跑记录（2026-12-25）

## 环境与工具

- dev 观察窗：`source tools/dev/env.sh && pnpm window --detach`（隔离 home `runtime/harness-home`、workspace `company-workspace`）。本轮端口：59623 → 58240 → 59965。
- 一次性探索脚本：`runtime/tmp/story-e2e/`（gitignored，跑完即删；不进 `tests/`、不进 CI）：
  `explore-lib.ts`（两段式导航 + 关首启模态 + 选工作区 + 新会话）+ 各 `scenario-*.ts`。
- 标准探针：`probes/browser-visual/cdp-probe.ts`（全页签、console 环、SSE 绊线）。
- 真模型：dev home 有凭据；`用一句话自报角色与职责。` 一次成功（19 秒）。
- 注意：`runtime/**` 证据是 gitignored 的临时现场；本材料抄下关键数字与路径，供复核时重跑。

## 结果一览

| Charter | 结果 | 关键数字 / 现象 |
|---|---|---|
| SC-01 总部首屏 | 通过 | 近期 3 条；「已自动收起」4→5（新建会话后） |
| SC-02 档案室四档 | 通过 | 67 / 活跃 20 / 归档 47 / 未入台账 11 逐档与行数一致 |
| SC-03 搜索与空态 | 通过 | 决策 → 34；乱串 → 空态 + 清除搜索 → 恢复 67 |
| SC-04 全文 / 打开 | 通过 | 全文 → 收起；打开 → org-atlas final 预览 |
| SC-05 台账 | 通过 | 58 场 / 成品 57 / 墙钟未记 23，与 `kb/motion-ledger.md` 逐行一致 |
| SC-06 作战室 | 通过 | 7 项完成；3 已交稿 + 2 遇阻；委派流程 6 节点 2 未完成 |
| SC-07 角色切换 | 通过 | CEO 默认；选 CFO 生效；6 角色菜单齐全 |
| SC-08 真模型一句话 | 通过 | 19 秒；回复自述 CEO 职责；新会话出现在侧栏 |
| SC-09 切换工作区 | 部分 | chip 变 rehearsal-workspace；HQ 仍显示 company-workspace（未定性） |
| SC-10 归档会话 | 未确认 | 点「归档会话」后会话仍在列表、`archivedSessionIds` 未增（疑点） |
| SC-11 重启观察窗自检 | **异常** | 两次 `--restart` FAIL（composerReady=false）→ 立 [BUG-1181](../../fixed_bugs/BUG-1181-window-restart-selfcheck-composer-not-ready.md) |
| SC-12 跨会话重置 | 未跑 | 下一轮 |

## 关键证据（gitignored 现场）

- 初始全页签探针：`runtime/tmp/story-e2e/recon-verdict.json`、`recon-body.txt`（67 份成品、2 页签）。
- 档案室筛选/搜索：`scenario-archive-02.ts` 输出（11/20/47/67 与行数一致；决策→34）。
- 台账：`ledger-after-wait.txt`（统计 58/57/23 与文件一致）。
- 真模型：`ask-01-transcript.txt`（「已完成，用时 19 秒」）。
- 自检失败：`runtime/harness-home/diagnosis/cdp-probe-2026-12-25T07-27-10-013Z/` 与 `…07-51-22-160Z/`（verdict.json / body.txt / page.png）。
- 同族 flake：`ui-scene.entry.ts --isolated --lang en` 第一次 FAIL（`cdp-probe-2026-12-25T09-17-58-658Z/verdict.json`：`composerReady:false`、`tabsOpened:[]`、guide 缺失 War Room/Archives），同命令重跑 ALL PASS（`09-19-09-343Z`）。
- `pnpm test`：`Test Files 2 failed | 449 passed (451)`、`Tests 2 failed | 4921 passed (4923)`（日志 `runtime/tmp/story-e2e/pnpm-test-2.log`）→ [BUG-1182](../../fixed_bugs/BUG-1182-debt-ceiling-metric-list-misses-new-exemption-meta.md)、[BUG-1183](../../fixed_bugs/BUG-1183-cultivation-bad-frontmatter-fixture-stale-after-strict-envelope.md)。

## 全量回归（`pnpm test`）的两个红

1. `tests/repo/budget/debt-ceiling.spec.ts`：`static-audit 的 metric 清单变了` —— baseline 多了 `ratchetExemptionMeta` / `unknownCastExemptionMeta`（eaf34fd0，R8-F3），spec 的 expected 清单（12）没同步（14）。
2. `tests/lib/cultivation/cultivation.spec.ts` BUG-629 用例：`expected undefined to be 'corrupt'` —— 夹具含 `no-colon-line`/`bad-key`，R8-F4 收紧 `splitFrontmatter` 后整块 `present:false`，`parseRecord` 返回 null。

两者都是「R8 修完没同步旧 spec」的 HEAD 红灯，已各立一卡（P1）。

## 未立卡的观察（下一轮再判）

1. **首开慢**：台账页签加载约 6–9 秒、HQ「决策与成品」约 9 秒才出数据（「读取中…」）。未定量、未归因；可能是 dev 窗口 + 171 会话的 RPC 慢，不立卡。
2. **切换工作区后 HQ 仍显示旧盘**：composer 切到 rehearsal-workspace 后，HQ 的「当前公司盘：company-workspace」没变（HQ 可能按 primary session 取 cwd，语义待确认）。
3. **「遇阻」席位与任务板**：2 个席位 `turn/end reason=blocked`（CMO/VP-Sales 第二次修订时连续 edit 未先 read → no-progress 闸门），但任务板 7/7 完成（第一轮已完成）——两处不矛盾，未立卡。
4. **AttentionTab 的 cwd 过滤仍 fail-open**：`AttentionTab.tsx:290` `typeof itemCwd !== 'string' || itemCwd === hostCwd` 与 BUG-1147 修掉的两处同形；但上游 `historyCandidates` 已 fail-closed，未证可达，未立卡。
5. **归档会话无反应**：两次点击（JS `.click()` 与 Playwright 指针 click）后列表未变、`archivedSessionIds` 未增。可能是点击没触发 Radix `onSelect`，未确认是产品缺陷。

## 下一步

- 复现并定位 BUG-1181（窗口 `--restart` 自检 composerReady=false）。
- 对 SC-09/SC-10/SC-12 补证据。
- 做「故事可发现率」回顾（抽 R7/R8 的 20–30 张卡，问 Story Charter 能不能发现它）→ 决定是否值得铺开。
