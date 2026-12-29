/**
 * 培养领域视图（2026-10-13 培养卡；2026-10-17 GUI 行动面 S2–S5 重写）：公司页第四子页、
 * 侧栏页签与浮窗共用的**单一控制台**——人给分身的外部输入都在这一个面上完成：
 *
 *   创作入口（纠正 / 建议）→ 需要我处理（就地把手）→ 已采纳的方法（有用 / 没用 / 撤回）→
 *   素材（不用你操作）→ 我提交的（等对方处理）→ 人的赞 / 踩 → 熟手命令行（折叠）
 *
 * 纪律（UX 卡判据 ①②③）：
 * - **看到却不知道去哪操作**的条目不许存在：要么就地有把手，要么明写"不用你操作 / 等谁处理"；
 * - 文案一律取 `CULTIVATION_COPY`（迭代改文案不动逻辑）；组件不发命令，只调 `actions.run`（永不抛）；
 * - `actions` 缺席 = 只读降级（照旧给命令原文，不给死按钮）；viewer 角色与目标不符不出按钮
 *   ——客户端隐藏只是 UX，**真闸在 host**；
 * - 撤回 = 唯一破坏性动作：先讲后果（删方法 + 记录不能再被采纳）再确认；
 * - 空态与失败态分开（不可达 ≠ 0 条；未验证 ≠ 已掌握）。
 *
 * 数据折行在 `cultivation-data.ts`；keyless 判据 = `tests/client/cultivation/cultivation-board.spec.ts`（静态渲染）
 * 与 `tests/client/cultivation/cultivation-board-actions.spec.ts`（交互：点了发什么线、失败怎么显示）。
 */
import { roleLabel as defaultRoleLabel } from '../../lib/cultivation/cultivation.ts'
import { CultivationLanguageContext, cultivationCopyFor, useCultivationLanguage } from '../contract/cultivation-actions.ts'
import { CultivationCompose } from './CultivationCompose.tsx'
import { useCultivationBoard } from './use-cultivation-board.tsx'
import { CultivationInbox } from './CultivationInbox.tsx'
import { CultivationAdopted, CultivationFeedback, CultivationJournal, CultivationMine } from './CultivationBoardSections.tsx'
import type { CultivationBoardProps } from '../contract/hq-views.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './cultivation.module.css'

export type { CultivationBoardProps }

/** 一条记录的操作行文案（待办给命令、已处理给回执）——**只在没有动作面时**当降级文案用。 */
/**
 * 培养领域视图。
 * @param props - 见 {@link CultivationBoardProps}。
 * @returns 面板内容（容器自己套壳：公司页直接放、侧栏套 PanelFrame）。
 */
export function CultivationBoard(props: CultivationBoardProps) {
  const inheritedLang = useCultivationLanguage()
  const lang = props.language ?? inheritedLang
  const copy = cultivationCopyFor(lang)
  const roleLabel = props.roleLabel ?? defaultRoleLabel
  const board = useCultivationBoard({ ...props, language: lang })
  const {
    viewer,
    actions,
    inbox,
    setHighlightId,
    capList,
    capControl,
  } = board

  const readOnlyInspection = props.readOnlyRole === true && actions === undefined

  const roleDisplay = viewer === null ? null : (props.viewerLabel ?? viewer)
  const boardHeading = roleDisplay === null
    ? copy.boardChooseRole
    : readOnlyInspection
      ? copy.boardRoleLayer(roleDisplay)
      : copy.boardMyDouble(roleDisplay)
  const boardSubheading = roleDisplay === null
    ? copy.boardNotRole
    : readOnlyInspection
      ? copy.boardReadOnlyTarget(roleDisplay, props.workspaceLabel ?? null)
      : copy.boardTarget(roleDisplay, props.workspaceLabel ?? null)

  return (
    <CultivationLanguageContext.Provider value={lang}>
      <div className={cx(primitivesCss['wk-activity-block'])} aria-label={readOnlyInspection ? copy.boardReadOnlyAria : copy.boardAria}>
        <strong>{boardHeading}</strong>
        <div className={cx(primitivesCss['wk-meta'])}>{boardSubheading}</div>
      </div>

      {!readOnlyInspection && (
        <div className={cx(primitivesCss['wk-activity-block'], 'wk-cultivation-main')} aria-label={copy.boardMainAria}>
          <strong>{copy.boardMainTitle}</strong>
          <div className={cx(primitivesCss['wk-meta'])}>{copy.boardMainSub}</div>
        </div>
      )}

      {viewer !== null && actions !== undefined && (
        <CultivationCompose
          // BUG-350：按「会话 + 视角」重建表单（或由工坊提供稳定 composeKey）——否则切角色后旧 targetRole 会把
          // 自我纠正静默翻成跨角色建议，背景摘录与草稿也会跨会话串味。
          key={props.composeKey ?? `${props.currentSessionId ?? ''}:${viewer}`}
          viewerRole={viewer}
          callerRole={props.callerRole}
          actions={actions}
          onRefresh={props.onRefresh}
          onSubmitted={setHighlightId}
          sources={props.contextSources}
          currentSessionId={props.currentSessionId}
          teammate={props.teammate}
          roleLabel={roleLabel}
          intentScope={props.intentScope}
          intentStore={props.composeIntentStore}
        />
      )}

      <CultivationInbox board={board} roleLabel={roleLabel} readOnlyRole={readOnlyInspection} />

      <CultivationMine
        inbox={inbox}
        roleLabel={roleLabel}
        capList={capList}
        capControl={capControl}
        readOnlyRole={readOnlyInspection}
        highlightId={board.highlightId}
      />

      <CultivationAdopted key={`adopted:${props.currentSessionId ?? ''}:${viewer ?? ''}`} board={board} records={board.records} recordsProblem={props.recordsProblem ?? null} roleLabel={roleLabel} readOnlyRole={readOnlyInspection} />

      <CultivationJournal
        rows={props.journalRows}
        roleLabel={roleLabel}
        viewerRole={viewer}
        defaultCollapsed={props.defaultCollapseJournal}
      />

      {!readOnlyInspection && (
        <CultivationFeedback feedback={props.feedback} reachable={props.feedbackReachable} />
      )}

      <details className={cx(primitivesCss['wk-activity-block'], primitivesCss['wk-diag-details'])}>
        <summary><strong>{copy.boardHow}</strong></summary>
        <ul className={cx(primitivesCss['wk-activity'])}>
          <li>{copy.boardHowChange}</li>
          <li>{copy.boardHowOther}</li>
          <li>{copy.boardHowAdopt}</li>
          <li>{copy.boardHowVerify}</li>
          <li>{copy.boardHowPropose}</li>
          <li>{copy.boardHowTeammate}</li>
        </ul>
        <details className={cx(s['wk-cultivation-commands'])}>
          <summary>{copy.boardCommands}</summary>
          <ul className={cx(primitivesCss['wk-activity'])}>
            <li>{copy.boardCmdCorrect}</li>
            <li>{copy.boardCmdSuggest}</li>
            <li>{copy.boardCmdAdopt}</li>
            <li>{copy.boardCmdVerify}</li>
            <li>{copy.boardCmdArchive}</li>
            <li>{copy.boardCmdCheck}</li>
          </ul>
        </details>
      </details>
    </CultivationLanguageContext.Provider>
  )
}
