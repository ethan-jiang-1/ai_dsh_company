---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1156：`no-progress-gate` 的 `canonicalJson` 深嵌套栈溢出 → post-execute 抛错，已提交副作用的工具结果被静默丢弃

> 严重级别：P1（静默丢结果 + 副作用已提交）｜发现：2026-12-24｜状态：已修（87eb42422d87941c091537183dbf944966b34163）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 fbb98713）— PASS（blocker 0；首轮 1 blocker 边界修复于 5476fe88，两轮新 blocker 修复于 6bb9d45c/fbb98713 复核清零；主修复 87eb4242）
>
> **留痕**：commit 87eb42422d87941c091537183dbf944966b34163
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

## 症状
`canonicalJson` 递归无深度上限：深度约 1875 起抛 `RangeError: Maximum call stack size exceeded`，而 `JSON.parse` / `JSON.stringify` 的上限约 6183，因此存在「JSON 接受但 canonicalJson 溢出」的窗口。抛出点在 「tools/post-execute」 waterfall 内，vendor `packages/core/tools/src/pipeline.ts` 明确写着「a throwing listener → isError」——工具已成功执行（子 agent 已 spawn、文件已写），模型收到的却是错误结果。可达路径：`workflow` 工具的 `args` 是 `additionalProperties: true` 的自由 JSON，且 `workflow` 不在 `EXEMPT_READ_POLL_TOOLS` 豁免表里。

## 运行面
host/delegation（no-progress-gate）＋ vendor 工具管线（post-execute）

## 复现
```sh
node --import tsx/esm -e "
import { canonicalJson } from './packages/company-pack/src/host/delegation/no-progress-gate.ts'
const deep = (n) => { let v = 1; for (let i = 0; i < n; i++) v = { a: v }; return v }
for (const n of [1800, 1900, 3000]) { try { canonicalJson(deep(n)); console.log(n, 'ok') } catch (e) { console.log(n, 'THREW', e.constructor.name, String(e.message).slice(0, 50)) } }
console.log('JSON.stringify(3000):', (() => { try { JSON.stringify(deep(3000)); return 'ok' } catch { return 'THREW' } })())"
# 实测输出：
# 1800 ok
# 1900 ok
# 3000 THREW RangeError Maximum call stack size exceeded
# JSON.stringify(3000): ok
```

## 根因与证据
`packages/company-pack/src/host/delegation/no-progress-gate.ts:69-118` 的递归（`:105` 数组 / `:114` 对象）无深度上限；调用点 `:264-266` 用它算 `payloadSig` 与 `key`。BUG-1017 修的是 BigInt / 环引用，没有修深度。`tools/lib/session` 侧实测真日志里 `JSON.parse` 可接受 6183 层，说明窗口真实存在。

## 失败类与同类排查
无界递归 / 非崩溃副作用（[failure classes](../../../tests/failure-classes.md)）。同函数其它问题：`canonicalJson` 哨兵与字面对象 7/7 碰撞（`{"$map":…}` vs 真 `Map`）、`$unreadable` 把所有不可读对象折叠成同一签名、`localeCompare` 排序破坏置换不变性；`contentSignature`（`:120-124`）仍用裸 `JSON.stringify`（BigInt / 环引用抛错）。

## 修复方案与范围

实际落地（commit 87eb42422d87941c091537183dbf944966b34163）：canonicalJson 增 depth 参数与 MAX_CANONICAL_JSON_DEPTH=512（超限返回 {"$depth":1}）；key 比较改 code-unit 确定性排序；字面 $ 前缀键加 $ 转义防哨兵碰撞；contentSignature 改 canonicalJson；post-execute 签名计算 try/catch 降级 return downstream 不计停滞。


## 已修判定
深度 3000 的 JSON 值不再让 `canonicalJson` 抛错；「tools/post-execute」 不会因签名计算失败把已成功执行的工具结果判成 isError。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/no-progress-gate.ts`、`tests/host/delegation/no-progress-gate.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1156 的回归测试）运行 `pnpm exec vitest run tests/host/delegation/no-progress-gate.spec.ts` 实测非零退出（canonicalJson 递归无深度上限，深度 3000 抛 RangeError → post-execute 抛错丢已成功工具结果）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/delegation/no-progress-gate.spec.ts` 实测通过（no-progress-gate.spec.ts 全绿（深度 3000 不抛、稳定 $depth 哨兵、正常输出不变））
- 提交：commit 87eb42422d87941c091537183dbf944966b34163
