const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const {
  branchPrefix,
  buildAgentModel,
  compact,
  familySessionIds,
  isRelevantEvent,
  parseMessages,
} = require("./model")

const PANEL = "main"
const MESSAGE_LIMIT = 20
const STATUS_GLYPH = { running: "●", done: "✓", error: "×", idle: "○" }
const RUNNING_COLOR = ui.hex("#B8860B")
const DONE_COLOR = ui.hex("#2F7D5B")
const ERROR_COLOR = ui.hex("#B04A4A")

/**
 * @param {"running" | "done" | "error" | "idle"} kind
 * @returns {Color}
 */
function ink(kind) {
  if (kind === "running") return RUNNING_COLOR
  if (kind === "done") return DONE_COLOR
  if (kind === "error") return ERROR_COLOR
  return "text-weaker"
}

/**
 * @param {"running" | "done" | "error" | "idle"} kind
 * @returns {Color}
 */
function borderInk(kind) {
  if (kind === "running") return RUNNING_COLOR
  if (kind === "done") return DONE_COLOR
  if (kind === "error") return ERROR_COLOR
  return "border-weak"
}

/**
 * @param {string} label
 * @param {string} value
 */
function detailItem(label, value) {
  return ui.col({ w: "full", gap: 1 }, [
    ui.text(label, { size: 9, weight: "semibold", color: "text-weaker", tracking: 0.4, noWrap: true }),
    ui.text(value || "—", { size: 11, color: "text-base", wrap: true, lineHeight: 14 }),
  ])
}

/** @param {any} row */
function detailBlock(row) {
  return ui.col({ w: "full", gap: 5, pt: 2 }, [
    ui.divider({ color: "border-weak", mb: 1 }),
    detailItem("Ajan", row.agent),
    detailItem("Model", modelLabel(row)),
    detailItem("Son görev", row.task),
  ])
}

/** @param {any} row */
function modelLabel(row) {
  const base = [row.provider, row.model].filter(Boolean).join(" / ")
  if (!base) return "Bilinmiyor"
  return row.variant ? `${base} · ${row.variant}` : base
}

/**
 * @param {View} view
 * @param {any} row
 * @param {boolean} selected
 * @param {{ select: (id: string) => void }} actions
 */
function liveRow(view, row, selected, actions) {
  const running = row.activity.kind === "running"
  const titleText = compact(row.task, selected ? 400 : 58)
  const activityText = selected ? row.activity.text : compact(row.activity.text, 88)
  /** @type {UiTextProps} */
  const glyphStyle = { size: 11, color: ink(row.activity.kind), noWrap: true }
  /** @type {UiBoxProps} */
  const cardSize = row.isRoot ? { w: "full" } : { grow: 1, shrink: true }

  const card = ui.frame(
    {
      key: `${row.id}-card`,
      direction: "row",
      minW: 0,
      ...cardSize,
      pad: 7,
      gap: 6,
      align: "start",
      radius: 8,
      fill: selected ? "surface-selected" : running ? "surface-2" : "surface-1",
      border: borderInk(row.activity.kind),
      borderWidth: 1,
      outline: selected ? "border-strong" : undefined,
      outlineWidth: selected ? 1 : undefined,
      hover: "surface-hover",
      focusable: true,
      role: "button",
      label: `${row.isRoot ? "Ana ajan" : "Alt ajan"} ${row.agent}: ${row.activity.text}`,
      onPress: view.Handler(() => actions.select(row.id)),
    },
    [
      ui.col({ grow: 1, shrink: true, minW: 0, gap: 3 }, [
        ui.row({ w: "full", align: "center", gap: 5 }, [
          ui.text(STATUS_GLYPH[row.activity.kind], glyphStyle),
          ui.text(row.agent, { size: 12, weight: "semibold", color: "text-strong", grow: 1, shrink: true, noWrap: true, truncate: true }),
          row.isRoot
            ? ui.text("ANA", { size: 10, weight: "semibold", color: "text-weak", tracking: 0.4, noWrap: true })
            : null,
        ].filter(Boolean)),
        ui.text(titleText, selected
          ? { size: 11, color: "text-weak", wrap: true, maxLines: 5, lineHeight: 14, help: row.task }
          : { size: 11, color: "text-weak", noWrap: true, truncate: true, help: row.task }),
        ui.row({ w: "full", align: "start", gap: 3 }, [
          ui.text("└", { mono: true, size: 10, color: "text-faint", noWrap: true }),
          ui.text(activityText, selected
            ? { size: 11, color: ink(row.activity.kind), grow: 1, shrink: true, wrap: true, maxLines: 3, lineHeight: 14, help: row.activity.text }
            : { size: 11, color: ink(row.activity.kind), grow: 1, shrink: true, noWrap: true, truncate: true, help: row.activity.text }),
        ]),
        selected ? detailBlock(row) : null,
      ].filter(Boolean)),
    ],
  )

  if (row.isRoot) return card
  return ui.row({ key: row.id, w: "full", align: "start", gap: 0 }, [
    ui.text(branchPrefix(row), {
      mono: true,
      size: 10,
      color: "text-faint",
      pt: 9,
      pr: 2,
      noWrap: true,
    }),
    card,
  ])
}

