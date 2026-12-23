---
topic: 第七轮全仓找 bug 计划与实跑记录——RE-51 / RE-31 深化 × 第六轮未盲审批回归 × 冷区全覆盖
intent: 记录 RE-51 / RE-31 消化后对本仓测试策略缺口的诊断、6 路只读侦察矩阵、实跑复现证据、70 张 BUG-1063..1132（12 P0 + 58 P1）根因聚类与长期测试防线建议（只报不修）
---

# 第七轮找 bug 计划与实跑记录（2026-12-23）

> 基线 HEAD：`4042d72e`（第六轮 64 张 `BUG-999..1062` 已修归档；立卡前 `Next BUG ID = 1063`，立卡后 `Next BUG ID = 1133`）。
> 约束：**只报不修**，零 `packages/company-pack/src/`、`tests/`、`checks/`、`tools/`、`docs/`、`vendor/dsh/` 改动。

## 1. RE-51 / RE-31 消化与本仓测试策略诊断

对照 `20-deliverables-classics-craft`（RE-51）与 `20-deliverables-classics-dynamic`（RE-31），本仓已有不错的基础设施（58 道结构门禁、AST `R1–R6`、DSH 原生测试梯队、`replay` 5 场景、具名 `BUG-nnn` 棘轮），但对比前六轮逃逸样本仍存在 **5 处系统性盲区**：

1. **RE-31 Ch.05「合入补丁即回归源」（Trail of Bits：130+ 已审合入 PR 仍出 21 回归）**：第六轮一次合入 12 批修复（`BUG-999..1062`），其中 **B8–B11（24 张）未经独立盲审**。本轮实证从 B8–B11 直接抓出 `copyFileSync` 跟随软链覆写（P0）、`prd-check` 4 级标题吞节、`pending-sources` 丢 frontmatter、`parseMeta` 截断 `#`、`frontmatterEndOffset` 放行散文、`yaml-scalar` 静默毁 `\uXXXX`、`clip(s, Infinity)` 返回 `""`、`useCultivationBoard` ABA 竞态与 `bootstrap.ts` TOCTOU `unlinkSync`。
2. **RE-31 Ch.02「ParseGap 守卫↔执行器分裂 & Diffo 上游对拍」**：缺少对 `vendor/dsh` 权威实现的差分对拍测试，以及守门解析器 vs 执行器共享语料。本轮抓出 `sessionStoreKey()` 与 `vendor/dsh` `projectKey()` 严重漂移（P0；单测 `session-store-key.spec.ts` 甚至锁死了错值，撞上 RE-51 Ch.03「顺手抄输出」陷阱）、`prd-gate.ts` `findIndex` vs `lastIndexOf`（P0）、`dutyDraftWriteProblem` 相对路径基准与执行器分裂、`tracked-secrets.ts` vs `ci-security-gates/lib.ts` 解码分裂。
3. **RE-51 Ch.04「多 Runner / 模拟漂移」**：`tests/checks/deploy-scripts.test.ts` 用合成纯文件归档 mock `docker`，从未测试 `node-entry.ts` 真实建出的软链卷结构，导致 **`backup-local.sh` + `restore-local.sh` 100% 拒绝每一份真实 S4 备份（P0）** 长期漏网。
4. **RE-51 Ch.05「Gate Presence ≠ Safety Invariant & 反常探针」**：Round 6 只锤了 5 个安全门禁，其余 ~50 道门禁与审计缺少负向元探针（git 报错 fail-open、拼错 CLI flag、字符串内 `/*…*/`、尾斜杠、`Infinity`/`NaN`、损坏 `.jsonl.zstd`、空目录假绿）。本轮直接揪出 4 个门禁级 P0（`repo-closed.ts`、`security-scan.ts`、`company-root-carriers.ts`、`company-static-audit.ts` CLI）。
5. **RE-51 Ch.03「有损投影（Lossy Printer）」+ RE-31 Ch.07「非崩溃副作用与权限撤除」**：Client 投影缺少必填不变量字段（`hasMore`、解析失败态、切盘重置、并发 `scope` 代次）与远程载荷畸形测试；Host `company-node`/`hub-server` 缺少 DTO 泄露审查（`claimToken` 明文暴露 P0）、并发断开/取消、软链与日志脱敏矩阵。

## 2. 六路只读侦察分工与产出

| 路 | 覆盖域 | 武器侧重 | 产出（去重后） |
|---|---|---|---|
| Scout 1 | 第六轮 B8–B11 未盲审批 + B1–B7/B12 新原语 | RE-31 Ch.05 回归 / Ch.01 Dodgy Diff / Ch.02 差分 | 13 张（`BUG-1063..1075`，含 **2 P0**） |
| Scout 2 | `host/company-node/*`、`host/hub/hub-server.ts`、`host/logging/*`、`host/startup/*` | RE-31 Ch.07 `ToFu`/`RES-REM` + 鉴权/并发/脱敏 | 12 张（`BUG-1076..1087`，含 **2 P0**） |
| Scout 3 | `host/commands/*`、`delegation/*`、`workspace/*`、`cultivation/*`、`ledger/*`、`run-bundle/*` | RE-31 Ch.02 `ParseGap` + Ch.07 副作用/写闸 | 12 张（`BUG-1088..1099`，含 **2 P0**） |
| Scout 4 | `client/*` 冷区（`contract`/`cultivation`/`preset-picker`/`tabs`/`ux`/`wiring`） | RE-51 Ch.03 有损投影 + 跨盘竞态/原型链/崩溃 | 11 张（`BUG-1100..1110`，**11 P1**） |
| Scout 5 | 其余 ~50 道 `checks/gates/*`、`checks/audit/*`、`checks/lib/*` | RE-51 Ch.05 门禁元探针 + RE-31 Ch.07 fail-open | 12 张（`BUG-1111..1122`，含 **4 P0**） |
| Scout 6 | `tools/deploy/*`、`release/*`、`eval/*`、`dev/*`、`repo/*` | RE-51 Ch.04 模拟漂移 + 备份/凭证/工具链 | 10 张（`BUG-1123..1132`，含 **2 P0**） |

