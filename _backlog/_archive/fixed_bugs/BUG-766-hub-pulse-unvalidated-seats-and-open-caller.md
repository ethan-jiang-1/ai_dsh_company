---
status: 已修
severity: P2
opened: 2026-12-19
---

# BUG-766：Hub /pulse 未校验 pulseSeats 角色且非白名单席位仍可读取全局 finalDocs 计数

> 严重级别：P2（次要）｜发现：2026-12-19｜状态：已修（2026-12-19）｜审查：agent（独立盲审）— APPROVE (BLOCKERS: 0)｜授权：用户 2026-12-19（全批 13 张缺陷修复授权）
>
> **留痕**：Note notes/implemented/architecture/2026-12-18-company-hub.md

## 症状
`startHubServer` 开启 `pulseSeats` 时不校验数组元素是否为合法公司角色（如误配大小写 `CEO` 或 `ghost`）：启动不报错，且任意不在白名单内的席位（如 `cfo`）调用 `GET /pulse` 仍返回 `HTTP 200`，并在响应体中读出全局 `finalDocs` 计数（`{"ok":true,"pulse":{"seats":[],"finalDocs":1}}`），违背“仅白名单席位启用”的最小暴露预期。

## 运行面
`host`（`packages/company-pack/src/host/hub/hub-server.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from './packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from './packages/company-pack/src/host/hub/hub-server.ts'
const dir = mkdtempSync(join(tmpdir(), 'hub-pulse-'))
const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'c1' })
store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'tok-ceo' })
store.registerSeat({ seat: 'cfo', nodeId: 'cfo', token: 'tok-cfo' })
store.putDoc({ seat: 'ceo', path: '.dsh-company/deliverables/x/final.md', text: 'secret', ifMatch: 0 })
const srv = await startHubServer({ store, adminToken: 'adm', port: 0, pulseSeats: ['CEO', 'ghost'] })
const res = await fetch(srv.url + '/pulse', { headers: { authorization: 'Bearer tok-cfo' } })
console.log({ status: res.status, body: await res.text() })
await srv.close(); store.close(); rmSync(dir, { recursive: true, force: true })
"
```
实跑输出：
```text
{ status: 200, body: '{"ok":true,"pulse":{"seats":[],"finalDocs":1}}' }
```

## 根因与证据
- `packages/company-pack/src/host/hub/hub-server.ts:87-99` 只判断 `(pulseSeats?.length ?? 0) === 0`，没有用 `isRoleId` 校验 `pulseSeats` 配置项，也没有区分“谁有资格读取 `/pulse`”与“哪些席位愿意被统计进 `seats`”。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#2`（服务参数与权限边界）。
- 同类排查：`tools/deploy/hub-entry.ts:30-33` 与 `tools/dev/team.ts` 直接按逗号拆分 `DSH_HUB_PULSE_SEATS` 透传，同样未校验合法角色 id。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：启动时校验 `pulseSeats` 中每一项均为合法 `isRoleId`（非法配置 fail-loud）；明确 `/pulse` 的调用方鉴权语义（未授权/未开启的席位返回 403/404，或显式分离 `pulseReaders` 与 `pulseOptInSeats`）。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（可选元数据面边界收紧）。

## 已修判定
- `pnpm test tests/host/hub/hub-pulse.spec.ts` 绿灯（修复前非法 `pulseSeats` 静默返回 200 与非白名单读取用例为红，修复后为绿）；
- 传 `pulseSeats: ['CEO', 'ghost']` 启动时报错或被拒，不再静默返回 `200 { seats: [], finalDocs: 1 }`；
- 调用 `/pulse` 严格遵守既定白名单与角色集合测试。

## 修复证据

- 改动面：`packages/company-pack/src/host/hub/hub-server.ts`、`tests/host/hub/hub-pulse.spec.ts`
- 红：新增非法 `pulseSeats` 与非白名单调用测试后运行 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-pulse.spec.ts` → 3 failed / 13 passed（`startHubServer` 未拒非法角色）
- 绿：启动逐项校 `isRoleId` 且非白名单返回 403 后运行 `pnpm test tests/host/hub/hub-server.spec.ts tests/host/hub/hub-pulse.spec.ts` → 16 passed（盲审修正 `207dc842` 后复跑 17 passed）
- 提交：commit 59d653b3
