---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-430：`session_search` 在真实 home 上 100% 超时——每个角色被自己的史官能力拖住

> 严重级别：P1（六个角色的 persona 都把「查历史会话」指给它；它一次也回不来）｜发现：2026-12-01｜状态：调查中
>
> **留痕**：[Note](../../../notes/implemented/architecture/2026-12-01-session-search-unmounted.md)

## 症状

随口一句「用 session_search 查一下过去会话里 reconciliation 相关的工作」，CEO 连续调用 3–6 次，**每次都返回**

```text
Error: tool call timed out after 30000ms
```

轮次因此拉长、最后要么空手收口，要么改去翻盘上文件。同一台机器上，**fresh home 里同一个工具立刻返回正常结果**。

## 实测矩阵（2026-12-01，真模型 + 真 web 实例，`explore-evidence --drive`）

| 阶段 | 语料 | 尝试 | 结果 |
|---|---|---|---|
| 阶段 A：索引停在 1,836（盘上 4,453） | 247MB | 12 | 全部 `timed out`（30s ×7、120s ×3、`openAt:startup`+60s ×2） |
| 阶段 B：一次 300s 调用把索引推到 **4,509**（盘上 4,453） | 343MB | 1 | **仍然 `timed out after 300000ms`**（同一次调用还顺带把索引写大了） |
| 阶段 C：索引已到 4,509 后再跑 | 343MB | 3 | 30s ✗、300s ✗（**收敛之后也超时**） |
| 隔离 fresh home 对照 | 2 场 | 1 | **成功返回**（`isError: false`） |

**两阶段的读法（别混成一句「永远 1,836」）**：reconcile **会给索引增量**（阶段 A→B 涨了 2,673 行），
说明它不是死锁；但**每次调用仍在 deadline 内跑不完**——阶段 C 是「索引已大于盘面、仍有 56 行待删」的状态，
行数相等也不等于 reconcile 无事可做（vendor 按 revision/fingerprint 决定重读，`session-query-sqlite/src/index.ts:407-418`）。
所以本文能下的结论只有一条：**在我们试过的任何 deadline 内，这个调用都回不来**；
「是不是积压」没有被我证明——阶段 B 的增长恰恰说明它可能只是「太慢」。

## 已排除

1. **不是查询慢**：直接对索引库跑 FTS5
   `select count(*) from persisted_docs where persisted_docs match 'reconciliation'` → **0.07s / 592 命中**。
2. **不是工具面缺失**：`session_search` 正常挂载（`company-tool-session-query` 行在 `cordis.patch.yml`），
   调用能进到服务层才超时。
3. **不是 workspace 隔离问题**：在 `company-workspace`（405 场会话）与 `explore-workspace`（空盘）两个 cwd 都超时。

## 根因（当前证据指向）

索引库 `persisted_sessions = 1,836`，盘上 4,453 场会话目录（早先快照 4,497）—— **索引落后约 2,600 场**。而
`session-query-sqlite` 的 reconcile 在**每次搜索的 deadline 内**跑（`_serialized` → `_reconcile`）：
中途 abort ⇒ 这次调用的工作不计入返回结果，下一次仍要重跑同一批 ⇒ 观察到的是「每次调用都超时」。（阶段 B 说明增量并非不落盘，只是慢到任何试过的 deadline 都装不下。）

三个已验证的旋钮都救不了：

- `searchTimeoutMs: 120000` ⇒ 仍超时；
- `openAt: startup`（reconcile 挪到启动期）+ `searchTimeoutMs: 60000` ⇒ 仍超时；
- 索引库 mtime 在搜索期间**不变** ⇒ 确实每次都回滚。

（实验性改动已全部还原，`cordis.patch.yml` 回到 `openAt: first-search` + 默认超时。）

## 复现

```sh
source tools/dev/env.sh
node probes/analyze/explore-evidence-probe.mjs --drive --preset ceo \
  --cwd company-workspace \
  --prompt '用 session_search 查一下过去会话里 reconciliation 相关的工作，给一两条命中。'
# 观察 records[0].tools 里 session_search 的 isError === true，error 文本为 timed out
```

对照（同一命令加 `--isolated`，语料极小）⇒ 同一句话能拿到命中。

## 失败类与同类排查