/**
 * @param {View} view
 * @param {any} row
 * @param {boolean} selected
 * @param {{ select: (id: string) => void }} actions
 */
function archiveRow(view, row, selected, actions) {
  const failed = row.activity.kind === "error"
  const resultKind = failed ? "error" : "done"
  const resultColor = ink(resultKind)
  return ui.frame(
    {
      key: `archive-${row.id}`,
      direction: "row",
      w: "full",
      pad: 7,
      gap: 8,
      align: "start",
      radius: 6,
      fill: selected ? "surface-selected" : "surface-1",
      border: borderInk(resultKind),
      borderWidth: 1,
      outline: selected ? "border-strong" : undefined,
      outlineWidth: selected ? 1 : undefined,
      hover: "surface-hover",
      focusable: true,
      role: "button",
      label: `Arşiv${failed ? " (hata)" : ""}: ${row.task}`,
      onPress: view.Handler(() => actions.select(row.id)),
    },
    [
      ui.text(failed ? "×" : "✓", { size: 11, color: resultColor, noWrap: true, pt: 1 }),
      ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
        ui.row({ w: "full", align: "center", gap: 6 }, [
          ui.text(compact(row.task, 64), {
            size: 11,
            color: selected ? "text-base" : "text-weak",
            grow: 1,
            shrink: true,
            noWrap: true,
            truncate: true,
          }),
          ui.text(row.agent, { size: 10, mono: true, color: "text-weak", noWrap: true }),
        ]),
        selected ? detailBlock(row) : null,
      ].filter(Boolean)),
    ],
  )
}

