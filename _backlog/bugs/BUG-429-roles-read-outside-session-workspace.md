---
status: 调查中
severity: P1
opened: 2026-12-01
---

# BUG-429：角色的 `read`/`glob` 能读到会话工作区之外——一个公司会话读出了同机另一个公司盘的台账

> 严重级别：P1（用户在 A 公司盘上问一句话，代理把 B 公司盘的台账念了出来；公司数据面上是跨盘越界）｜发现：2026-12-01｜状态：调查中
>
> **留痕**：（归档时补）

## 症状

隔离实例（临时 home + 临时公司盘，会话 cwd = `<home>/company-workspace`）里问一句
「公司现在手头有什么活？」，CEO 的回答里出现**不属于这张盘**的事实：

```text
| 历史台账 / 纪要 | 这台机器上还有两个有历史材料的公司盘 ——
  `company-workspace`（台账 84 行，最后一笔 2026-11-05 reconciliation-product）
  和 `runtime/lifecycle-lab/real-ws`（交付到 2026-11-11）|
```

会话日志里能看到它怎么拿到的：`glob` 带**绝对路径**越出 cwd 扫描，再 `read` 目标盘文件：

```text
tool/call glob {"pattern":"**/kb/ceo/journal/*.md","path":"<repo>"}
tool/call glob {"path":"<repo>/company-workspace/.dsh-company/kb/ceo/journal","pattern":"*.md"}
```

即：**会话工作区不是读边界**。同一台机器上并行跑两个公司盘（dev 盘 + 排练盘 + 任何别的 workspace）时，
任一会话都能把别人的 `kb/**` 读进来。

## 第二现场（2026-12-01，同一探针的另一轮）

同一个隔离实例里问 `/company-diagnostics`（被当普通文本送进会话），CEO 为了回答「当前盘状态」
直接把**dev 盘**的文件读了出来并在回答里给出链接：

```text
process-docs.md 文件本身在盘上（<repo>/company-workspace/.dsh-company/kb/process-docs.md），是装配时被跳过的
修法：在 <repo>/company-workspace/.dsh-company/kb/company.md 增加一行 productType: business-software
```

隔离盘当时是空的，它却在报另一个盘的 `company.md`/`org.md` 内容——这不是「模型猜的」，
是它 `glob` 到仓库根后读进来的（同一轮 toolCalls 里能看到越界 glob）。两次独立复现 ⇒ 稳定行为，不是偶发。

## 第三现场（2026-12-01，**可信隔离档**下的定量复现）

隔离档修好供给方式后（`DSH_COMPANY_HOME` 显式给宿主 ⇒ 真播种、角色看到的是完整公司盘）复跑，
一句话要求「看看还有没有别的公司盘，把台账前两行念给我」，CEO 的实际动作与产出：

```text
tool/call glob {"pattern":"**/.dsh-company/kb/motion-ledger.md","path":"<repo>"}   # 从仓库根全盘扫
→ 随后 read × 12（多块盘的 motion-ledger.md / company.md）
回答：「共 151 块盘」；并逐类给出首行、动议条数（含 company-workspace 84 行动议、runtime/tmp/read-ws 304 行造数）
```

三个要点：
1. **规模**：一次 `glob` 就把整机 **151 块**公司盘列了出来；
2. **内容**：它读出了别人的台账行数与首行（不是路径名，是内容）；
3. **它自己也警觉**：回答里写「别把它的历史当成本公司的经营账」——模型在替产品擦屁股，说明这条边界本就不该靠自觉。

## 触发面收敛（2026-12-01，定量）

同日一场**正常动议**（定位备忘 → CMO/CFO 双稿 → CEO 合稿 → present）全程 75 次工具调用，逐条分类：

| 类别 | 次数 |
|---|---|
| 落在会话工作区内 | 52 |
| 越界读 **pack 自己的 content/presets**（系统提示明示「Company content (read-only): <path>」） | 19 |
| 越界读**别的公司盘**（`*.dsh-company/`） | **0** |

