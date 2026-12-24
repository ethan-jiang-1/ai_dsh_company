---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1165：`cultivation-actions` 把拒绝实现成 throw，4 处 UI 调用点无 try/catch → 脏 id 让点击处理函数抛未捕获异常

> 严重级别：P1（UI 动作静默失效 + 接口不一致）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
BUG-1102 把「拒绝含空白 / 控制字符 / `::` / 前导 `-` 的命令标识符」实现成 `assertSafeCommandToken` 抛错，`adoptLine` / `shareLine` / `verifyLine` / `revokeLine` / `dutyCorrectLine` 五个构造器都走它，而 `rejectLine` 返回 `DraftResult`——接口不一致。四个 UI 调用点在同步 `onClick` 里直接调用构造器且无 try/catch：记录 id 脏时点击处理函数抛未捕获异常，动作静默失效（HQ 侧两处有 try/catch，行为又不一致）。

## 运行面
client/contract（cultivation-actions）＋ client/cultivation（CultivationInbox / CultivationBoardSections）＋ client/ux（company-hq）

## 复现
```sh
node --import tsx/esm -e "
import { adoptLine } from './packages/company-pack/src/client/contract/cultivation-actions.ts'
try { console.log('ok:', adoptLine('a b')) } catch (e) { console.log('THREW:', e.message) }"
grep -n "adoptLine(record.id)\|shareLine(record.id\|verifyLine(recordId\|revokeLine(revokingSlug" packages/company-pack/src/client/cultivation/CultivationInbox.tsx packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx
# 实测输出：
# THREW: Invalid cultivation record id: unsafe token
# CultivationInbox.tsx:266:  onClick={() => { void run(record.id, adoptLine(record.id)) }}          ← 无 try/catch
# CultivationBoardSections.tsx:162:  void run(recordId, verifyLine(recordId, verificationOutcome, evidence), () => {   ← 无 try/catch
# CultivationBoardSections.tsx:323:  onClick={() => { void run(record.id, shareLine(record.id, record.publicTitle !== true)) }}  ← 无 try/catch
# CultivationBoardSections.tsx:369:  onClick={() => { void run(revokingRecord.id, revokeLine(revokingSlug), () => { setRevokingSlug(null) }) }}  ← 无 try/catch
```

## 根因与证据
`packages/company-pack/src/client/contract/cultivation-actions.ts:159-168`（`assertSafeCommandToken` throw）、`:190/208/213/220/230`（五个构造器）；`packages/company-pack/src/client/cultivation/CultivationInbox.tsx:266` 与 `packages/company-pack/src/client/cultivation/CultivationBoardSections.tsx` 第 162、323、369 行 在事件回调里同步求值；`packages/company-pack/src/client/ux/company-hq.tsx` 第 766、796 行 有 try/catch（把异常当 feedback 显示），同一失败在两个面板呈现两种语义。

## 失败类与同类排查
新 throw 路径未在调用面收口（[failure classes](../../tests/failure-classes.md)）。同族：BUG-1102（本条是其修复引入的新缺陷）。同类排查：其它「校验失败 → throw」且被 UI 同步调用的构造器（`client/contract/*` 的命令构造、`client/ux/company-resources.tsx` 的 `makeMotionCheckRunner`）。

## 修复方案与范围
六个构造器统一返回 `DraftResult`（与 `rejectLine` 一致），或在每个 UI 调用点收口；`run` 侧对构造异常统一转成可见失败。

## 已修判定
脏记录 id 下四个调用点不再抛未捕获异常，动作以可见失败呈现；六个构造器的失败语义一致。
