# Ajan Ağacı — OpenCode (Rune)

Ana ajanı ve alt ajanlarını **Rune’un dar yan panelinde**, dikey ve kompakt bir soy ağacı olarak gösteren eklenti. Derleme adımı yoktur; `gui/plugin.toml` ve düz CommonJS JavaScript doğrudan Rune tarafından yüklenir.

## Neden dikey?

Eski diyagram yaprakları yan yana yerleştiriyordu; üç ve daha fazla alt ajan paneli genişletiyor, küçük alanda yatay kaydırma gerektiriyordu. Yeni düzen:

- Ana ajan kartı panelin enine alanını kullanır; alt ajan kartları her seviyede **sağa girintilenir**.
- Kardeş ajanlar **alt alta** dizilir; her ajan tek kompakt karttır.
- Hiyerarşiyi `├─`, `└─`, `│` dal çizgileriyle gösterir.
- Panel **160 punto** genişliğinde açılır ve yeni ajanlarla yatay büyümez.
- Uzun başlıklar ve etkinlikler kartta tek satırda kısaltılır.
- Kartta ajan adı, o ajana **en son verilen görev** ve anlık etkinlik görünür. Ana veya alt ajan kartına tıklayınca **Ajan**, **Model** (sağlayıcı / model ve varsa varyant) ve **Son görev** tam metin olarak açılır. Tekrar tıklamak kartı kapatır.
- Tamamlanan veya hata ile sonuçlanan yapraklar canlı ağaçtan çıkar ve açılır **Arşiv** bölümüne iner. Çocukları tamamen sonuçlanmış boşta bir ara ajan da alt ağacıyla birlikte arşivlenir; hâlâ çalışan hatalı/geçici oturumlar canlı kalır. Arşivde `✓` tamamlananı, `×` hatalı sonucu belirtir.
- Arşiv geçmişi **en son güncellenen ajan en üstte** olacak şekilde ters kronolojik sıralanır.
- Tema yalnızca nötr yüzey/metin/border belirteçlerini kullanır; renkli vurgu yoktur.

```text
Ajan ağacı          Yenile
4 çalışıyor · 4 arşivde
────────────────────────────
◆ ● build  ANA
  └ Düşünüyor
├─ ● explore
│ └ Dosya okuma · src/gui/init.js
├─ ● review
│ └ Komut · npm test
└─ ● docs
  └ Yanıt yazıyor
────────────────────────────
▸ Arşiv  4 tamamlanan
```

Yatay klavye odağı kartlardadır. Durum simgeleri: `●` çalışıyor, `○` bekliyor, `✓` tamamlandı, `×` hata. Görev veya etkinlik kısaltıldıysa üzerine gelince tam metin görünür; karta tıklayınca ajan ve son görev açılır.

## Kullanım

Rune’da ilk yüklemede güvenlik onayı bir kez sorulur. **Etkinleştir**’e bastıktan sonra panel açılır.

- Yan paneldeki `+` / yeni sekme menüsü → **Ajan ağacı**
- `Ctrl+Shift+G` (`Mod+Shift+G`)
- `/agents`
- Komut paleti → **Ajan ağacını aç**
- **Yenile** düğmesi mesaj önbelleğini tazeler

Arşiv başlığına tıklayarak tamamlanan yaprakları açabilir, arşivdeki bir ajana tıklayıp model ve oturum kimliğini görebilirsin. Oturum verileri silinmez.

## Kurulum

Depoyu klonlayın, bağımlılıkları kurun ve klasörü OpenCode/Rune global yapılandırmasındaki `plugins` listesine ekleyin:

```sh
git clone https://github.com/13ilge/opencode-agent-tree.git
cd opencode-agent-tree
npm install
```

```jsonc
{
  "plugins": ["/opencode-agent-tree/klasörünün/tam/yolu"]
}
```

`package.json` içindeki `./gui-experimental` dışa aktarımı `gui/plugin.toml` dosyasını gösterir. Projede ayrıca boş bir `plugins` dizisi tanımlamayın; global listedeki eklentiyi ezer.

Rune eklentiyi ilk gördüğünde değişen dosyalar için yeniden onay isteyebilir. Yerel geliştirmede Rune’u `--plugin-hot` ile çalıştırmak kaydettiğin dosyayı yerinde yeniden yükler.

## Mimari

- `gui/plugin.toml`: Rune manifesti (`contract = "1.20"`)
- `gui/init.js`: pencere yarısı; panel, komut, Rune `ui.*` düğümleri, `Sessions`, `Server.Resource`, olay bağlantıları
- `gui/model.js`: saf veri modeli; aile ağacı, dikey dal önekleri, etkinlik çözümleme ve yaprak arşivleme
- `src/index.ts`: sunucu eklentisi kimliği (`agent-tree`)
- `tests/rune-plugin.test.mjs`: model ve dikey düzen testleri

Rune API’leri:

- `Sessions.List()` / `Sessions.Changed`: oturumlar, `parentId`, `agent`, `busy`, `status`, `version`, `messagesVersion`
- `Server.Resource("/api/session/{id}/message?limit=5", version, true)`: önbellekli son mesajlar
- `Server.OnEvent("session.")`, `permission.`, `form.`: canlı yeniden çizim
- `ui.frame`, `ui.row`, `ui.col`, `ui.text`, `ui.button`, `ui.divider`: yerel Rune UI düğümleri
- `Layout.OpenPanel`, `Layout.TogglePanel`, `Layout.PanelState`: panel yaşam döngüsü

## Geliştirme

```sh
npm install
npm run check   # sunucu + Rune GUI JS tip denetimi (checkJs, contract 1.21 tipleri)
npm test        # dikey ağaç, etkinlik ve arşiv testleri
npm run verify  # ikisini birlikte çalıştır
```

Önemli testler:

- üç kardeşin yatay koordinat üretmeden aynı girintiyle alt alta kalması,
- arşivlenen son kardeşten sonra canlı son dalın `└─` olması,
- tamamlanan ve hatalı yaprakların arşive inmesi, hatalı alt ağaçların birlikte arşivlenmesi, çalışan oturumların canlı kalması,
- araç, düşünme, izin, hata, durdurma ve tamamlanma etkinlikleri,
- arşivin son güncelleme zamanına göre ters kronolojik sıralanması ve son görevin en yeni kullanıcı mesajından alınması,
- derin ağaç girintileri ve Rune kaynak öğelerinin güvenli ayrıştırılması.
