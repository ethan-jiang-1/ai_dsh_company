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
import {
  type CultivationRecord,
  type CultivationRow,
  type FeedbackItem,
} from '../../lib/cultivation/cultivation.ts'
import {
  CultivationLanguageContext,
  cultivationCopyFor,
  useCultivationLanguage,
  type CultivationActions,
} from './cultivation-actions.ts'
import { CultivationCompose } from './CultivationCompose.tsx'
import { useCultivationBoard } from './use-cultivation-board.tsx'
import type { CultivationReadProblem } from './cultivation-data.ts'
import { CultivationInbox } from './CultivationInbox.tsx'
import { roleLabel as defaultRoleLabel } from '../../lib/cultivation/cultivation.ts'
import { CultivationAdopted, CultivationFeedback, CultivationJournal, CultivationMine } from './CultivationBoardSections.tsx'
import type { CultivationContextSources } from './cultivation-context-data.ts'
import type { CultivationContext } from '../../lib/cultivation/cultivation-context.ts'
import type { ComposeIntentStore, ComposeIntentTarget } from './compose-intent-store.ts'

/** 页签体注入面。 */

/** 领域视图 props（三个容器同形喂入；数据加载在各容器）。 */
export interface CultivationBoardProps {
  /** 当前会话的公司角色（viewer；null = 未选角色——提示选择，不猜身份）。 */
  readonly viewerRole: string | null
  /** 本会话所属工作区名（点名「看的是哪个盘」；缺席 = 不点名）。 */
  readonly workspaceLabel?: string | null | undefined
  /** 记录目录读不到时的原因（null/缺席 = 没有失败）。 */
  readonly recordsProblem?: CultivationReadProblem | null | undefined
  /** viewer 的显示名（viewerRole 缺席时 null）。 */
  readonly viewerLabel: string | null
  /** 五角色 journal 待审行（null = 首读未完成；行内 reach 表达单角色不可达）。 */
  readonly journalRows: readonly CultivationRow[] | null
  /** 培养记录（null = 目录不可达或首读未完成——不折成 0 条）。 */
  readonly records: readonly CultivationRecord[] | null
  /** 读不动的记录文件名；空 = 全部可读。 */
  readonly brokenRecords?: readonly string[] | undefined
  /** 只读了摘要、未读全文的旧记录数。 */
  readonly unexpandedRecords?: number | undefined
  /** 本会话赞/踩（null = 事件流不可达——块内降级）。 */
  readonly feedback: readonly FeedbackItem[] | null
  /** 赞/踩块的事件流是否可达（注入缺席 = false）。 */
  readonly feedbackReachable: boolean
  /** 人侧动作面（缺席 = 只读降级：给命令原文，不给死按钮）。 */
  readonly actions?: CultivationActions | undefined
  /** 动作成功后重读数据（容器喂 `refresh`）。 */
  readonly onRefresh?: (() => void) | undefined
  /** 背景源（缺席 = 创作表单不显示背景区；旧行为不变）。 */
  readonly contextSources?: CultivationContextSources | undefined
  /** 当前会话 id（默认带“本次会话最近一轮”）。 */
  readonly currentSessionId?: string | undefined
  /** 当前会话是 teammate 子会话（D2=A：界面明说按 Lead 记账）。 */
  readonly teammate?: boolean | undefined
  /** 打开背景原文：容器做可达性预检与导航；失败给可读原因（不出现死按钮）。 */
  readonly openContext?: (
    (context: CultivationContext) => Promise<{ readonly ok: true } | { readonly ok: false; readonly problem: string }>
  ) | undefined
  /** 角色名表达层取用；缺席 = canonical 英文（测试/旧容器）。 */
  readonly roleLabel?: (role: string) => string
  /** 显式界面语言（HQ / 侧栏 / 主视图统一透传，避免遗漏模块语言同步）。 */
  readonly language?: 'zh' | 'en' | undefined
  /** 意图消费作用域（HQ 与侧栏页签隔离，BUG-399）。 */
  readonly intentScope?: ComposeIntentTarget | undefined
  /** 按插件实例隔离的培养意图仓。 */
  readonly composeIntentStore?: ComposeIntentStore | undefined
  /** 首屏默认折叠可达的 journal 素材块（不可达行自动展开不隐瞒，P2.1）。 */
  readonly defaultCollapseJournal?: boolean | undefined
  /** HQ 跨角色只读巡检态（隐藏孤立创作标题、本会话赞踩与跨会话误导斜杠回退）。 */
  readonly readOnlyRole?: boolean | undefined
}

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
      <div className="wk-activity-block" aria-label={readOnlyInspection ? copy.boardReadOnlyAria : copy.boardAria}>
        <strong>{boardHeading}</strong>
        <div className="wk-meta">{boardSubheading}</div>
      </div>

      {!readOnlyInspection && (
        <div className="wk-activity-block wk-cultivation-main" aria-label={copy.boardMainAria}>
          <strong>{copy.boardMainTitle}</strong>
          <div className="wk-meta">{copy.boardMainSub}</div>
        </div>
      )}

      {viewer !== null && actions !== undefined && (
        <CultivationCompose
          // BUG-350：按「会话 + 视角」重建表单——否则切角色后旧 targetRole 会把
          // 自我纠正静默翻成跨角色建议，背景摘录与草稿也会跨会话串味。
          key={`${props.currentSessionId ?? ''}:${viewer}`}
          viewerRole={viewer}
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

      <CultivationMine inbox={inbox} roleLabel={roleLabel} capList={capList} capControl={capControl} readOnlyRole={readOnlyInspection} />

      <CultivationAdopted key={`adopted:${props.currentSessionId ?? ''}:${viewer ?? ''}`} board={board} records={board.records} recordsProblem={props.recordsProblem ?? null} roleLabel={roleLabel} readOnlyRole={readOnlyInspection} />

      <CultivationJournal rows={props.journalRows} roleLabel={roleLabel} defaultCollapsed={props.defaultCollapseJournal} />

      {!readOnlyInspection && (
        <CultivationFeedback feedback={props.feedback} reachable={props.feedbackReachable} />
      )}

      <details className="wk-activity-block wk-diag-details">
        <summary><strong>{copy.boardHow}</strong></summary>
        <ul className="wk-activity">
          <li>{copy.boardHowChange}</li>
          <li>{copy.boardHowOther}</li>
          <li>{copy.boardHowAdopt}</li>
          <li>{copy.boardHowVerify}</li>
          <li>{copy.boardHowPropose}</li>
          <li>{copy.boardHowTeammate}</li>
        </ul>
        <details className="wk-cultivation-commands">
          <summary>{copy.boardCommands}</summary>
          <ul className="wk-activity">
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
