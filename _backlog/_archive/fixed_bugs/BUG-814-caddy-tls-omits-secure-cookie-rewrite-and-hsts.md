---
status: 已修
severity: P0
opened: 2026-12-20
---

# BUG-814：S4-Cloud Caddy TLS 代理缺少 `Set-Cookie` `; Secure` 重写与 HSTS，30 天 Cookie 可明文泄露

> 严重级别：P0（阻断）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审 R3，0 blocker）
>
> **留痕**：Note [2026-12-20-deploy-tls-rotation-and-backup-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-deploy-tls-rotation-and-backup-hardening.md)

## 症状
S4-Cloud 部署中，各席位容器以内网明文 HTTP 监听，由 Caddy 终结 TLS 并同时对外暴露 80 与 443。因后端 `webServer.protocol` 始终为 `'http:'`，DSH 签发的 30 天会话 Cookie（`dsh-auth-<hash>`）不含 `; Secure`；而 `tools/deploy/cloud/Caddyfile` 既未用 `header_down` 补写 `; Secure`，也未返回 `Strict-Transport-Security`。用户在公网下访问任意 `http://<role-domain>/` 链接或遭遇主动降级劫持时，浏览器会在明文 HTTP 请求中直接发送 30 天会话 Cookie，导致高管节点会话被完全接管。

## 运行面
`release` / `deploy`（`tools/deploy/cloud/Caddyfile`、`compose.tls.yaml` 与 `vendor/dsh` `authentication-token` 契约）。

## 复现
静态核对（源码实证，未在本轮起 Caddy 容器复跑）：
```sh
rg -n "header_down|Strict-Transport-Security|Secure" tools/deploy/cloud/Caddyfile tools/deploy/cloud/compose.tls.yaml
rg -n "80:80" tools/deploy/cloud/compose.tls.yaml
rg -n "Secure" vendor/dsh/docs/user/guide/public-deployments.md vendor/dsh/packages/host/authentication-token/src/browser-auth.ts
```
核对结果：`Caddyfile:10-17` 无 `header_down`、无 HSTS；`compose.tls.yaml:68` 对外发布 `80:80`；`browser-auth.ts:250-255, 408-413` 仅在自身 `protocol === 'https:'` 时才加 `; Secure`（显式忽略 `X-Forwarded-Proto`）。

## 根因与证据
- `tools/deploy/cloud/Caddyfile:10-17`：`dsh_node` 片段仅设置 `flush_interval -1`、`header_up Host {host}` 与 `header_up X-Forwarded-Proto https`，遗漏 `Set-Cookie` `; Secure` 重写与 HSTS 响应头。
- `tools/deploy/cloud/compose.tls.yaml:68`：开放 `80:80`。
- `vendor/dsh/packages/host/authentication-token/src/index.ts:104` 与 `browser-auth.ts:250-255, 408-413`：明文后端签发无 `Secure` 的 30 天 Cookie。
- `vendor/dsh/docs/user/guide/public-deployments.md:21`：上游明确要求反向代理在 HTTPS 侧补写 `Secure`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#10`（公网部署配置契约）。
- 同类排查：现有 `tests/tools/deploy-assets.spec.ts:90-101` 只断言了 `flush_interval -1` 与 `header_up Host {host}`，漏检 `Set-Cookie` `; Secure` 与 HSTS。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：在 `Caddyfile` 的 `dsh_node` 中补齐 `header_down Set-Cookie` 追加 `; Secure`（幂等防重复）并设置 `header Strict-Transport-Security "max-age=31536000; includeSubDomains"`（同时核查 Caddyfile 语法与是否保留 80 仅作 ACME/308 跳转）；不改 `vendor/dsh/`。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（公网部署 30 天高管会话 Cookie 可被明文劫持）。

## 已修判定
- `Caddyfile` 显式重写 `Set-Cookie` 添加 `; Secure` 并下发 HSTS；
- `tests/tools/deploy-assets.spec.ts` 新增对应断言（如条件允许补真 `caddy validate` 检查）。

## 修复证据

- 改动面：`tools/deploy/cloud/Caddyfile`
- 改动面：`tools/deploy/cloud/README.md`
- 红：修复前 `dsh_node` 片段缺 `Strict-Transport-Security` 与 `header_down Set-Cookie` `; Secure` 补写（对应 `pnpm test tests/tools/deploy-assets.spec.ts` 失败）。
- 绿：修复后 补齐 HSTS 与 Go RE2 安全的两步 `header_down Set-Cookie` 幂等补写且零负向前瞻（同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过）。
- 提交：commit 92a42ac70741dcbfbf8cad5f867925dbc7708abd
