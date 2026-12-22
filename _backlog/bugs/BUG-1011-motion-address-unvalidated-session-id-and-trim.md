---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1011：BUG-987 不完整修复：parseCompanyMotionAddress 未校验解码后 sessionId 且放行 %20..%20

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
构造 `dsh-resource://company-motion/session/%2e%2e%2fetc%0afoo/my-slug` 或 `.../abc/%20..%20` 时解析器返回合法对象，将 `../`、换行与空白包裹 `..` 透传给下游资源加载器。

## 运行面
client（资源地址）

## 复现
```sh
node --import tsx/esm -e "import { parseCompanyMotionAddress } from './packages/company-pack/src/client/contract/resource-addresses.ts'; console.log(JSON.stringify([parseCompanyMotionAddress('dsh-resource://company-motion/session/%2e%2e%2fetc%0afoo/my-slug'), parseCompanyMotionAddress('dsh-resource://company-motion/session/abc/%20..%20')]))"
# 输出：[{"sessionId":"../etc\nfoo","slug":"my-slug"},{"sessionId":"abc","slug":" .. "}]
```

## 根因与证据
`packages/company-pack/src/client/contract/resource-addresses.ts:25-48` 仅对未 `trim()` 的 `slug` 做了部分校验，完全漏检解码后 `sessionId` 的 `/`/`\`/`..`/`--`/控制字符。

## 失败类与同类排查
URI 注入与穿越 / 第五轮修复不全（`e5e58abf`）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
提取共享段校验函数，对 `trim()` 后的 `sessionId` 与 `slug` 均执行相同安全检查，并返回规范化值。

## 已修判定
上述两条 URI 均返回 `null`。
