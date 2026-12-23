import test from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const model = require("../gui/model.js")

const sessions = [
  { id: "root", agent: "build", title: "Ana görev", busy: true, status: "busy", created: 1, version: 5, messagesVersion: 5, serverId: "local" },
  { id: "a", parentId: "root", agent: "explore", title: "Kod tabanını araştır", busy: true, status: "busy", created: 2, version: 3, messagesVersion: 3, serverId: "local" },
  { id: "b", parentId: "root", agent: "review", title: "Testleri incele", busy: true, status: "busy", created: 3, version: 2, messagesVersion: 2, serverId: "local" },
  { id: "c", parentId: "root", agent: "docs", title: "Belgeyi güncelle", busy: false, status: "idle", created: 4, version: 1, messagesVersion: 1, serverId: "local" },
]

const messages = new Map([
  ["root", [{
    type: "assistant",
    time: { created: 10 },
    content: [
      { type: "tool", name: "edit", state: { status: "completed", input: { path: "src/a.ts" } }, time: { created: 10 } },
      { type: "reasoning" },
    ],
  }]],
  ["a", [{
    type: "assistant",
    time: { created: 20 },
    content: [{ type: "tool", name: "read", state: { status: "running", input: { filePath: "src/app.ts" } }, time: { created: 20 } }],
  }]],
  ["b", [{
    type: "assistant",
    time: { created: 30 },
    content: [{ type: "reasoning" }],
  }]],
  ["c", [{
    type: "assistant",
    finish: "stop",
    time: { created: 40, completed: 45 },
    content: [{ type: "text" }],
  }]],
])

test("üç kardeş yatay genişlemeden dikey ve girintili listelenir", () => {
  const tree = model.buildAgentModel(sessions, "a", (id) => messages.get(id))
  assert.equal(tree.rootId, "root")
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "a", "b"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["c"])
  const siblings = tree.active.filter((row) => row.parentId === "root")
  assert.deepEqual(siblings.map((row) => row.depth), [1, 1])
  assert.deepEqual(siblings.map(model.branchPrefix), ["├─", "└─"])
  assert.equal("x" in siblings[0], false)
  assert.equal(tree.running, 3)
})

test("dört kardeşten ortadaki arşivlenince kalan son canlı dal kapanır", () => {
  const four = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "a", parentId: "root", agent: "explore", busy: true, created: 2 },
    { id: "b", parentId: "root", agent: "review", busy: false, created: 3 },
    { id: "c", parentId: "root", agent: "docs", busy: true, created: 4 },
    { id: "d", parentId: "root", agent: "test", busy: true, created: 5 },
  ]
  const done = [{ type: "assistant", finish: "stop", time: { created: 1, completed: 2 }, content: [{ type: "text" }] }]
  const tree = model.buildAgentModel(four, "root", (id) => id === "b" ? done : [])
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "a", "c", "d"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["b"])
  assert.deepEqual(tree.active.slice(1).map(model.branchPrefix), ["├─", "├─", "└─"])
})

test("üç çalışan kardeşin tamamı arşivlenmeden canlı kalır", () => {
  const active = sessions.slice(0, 3).map((session) => ({ ...session, busy: true, status: "busy" }))
  const tree = model.buildAgentModel(active, "root", (id) => messages.get(id))
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "a", "b"])
  assert.deepEqual(tree.archive, [])
})

test("etkinlikler araç, düşünme ve tamamlanma durumlarını okunur metne çevirir", () => {
  const tree = model.buildAgentModel(sessions, "root", (id) => messages.get(id))
  const byId = Object.fromEntries(tree.active.map((row) => [row.id, row]))
  assert.equal(byId.a.activity.text, "Dosya okuma · src/app.ts")
  assert.equal(byId.a.activity.kind, "running")
  assert.equal(byId.b.activity.text, "Düşünüyor")
  assert.equal(byId.root.activity.text, "Düşünüyor")
  assert.equal(tree.archive[0].activity.text, "Tamamlandı")
  assert.equal(tree.archive[0].activity.kind, "done")
})

test("derin ağaç dikey derinlik ve ardışık dal önekleri üretir", () => {
  const deep = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "one", parentId: "root", agent: "a", busy: true, created: 2 },
    { id: "two", parentId: "one", agent: "b", busy: true, created: 3 },
    { id: "three", parentId: "two", agent: "c", busy: true, created: 4 },
  ]
  const tree = model.buildAgentModel(deep, "root", () => [])
  assert.deepEqual(tree.active.map((row) => row.depth), [0, 1, 2, 3])
  assert.deepEqual(tree.active.map(model.branchPrefix), ["◆", "└─", "  └─", "    └─"])
})

