const TOOL_LABELS = {
  bash: "Komut",
  shell: "Komut",
  read: "Dosya okuma",
  write: "Dosya yazma",
  edit: "Dosya düzenleme",
  glob: "Dosya arama",
  grep: "İçerik arama",
  webfetch: "Web sayfası",
  websearch: "Web araması",
  task: "Alt ajan",
  subagent: "Alt ajan",
  question: "Kullanıcı yanıtı",
  skill: "Beceri",
  execute: "Kod çalıştırma",
}

const INPUT_KEYS = ["filePath", "path", "pattern", "query", "url", "command", "description", "prompt", "id", "name"]
const RELEVANT_EVENTS = new Set([
  "session.created",
  "session.renamed",
  "session.deleted",
  "session.archived",
  "session.unarchived",
  "session.forked",
  "session.agent.selected",
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
  "session.inbox.enqueued",
  "session.inbox.delivered",
  "session.inbox.cancelled",
  "session.step.started",
  "session.step.first-token",
  "session.step.ended",
  "session.step.failed",
  "session.reasoning.started",
  "session.reasoning.ended",
  "session.text.started",
  "session.text.ended",
  "session.tool.input.started",
  "session.tool.input.ended",
  "session.tool.called",
  "session.tool.success",
  "session.tool.failed",
  "session.retry.scheduled",
  "session.compaction.started",
  "session.compaction.ended",
  "session.compaction.failed",
  "session.status",
  "session.idle",
  "permission.asked",
  "permission.replied",
  "form.created",
  "form.replied",
  "form.cancelled",
  "session.message.content.updated",
])

function compact(value, max = 72) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim()
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

function toolLabel(name) {
  return TOOL_LABELS[name] || name || "Araç"
}

