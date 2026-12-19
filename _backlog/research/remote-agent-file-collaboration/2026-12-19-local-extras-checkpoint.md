---
topic: 远端多角色协作本地附带项 checkpoint（2026-12-19）
intent: 盘点 S4-local 与 S2/S3 宽口径附带项已完成/剩余，供下一轮直接接手
---

# 本地附带项 checkpoint（2026-12-19）

## 已完成（都有提交与测试）

- **S4-local**：`tools/deploy/` 六席 Docker 栈（1 Hub + ceo/cfo/cmo/vp-eng/vp-sales/coo）、
  独立卷、私有网络、备份/恢复脚本；cloud TLS 模板独立在 `tools/deploy/cloud/`。
- **S2 附带**：Hub 单文件在线备份；`dev:team` 默认三席；`dev:team --restart`；
  Hub seats 权威快照同步（节点 boot 用 `/seats` 替换本地 remote seats）。
- **S3 附带**：
  - 公司脉搏 Hub 元数据面（`GET /pulse` 默认关，`pulseSeats` 白名单，不含正文）；
  - 本节点 `request_signoff` → `.dsh-company/signoffs/<role>.md`（docs bridge 可同步）；
  - 单机盘 → `dev:team` 按席位迁移工具（journal / records / methods，默认 dry-run）。
- 已过：全量 `pnpm test`、`pnpm verify`、typecheck、lint、test:checks；详见各 Note。

## 仍未完成

- `interface.md` 公开计数 / 本人勾选标题 / 席位墙展示；
- 「找我的事」四桶完整 UI（现有 owner attention 只覆盖 duty 待答；代答记录、建议、签字通知未做）；
- 签字通知 + 预填本人根会话 + 四桶入口（目前只有 signoff 文件落盘）；
- 公司脉搏 UI 与节点侧开关（只有 Hub 元数据面）；
- S4-cloud：真实主机、域名 TLS、异地浏览器、合盖过夜、换机接管、旧设备吊销认证。

## 注意

- `pnpm dup` 仍报 6 个既有 clone（都在 S2/S3 未改文件），不是本轮新增；verify 不依赖它。
- S4-local 不是 S4-cloud 认证；device-hub 仅做过审计，尚未接入。

## 最终 Demo E2E（2026-12-19）

- `docker compose ... up -d --build` 从当前代码重建：company-s4-hub + 六席共 7 容器 Up，
  端口 3180–3186 仅 127.0.0.1。
- 无头浏览器逐个打开六个节点：每个节点「高管班子」均为 1 个 `self` + 5 个 `remote`，
  六席齐全，page error 0。
- S4-local Hub `GET /seats`（CEO token）HTTP 200，返回
  `["ceo","cfo","cmo","coo","vp-eng","vp-sales"]`。
- `tsx checks/lanes/preset.entry.ts`：`preset-smoke: ALL PASS`（S1/S2/S3 keyless 阶段全过）。
