# Agent Note: 探索底座的判据必须锚在产品态上，失败必须自诊断

Status: implemented

> Owns: `checks/lanes/ui-scene.entry.ts`
> Pin: `tests/tools/ui-scene-seeded-session-click.spec.ts`
> Supersedes: 无

> （2026-12-09）

## 问题

TS 对齐后的一轮探索（缺陷卡 `BUG-630..646`）在真浏览器链上连续撞到八种同形的错：**门禁/探针把判据或入口锚在"碰巧的状态"上**，于是产品是对的、门禁是红的，或者反过来——产品坏了、门禁是绿的：

1. **加载语义错位**：车道用 `createRequire` 载 vendor 构建产物，tsconfig `paths` 把它换成了 TS 源并按 CJS 编译（`rrule` default 互操作崩），整条链在 import 期就死。
2. **序列化脚本带转译器 helper**：`fn.toString()` 进页面的对比度脚本带上 esbuild `keepNames` 的 `__name`，页面 `ReferenceError` ⇒ 对比度检查恒零命中（假绿）。
3. **夹具与真运行态不对齐**：种子子代理缺 `origin: 'subagent'` 与 `subagent/descriptor` v3，历史永远读不出来（`subagent/unauthorized` / `descriptor is corrupt`），探针却在断言别的东西。
4. **判据锚在错误会话上**：审计"进哪个会话"落到 standard 会话，用公司会话的斜杠净化判据去审 DSH 原生面（`/goal`、`/compact` 本就该在）⇒ EN 审计恒红、zh 只是碰巧同色。
5. **入口状态没清**：截图档在窄屏块之后回到宽屏，左栏仍是抽屉态（`[data-row-key]` 实为零）；晚弹 onboarding 遮罩在新建会话后盖住页面 ⇒ 点击静默落空，脚本却继续取样。
6. **种子世界与语言不同源**：`--lang en` 的隔离盘照写中文底牌，EN 清洁度只抓两个页签 ⇒ 同一实例的 HQ「底牌与规矩」满屏中文仍全绿。
7. **入口进程起不来**：CDP 拉 Chrome 只有一次机会，`DevToolsActivePort never appeared` 让整档红在启动阶段，且 `stdio: 'ignore'` 不收集退出码。
8. **能力修了却没接到门禁上**：判据已扩到 HQ 四空间，CI 仍跑只覆盖两个页签的旧组合档。

## 决定

把「判据锚在产品态 + 失败即诊断」写成探索底座的四条硬规则（都已在 `checks/`、`probes/`、`tools/` 落地）：

1. **入口先自愈再取样**：进 Phase B / 点会话卡之前先关弹层、清草稿、展开侧栏与工作区分组；拿不到目标卡就退回"任一会话行"这类等价目标，绝不让"点不到"伪装成产品失败（`BUG-634`、`BUG-643`）。
2. **判据锚定产品态**：要求公司会的判据就**先挑带角色徽标的公司会话**（`BUG-642`）；只有产品态成立时才判红，否则明确记为跳过并写理由。
3. **种子世界与语言/判据同源**：种盘底牌按 `LANG` 给（`BUG-641`），判据要覆盖哪一面就必须**实测抓那一面的文本**（HQ 四空间），不靠"另一个开关可能抓到了"。
4. **失败要能自诊断**：拉起失败换一次性 profile 重试一次，并把子进程退出码/信号写进错误（`BUG-645`）；新能力落地后同步升级 CI 调用档（`BUG-646`），否则能力空转。

`vendor/dsh/` 仍零字节改动：以上全部落在本仓的车道、探针、驱动与夹具上。

## 已验清单（2026-12-09 第二轮，别再重复打）

这批是**实测过且干净**的面，附可复跑入口；只有"新增/改动"碰过它们时才需要重跑。

| 面 | 怎么打 | 结果 |
|---|---|---|
| 回执去路径族（十处站点） | 真浏览器跑 `/deliverables audit`、`/delivery check`、`/req check`、`/cultivation check|revoke` | 零主机路径、零内部术语（`presented 账本存于应用存储`、`.dsh-company/…`） |
| 培养状态机边界 | 跨角色 `adopt/verify/reject`、未采纳 `verify`、不存在 id | 四种情形都给针对性回执，无静默通过、无越权写 |
| 归档搬运 | 手移成品目录到 `deliverables-archive/` → 跑一次审计 → 读索引 + HQ 决策档案 | `active 15→14`、`archive 0→1`、条目 `root` 切换、UI「活跃 14 / 归档 1」与索引一致 |
| 索引值一致性 | 比 `counts` 与 `entries`、与盘面目录数 | 只收有 `final.md` 的成品，WIP 目录不计入（语义正确） |
| 写入幂等 | 同路径连跑 `audit true` ×2 + `false` ×1 | 账本字节不变、无重复条目 |
| 设置并发写 | 两个浏览器同时 `set productType` / `set deliveryMode` | 两个字段都留存、文件合法 JSON |