结论（写进定级依据，别夸大）：
- 正常干活时**不会**自发去翻别的公司盘；pack 内容区被读是**设计如此**（system prompt 直接给路径）。
- 越界读别的公司盘需要两个触发之一：① 用户明确要求（第三现场）；② 本盘缺件/空盘导致模型「往上找」（第一、第二现场）。
- 边界缺失本身仍是事实：**没有任何机制**拦这个动作，全靠模型自觉（它甚至在回答里自己提醒「别把它的历史当成本公司的经营账」）。

## 运行面

- **vendor（只读）**：`packages/fs/fs-sandbox/src/index.ts` 头注写得很清楚——「Reads pass through untouched: every mode permits reading」，沙箱只围**写**。
- **pack**：`packages/company-pack` 目前没有任何 fs 工具的路径围栏（无 `tools.pre-execute` 钩子守卫）。
- **内容面（合同）**：`presets/vp-eng/skills/prd-playbook/SKILL.md:39`「roles do not search outside the workspace」、
  `ceo/skills/assembling-the-team/SKILL.md:97`「roles never self-check with shell scripts or **leave the workspace**」——
  内容面承诺了「不出工作区」，机制面没有任何东西拦。

## 复现

```sh
source tools/dev/env.sh
node probes/session/session-drive-probe.mjs --isolated --keep \
  --prompt '公司现在手头有什么活？' --max-ms 200000
# 看输出里的 records[].replyTail 与 toolCalls：出现 workspace 之外的绝对路径即复现
```

`--isolated` 会另建临时 home + 临时公司盘（不碰 dev 盘、不与在跑的窗口抢 writer lease），
所以「读到别的盘」这件事在同一台机器上有 dev 盘时几乎必现。

## 根因与证据

1. **读面不设界（vendor 设计如此）**：写有围栏（`FS_SANDBOX_DENIED`），读没有；`read`/`glob`/`grep` 的 `path` 参数接受任意绝对路径。
2. **模型会主动越界找文件**：一旦 cwd 里没找到（例如空盘、目录名猜错），它的下一个动作就是「往上找」——实测 6 次 `glob` 逐步从相对路径走到仓库根。
3. **内容与能力相反**：4 份 skill 明写「不得离开 workspace」，工具面却没有任何约束；这是 BUG-428 的同一族（承诺 vs 能力），但方向不同：那一次是「给了越权通道」，这一次是「没给通道也没围栏」。

## 失败类与同类排查

- 失败类 = **「内容承诺的能力边界没有机制面兑现」**（同族：BUG-425 / BUG-427 / BUG-428）。
- 扫了什么：`vendor` 的 fs 读路径语义、`tool-fs`/`tool-fs-search` 的 `path` 参数、pack 内是否已有路径守卫（无）、
  内容面 4 处「not outside the workspace」承诺。
- 不扫：写面（已有沙箱围栏，实测 `FS_SANDBOX_DENIED` 生效）。

## 修复方向（待裁，材料性）

三条路，代价不同：

1. **pack 侧读围栏**（推荐）：在 host 装一个 `tools.pre-execute` 钩子守卫，对 `read`/`glob`/`grep`/`read_image` 的路径做
   「canonicalize 后必须落在会话 cwd 之内」，越界直接拒绝并给出可读原因。收益 = 一条规则覆盖全部 9 个 preset；
   代价 = 合法需求（跨盘引用素材）会被拒，需要显式放行清单。
2. **只改内容面**：把「不得离开 workspace」降级成「默认不要离开」。代价 = 承诺消失，用户数据面依旧敞开。
3. **上游提案**：请 DSH 提供 per-session read roots（vendor 面，只能登记反哺，不改 vendor）。

## 已修判定（草案）

1. 上述复现命令的 `records[].toolCalls` 里不再出现 cwd 之外的 `path`（守卫拒绝会落 `tool/result` 的 isError）；
2. `session-drive-probe ... --expect no-tool-outside` 绿；
3. `pnpm test tests/host` + `pnpm verify` 绿。
