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
const MESSAGE_LIMIT = 5
const ROOT_CARD_WIDTH = 112
const STATUS_GLYPH = { running: "●", done: "✓", error: "×", idle: "○" }
const STATUS_LABEL = { running: "Çalışıyor", done: "Tamamlandı", error: "Hata", idle: "Bekliyor" }

/**
 * @param {"running" | "done" | "error" | "idle"} kind
 * @returns {Color}
 */
function ink(kind) {
  if (kind === "running") return "text-strong"
  if (kind === "error") return "text-base"
  if (kind === "done") return "text-weak"
  return "text-weaker"
}

/** @param {number} value */
function formatTime(value) {
  if (!value) return "Bilinmiyor"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Bilinmiyor"
  const pad = (part) => String(part).padStart(2, "0")
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/**
 * @param {string} label
 * @param {string} value
 * @param {{ strong?: boolean, selectable?: boolean, mono?: boolean }} [options]
 */
function detailItem(label, value, options = {}) {
  return ui.col({ w: "full", gap: 1 }, [
    ui.text(label, { size: 9, weight: "semibold", color: "text-weaker", tracking: 0.4, noWrap: true }),
    ui.text(value || "—", {
      size: 10,
      weight: options.strong ? "medium" : "regular",
      color: options.strong ? "text-base" : "text-weak",
      mono: options.mono === true,
      selectable: options.selectable === true,
      wrap: true,
      lineHeight: 13,
    }),
  ])
}

/** @param {any} row */
function detailBlock(row) {
  return ui.col({ w: "full", gap: 5, pt: 2 }, [
    ui.divider({ color: "border-weak", mb: 1 }),
    detailItem("Durum", STATUS_LABEL[row.activity.kind], { strong: true }),
    detailItem("Ajan", row.isRoot ? `${row.agent} · Ana ajan` : `${row.agent} · ${row.depth}. seviye`),
    detailItem("Görev", row.title),
    detailItem("Etkinlik", row.activity.text, { strong: true }),
    detailItem("Model", [row.provider, row.model].filter(Boolean).join(" / ") || "Bilinmiyor", { mono: true }),
    detailItem("Alt ajan", row.childCount > 0 ? `${row.childCount} doğrudan alt ajan` : "Yok"),
    detailItem("Oturum", row.id, { mono: true, selectable: true }),
    detailItem("Güncelleme", formatTime(row.updated)),
  ])
}

/**
 * @param {View} view
 * @param {any} row
 * @param {boolean} selected
 * @param {{ select: (id: string) => void }} actions
 */
function liveRow(view, row, selected, actions) {
  const running = row.activity.kind === "running"
  const compactRoot = row.isRoot && !selected
  const titleText = compact(row.title, selected ? 160 : 58)
  const activityText = selected ? row.activity.text : compact(row.activity.text, 88)
  /** @type {UiTextProps} */
  const glyphStyle = { size: 11, color: ink(row.activity.kind), noWrap: true }

  /** @type {UiBoxProps} */
  const cardSize = row.isRoot
    ? { w: compactRoot ? ROOT_CARD_WIDTH : "full" }
    : { grow: 1, shrink: true }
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
      border: selected ? "border-strong" : "border-weak",
      borderWidth: 1,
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
          ? { size: 11, color: "text-weak", wrap: true, maxLines: 2, lineHeight: 14, help: row.title }
          : { size: 11, color: "text-weak", noWrap: true, truncate: true, help: row.title }),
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
      border: selected ? "border-base" : "border-weak",
      borderWidth: 1,
      hover: "surface-hover",
      focusable: true,
      role: "button",
      label: `Arşiv${failed ? " (hata)" : ""}: ${row.title}`,
      onPress: view.Handler(() => actions.select(row.id)),
    },
    [
      ui.text(failed ? "×" : "✓", { size: 11, color: failed ? "text-base" : "text-weaker", noWrap: true, pt: 1 }),
      ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
        ui.row({ w: "full", align: "center", gap: 6 }, [
          ui.text(compact(row.title, 64), {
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
