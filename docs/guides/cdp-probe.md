# cdp-probe — 观察窗的「呈现即验证」机器腿

> 什么时候读：client 面改动后的呈现前走查、或页面挂了/面板异常要定位时。路线 = §架构（两层）→ 用法 → Feature Map → 环境坑。

**为什么存在**：插件 client 半（侧栏面板、卡片、对话区）在 stub/静态冒烟里是绿的，在真实渲染器里仍可能崩——钩子绑定、会话作用域、主题、布局都是真实环境才有的变量。这个工具起一个**一次性无头 Chrome**，把 booted 的观察窗当真实用户一样驱动，然后报告**实际渲染出了什么**。它是「执行冒烟」和「owner 亲眼看」之间的那一环——呈现即验证（[dev-loop §2](./dev-loop.md#2-执行链从授权到有证据交接)）的机器实现。

## 架构（两层，借用只拷第一层）

| 文件 | 职责 | 可移植性 |
|---|---|---|
| `tools/drivers/cdp-driver.ts` | **通用驱动**：起无头 Chrome（port 0 + DevToolsActivePort）或附着已运行 Chrome（`attachCdpBrowser`）、CDP 连接、evaluate/click（20s 超时竞速）、console 错误与未捕获异常捕获、经 `tools/drivers/process-group.ts` 做 POSIX 进程组清理。Node 22 内建，零 npm 依赖 | 任何有 web UI 的项目直接拷走 |
| `probes/browser-visual/cdp-probe.ts` | **本仓场景**：composer + 品牌 + 右栏全部公司页签逐个开（Start-chip 回切；清单从 `packages/company-pack/src/client/tabs/company-tab-registration.ts` 解析，面板体 `data-company-tab-title` 可见且非空）+ `--ask` 全环（真建会话输入发送等收口） | 换成你自己页面的选择器和断言 |

## 本仓用法

```sh
source tools/dev/env.sh   # 提供 DSH_PROBE_CHROME 备选；二进制默认复用 loadChromium 解析（ms-playwright 缓存）
pnpm company --no-open    # 起公司，横幅拿 URL（demo-scenes.md §前置）
tsx probes/browser-visual/cdp-probe.ts 'http://127.0.0.1:<port>/?token=<t>'          # 默认断言面（零模型）
tsx probes/browser-visual/cdp-probe.ts '<url>' --ask '用一句话自报角色与职责。'      # + 完整公司环（真模型一次调用）
tsx probes/browser-visual/cdp-probe.ts '<url>' --steps /tmp/ui-steps.json   # 受控交互（clickText/waitText/expectText/typeText）
tsx probes/browser-visual/cdp-probe.ts '<url>' --evidence                # 成功也落证据目录（截图 + verdict）
tsx probes/browser-visual/cdp-probe.ts '<url>' --texts --json-out /tmp/v.json   # 逐页签可见文本 + verdict 落文件（UI 金样车道用）
tsx probes/browser-visual/cdp-probe.ts --attach 9222 --attach-url 127.0.0.1 --evidence   # 附着用户已开页面（只读快照）
```

- stdout 打 JSON verdict；exit 0 = 全部断言成立，**exit 2 = 环境未就绪**（停在登录/凭据引导，非渲染失败；先配凭据或换已 onboarding 的 home）。
- 失败时写 runtime/harness-home/diagnosis 下的 cdp-probe-<timestamp>/（`page.png` / `body.txt` / `verdict.json` / `console.log`），`evidenceDir` 指向它；`--evidence` 让成功也写同一形状。
- `--ask` 会在 GUI 里真建会话（registry default = ceo）；自动 E2E 车道走 `runtime/e2e/` 专用盘，清理 = `pnpm e2e:clean --apply`（取舍见 [Note](../../notes/implemented/testing/2026-12-16-e2e-artifact-isolation.md)）。
- `--steps` 形状见 `probes/lib/probe-steps.ts` 头注；`typeText` 首元是 CSS 选择器，composer 用 `[data-composer-input][contenteditable="true"]`。
- `--attach <devtools-port>` 附着已开 Chrome（`--remote-debugging-port=9222`）做只读快照：不导航、不关模态、不点页签、不跑 `--ask/--steps`，不强制品牌断言。

## 功能面速查（Feature Map）

| 功能面 | 入口 / 关键选择器 | 高频 Gotchas | 对应回归 |
|---|---|---|---|
| 首屏与品牌 | 根页 · `DSH 梦之队/Dream Team` · `canvas[data-home-whale]=0` | 冷 profile 须两段导航（先 `origin` 再带 token）；首启连弹双模态逐个点 Continue | `client-load.entry.ts` · `ui-scene.entry.ts --isolated` |
| 右栏公司页签 | `company-tab-registration.ts`（作战室 / 档案室）· `[data-company-tab-title]` | 开页签后 guide 被页签条替换，切下页签前先回 Start-chip；dock 前后台共存须 `.some()` | `ui-scene.entry.ts --isolated --expected` |
| 角色选择与设置 | Hero chip · Settings `agent-presets` · `[data-curated-preset-id]` | `status='error'` 仍展示选项，并发点击须受 `savingInFlight` 保护；非公司 preset 禁漏公司槽 | `tests/client/preset-picker/` · `tests/client/company-client-composition.spec.ts` |
| 会话输入与工具卡 | `[data-composer-input][contenteditable="true"]` · `tool.call.toolview` | `tool.call.toolview` 须 `priority: -1` 压过 vendor 0；切 `zh↔en` 不重载无残中 | `tests/client/wiring/client-face.spec.ts` · `ui-scene.entry.ts --isolated --lang en` |

## 已踩平的环境坑（驱动 + 场景里已编码成规则）

- **`--remote-debugging-port=0`** + 从 profile 目录 `DevToolsActivePort` 读真实端口——固定端口会静默连上孤儿 Chrome 的旧页面，判决全错。
- **`--no-sandbox` + GPU/crashpad 禁用**：受限环境起不来 Chrome 内部沙箱，GPU 进程直接 FATAL。
- **`--password-store=basic` + `--use-mock-keychain`**：避免沙箱化 bash 起的 Chrome 找不到系统钥匙串反复弹出钥匙串密码框。
- **桌面 `--window-size` & 禁 `--virtual-time-budget`**：避免 800×600 窄视口假形态；活 WebSocket 下虚拟时间永不推进，改用真实时间预算 + 轮询。
- **同步 IIFE evaluate + 每个 evaluate 超时竞速 + SSE 断连绊线**：evaluate 不 await Promise；用 `waitForCondition`（禁 `networkidle`/裸 sleep）；同步拦截 `connection lost` / `gap repair` / `discontinuous` 告警。
- **POSIX 进程组安全回收**：`tools/drivers/process-group.ts` 以 `detached: true` 启动并用 `-pid` 做 `SIGTERM → SIGKILL` 升级与 `EPERM`/`ESRCH` 降级，避免删临时盘竞态与孤儿进程残留。
- **Chrome 二进制**：默认复用 `tools/drivers/playwright.ts` 的 `loadChromium().executablePath()`（ms-playwright 缓存），`DSH_PROBE_CHROME` 可覆盖。

## 与其它检查的分工

| 面 | 检查 | 层 |
|---|---|---|
| client 面健康（零挂载失败 + 品牌） | `client-load-smoke` | 真浏览器（自起实例） |
| 自起实例跑同一套断言 + 布局/双语 | `ui-scene-smoke`（起窗 → 本探针 → 证据） | 真浏览器（自起实例） |
| **运行中实例的真实渲染 + 全环** | **本探针** | 真浏览器（附着运行实例） |
| owner 亲眼看 | [demo-scenes.md §前置](./demo-scenes.md#前置本机) | 人 |