module.exports = plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions")
  const Server = ctx.GetService("Server")
  const Layout = ctx.GetService("Layout")
  const changed = ctx.CreateSignal()
  const state = { selectedId: null, archiveOpen: false }

  ctx.BindHotState(
    () => ({ selectedId: state.selectedId, archiveOpen: state.archiveOpen }),
    (saved) => {
      if (!saved || typeof saved !== "object") return
      state.selectedId = typeof saved.selectedId === "string" ? saved.selectedId : null
      state.archiveOpen = saved.archiveOpen === true
    },
  )

  const actions = {
    select(id) {
      state.selectedId = state.selectedId === id ? null : id
      changed.Fire()
    },
    toggleArchive() {
      state.archiveOpen = !state.archiveOpen
      changed.Fire()
    },
    refresh() {
      Server.Invalidate("/api/session/")
      changed.Fire()
    },
  }

  Sessions.Changed.Connect(() => changed.Fire())
  Server.OnEvent("session.").Connect((event) => {
    if (isRelevantEvent(event.type)) changed.Fire()
  })
  Server.OnEvent("permission.").Connect((event) => {
    if (isRelevantEvent(event.type)) changed.Fire()
  })
  Server.OnEvent("form.").Connect((event) => {
    if (isRelevantEvent(event.type)) changed.Fire()
  })

  ctx.AddCommand({
    id: "open",
    title: "Ajan ağacını aç",
    description: "Ana ajan ve alt ajanların kompakt, canlı soy ağacı",
    keywords: "agent tree subagent ajan soy ağacı",
    group: "Görünüm",
    section: "session",
    bind: "mod+shift+g",
    slash: { name: "agents" },
    featured: true,
    requiresSession: true,
    run: () => Layout.TogglePanel(PANEL),
  })

  ctx.AddPanel({
    id: PANEL,
    title: "Ajan ağacı",
    description: "Canlı, dikey ajan hiyerarşisi",
    icon: "file-tree",
    width: 160,
    first: true,
    fallback: true,
    mobile: { title: "Ajan ağacı", order: 40, kind: "menu", icon: "file-tree", cached: true },
    render: (view, props) => {
      const allSessions = Sessions.List()
      const routed = allSessions.find((session) => session.id === props.sessionId)
      const sessions = routed
        ? allSessions.filter((session) => session.serverId === routed.serverId)
        : allSessions
      const familyIds = familySessionIds(sessions, props.sessionId)
      const resources = new Map()
      const generations = []

      for (const id of familyIds) {
        const session = sessions.find((item) => item.id === id)
        const version = `${session?.version ?? 0}:${session?.messagesVersion ?? 0}`
        const resource = Server.Resource(
          `/api/session/${Server.EncodeUri(id)}/message?limit=${MESSAGE_LIMIT}`,
          version,
          true,
        )
        resources.set(id, resource)
        generations.push(resource.generation)
      }

      const sessionVersion = sessions
        .filter((session) => familyIds.includes(session.id))
        .map((session) => `${session.id}:${session.version}:${session.messagesVersion}:${session.busy}:${session.title}`)
        .join("|")
      const version = [
        props.sessionId,
        props.width,
        view.dark,
        view.reducedMotion,
        changed.Version(),
        state.selectedId,
        state.archiveOpen,
        sessionVersion,
        generations.join(","),
      ].join(";")

      return view.Memo("agent-tree-panel", version, () => {
        const model = buildAgentModel(sessions, props.sessionId, (id) =>
          parseMessages(resources.get(id)?.items),
        )
        const allRows = [...model.active, ...model.archive]
        const selectedId = allRows.some((row) => row.id === state.selectedId)
          ? state.selectedId
          : null
        const summary = model.rootId
          ? `${model.running} çalışıyor · ${model.archive.length} arşivde`
          : "Ana oturum bekleniyor"

        const body = []
        if (model.active.length === 0) {
          body.push(
            ui.col({ w: "full", center: true, pad: 24, gap: 6 }, [
              ui.text("○", { size: 18, color: "text-weaker" }),
              ui.text("Ana oturum bekleniyor", { size: 12, color: "text-weak" }),
              ui.text("Bir oturum açıldığında ajan ağacı burada belirir.", {
                size: 11,
                color: "text-weaker",
                textAlign: "center",
                wrap: true,
              }),
            ]),
          )
        }

        for (const row of model.active) {
          body.push(liveRow(view, row, row.id === selectedId, actions))
        }

        if (model.archive.length > 0) {
          body.push(ui.divider({ color: "border-weak", mt: 2 }))
          body.push(
            ui.frame(
              {
                key: "archive-toggle",
                direction: "row",
                w: "full",
                pad: 8,
                gap: 7,
                align: "center",
                radius: 6,
                hover: "surface-hover",
                focusable: true,
                role: "button",
                label: state.archiveOpen ? "Arşivi kapat" : "Arşivi aç",
                onPress: view.Handler(actions.toggleArchive),
              },
              [
                ui.text(state.archiveOpen ? "▾" : "▸", { size: 10, color: "text-faint", noWrap: true }),
                ui.text("Arşiv", { size: 11, weight: "semibold", color: "text-weak" }),
                ui.text(`${model.archive.length} sonuçlanan`, { size: 10, color: "text-weak", grow: 1, shrink: true, truncate: true, noWrap: true }),
              ],
            ),
          )
          if (state.archiveOpen) {
            for (const row of model.archive) {
              body.push(archiveRow(view, row, row.id === selectedId, actions))
            }
          }
        }

        return ui.col({ w: "full", h: "full", fill: "bg-base" }, [
          ui.col({ w: "full", px: 9, pt: 10, pb: 8, gap: 5 }, [
            ui.row({ w: "full", align: "center", gap: 8 }, [
              ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
                ui.text("Ajan ağacı", { size: 14, weight: "semibold", color: "text-strong", noWrap: true }),
                ui.text(summary, { size: 10, color: "text-weaker", noWrap: true, truncate: true }),
              ]),
              ui.button({
                text: "Yenile",
                size: "small",
                variant: "ghost",
                onPress: view.Handler(actions.refresh),
              }),
            ]),
          ]),
          ui.divider({ color: "border-weak" }),
          ui.col(
            { w: "full", grow: 1, shrink: true, minH: 0, scrollY: true, pad: 7, gap: 5 },
            body,
          ),
        ])
      })
    },
  })

  let opened = false
  function openOnFirstSession(session) {
    if (opened || !session) return
    opened = true
    if (Layout.PanelState(PANEL, session.id) === "closed") {
      Layout.OpenPanel(PANEL, { sessionId: session.id })
    }
  }
  const routed = Sessions.Routed()
  if (routed) openOnFirstSession(routed)
  else Sessions.RoutedChanged.Once(openOnFirstSession)
})