> 注：Scout 1 #3 与 Scout 3 #6 对 `presented-ledger.ts` `mergePresented` 的 `__proto__` 写入丢失有重叠，已合并入 `BUG-1065`；`presentedOf` 的未锚定 `dirMatch` 正则与无 `Object.hasOwn` 读取作为独立根因保留于 `BUG-1093`。

## 3. 总览与建议修复聚类（暂不执行，待用户授权）

- **总计**：**70 张（12 P0 + 58 P1）**，全部 `status: 调查中`。
- **12 张 P0 优先级建议**：
  - 安全/越权与数据覆写（6）：`BUG-1063`（`bundle-manifest` `copyFileSync` 软链覆写）、`BUG-1064`（`compliance-guards` `"constructor"` 绕过）、`BUG-1076`（`hub-store` 明文泄露 `claimToken`）、`BUG-1077`（`rotating-log` 跟随软链与竞态 `ENOENT`）、`BUG-1088`（`write-gate` 无 owner 锁块被清空）、`BUG-1089`（`prd-gate` `findIndex` 绕过）。
  - 门禁失明/假绿（4）：`BUG-1111`（`repo-closed` git 错误 fail-open）、`BUG-1112`（`security-scan` 无视退出码与空/多文件清单）、`BUG-1113`（`company-root-carriers` 字符串 `/*…*/` 抹除活代码）、`BUG-1114`（`company-static-audit` 未知 flag exit 0）。
  - 备份/评测失灵（2）：`BUG-1123`（S4 备份/恢复软链必败）、`BUG-1124`（`sessionStoreKey` 与 `vendor/dsh` `projectKey` 漂移）。

| 建议批 | 卡片范围 | 共同根因 |
|---|---|---|
| R7-B1 | `1063, 1072, 1077, 1080, 1091, 1092, 1128` | 软链/TOCTOU/写闸顺序与 `O_NOFOLLOW` 物理路径原语 |
| R7-B2 | `1064, 1088, 1089, 1090, 1099, 1097, 1098` | 权限/守卫与执行器分裂（`constructor`/无 owner 锁/`findIndex`/基准目录/`duty-*` 漏护） |
| R7-B3 | `1076, 1078..1087` | `company-node` / `hub-server` / `logging` / `startup` DTO 泄露、信封校验、并发取消与轮询写放大 |
| R7-B4 | `1065, 1093, 1094..1096, 1107..1109` | 原型链 / `Object.hasOwn` / Zod `z.record` 剥离 `__proto__` 与远程畸形载荷守卫 |
| R7-B5 | `1066..1070, 1073..1075, 1102, 1110` | Markdown/YAML/命令字符串双解析分裂与代数边界 |
| R7-B6 | `1071, 1100, 1101, 1103..1106` | Client 投影丢字段、跨盘竞态、ABA 锁与未捕获 Promise 拒绝 |
| R7-B7 | `1111..1122, 1071(tracked-secrets)` | 门禁/审计元防线（fail-open、未知 flag、AST/词法盲区、contradictory `PASS`） |
| R7-B8 | `1123..1132` | S4 备份/恢复真实布局、与 `vendor/dsh` `projectKey` 单源对齐、`team.ts` 生命周期、凭证脱敏与 `converge` 递归 |

## 4. 建议下一步沉淀的长期测试防线（RE-51 / RE-31 落地）

1. **所有修复批次强制独立盲审**（第六轮 B8–B11 漏盲审直接产出 13 张回归/遗漏卡）。
2. **`vendor/dsh` 差分对拍套件（RE-31 Ch.02 Diffo）**：对 `sessionStoreKey`、`projectKey`、`yaml-scalar`、`markdown-shape`、`parseMeta`、`prd-check` 建共享输入对拍矩阵，删除锁死错误输出的旧单测。
3. **S4 真实卷布局往返 smoke（RE-51 Ch.04）**：用 `node-entry.ts` 真产出的软链结构喂给 `backup-local.sh` → `restore-local.sh`，取代纯文件 mock 归档。
4. **门禁反常变异元测试（RE-51 Gate 05）**：给全部关键门禁与审计脚本自动注入「拼错 flag / git exit 128 / 空目录 / 损坏 `.zstd` / 字符串 `/*…*/` / 尾斜杠 / `Infinity` / 软链」，任一返回 exit 0 即红。
5. **共享原语 AST 硬规则**：全仓扫描普通对象动态 `in` / 下标、`Object.assign`、`z.record` 存用户路径键、未传 owner 的 `blockCompanyWrites`、无 `lstatSync` 的 `copyFileSync`/`appendFileSync`/`symlinkSync`。
6. **统一凭证脱敏词典 + 负向 PBT（RE-31 Ch.03）**：收敛 `tracked-secrets`、`ci-security-gates`、`host-observability`、`dev-instance`、`dev-tab-diag`、`feedback-trace` 六处分散正则为单一原语，跑格式变异语料。