**右栏公司页签打开顺序（探针必读）**：选带角色徽标的公司会话 → 点 `button[aria-label="打开右侧边栏"]` → 若 `[data-dockkit-tab]` 里没有公司页签，点 `[data-dockkit-add-tab]` 再从指南条目（`button[class*="wk-guide-entry"]`）里选「档案室」。顺序反了（先展开再选会话）右栏会是空的——2026-12-09 两次探针都栽在这上面。

已验（页签与分屏）：公司页签右键菜单 = 关闭 / 关闭其他标签页 / 审稿分屏 / 清净专注；点「审稿分屏」后两栏各自渲染（档案室 1395 字符内容完整、另一栏 开始+文件），没有空白栏。

未验（打不到）：真模型侧（长会话/失败重试/子代理运行时）——无凭据。上游两处已知缺口（会话行无 tooltip、页签拖出得 `0×0` 浮窗）按 `policy §P0` 只记录不改。

## 备选方案

- **改 vendor 客户端补 `data-*` 钩子或改斜杠菜单**：被否——`policy §P0` 绝对铁律，且上游行为（standard 会话保留 `/goal`、`/compact`）本身是对的，错的是我们的判据范围。
- **放宽/跳过判据换绿**：被否。跳过会让"EN 清洁度"退化成口号；正确做法是把判据锚到产品态上并加实测抓取（`BUG-641/642`）。
- **只在本地跑组合档、不进 CI**：被否。组合档能力不进 CI 就是空转（`BUG-646` 的教训），CI 才是这条判据的常驻执行者。
- **给每个失败点加超时**：被否。`BUG-643` 实测把超时从 5s 提到 8s 仍红——元素不在 DOM，加时间治不了锚错。

## 后果

付出的代价：EN 档多跑一次布局审计（CI 时长增加）；种盘夹具要按语言维护两份底牌内容；驱动多一层重试分支，启动路径不再是"一条直线"。

买到的：EN 清洁度从两个页签扩到十个页签/HQ 视图且真跑在 CI 上；`--seeded` 与 `--audit-layout` 的组合档从"永远红"变成可用的常驻档；启动失败有可读诊断而不是一句"没出现"；八张卡的具名守卫把这些形状钉住，回归时红在具体判据上而不是红在"莫名超时"。

另外两处**上游**（`ui-reference` / dockkit 供应商面）缺陷本轮只记录不改：① 侧栏会话行标题是 `ellipsis` 且整条祖先链无 `title`/`aria-label`，长会话名读不全；② 把任意右栏页签（含上游自己的「开始」页签）拖出停靠区，会得到一个 `0×0` 的 `_floatingCell_*`——页签从 dock 消失、浮窗不可见，只能从指南重开。两者在同一个实例上对**公司页签与上游页签行为一致**，说明与本包注册无关。

对照实验（2026-12-09，同实例、同 12 步鼠标拖拽，落点固定在右下方）：

| 被拖页签 | 拖前 dock 页签 | 拖后 dock 页签 | 浮窗尺寸 | 内容 |
|---|---|---|---|---|
| 「档案室」（本包） | `[档案室]` | `[开始]`（公司页签消失） | **0×0** | `[data-company-hub="archive"]` 仍在 DOM（内容没丢，只是看不见） |
| 「开始」（上游） | `[开始]` | `[开始]` | **0×0** | 同上 |

失败形态逐项一致 ⇒ 归 dockkit 上游；本包无从"修"，只能在卡外记录。真要缓解，唯一的合法方向是不要让自己的页签**允许**被拖出（但那要改上游的 drop 逻辑，属越界）。

同一轮还收出一族「写入失败文案」的共同规则（七个站点统一经 `host/fs/write-failure.ts`，不回显路径）：见 [失败文案不回显路径](../bug-fix/2026-12-09-write-failure-messages-are-path-free.md)。

上游仍有一处不归我们修：DSH 原生会话行的标题元素是 `overflow:hidden + text-overflow:ellipsis`，整条祖先链没有 `title`/`aria-label`，长会话名在侧栏读不全——属 `ui-reference` 供应商代码，按铁律只记录不改。

## 验证

- `checks/lanes/ui-scene.entry.ts` 的 EN 档若退回两视图档，日志会打印 `en 页面无中文残留（2 个页签/HQ 视图）` 而不再覆盖 HQ；三档组合档才会打印十个视图——守卫 `tests/repo/ci-en-lane-coverage.spec.ts` 在 CI 行被改回旧档时红。
- `tools/drivers/cdp-driver.ts` 若去掉重试与退出诊断，`tests/tools/cdp-driver-launch-retry.spec.ts` 红。
- 种盘底牌若改回无条件中文，`tests/tools/seed-session.spec.ts` 的 BUG-641 用例红。
- 种盘子检查若改回按标题直点，`tests/tools/ui-scene-seeded-session-click.spec.ts` 红。
- 审计会话挑选若删掉"先挑公司会话"一档，`tests/tools/cdp-probe-company-session-pick.spec.ts` 红。
