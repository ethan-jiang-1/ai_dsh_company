// 纯逻辑：把单会话或多角色会话树事件折成「诊断摘要」。只读、零模型、无 I/O。
//
// 为什么：2026-10-20 审计发现日志有数据面（session JSONL / export）但缺查询面；2026-11-28 实跑
// 多角色立项复盘进一步补齐：① 对齐 dsh-session-stats 口径的 steps/llmMs/toolMs/token/缓存指标；
// ② 消费 DSH 原生 `command/run`↔`command/done` 与 `plugin:company/*` 诊断留痕；③ 4 类已知反模式
// 体检（FS_NOT_OBSERVED 重写浪费、/tmp 或源码仓越界、bash 旁路改交付物、重复通知膨胀）；
// ④ `summarizeSessionTree` 展开整棵 Lead→teammate/subagent 树并按时间窗关联宿主/客户端日志。
// 输出里的 token URL 一律脱敏。

const TOKEN_QUERY = /([?&]token=)[^\s&"'<>]+/g

/** 脱敏文本里的 token URL（值不留在输出里）。 */
export function redactTokenUrls(text) {
  return String(text ?? '').replace(TOKEN_QUERY, '$1<redacted>')
}

/** 安全取一段文本（数组 content / message.content 都兼容）。 */
function textOf(value) {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(item => textOf(item)).filter(Boolean).join(' ')
  if (value !== null && typeof value === 'object') {
    if (typeof value.text === 'string') return value.text
    if (value.message !== undefined) return textOf(value.message)
    if (value.content !== undefined) return textOf(value.content)
  }
  return ''
}

/** 对象安全取文：字符串原样，对象 JSON 序列化（不渲染 [object Object]）。 */
function detailOf(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  try { return JSON.stringify(value) } catch { return String(value) }
}

/** 解析 tool/call 的参数对象（字符串 JSON 或对象都收）。 */
function parseToolArgs(raw) {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw !== 'string' || raw.trim() === '') return null
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 读正有限数字（用于 token/时间戳防脏数据）。 */
function nonNegNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

/** 把时间戳（epoch ms 或 ISO 字符串）统一转 epoch ms；无效返回 null。 */
function toEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

// 审批事件的真实 v4 形状（vendor persistence-catalog）：approval/asked {id,toolName,callId?,reason?}
// 之后必跟 approval/decided {id,outcome}（同一 id）；outcome 枚举 = allowed-once | rejected |
// cancelled | unavailable。BUG-030 教训：不要读想象键（decision/answer）——夹具必须取真形状。
function decisionOf(data) {
  return data?.outcome ?? ''
}

function isAllowedDecision(value) {
  return value === 'allowed-once'
}

/** 规范化路径用于反模式匹配。 */
function normPath(raw) {
  return typeof raw === 'string' ? raw.replaceAll('\\', '/').trim() : ''
}

/** 检测路径是否越界到 /tmp 或源码仓（packages/ / vendor/dsh/）且不在 cwd 下。 */
function detectPathEscape(rawPath, cwd) {
  const path = normPath(rawPath)
  if (path === '') return null
  if (path === '/tmp' || path.startsWith('/tmp/') || path.startsWith('/private/tmp/')) {
    return { target: path, kind: 'tmp' }
  }
  const normCwd = normPath(cwd)
  const touchesRepoSource = /(?:^|\/)(?:packages\/company-pack|vendor\/dsh)(?:\/|$)/.test(path)
  if (touchesRepoSource && !(normCwd !== '' && path.startsWith(`${normCwd}/`))) {
    return { target: path, kind: 'repo-source' }
  }
  return null
}

/** 单个 shell 语句内检测是否往 /tmp 写盘（区分 cp/mv 目标在 /tmp vs 源在 /tmp，避免 cp /tmp/a ./b 误报）。 */
const BASH_TMP_DIRECT_WRITE = /(?:(?:^|[^0-9&])>>?\s*|\btee\s+(?:-a\s+)?|\bmkdir\s+(?:-p\s+)?|\btouch\s+)['"]?(\/(?:private\/)?tmp\/[^\s'";|&]+)/
const BASH_TMP_COPY_DEST = /\b(?:cp|mv)\s+[^\n]*?\s+['"]?(\/(?:private\/)?tmp\/[^\s'";|&]+)['"]?\s*$/

function findBashTmpWriteTarget(cmd) {
  const cleaned = cmd.replace(/\b[012]?>&\d+\b/g, ' ').replace(/\b[012]?>>?\s*\/dev\/null\b/g, ' ')
  for (const seg of cleaned.split(/\s*(?:&&|\|\||[;|\n])\s*/)) {
    const direct = BASH_TMP_DIRECT_WRITE.exec(seg)
    if (direct !== null) return direct[1]
    const copyDest = BASH_TMP_COPY_DEST.exec(seg.trim())
    if (copyDest !== null) return copyDest[1]
  }
  return null
}
/** 单个 shell 语句片段内检测是否旁路修改 `.dsh-company/deliverables/`（先剥离 `2>&1` / `>/dev/null` 与按 `;|&&|||换行` 切分，避免跨语句误报）。 */
const BASH_DELIVERABLES_SEG_WRITE = /(?:(?:^|[^0-9&])>>?\s*[^\s;&|]*\.dsh-company\/deliverables\/|\btee\s+(?:-a\s+)?[^\n]*\.dsh-company\/deliverables\/|\bsed\s+-i[^\n]*\.dsh-company\/deliverables\/|\b(?:cp|mv|rm|touch|install)\s+[^\n]*\.dsh-company\/deliverables\/|\b(?:python3?|node)\b[^\n]*(?:writeFile|open\([^)]*['"][wa]|Path\([^)]*\)\.write_)[^\n]*\.dsh-company\/deliverables\/|\b(?:python3?|node)\b[^\n]*\.dsh-company\/deliverables\/[^\n]*(?:writeFile|open\([^)]*['"][wa]|\.write_))/

function hasBashDeliverablesBypass(cmd) {
  const cleaned = cmd.replace(/\b[012]?>&\d+\b/g, ' ').replace(/\b[012]?>>?\s*\/dev\/null\b/g, ' ')
  const segments = cleaned.split(/\s*(?:&&|\|\||[;|\n])\s*/)
  return segments.some(seg => seg.includes('.dsh-company/deliverables/') && BASH_DELIVERABLES_SEG_WRITE.test(seg))
}

/**
 * 折单会话事件。
 * @param {ReadonlyArray<{ type?: string, time?: number, seq?: number, ignorable?: boolean, data?: object }>} records 会话日志事件（按盘上顺序）。
 * @param {{ recent?: number, ownOnly?: boolean }} [options] `recent` = 最多保留的最近 assistant 文本条数；`ownOnly` = 跳过 fork 继承前缀（截至最后一个 `{ type: 'session/end-seed', data: { inherited: true } }`）。
 * @returns {object} 诊断摘要（JSON 可序列化）。
 */
export function summarizeSessionEvents(records, { recent = 1, ownOnly = false } = {}) {
  const headerRecord = records.find(record => record?.type === 'session') ?? {}
  // 真日志的 session 头字段在顶层（id/cwd/agentPreset）；测试/旧夹具可能包在 data 里，两种都收。
  const header = headerRecord.data ?? headerRecord
  let effectiveRecords = records
  if (ownOnly) {
    let inheritedCut = -1
    for (let i = 0; i < records.length; i += 1) {
      const rec = records[i]
      if (rec?.type === 'session/end-seed' && rec?.data?.inherited === true) inheritedCut = i
    }
    if (inheritedCut >= 0) effectiveRecords = records.slice(inheritedCut + 1)
  }
  const summary = {
    session: {
      id: header.id ?? header.sessionId ?? '',
      cwd: header.cwd ?? '',
      preset: header.agentPreset ?? header.preset ?? '',
      createdAt: header.createdAt ?? '',
      parentSession: header.parentSession ?? header.parentSessionId ?? '',
      delegationDepth: typeof header.delegationDepth === 'number' ? header.delegationDepth : 0,
    },
    total: records.length,
    turns: 0,
    /** 会话起止时间窗与墙钟耗时（ms）。 */
    timeWindow: { firstEventAt: null, lastEventAt: null, wallClockMs: 0 },
    /** 对齐 dsh-session-stats / token-meter 口径的 whole-log 指标。 */
    stats: {
      steps: 0,
      llmMs: 0,
      toolMs: 0,
      inTok: 0,
      outTok: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cacheHitRate: 0,
      maxContext: 0,
    },
    /** 有 turn/start 但没有配对 turn/end 的轮次（被杀/中断/崩溃——不是「无失败」）。 */
    interruptedTurns: [],
    /** tool/call 总数与按名字的计数（成功的调用此前完全不可见）。 */
    toolCalls: { total: 0, byName: {} },
    nonCompletedTurns: [],
    toolErrors: [],
    /** bash 非零退出（tool/result 或 job/settled）；不是 isError，但绝不能整份摘要绿掉。 */
    toolNonZeroExits: [],
    approvals: [],
    /** asked 后没有 decided 的审批（等待人，不是进程崩溃）。 */
    pendingApprovals: [],
    pendingQuestions: [],
    /** 从 `team/member` 与 `subagent/catalog` 折叠的子会话拓扑（BUG-423）。 */
    children: [],
    /** team/member.phase=failed（队友 provision/运行失败）。 */
    teamFailures: [],
    /** 中断轮的归因（等人回答/等审批/真崩溃）。 */
    interruptedHints: [],
    /** DSH 原生 `command/run` ↔ `command/done` 配对记录。 */
    commands: [],
    /** 公司域原生 `plugin:company/*`（ignorable）诊断留痕。 */
    pluginRecords: [],
    /** 已知低效/越界反模式体检。 */
    smells: [],
    presentCalls: [],
    lastAssistant: [],
  }
  const assistantTexts = []
  const askedApprovals = new Map()
  const pendingApprovalById = new Map()
  const pendingQuestionsByCall = new Map()
  const childrenById = new Map()
  let questionSeq = 0
  const toolNameByCall = new Map()
  const toolMetaByCall = new Map()
  const pendingToolTime = new Map()
  const openCommands = new Map()
  const lastToolByTurn = new Map()
  const nonZeroSeen = new Set()
  const startedTurns = new Set()
  let openStep = null
  const fsNotObservedPaths = new Set()
  const seenNotifications = new Map()
  let totalNotifications = 0
  let duplicateNotifications = 0
  let duplicateNotificationChars = 0

  const createdMs = toEpochMs(header.createdAt)
  // 优先用真实事件时间窗（排除会话提前创建闲置数天导致的 wallClock/日志关联失真）；无事件时才退化到 header.createdAt。
  let firstMs = null
  let lastMs = null

  const touchTime = (rawTime) => {
    const ms = toEpochMs(rawTime)
    if (ms === null) return
    if (firstMs === null || ms < firstMs) firstMs = ms
    if (lastMs === null || ms > lastMs) lastMs = ms
  }

  for (const record of effectiveRecords) {
    const type = record?.type
    const data = record?.data ?? {}
    const eventTime = toEpochMs(record?.time)
    touchTime(eventTime)

    if (typeof type === 'string' && type.startsWith('plugin:company/')) {
      summary.pluginRecords.push({
        type,
        seq: record?.seq ?? null,
        time: eventTime,
        data,
      })
      continue
    }

    if (type === 'command/run') {
      const commandId = String(data.commandId ?? '')
      const entry = {
        commandId,
        name: String(data.name ?? ''),
        args: redactTokenUrls(String(data.args ?? '')).trim().slice(0, 200),
        startedAt: eventTime,
        outcome: 'pending',
        durationMs: null,
      }
      if (commandId !== '') openCommands.set(commandId, entry)
      summary.commands.push(entry)
    } else if (type === 'command/done') {
      const commandId = String(data.commandId ?? '')
      const existing = commandId !== '' ? openCommands.get(commandId) : undefined
      const outcome = String(data.kind ?? 'unknown')
      const text = redactTokenUrls(String(data.text ?? '')).slice(0, 240)
      if (existing !== undefined) {
        existing.outcome = outcome
        if (existing.startedAt !== null && eventTime !== null) {
          existing.durationMs = Math.max(0, eventTime - existing.startedAt)
        }
        if (text !== '') existing.text = text
        openCommands.delete(commandId)
      } else {
        summary.commands.push({
          commandId,
          name: '',
          args: '',
          startedAt: null,
          outcome,
          durationMs: null,
          ...(text === '' ? {} : { text }),
        })
      }
    } else if (type === 'step/start') {
      openStep = { turn: data.turn ?? null, step: data.step ?? null, startTime: eventTime }
    } else if (type === 'step/end') {
      summary.stats.steps += 1
      openStep = null
    } else if (type === 'turn/start') {
      startedTurns.add(data.turn ?? null)
      lastToolByTurn.delete(data.turn ?? null)
    } else if (type === 'turn/end') {
      startedTurns.delete(data.turn ?? null)
      pendingToolTime.clear()
      summary.turns++
      const reason = data.reason ?? {}
      const kind = reason.kind ?? (reason.error !== undefined ? 'error' : 'unknown')
      if (kind !== 'completed') {
        summary.nonCompletedTurns.push({
          turn: data.turn ?? null,
          kind,
          detail: redactTokenUrls(detailOf(reason.error ?? reason.detail)).slice(0, 300),
        })
      }
    } else if (type === 'tool/result') {
      const message = data.message ?? {}
      const isError = message.isError === true || data.isError === true
      const toolCallId = message.toolCallId ?? message.source?.callId ?? data.toolCallId ?? data.callId ?? ''
      if (toolCallId !== '') {
        pendingQuestionsByCall.delete(toolCallId)
        const dispatchedAt = pendingToolTime.get(toolCallId)
        if (dispatchedAt !== undefined && eventTime !== null) {
          summary.stats.toolMs += Math.max(0, eventTime - dispatchedAt)
          pendingToolTime.delete(toolCallId)
        }
      }
      const fullText = redactTokenUrls(textOf(message.content) || detailOf(message.error) || detailOf(data.error))
      const text = fullText.slice(0, 400)
      const callMeta = toolCallId !== '' ? toolMetaByCall.get(toolCallId) : undefined
      if (isError) {
        summary.toolErrors.push({ toolCallId, text })
        const errCode = String(data.error?.code ?? '')
        if ((errCode === 'FS_NOT_OBSERVED' || fullText.includes('FS_NOT_OBSERVED')) && callMeta?.path) {
          fsNotObservedPaths.add(callMeta.path)
        }
      } else if (toolCallId !== '' && !nonZeroSeen.has(toolCallId) && toolNameByCall.get(toolCallId) === 'bash') {
        // 匹配**未截断**全文：bash 把 `[exit code: N]` 追加在输出末尾，先 slice(0,400) 会把
        // 绝大多数非零退出读成 0（R5-30 实测 597 会话 132 条真非零只报 87 条）。
        const match = /\[exit code: (\d+)\]/.exec(fullText)
        if (match !== null && Number(match[1]) !== 0) {
          nonZeroSeen.add(toolCallId)
          // 证据取尾部：退出码 marker 在末尾，截头部会把「为什么失败」唯一线索切掉。
          const excerpt = fullText.length > 300 ? `…${fullText.slice(-280)}` : fullText
          summary.toolNonZeroExits.push({ toolCallId, toolName: 'bash', code: Number(match[1]), text: excerpt })
        }
      }
    } else if (type === 'job/settled') {
      // bash 的 job/settled 也带退出码；和 tool/result 按 callId 去重。
      const toolCallId = data.toolCall?.callId ?? data.jobId ?? ''
      const detail = String(data.detail ?? '')
      const match = /exit code: (\d+)/.exec(detail)
      if (data.kind === 'bash' && toolCallId !== '' && match !== null && Number(match[1]) !== 0 && !nonZeroSeen.has(toolCallId)) {
        nonZeroSeen.add(toolCallId)
        summary.toolNonZeroExits.push({ toolCallId, toolName: 'bash', code: Number(match[1]), text: String(data.label ?? detail).slice(0, 300) })
      }
    } else if (type === 'approval/asked') {
      askedApprovals.set(data.id, data.toolName ?? '')
      pendingApprovalById.set(data.id, {
        id: data.id,
        toolName: data.toolName ?? '',
        reason: redactTokenUrls(String(data.reason ?? '')).slice(0, 300),
      })
    } else if (type === 'approval/decided') {
      pendingApprovalById.delete(data.id)
      const decision = decisionOf(data)
      if (!isAllowedDecision(decision)) {
        summary.approvals.push({
          toolName: askedApprovals.get(data.id) ?? '',
          decision: redactTokenUrls(String(decision)).slice(0, 120),
        })
      }
    } else if (type === 'user/message') {
      const source = data.source ?? data.message?.source
      if (source?.kind === 'user-question-reply') {
        const replyCallId = typeof source.callId === 'string' ? source.callId : ''
        if (replyCallId !== '') pendingQuestionsByCall.delete(replyCallId)
        else {
          const oldest = pendingQuestionsByCall.keys().next().value
          if (oldest !== undefined) pendingQuestionsByCall.delete(oldest)
        }
      }
      const sourceKind = typeof source?.kind === 'string' ? source.kind : ''
      const contentText = textOf(data.content ?? data.message?.content).trim()
      const isNotification = sourceKind === 'subagent-settled'
        || sourceKind === 'team-message'
        || sourceKind === 'agent-message'
        || contentText.startsWith('[Team message')
        || contentText.startsWith('[Subagent')
      if (isNotification && contentText !== '') {
        totalNotifications += 1
        const sig = `${sourceKind}:${contentText.slice(0, 160)}`
        const prev = seenNotifications.get(sig) ?? 0
        if (prev >= 1) {
          duplicateNotifications += 1
          duplicateNotificationChars += contentText.length
        }
        seenNotifications.set(sig, prev + 1)
      }
    } else if (type === 'tool/call') {
      const name = data.name ?? data.toolName ?? data.message?.name ?? ''
      const callId = data.callId ?? data.id ?? ''
      if (callId !== '' && typeof name === 'string') {
        toolNameByCall.set(callId, name)
        if (eventTime !== null) pendingToolTime.set(callId, eventTime)
      }
      lastToolByTurn.set(data.turn ?? null, { name, callId })
      summary.toolCalls.total += 1
      if (typeof name === 'string' && name !== '') {
        summary.toolCalls.byName[name] = (summary.toolCalls.byName[name] ?? 0) + 1
      }
      const parsedArgs = parseToolArgs(data.arguments ?? data.input ?? data.message?.arguments)
      if (name === 'present') summary.presentCalls.push({ callId })
      if (name === 'ask_user_question') {
        const questions = parsedArgs !== null && Array.isArray(parsedArgs.questions) ? parsedArgs.questions : []
        questionSeq += 1
        const key = callId !== '' ? callId : `__q_${String(questionSeq)}`
        pendingQuestionsByCall.set(key, {
          count: questions.length,
          first: redactTokenUrls(String(questions[0]?.question ?? '')).slice(0, 300),
        })
      }
      if (name === 'write' || name === 'edit' || name === 'write_file' || name === 'edit_file') {
        const targetPath = normPath(parsedArgs?.path ?? parsedArgs?.file_path ?? parsedArgs?.filePath)
        if (callId !== '' && targetPath !== '') toolMetaByCall.set(callId, { name, path: targetPath })
        const escaped = detectPathEscape(targetPath, summary.session.cwd)
        if (escaped !== null) {
          summary.smells.push({
            kind: 'workspace-escape',
            tool: name,
            scope: escaped.kind,
            target: escaped.target,
            toolCallId: callId,
          })
        }
        const contentLen = typeof parsedArgs?.content === 'string' ? parsedArgs.content.length : 0
        if ((name === 'write' || name === 'write_file') && targetPath !== '' && fsNotObservedPaths.has(targetPath) && contentLen >= 1000) {
          fsNotObservedPaths.delete(targetPath)
          summary.smells.push({
            kind: 'fs-not-observed-rewrite',
            path: targetPath,
            toolCallId: callId,
            chars: contentLen,
            estimatedOutTok: Math.round(contentLen / 3.5),
          })
        }
      } else if (name === 'bash') {
        const cmd = typeof parsedArgs?.command === 'string' ? parsedArgs.command : ''
        if (cmd !== '') {
          const tmpTarget = findBashTmpWriteTarget(cmd)
          if (tmpTarget !== null) {
            summary.smells.push({
              kind: 'workspace-escape',
              tool: 'bash',
              scope: 'tmp',
              target: tmpTarget,
              toolCallId: callId,
              detail: redactTokenUrls(cmd).slice(0, 160),
            })
          }
          if (hasBashDeliverablesBypass(cmd)) {
            summary.smells.push({
              kind: 'bash-deliverables-bypass',
              toolCallId: callId,
              command: redactTokenUrls(cmd).slice(0, 200),
            })
          }
        }
      }
    } else if (type === 'subagent/catalog') {
      const childId = typeof data.childId === 'string' ? data.childId : ''
      if (childId !== '') {
        const prev = childrenById.get(childId) ?? { id: childId, name: '', label: '', mode: '', phase: '' }
        childrenById.set(childId, {
          id: childId,
          name: prev.name,
          label: typeof data.label === 'string' && data.label !== '' ? data.label : prev.label,
          mode: typeof data.mode === 'string' && data.mode !== '' ? data.mode : prev.mode,
          phase: prev.phase,
        })
      }
    } else if (type === 'team/member' || type === 'agent-team/member') {
      // BUG-352：vendor 真实 v2 事件把 phase/error/name 嵌在 `data.member` 下；旧扁平形状只作退化兼容。
      const member = data.member !== null && typeof data.member === 'object' && !Array.isArray(data.member) ? data.member : null
      const phase = member?.phase ?? data.phase ?? data.status ?? ''
      const memberName = member === null
        ? (typeof data.member === 'string' ? data.member : (data.name ?? data.id ?? ''))
        : (typeof member.name === 'string' && member.name !== '' ? member.name : (typeof member.id === 'string' ? member.id : ''))
      const childId = member === null
        ? String(data.sessionId ?? data.childId ?? data.id ?? '')
        : String(member.sessionId ?? member.childId ?? member.id ?? '')
      if (childId !== '' || memberName !== '') {
        const key = childId !== '' ? childId : memberName
        const prev = childrenById.get(key) ?? { id: key, name: '', label: '', mode: '', phase: '' }
        childrenById.set(key, {
          id: prev.id || key,
          name: memberName !== '' ? String(memberName) : prev.name,
          label: typeof member?.description === 'string' && member.description !== '' ? member.description : prev.label,
          mode: prev.mode,
          phase: phase !== '' ? String(phase) : prev.phase,
        })
      }
      if (phase === 'failed') {
        summary.teamFailures.push({
          member: memberName,
          detail: redactTokenUrls(detailOf(member?.error ?? data.error ?? data.detail ?? data.reason)).slice(0, 300),
        })
      }
    } else if (type === 'assistant/message') {
      if (
        openStep !== null
        && openStep.startTime !== null
        && eventTime !== null
        && (openStep.turn === null || data.turn === undefined || openStep.turn === data.turn)
        && (openStep.step === null || data.step === undefined || openStep.step === data.step)
      ) {
        summary.stats.llmMs += Math.max(0, eventTime - openStep.startTime)
        openStep = null
      }
      const usage = data.usage
      if (usage !== null && typeof usage === 'object') {
        const inTok = nonNegNumber(usage.inputTokens)
        const outTok = nonNegNumber(usage.outputTokens)
        const cacheRead = nonNegNumber(usage.cacheReadTokens)
        const cacheWrite = nonNegNumber(usage.cacheWriteTokens)
        summary.stats.inTok += inTok
        summary.stats.outTok += outTok
        summary.stats.cacheRead += cacheRead
        summary.stats.cacheWrite += cacheWrite
        const promptTotal = inTok + cacheRead + cacheWrite
        if (promptTotal > summary.stats.maxContext) summary.stats.maxContext = promptTotal
      }
      const text = redactTokenUrls(textOf(data.message) || data.text || '').trim()
      if (text !== '') assistantTexts.push(text)
    }
  }

  if (duplicateNotifications > 0) {
    summary.smells.push({
      kind: 'duplicate-notifications',
      total: totalNotifications,
      duplicates: duplicateNotifications,
      chars: duplicateNotificationChars,
    })
  }

  const totalPrompt = summary.stats.inTok + summary.stats.cacheRead + summary.stats.cacheWrite
  summary.stats.cacheHitRate = totalPrompt > 0 ? Number((summary.stats.cacheRead / totalPrompt).toFixed(4)) : 0
  const resolvedFirstMs = firstMs ?? createdMs
  const resolvedLastMs = lastMs ?? createdMs
  summary.timeWindow = {
    firstEventAt: resolvedFirstMs,
    lastEventAt: resolvedLastMs,
    wallClockMs: resolvedFirstMs !== null && resolvedLastMs !== null ? Math.max(0, resolvedLastMs - resolvedFirstMs) : 0,
  }
  summary.interruptedTurns = [...startedTurns].sort((left, right) => Number(left ?? 0) - Number(right ?? 0))
  summary.pendingApprovals = [...pendingApprovalById.values()].slice(0, 10)
  summary.pendingQuestions = [...pendingQuestionsByCall.values()]
  summary.children = [...childrenById.values()]
  summary.interruptedHints = summary.interruptedTurns.map(turn => {
    const last = lastToolByTurn.get(turn)
    if (last?.name === 'ask_user_question') return { turn, kind: 'waiting-user', detail: last.name }
    if (pendingApprovalById.size > 0) return { turn, kind: 'waiting-approval', detail: [...pendingApprovalById.values()][0]?.toolName ?? '' }
    return { turn, kind: 'interrupted', detail: last?.name ?? '' }
  })
  summary.lastAssistant = assistantTexts.slice(-Math.max(1, recent)).map(text => text.slice(-600))
  return summary
}

/**
 * 聚合整棵多角色会话树（Lead + 全部递归子会话）并按时间窗关联宿主/客户端日志。
 * 纯函数、只读、无 I/O。
 * @param {ReadonlyArray<object>} leadRecords Lead 会话事件数组。
 * @param {ReadonlyArray<{ id?: string, records: ReadonlyArray<object>, log?: string, badLines?: number }>} childEntries 同 workspace bucket 下的子会话条目。
 * @param {{ hostLogs?: ReadonlyArray<object>, clientErrors?: ReadonlyArray<object> }} [options] 可选宿主与客户端日志条目。
 * @returns {object} 多角色树总账、分角色摘要、命令/闸门留痕、反模式体检与时间窗关联日志。
 */
export function summarizeSessionTree(leadRecords, childEntries = [], { hostLogs = [], clientErrors = [] } = {}) {
  const leadSummary = summarizeSessionEvents(leadRecords, { recent: 1 })
  const leadId = leadSummary.session.id || 'lead'
  const byId = new Map([[leadId, { summary: leadSummary, log: '', badLines: 0 }]])
  for (const child of childEntries) {
    // fork 子会话日志包含父会话继承前缀（截至 session/end-seed { inherited: true }）；只折自有事件避免重复计费。
    const summary = summarizeSessionEvents(child.records ?? [], { recent: 1, ownOnly: true })
    const id = summary.session.id || child.id || ''
    if (id === '' || id === leadId) continue
    byId.set(id, { summary, log: child.log ?? '', badLines: child.badLines ?? 0 })
  }

  // 构建父子边与角色名索引（team/member.name > subagent/catalog.label > header.agentPreset）
  const childrenByParent = new Map()
  const roleHintById = new Map()
  for (const [parentId, entry] of byId.entries()) {
    for (const child of entry.summary.children) {
      if (child.id === '') continue
      if (!roleHintById.has(child.id)) {
        roleHintById.set(child.id, { name: child.name, label: child.label, mode: child.mode, phase: child.phase })
      }
      if (byId.has(child.id)) {
        const list = childrenByParent.get(parentId) ?? []
        if (!list.includes(child.id)) list.push(child.id)
        childrenByParent.set(parentId, list)
      }
    }
  }
  for (const [id, entry] of byId.entries()) {
    if (id === leadId) continue
    const parentId = entry.summary.session.parentSession
    if (parentId !== '' && byId.has(parentId)) {
      const list = childrenByParent.get(parentId) ?? []
      if (!list.includes(id)) list.push(id)
      childrenByParent.set(parentId, list)
    }
  }

  // 前序遍历整棵树，确保不重不漏且防环
  const visited = new Set()
  const nodes = []
  const walk = (id, depth, fallbackParentId) => {
    if (visited.has(id)) return
    visited.add(id)
    const entry = byId.get(id)
    if (entry === undefined) return
    const s = entry.summary
    const hint = roleHintById.get(id)
    const role = depth === 0
      ? (s.session.preset || 'lead')
      : (hint?.name || hint?.label || s.session.preset || id)
    nodes.push({
      id,
      role,
      preset: s.session.preset,
      parentId: s.session.parentSession || fallbackParentId,
      depth: s.session.delegationDepth > 0 ? s.session.delegationDepth : depth,
      turns: s.turns,
      steps: s.stats.steps,
      wallClockMs: s.timeWindow.wallClockMs,
      llmMs: s.stats.llmMs,
      toolMs: s.stats.toolMs,
      toolCalls: s.toolCalls.total,
      toolErrors: s.toolErrors.length,
      bashNonZero: s.toolNonZeroExits.length,
      inTok: s.stats.inTok,
      outTok: s.stats.outTok,
      cacheRead: s.stats.cacheRead,
      cacheWrite: s.stats.cacheWrite,
      cacheHitRate: s.stats.cacheHitRate,
      maxContext: s.stats.maxContext,
      presentCalls: s.presentCalls.length,
      commands: s.commands,
      pluginRecords: s.pluginRecords,
      smells: s.smells.map(smell => ({ ...smell, role, sessionId: id })),
      teamFailures: s.teamFailures,
      approvals: s.approvals,
      nonCompletedTurns: s.nonCompletedTurns,
      interruptedHints: s.interruptedHints,
      pendingApprovals: s.pendingApprovals,
      pendingQuestions: s.pendingQuestions,
      log: entry.log,
      badLines: entry.badLines,
      timeWindow: s.timeWindow,
    })
    const kids = (childrenByParent.get(id) ?? []).slice().sort((a, b) => {
      const ta = byId.get(a)?.summary.timeWindow.firstEventAt ?? 0
      const tb = byId.get(b)?.summary.timeWindow.firstEventAt ?? 0
      return ta - tb || a.localeCompare(b)
    })
    for (const kid of kids) walk(kid, depth + 1, id)
  }
  walk(leadId, 0, '')

  let firstAt = null
  let lastAt = null
  const totals = {
    roles: nodes.length,
    turns: 0,
    steps: 0,
    wallClockMs: 0,
    llmMs: 0,
    toolMs: 0,
    toolCalls: 0,
    toolErrors: 0,
    bashNonZero: 0,
    inTok: 0,
    outTok: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cacheHitRate: 0,
    maxContext: 0,
    presentCalls: 0,
  }
  const allCommands = []
  const allPluginRecords = []
  const allSmells = []

  for (const node of nodes) {
    totals.turns += node.turns
    totals.steps += node.steps
    totals.llmMs += node.llmMs
    totals.toolMs += node.toolMs
    totals.toolCalls += node.toolCalls
    totals.toolErrors += node.toolErrors
    totals.bashNonZero += node.bashNonZero
    totals.inTok += node.inTok
    totals.outTok += node.outTok
    totals.cacheRead += node.cacheRead
    totals.cacheWrite += node.cacheWrite
    totals.presentCalls += node.presentCalls
    if (node.maxContext > totals.maxContext) totals.maxContext = node.maxContext
    if (node.timeWindow.firstEventAt !== null && (firstAt === null || node.timeWindow.firstEventAt < firstAt)) {
      firstAt = node.timeWindow.firstEventAt
    }
    if (node.timeWindow.lastEventAt !== null && (lastAt === null || node.timeWindow.lastEventAt > lastAt)) {
      lastAt = node.timeWindow.lastEventAt
    }
    for (const cmd of node.commands) allCommands.push({ ...cmd, role: node.role, sessionId: node.id })
    for (const rec of node.pluginRecords) allPluginRecords.push({ ...rec, role: node.role, sessionId: node.id })
    for (const smell of node.smells) allSmells.push(smell)
  }
  totals.wallClockMs = firstAt !== null && lastAt !== null ? Math.max(0, lastAt - firstAt) : 0
  const totalPrompt = totals.inTok + totals.cacheRead + totals.cacheWrite
  totals.cacheHitRate = totalPrompt > 0 ? Number((totals.cacheRead / totalPrompt).toFixed(4)) : 0

  // 按时间窗切片关联 host 日志与客户端错误（前后宽容 5s）
  const padMs = 5_000
  const leadCwd = leadSummary.session.cwd
  const inWindow = (tsMs) => {
    if (tsMs === null || firstAt === null || lastAt === null) return false
    return tsMs >= firstAt - padMs && tsMs <= lastAt + padMs
  }
  const correlatedHostLogs = hostLogs
    .filter(entry => {
      if (!inWindow(toEpochMs(entry?.ts))) return false
      if (leadCwd !== '' && typeof entry?.workspace === 'string' && entry.workspace !== '' && entry.workspace !== leadCwd) {
        return false
      }
      return true
    })
    .map(entry => ({
      ts: String(entry.ts ?? ''),
      level: String(entry.level ?? ''),
      name: String(entry.name ?? ''),
      message: redactTokenUrls(String(entry.message ?? '')).slice(0, 300),
    }))
  const correlatedClientErrors = clientErrors
    .filter(row => inWindow(toEpochMs(row?.at ?? row?.entry?.at)))
    .map(row => ({
      at: String(row.at ?? ''),
      kind: String(row.entry?.kind ?? 'error'),
      message: redactTokenUrls(String(row.entry?.message ?? '')).slice(0, 300),
    }))

  return {
    lead: leadSummary.session,
    timeWindow: { firstEventAt: firstAt, lastEventAt: lastAt, wallClockMs: totals.wallClockMs },
    totals,
    nodes,
    commands: allCommands,
    pluginRecords: allPluginRecords,
    smells: allSmells,
    correlatedLogs: {
      host: correlatedHostLogs,
      clientErrors: correlatedClientErrors,
    },
  }
}