test("son dal olmayan ebeveynin altındaki torun dikey kılavuz çizgisini korur", () => {
  const tree = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "first", parentId: "root", agent: "a", busy: true, created: 2 },
    { id: "nested", parentId: "first", agent: "b", busy: true, created: 3 },
    { id: "second", parentId: "root", agent: "c", busy: true, created: 4 },
  ]
  const rows = model.buildAgentModel(tree, "root", () => []).active
  assert.deepEqual(rows.map(model.branchPrefix), ["◆", "├─", "│ └─", "└─"])
})

test("hata ile sonuçlanan yapraklar arşive iner, çalışan hatalı oturum canlı kalır", () => {
  const failed = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "broken", parentId: "root", agent: "general", title: "Hatalı görev", busy: false, created: 2 },
    { id: "retrying", parentId: "root", agent: "general", title: "Sürüyor", busy: true, status: "busy", created: 3 },
  ]
  const error = [{ type: "assistant", finish: "error", time: { created: 1, completed: 2 }, content: [{ type: "text" }] }]
  const tree = model.buildAgentModel(failed, "root", (id) => id === "broken" || id === "retrying" ? error : [])
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "retrying"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["broken"])
  assert.equal(tree.archive[0].activity.kind, "error")
  assert.equal(tree.archive[0].activity.text, "Hata ile sonlandı")
})

test("durdurulan alt ajanlar hata mesajı olmasa da arşive iner", () => {
  const stopped = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "stop-1", parentId: "root", agent: "explore", title: "Durdurma testi bir", busy: false, outcome: "interrupted", created: 2 },
    { id: "stop-2", parentId: "root", agent: "explore", title: "Durdurma testi iki", busy: false, outcome: "cancelled", created: 3 },
    { id: "failed", parentId: "root", agent: "general", title: "Başarısız", busy: false, outcome: "failed", created: 4 },
  ]
  const tree = model.buildAgentModel(stopped, "root", () => [])
  assert.deepEqual(tree.active.map((row) => row.id), ["root"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["failed", "stop-2", "stop-1"])
  assert.deepEqual(tree.archive.map((row) => row.activity.kind), ["error", "error", "error"])
  assert.equal(tree.archive[1].activity.text, "Durduruldu")
  assert.equal(tree.archive[0].activity.text, "Hata ile sonlandı")
})

test("ana ajan çalışırken mevcut turda biten veya hata alan alt ajanlar ağaçta kalır", () => {
  const current = [
    { id: "root", agent: "build", busy: true, created: 1, updated: 100 },
    { id: "old-done", parentId: "root", agent: "docs", busy: false, outcome: "succeeded", created: 50, updated: 60 },
    { id: "current-done", parentId: "root", agent: "explore", busy: false, outcome: "succeeded", created: 110, updated: 120 },
    { id: "current-error", parentId: "root", agent: "review", busy: false, outcome: "failed", created: 115, updated: 125 },
    { id: "current-running", parentId: "root", agent: "general", busy: true, created: 130, updated: 130 },
  ]
  const rootMessages = [{ type: "user", text: "yeni ana görev", time: { created: 100 } }]
  const tree = model.buildAgentModel(current, "root", (id) => id === "root" ? rootMessages : [])
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "current-done", "current-error", "current-running"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["old-done"])
  assert.equal(tree.active.find((row) => row.id === "current-done").activity.kind, "done")
  assert.equal(tree.active.find((row) => row.id === "current-error").activity.kind, "error")
})

test("ana ajan görevi bitirince mevcut turun sonuçlanan alt ajanları da arşive iner", () => {
  const finished = [
    { id: "root", agent: "build", busy: false, outcome: "succeeded", created: 1, updated: 140 },
    { id: "old-done", parentId: "root", agent: "docs", busy: false, outcome: "succeeded", created: 50, updated: 60 },
    { id: "current-done", parentId: "root", agent: "explore", busy: false, outcome: "succeeded", created: 110, updated: 120 },
    { id: "current-error", parentId: "root", agent: "review", busy: false, outcome: "failed", created: 115, updated: 125 },
    { id: "still-running", parentId: "root", agent: "general", busy: true, created: 130, updated: 130 },
  ]
  const rootMessages = [{ type: "user", text: "yeni ana görev", time: { created: 100 } }]
  const tree = model.buildAgentModel(finished, "root", (id) => id === "root" ? rootMessages : [])
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "still-running"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["current-error", "current-done", "old-done"])
})

