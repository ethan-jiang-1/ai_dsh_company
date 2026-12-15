# Agent Note: `/company-diagnostics` 点名 Web client 模块图缺失依赖

Status: implemented

> Owns: `packages/company-pack/src/host/startup/client-readiness.ts#createClientReadiness`
> Pin: `tests/host/startup/client-readiness.spec.ts`
> Supersedes: 无

## 问题

公司 Web client 半场依赖 `dsh.client.inject` 声明的上游包行；任一声明包缺席或本包行未被
client 模块图组合时，浏览器端的公司贡献会安静地停在 PENDING，品牌、页签或任务板直接不出现。
此前 host 侧 `/company-diagnostics` 只报 workspace、数据闸门、preset 挂载、lease、错误环，
`presetHealth` 与宿主日志都可以全绿；排障只能打开浏览器 DevTools 猜是哪条包边或哪一行缺失。
`clientModules` 服务已由 host 持有，它的图行同时携带本包 manifest 的 `inject` 清单，
因此缺失可以确定性点名。

## 决定

1. `createClientReadiness` 软注入 `clientModules`（无该服务时只报告 unavailable，不阻塞启动），
   纯函数 `readClientReadiness(graph, packageName)` 读取本包行声明的 `inject`，与图中现有行比较，
   返回 ready / missing-dependencies / company-row-missing / unavailable 四态；不在 host 另存一份
   inject 清单。
2. `/company-diagnostics status` 新增“客户端模块”行：缺依赖时点名缺失包，本包行缺失时点名本包，
   没有服务时显式 unavailable。启动侧在 client 图变化与短暂宽限期后，经 `company:client-readiness`
   日志与 stderr 点名同一判据的失败态，用户不必先打开诊断命令。
3. 该 diagnosed 面只覆盖**模块图到达边**。浏览器内 Cordis 服务级等待仍由 DSH client 自己的
   fiber/诊断负责；本模块不宣称能证明 client 半场已激活。`clientModules` 以 optional peer 声明，
   host 侧走软注入，非 Web/缺服务组合不产生假告警。

## 备选方案

- **只靠浏览器错误环或 console 报错**：PENDING 不抛错，错误环收不到；必须在 host 侧有第二条
  可见信号，且能在 `/company-diagnostics` 现查。
- **在 host 硬编码 18 个包名**：第二事实源会在 manifest/组合变化时漂移；改读本包 client 行的
  `inject` 清单，图行即 manifest 的组合结果。
- **强制 client 半场写心跳回执**：当模块边缺失时 client 根本不会 apply，心跳同样沉默；host 图
  比较不要求 client 先启动，且与 owner Note 的只读诊断方向一致。
- **把 client 模块图依赖设为 required host inject**：会让 host 在主组合缺依赖时整插件不启动，
  失去诊断本身；继续软注入并区分 unavailable。
- **只在启动日志打印**：临时排障可以但无法按需核对当前图；保留 status 读法，启动日志作为
  被动发现通道。

## 后果

- **买到**：缺失的 `dsh.client.inject` 包名、本包未组合与无 clientModules 服务三种原因分别可见；
  启动日志与 `/company-diagnostics` 共用 `readClientReadiness`；不需要浏览器也能归因到包名。
  `client-diagnostics` 的双语输出把 host CJK 棘轮从 31 提到 40，换来 `zh`/`en` 四态成对。
- **付出**：preflight 依赖 DSH 的 client module graph 形状（pin 住 0.3.0-rc.2）；它不能看见
  浏览器内 Cordis 服务 DAG 的等待，若所有声明包都在图内而贡献仍不出现，仍需 DSH client
  fiber/诊断定位。服务缺席时 status 标 unavailable（非“全好”），但不会发启动告警。
- 本模块不改 company 数据、不写公司盘/配置、不改变 client 渲染；启动告警仍走既有 host
  日志通道；新增源码文件与启动 watcher 的清理由 `scoped.effect` 归属。

## 验证

- [`tests/host/startup/client-readiness.spec.ts`](../../../tests/host/startup/client-readiness.spec.ts)：四态纯判据、缺失包/本包行告警文案、缺服务不抛错、图更新后 report 现读、start 的 stderr 告警与宽限期，以及宽限期内 dispose 后图监听归零且越过宽限期不再迟到告警。
- [`tests/host/commands/client-diagnostics.spec.ts`](../../../tests/host/commands/client-diagnostics.spec.ts)：中文 status 含就绪行；英文 status 在 missing-dependencies 时保留缺失包名且 `en` 输出无中文；无 clientReadiness 时输出未检查而不谎报。
- 既有 [`tests/host/index/host-composition.spec.ts`](../../../tests/host/index/host-composition.spec.ts) 持续在真 Cordis 组合下跑 `apply`/dispose；无 clientModules 组合的 host 不应因软注入失败。
- [`packages/company-pack/README.md`](../../../packages/company-pack/README.md#排障) 与 [`README.shipped.md`](../../../packages/company-pack/README.shipped.md#diagnostics) 把客户端模块图写入 `/company-diagnostics` 的可见摘要；`README.shipped.md` 的用户入口与安装手册同步说明缺失包会点名。

## 独立盲审

- 首轮无历史上下文只读盲审（2026-12-16）在验收测试面发现 1 个阻断：宽限期清理测试只检查“无迟到告警”，没证明 dispose 前后监听数从 1 归 0，也没证明计时器真的被清掉；当时本 Note 的验证声称覆盖了该项。已补 `start` 订阅/退订断言，以及宽限期内 dispose 后推进计时器不再告警的用例。
- 修复后第二轮无历史上下文只读盲审复核全部改动：**APPROVE（blocker=0）**，并确认上述清理用例在缺陷实现上会红（同一夹具在未 dispose 的上一用例会于宽限期后告警）。非阻断建议中，README 章节锚点已改到“排障”；`company:client-readiness` 日志命名的直接断言保留为未直接断言面。