- 失败类 = **「产品承诺了一项它做不到的能力」**（同族：BUG-425/427/428/429 的「内容-机制不一致」）。
- 扫了什么：工具挂载行、`session-query-sqlite` 的 reconcile/deadline 实现、索引库与盘上会话计数、FTS 直查耗时、三种配置旋钮。
- 不扫：vendor 侧 reconcile 的算法本身（只读面）。

## 修复方向（待裁）

1. **上游提案（推荐）**：reconcile 必须能**断点续跑**（已索引到哪落盘），或移出工具 deadline（后台任务 + 进度可观察）。
   这是根因，pack 侧没有真正的修法。
2. **pack 侧止血**：把 `session_search` 从公司角色工具面摘掉，同时改六份 persona 的「查历史」指向 `kb/motion-ledger.md` + CHARTER 收敛纪要 + `deliverables-archive/`（journal 只保当轮），
   由「必然失败」变「不承诺」；代价 = 丢失小 home 上确实可用的历史检索。
3. **运维兜底**：文档写清「大 home 上该索引会停摆，可删除 `cache/company/session-search-*.db` 重建」——
   但重建同样会撞 deadline，除非语料变小，故只能算治标。

## 已修判定

1. 组合里不再有 `company-session-search` 组、`company-session-query-sqlite` provider 与 `company-tool-session-query` 工具
   （`preset.entry.mjs` 的真挂载检查反向钉住：`entries` 里这两行必须是 0）；
2. 六份 persona 不再把「查历史会话」指向它——改读 motion-ledger / CHARTER 收敛纪要 / deliverables-archive（内容面守卫 `tests/presets/network-channel.spec.ts`
   的「公司内容面不再承诺会话库检索」钉住：presets + content 里 `session_search` 出现次数 = 0，且 patch 的非注释行不含那三行）；
3. 同一轮真会话不再为「查历史」烧一轮 + 挂 5 分钟（工具已不在模型可见工具面）；
4. `npx vitest run tests/presets` / `node checks/lanes/preset.entry.mjs` / `node checks/lanes/replay.e2e.mjs`（5 场景）/ `pnpm verify` 全绿。

## 修复证据

- 改动面：`packages/company-pack/cordis.patch.yml`（删组）· `packages/company-pack/presets/*/agent.cordis.yml`（6 份 persona 改历史口径）· `tests/presets/network-channel.spec.ts`（新增内容面守卫）· `tests/presets/presets.spec.ts`（patch 形态判据反转）· `checks/lanes/preset.entry.mjs`（真挂载检查反转）· `snapshots/replay/*`（5 场景 `--refresh`）· `docs/reference/package-catalog.generated.md`
- 红：把 `cordis.patch.yml` 里那三行声明加回真树 ⇒ `npx vitest run tests/presets` 的「patch 里没有 sessionQuery 组/provider/tool 的声明行」与「公司内容面不再承诺会话库检索」双双红；`node checks/lanes/preset.entry.mjs` 也红（`company-session-query-sqlite 又被挂回（1 行）`）。
- 绿：同两条命令在删回后绿；`npx vitest run tests/presets` 147 passed；`preset.entry.mjs` ALL PASS（11 preset 真挂载）；`replay.e2e.mjs` 5/5 ALL PASS（刷新后）；`pnpm verify` ALL PASS。
- 提交：commit a471834f

### 根因定量（写在这里，防止有人一句「调大超时」就挂回去）

| 事实 | 数值 |
|---|---|
| 盘上会话 / 索引内会话（阶段 C） | 4,453 / 4,509（索引多于盘面 56 行 = 有 deletes 待写，不能叫「追平」） |
| 三档 deadline 实测 | 30s ✗、120s ✗、**300s ✗（索引涨到 4,509 之后仍然超时）** |
| 直接对索引跑 FTS5 | 0.07s / 592 命中（查询本身不是瓶颈） |
| 语料全量读+解压（4,453 场） | ≈3.3s（也不是 IO 瓶颈） |
| vendor 侧结构 | `searchSessions` → `_serialized` → **`_reconcile` 每次调用都跑**；`openAt: startup` 只挪开库不挪 reconcile |

**结论**：这不是「调大 supertimeout 能解决」的问题，是每次调用都有一项跑不完的工作 ⇒ 移出产品面。

### 恢复条件（别凭感觉挂回）

上游让 reconcile 可断点续跑、或移出工具调用 deadline（后台任务 + 进度可观察）后再谈挂回；
届时把 `presets.spec.ts` / `preset.entry.mjs` 的正向断言与六份 persona 的历史口径一起改回。
