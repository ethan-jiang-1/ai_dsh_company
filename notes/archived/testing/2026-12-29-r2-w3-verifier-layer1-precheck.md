# Agent Note: verifier Layer 1 确定性预检（结构/计数/追溯的可判定子集）

Status: implemented
Archived: 2026-12-29

> Owns: `tools/lib/eval/verifier-layer1.ts#runVerifierLayer1Precheck`
> Pin: `tests/tools/verifier-layer1.spec.ts`
> Supersedes: 无

## 问题

`quality-loop-verifier` 的 SA-P01/03/04/05/06、VV-P02/04/06 全靠 LLM 肉眼核，UI 计算（孤儿 ID、计数不符、字段缺项、纯软伪造硬件域）也烧 token——W0B 的「Layer 1 下沉」实为 0。

## 决定

新建 `tools/lib/eval/verifier-layer1.ts`：`runVerifierLayer1Precheck({methodPack, artifact, baseline})` 返回确定性 finding（`checkId` + `detail`）。
- system-architecture：SA-P01 五工程域出现；SA-P03 三 level；SA-P04 引用的需求类 ID 必须都在 baseline（悬空 → finding）；SA-P05 IF 缩进字段缺方向/介质/协议/频率/失效；SA-P06 有取舍表；SA-P02 纯软件却把固件/电气/机械标 In。
- vv-plan：VV-P02 重复 TC id；VV-P04 L1–L4 提及；VV-P06 `Count = N` 与 TC 行数不符；VV-P03 有 TC 行判据里没有数字（不可复现）。
只在「可读形状」上出 finding，未知方法包返回空数组（fail-open 交语义层）。

## 备选方案

- **把全部 check 都做确定性**：数值一致/越权/隐藏风险是真语义，强做会假阳；只下沉可判定子集。
- **直接改 verifier prompt**：仍是 LLM 肉眼算；不选。
- **拿掉 SKILL 的 checklist**：会丢语义层指引；不选（后续才清 prose 豁免）。

## 后果

- **买到**：good 9 份零 finding；5 份机制坏稿被各自 check-id 命中（SA-P04 / VV-P03 / VV-P06 / SA-P05 / SA-P02）；预检是纯函数（<1ms 级，零 LLM）。
- **付出**：新增一个 lib 模块；判据是对英文校准稿形状的启发式（中文/别的排版可能碰不到 → 返回空，不误伤）。
- **未覆盖**：尚未接进 verifier 的实际调用路径（目前是库+测试）；数值一致性/越权/隐藏风险仍属语义层；bad-02/03/05/09 未由 Layer 1 覆盖。

## 验证

- `tests/tools/verifier-layer1.spec.ts`：good 零 finding、5 个机制坏稿命中对应 check-id、未知包 fail-open。
- `pnpm verify` / `pnpm typecheck` 全绿。