test("arşiv geçmişi en son güncellenen ajan önce gelecek şekilde ters sıralanır", () => {
  const history = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "old", parentId: "root", agent: "docs", title: "Eski", busy: false, outcome: "interrupted", created: 2, updated: 20 },
    { id: "new", parentId: "root", agent: "review", title: "Yeni", busy: false, outcome: "interrupted", created: 3, updated: 90 },
    { id: "middle", parentId: "root", agent: "explore", title: "Orta", busy: false, outcome: "interrupted", created: 4, updated: 50 },
  ]
  const tree = model.buildAgentModel(history, "root", () => [])
  assert.deepEqual(tree.archive.map((row) => row.title), ["Yeni", "Orta", "Eski"])
})

test("kartın son görevi en yeni kullanıcı mesajından alınır, yoksa başlığa düşer", () => {
  const tasks = new Map([
    ["root", [
      { type: "user", text: "önceki istek", time: { created: 1 } },
      { type: "assistant", time: { created: 2 }, content: [] },
      { type: "user", text: "son verilen görev", time: { created: 3 } },
      { type: "assistant", time: { created: 4 }, content: [] },
    ]],
  ])
  const tree = model.buildAgentModel([
    { id: "root", agent: "build", title: "Oturum başlığı", busy: true, created: 1, providerId: "opencode-go", modelId: "deepseek-v4.1-flash", variant: "max" },
    { id: "child", parentId: "root", agent: "explore", title: "Alt ajan başlığı", busy: true, created: 2, providerId: "opencode-go", modelId: "deepseek-v4.1-flash-fast" },
  ], "root", (id) => tasks.get(id) || [])
  assert.equal(tree.active[0].task, "son verilen görev")
  assert.equal(tree.active[1].task, "Alt ajan başlığı")
  assert.equal(tree.active[0].provider, "opencode-go")
  assert.equal(tree.active[0].model, "deepseek-v4.1-flash")
  assert.equal(tree.active[0].variant, "max")
  assert.equal(tree.active[1].model, "deepseek-v4.1-flash-fast")
  assert.equal(model.latestTask([{ type: "user", text: "  çok   satırlı \n görev  " }], "yedek"), "çok satırlı görev")
  assert.equal(model.latestTask([{ type: "user", text: "You are a subagent spawned by another session.\nDosyayı incele." }], "yedek"), "Dosyayı incele.")
})

test("tüm çocukları sonuçlanan hatalı veya tamamlanmış alt ağaç birlikte arşivlenir", () => {
  const nested = [
    { id: "root", agent: "build", busy: true, created: 1 },
    { id: "group", parentId: "root", agent: "general", busy: false, created: 2 },
    { id: "nested-error", parentId: "group", agent: "explore", busy: false, lastErrorStatus: 500, created: 3 },
    { id: "live", parentId: "root", agent: "review", busy: true, created: 4 },
  ]
  const failedMessage = [{ type: "assistant", finish: "error", time: { created: 1, completed: 2 }, content: [{ type: "text" }] }]
  const tree = model.buildAgentModel(nested, "root", (id) => id === "nested-error" ? failedMessage : [])
  assert.deepEqual(tree.active.map((row) => row.id), ["root", "live"])
  assert.deepEqual(tree.archive.map((row) => row.id), ["nested-error", "group"])
  assert.equal(tree.archive[0].activity.kind, "error")
  assert.equal(tree.active[1].depth, 1)
})

test("izin, hata ve boşta durumları doğru sınıflanır", () => {
  assert.deepEqual(model.deriveActivity({ busy: true, status: "waiting-permission" }, []), { text: "İzin bekliyor", kind: "idle" })
  assert.equal(model.deriveActivity({ busy: false, lastErrorStatus: 429 }, []).kind, "error")
  assert.deepEqual(model.deriveActivity({ busy: false, status: "idle" }, []), { text: "Beklemede", kind: "idle" })
  assert.equal(model.deriveActivity({ busy: true, status: "busy" }, []).text, "Çalışıyor")
})

test("Rune mesaj kaynak öğeleri güvenli ayrıştırılır ve aile kimlikleri sınırlıdır", () => {
  const parsed = model.parseMessages([
    { text: JSON.stringify({ type: "assistant", time: { created: 2 } }) },
    { text: "{bozuk" },
    null,
  ])
  assert.equal(parsed.length, 1)
  assert.equal(model.familySessionIds(sessions, "a").join(","), "root,a,b,c")
  assert.equal(model.familySessionIds(sessions, "yok").length, 0)
  assert.equal(model.isRelevantEvent("session.tool.called"), true)
  assert.equal(model.isRelevantEvent("session.text.delta"), false)
  assert.equal(model.isRelevantEvent("unrelated.event"), false)
  assert.equal(model.compact("abcdef", 5), "abcd…")
})