function toolInputSummary(input) {
  let value = input
  if (typeof value === "string") {
    try {
      value = JSON.parse(value)
    } catch {
      return compact(value, 48)
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  for (const key of INPUT_KEYS) {
    const candidate = value[key]
    if (typeof candidate === "string" || typeof candidate === "number" || typeof candidate === "boolean") {
      const text = compact(candidate, 52)
      if (text) return text
    }
  }
  return undefined
}

function describeTool(name, input, suffix) {
  const summary = toolInputSummary(input)
  const base = summary ? `${toolLabel(name)} · ${summary}` : toolLabel(name)
  return compact(suffix ? `${base} ${suffix}` : base)
}

/**
 * Parses cached message resources from Rune. `ResourceItem.text` holds each
 * message's JSON. Invalid entries are ignored.
 * @param {Array<{ text?: string }> | undefined} items
 */
function parseMessages(items) {
  if (!Array.isArray(items)) return []
  const messages = []
  for (const item of items) {
    if (!item || typeof item.text !== "string") continue
    try {
      const message = JSON.parse(item.text)
      if (message && typeof message === "object") messages.push(message)
    } catch {
      // A resource can still be settling; the next redraw will parse it.
    }
  }
  return messages
}

function latestUserMessage(messages) {
  const ordered = [...messages].sort((left, right) => (left?.time?.created ?? 0) - (right?.time?.created ?? 0))
  for (let index = ordered.length - 1; index >= 0; index--) {
    const message = ordered[index]
    if (message?.type === "user" && typeof message.text === "string" && message.text.trim()) {
      return { text: message.text, created: message.time?.created ?? 0 }
    }
  }
  return undefined
}

function latestTask(messages, fallback = "") {
  const raw = latestUserMessage(messages)?.text || fallback
  return compact(raw.replace(/^You are a subagent spawned by another session\.\s*/i, ""), 400)
}

function statusValue(session) {
  const status = session?.status
  if (typeof status === "string") return status
  if (status && typeof status === "object" && typeof status.type === "string") return status.type
  return ""
}

/**
 * Converts a session's newest message snapshot into one compact activity line.
 * @param {any} session
 * @param {any[]} messages
 */
function deriveActivity(session, messages) {
  const status = statusValue(session)
  if (status === "waiting-permission") return { text: "İzin bekliyor", kind: "idle" }
  if (status === "waiting-question" || status === "waiting") return { text: "Yanıt bekliyor", kind: "idle" }

  const ordered = [...messages].sort((left, right) => (left?.time?.created ?? 0) - (right?.time?.created ?? 0))
  const assistant = ordered.filter((message) => message?.type === "assistant").at(-1)
  const content = Array.isArray(assistant?.content) ? assistant.content : []
  const busy = Boolean(session?.busy) || status === "busy" || status === "retry"
  const outcome = session?.outcome

  if (outcome === "interrupted" || outcome === "cancelled") return { text: "Durduruldu", kind: "error" }
  if (outcome === "failed") return { text: "Hata ile sonlandı", kind: "error" }
  if (!busy && outcome === "succeeded") return { text: "Tamamlandı", kind: "done" }

  if (status === "error" || session?.lastErrorStatus || assistant?.error || assistant?.finish === "error") {
    return { text: status === "waiting-permission" ? "İzin bekliyor" : "Hata ile sonlandı", kind: "error" }
  }

  let latestTool
  for (let index = content.length - 1; index >= 0; index--) {
    if (content[index]?.type === "tool") {
      latestTool = content[index]
      break
    }
  }

  if (busy) {
    if (latestTool) {
      const toolState = latestTool.state?.status
      if (toolState === "running" || toolState === "streaming") {
        return { text: describeTool(latestTool.name, latestTool.state.input), kind: "running" }
      }
      if (toolState === "error") {
        return { text: describeTool(latestTool.name, latestTool.state.input, "başarısız"), kind: "error" }
      }
    }
    const lastPart = content.at(-1)
    if (lastPart?.type === "reasoning") return { text: "Düşünüyor", kind: "running" }
    if (lastPart?.type === "text") return { text: "Yanıt yazıyor", kind: "running" }
    if (session?.status === "retry" || status === "retry") return { text: "Yeniden denenecek", kind: "running" }
    return { text: assistant ? "Model yanıtı hazırlanıyor" : "Çalışıyor", kind: "running" }
  }

  if (assistant && assistant.finish !== "tool-calls" && (assistant.time?.completed || content.some((part) => part?.type === "text"))) {
    return { text: "Tamamlandı", kind: "done" }
  }
  if (latestTool?.state?.status === "running" || latestTool?.state?.status === "streaming") {
    return { text: describeTool(latestTool.name, latestTool.state.input), kind: "idle" }
  }
  if (assistant?.finish === "tool-calls") return { text: "Araç sonucu bekleniyor", kind: "idle" }
  return { text: "Beklemede", kind: "idle" }
}

/**
 * Builds the compact vertical tree for the routed session's family.
 * Completed leaves move to `archive`; they remain selectable data and never
 * consume horizontal space beside their siblings.
 * @param {any[]} sessions
 * @param {string} sessionId
 * @param {(id: string) => any[]} messageLookup
 */
function buildAgentModel(sessions, sessionId, messageLookup = () => []) {
  const list = Array.isArray(sessions) ? sessions.filter(Boolean) : []
  const byId = new Map(list.map((session) => [session.id, session]))
  let current = byId.get(sessionId)
  if (!current) return { rootId: undefined, active: [], archive: [], running: 0, waiting: 0 }

  const ancestors = new Set()
  while (current?.parentId && byId.has(current.parentId) && !ancestors.has(current.id)) {
    ancestors.add(current.id)
    current = byId.get(current.parentId)
  }
  const root = current
  const children = new Map()
  for (const session of list) {
    if (!session.parentId || !byId.has(session.parentId)) continue
    const siblings = children.get(session.parentId) || []
    siblings.push(session)
    children.set(session.parentId, siblings)
  }
  for (const siblings of children.values()) {
    siblings.sort((left, right) => (left.created ?? 0) - (right.created ?? 0) || String(left.id).localeCompare(String(right.id)))
  }

  const rows = []
  const visited = new Set()
  let turnStartedAt = 0
  let rootMessages = []
  const visit = (session, depth) => {
    if (!session || visited.has(session.id)) return
    visited.add(session.id)
    const messages = messageLookup(session.id) || []
    if (depth === 0) {
      rootMessages = messages
      turnStartedAt = latestUserMessage(messages)?.created ?? 0
    }
    const activity = deriveActivity(session, messages)
    const status = statusValue(session)
    const busy = Boolean(session.busy) || status === "busy" || status === "retry"
    const siblings = session.parentId ? children.get(session.parentId) || [] : []
    const index = siblings.findIndex((item) => item.id === session.id)
    const hasChildren = (children.get(session.id) || []).length > 0
    const title = (session.title || "").trim() || (depth === 0 ? "Ana oturum" : "Alt ajan görevi")
    rows.push({
      id: session.id,
      parentId: session.parentId,
      depth,
      isRoot: depth === 0,
      isLast: index < 0 || index === siblings.length - 1,
      guides: "",
      hasChildren,
      busy,
      terminal: !busy && (activity.kind === "done" || activity.kind === "error"),
      title,
      task: latestTask(messages, title),
      agent: session.agent || (depth === 0 ? "build" : "subagent"),
      provider: session.providerId || "",
      model: session.modelId || "",
      variant: session.variant || "",
      activity: { ...activity, text: compact(activity.text, 96) },
      created: session.created || 0,
      updated: session.updated || session.created || 0,
    })
    for (const child of children.get(session.id) || []) visit(child, depth + 1)
  }
  visit(root, 0)

  const rowChildren = new Map()
  for (const row of rows) {
    if (!row.parentId) continue
    const siblings = rowChildren.get(row.parentId) || []
    siblings.push(row)
    rowChildren.set(row.parentId, siblings)
  }
  const main = rows[0]
  const mainFinished = Boolean(main && !main.busy && main.terminal)
  const archiveDecision = new Map()
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index]
    const childRows = rowChildren.get(row.id) || []
    const childrenFinished = childRows.every((child) => archiveDecision.get(child.id) === true)
    const finishedParent = !row.busy && childRows.length > 0 && childrenFinished
    const rowFinished = row.terminal || finishedParent
    const belongsToCurrentTask = !mainFinished && turnStartedAt > 0 && row.updated >= turnStartedAt
    const canArchive = mainFinished || turnStartedAt <= 0 || !belongsToCurrentTask
    archiveDecision.set(row.id, !row.isRoot && rowFinished && childrenFinished && canArchive)
  }
  const archive = rows
    .filter((row) => archiveDecision.get(row.id) === true)
    .sort((left, right) =>
      (right.updated || 0) - (left.updated || 0)
      || (right.created || 0) - (left.created || 0)
      || String(right.id).localeCompare(String(left.id)),
    )
  const archivedIds = new Set(archive.map((row) => row.id))
  const active = rows.filter((row) => !archivedIds.has(row.id))
  const lastVisibleSibling = new Map()
  for (const row of active) {
    if (!row.isRoot) lastVisibleSibling.set(row.parentId, row.id)
  }
  const activeById = new Map(active.map((row) => [row.id, row]))
  for (const row of active) {
    row.isLast = row.isRoot || lastVisibleSibling.get(row.parentId) === row.id
  }
  for (const row of active) {
    if (row.isRoot) continue
    const guides = []
    let ancestor = activeById.get(row.parentId)
    while (ancestor && !ancestor.isRoot) {
      guides.push(ancestor.isLast ? "  " : "│ ")
      ancestor = activeById.get(ancestor.parentId)
    }
    row.guides = guides.reverse().join("")
  }
  return {
    rootId: root.id,
    active,
    archive,
    running: active.filter((row) => row.activity.kind === "running").length,
    waiting: active.filter((row) => row.activity.kind === "idle" && !row.isRoot).length,
  }
}

function familySessionIds(sessions, sessionId) {
  const list = Array.isArray(sessions) ? sessions.filter(Boolean) : []
  const byId = new Map(list.map((session) => [session.id, session]))
  let current = byId.get(sessionId)
  if (!current) return []
  const seen = new Set()
  while (current?.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
    seen.add(current.id)
    current = byId.get(current.parentId)
  }
  const children = new Map()
  for (const session of list) {
    if (!session.parentId) continue
    const siblings = children.get(session.parentId) || []
    siblings.push(session)
    children.set(session.parentId, siblings)
  }
  const ids = []
  const visited = new Set()
  const visit = (session) => {
    if (!session || visited.has(session.id)) return
    visited.add(session.id)
    ids.push(session.id)
    for (const child of children.get(session.id) || []) visit(child)
  }
  visit(current)
  return ids
}

function branchPrefix(row) {
  if (row.isRoot) return "◆"
  return `${row.guides || ""}${row.isLast ? "└─" : "├─"}`
}

function isRelevantEvent(type) {
  if (RELEVANT_EVENTS.has(type)) return true
  return type.startsWith("permission.") || type.startsWith("form.")
}

module.exports = {
  branchPrefix,
  buildAgentModel,
  compact,
  deriveActivity,
  describeTool,
  familySessionIds,
  isRelevantEvent,
  latestTask,
  latestUserMessage,
  parseMessages,
  statusValue,
  toolInputSummary,
  toolLabel,
}
