# QA ve Son Kullanıcı (End-User) İnceleme Raporu

İnceleme tarihi: **28 Kasım 2026**  
İncelenen kapsam: Kaynak kodu (`web/`, `analysis/`, `tools/`, `.github/workflows/`), üretilmiş veri sözleşmeleri (`web/public/data/`, `data/`), dokümantasyon (`README.md`, `docs/`) ve canlı statik derleme üzerinde masaüstü (`1440×900`) ile mobil (`390×844`) tarayıcı denetimleri.

---

## 1. Genel Değerlendirme

Platformun bilimsel dürüstlük ve veri bütünlüğü mimarisi oldukça güçlüdür:
- Sentinel-2 Collection 1 L2A radyometrik kontrolleri, SCL 4/5 kara maskesi, 60 m bulut/gölge tamponu ve ortak geçerli piksel kapıları (`analysis/src/doga/`) sağlam biçimde kurgulanmıştır.
- `tools/validate_outputs.py` ile kaynak kodu SHA256 parmak izleri, görüntü boyutları ve STAC provenance zinciri çevrimdışı doğrulanmaktadır.
- Uzak ve yerel izleme anlık görüntülerinin (`monitoring-source.ts`) birbirine karıştırılmaması doğru bir güvenlik ve tutarlılık kararıdır.

Bununla birlikte hem **QA (kalite güvence, fonksiyonel doğruluk, erişilebilirlik, mobil uyumluluk, test kapsamı)** hem de **Son Kullanıcı (bilgi mimarisi, harita etkileşimi, arama deneyimi, üretilmiş görsel katmanlara erişim)** açısından önemli iyileştirme alanları tespit edilmiş ve bu rapordaki maddeler doğrultusunda depo güncellenmiştir.

---

## 2. QA Bulguları (Fonksiyonel, Görsel, Erişilebilirlik ve Test)

### QA-01 · Türkçe arama ve ünsüz yumuşaması hatası (`web/lib/events.ts`)
- **Sorun:** Arama kutusuna `"kuraklık"` yazıldığında **6 olaydan 0 sonuç** dönüyordu (`Tuz Gölü · 2021 kuraklığı` ve `Erçek Gölü` özetindeki `"kuraklığında"` ifadeleri `k → ğ` ünsüz yumuşaması nedeniyle `"kuraklik"` alt dizisiyle eşleşmiyordu). Ayrıca `"orman"` arandığında 4 orman yangınından yalnızca `"Yamanlar ormanları"` başlığında kelime geçtiği için **1 sonuç** dönüyor; kategori etiketi (`Orman yangını`) ve olay özeti (`summary`) arama dizinine dahil edilmiyordu.
- **Etki:** Yüksek — Doğal Türkçe sorgular beklenen kayıtları gizliyordu.
- **Çözüm:** Arama normalizasyonu kelime bazlı eşleşmeye ve Türkçe ünsüz yumuşaması (`k/ğ`, `p/b`, `ç/c`, `t/d`) kök uyumuna genişletildi; `summary` ve kategori etiketleri arama kapsamına alındı; birim testleri (`web/tests/events.test.mjs`) eklendi.

### QA-02 · Bölge sayfalarında semantik başlık sırası (`h2` → `h1`) ve ilk ekran düzeni (`web/components/event-detail.tsx`, `pilot-viewer.tsx`)
- **Sorun:** Tüm `/bolge/<slug>/` sayfalarında `<RecentObservations>` bileşeni (`<h2>Son uydu gözlemleri.</h2>`) sayfanın ana `<h1>` olay başlığının ve `← Türkiye’deki olaylar` bağlantısının üstünde yer alıyordu. Örneğin `/bolge/antalya-manavgat-2021/` sayfasında `<h1>Manavgat · 2021 yangını</h1>` ancak `y = 1855px` aşağıda başlıyordu.
- **Etki:** Yüksek — Hem ekran okuyucu başlık hiyerarşisini (WCAG 1.3.1) bozuyor hem de kullanıcının hangi tarihsel olayı açtığını ilk ekranda görmesini engelliyordu.
- **Çözüm:** Tüm bölge detay sayfalarının en üstüne birleşik olay üst bilgisi (`← Türkiye’deki olaylar`, kategori/il/tarih bilgisi, `<h1>{event.title}</h1>` ve sayfa içi bölüm gezinme çubuğu) taşındı. Tarihsel analizi olan sayfalarda önce olay dönemi analizi (`#olay-analizi`), ardından güncel bölgesel izleme (`#guncel-gozlemler`) ve bağlam/kaynaklar (`#baglam-kaynaklar`) sunuldu.

### QA-03 · Harita katman kontrolü ile sol panel senkronizasyon hatası (`web/components/country-map.tsx`, `turkey-explorer.tsx`)
- **Sorun:** Haritada bir `↓`/`↑` değişim adayı seçiliyken sol alt katman kontrolünden `Güncel değişim adayları · NDVI` kutusunun işareti kaldırıldığında haritadaki tüm aday işaretleri gizleniyor, ancak sol panelde gizlenmiş adayın bilgi kartı açık kalmaya devam ediyordu.
- **Etki:** Orta — Harita görünümü ile bilgi paneli arasında durum çelişkisi yaratıyordu.
- **Çözüm:** Aday katmanı kapatıldığında seçili aday durumu temizlenerek sol panelin senkron kalması sağlandı.

### QA-04 · Seçili değişim adayında (`↓` / `↑`) görsel vurgu ve `aria-pressed` eksikliği (`web/components/country-map.tsx`)
- **Sorun:** Haritada tekil bir `↓` veya `↑` adayına tıklandığında üst olay işareti seçili görünürken, tıklanan aday okunun kendisinde hiçbir aktif görsel vurgu (`.is-selected`) veya `aria-pressed` durumu bulunmuyordu; `paintChanges` seçili aday değiştiğinde yeniden çalışmıyordu.
- **Etki:** Orta — Yoğun aday kümelerinde (Bördübet 34, Yamanlar 24, Manavgat 17) kullanıcının hangi oku incelediğini ayırt etmesini imkânsızlaştırıyordu.
- **Çözüm:** Seçili aday okuna `.is-selected` görsel vurgusu, `aria-pressed` niteliği ve durum çubuğunda `"Seçilen değişim adayı"` etiketi eklendi.

### QA-05 · Yakınlaştırma seviyelerinde işaret/küme çakışması ve `ResizeObserver` kamera sıfırlaması (`web/components/country-map.tsx`)
- **Sorun:**
  1. `zoom = 8..10.5` aralığında bir bölgedeki tüm değişim adayları (ör. Manavgat'ta 17, Bördübet'te 34 ok) aynı anda tekil butonlara açılıp üst üste biniyor ve birbirini fiziksel olarak kapatıyordu (`ELEMENT_OCCLUDED`).
  2. Mobil görünümde (`390×844`) ve filtre geçişleri sonrasında ülke haritasında uzun konum etiketleri harita kenarlarından taşıyor ve küme etiketleriyle üst üste biniyordu.
  3. `ResizeObserver`, `selectedId === null` iken her boyut değişiminde haritayı `TURKEY_BOUNDS` sınırlarına sıfırladığı için il/aday kümesine yakınlaşmış kullanıcının görünümünü bozuyordu.
- **Etki:** Yüksek — Özellikle mobilde ve orta yakınlaştırma seviyelerinde harita etkileşimini zorlaştırıyordu.
- **Çözüm:** Yakınlaştırma düzeyine duyarlı ızgara tabanlı alt kümeleme (`zoom < 11.2` iken yakın adayları alt kümede toplama), ülke görünümünde kısa etiket ve güvenli harita iç boşlukları (`padding`) ile kullanıcı yakınlaştırmasını koruyan kamera yönetimi eklendi.

### QA-06 · Karşılaştırma kaydırıcısı metin birleşmesi (`Sentinel-2görüntülerini`) ve erişilebilirlik (`web/components/comparison.tsx`, `pilot-map.tsx`)
- **Sorun:**
  1. `<br/>` öncesinde boşluk bırakılmadığı için mobil CSS'te (`br { display: none }`) ve ekran okuyucularda metin `Sentinel-2görüntülerini` şeklinde bitişik okunuyordu.
  2. `PilotMap` üzerindeki `.map-note` metni beyaz lejant kutusunun dışına, doğrudan harita karolarının üstüne taşıyordu ve `PilotMap` yakınlaştırma kontrolleri İngilizce (`Zoom in`/`Zoom out`) kalmıştı.
- **Etki:** Orta — Görsel okunabilirlik ve erişilebilirlik tutarsızlığı.
- **Çözüm:** Tüm `<br/>` kırılımlarından önce boşluk güvenceye alındı, karşılaştırma kaydırıcısına açık erişilebilirlik etiketleri ve yüzde göstergesi eklendi, `PilotMap` kontrolleri Türkçeleştirildi ve `.map-note` lejant kutusu içine alındı.

### QA-07 · Özel 404 sayfası ve aktif gezinme durumu eksikliği (`web/app/not-found.tsx`, `web/components/site-nav.tsx`)
- **Sorun:** Geçersiz bir adrese gidildiğinde Türkçe arayüz yerine ham/stilsiz 404 yanıtı dönüyordu. Üst menüde aktif sayfa (`aria-current="page"`) belirtilmiyor ve mobilde ilk menü bağlantısı (`Türkiye haritası`) tamamen gizleniyordu.
- **Etki:** Orta — Kırık bağlantılarda kullanıcıyı platformda tutacak yönlendirme bulunmuyordu.
- **Çözüm:** Tasarım diliyle uyumlu Türkçe `not-found.tsx` eklendi; üst menüde `aria-current="page"` desteği ve mobil görünürlük iyileştirildi.

### QA-08 · Test ve paket yapılandırma uyarıları (`web/package.json`, `web/tests/events.test.mjs`, `analysis/pyproject.toml`, `tools/validate_outputs.py`)
- **Sorun:**
  1. `web/package.json` içinde `"type": "module"` tanımlı olmadığı için `npm test` sırasında her test dosyasında `MODULE_TYPELESS_PACKAGE_JSON` uyarısı üretiliyordu.
  2. `web/lib/events.ts` doğrudan test edilmiyordu.
  3. `pytest` ve `tools/validate_outputs.py`, düzenlenebilir kurulum (`-e`) olmadan çalıştırıldığında `doga` paket yolunu bulamıyordu.
- **Etki:** Düşük/Orta — Geliştirici deneyimi ve CI/yerel test güvenilirliği.
- **Çözüm:** `web/package.json` içine `"type": "module"` eklendi, `events.ts` JSON import niteliğiyle Node testlerine açıldı ve kapsamlı birim testleri yazıldı; `analysis/pyproject.toml` ve `tools/validate_outputs.py` yol tanımları güçlendirildi (mevcut `analysis/src/doga/*.py` dosyalarının bilimsel provenance SHA256 özetleri korunarak).

### QA-09 · README ve dokümantasyon güncelliği (`README.md`)
- **Sorun:** Günlük GitHub Actions iş akışı (`monitor.yml`) verileri 28 Kasım 2026'ya kadar güncellediği hâlde (toplam 75 aday), `README.md` yalnızca 15 Kasım 2026 tarihli 43 adaylık ilk anlık tabloyu güncel durum gibi sunuyordu.
- **Etki:** Düşük/Orta — Depoyu inceleyen kullanıcılar için dokümantasyon ile `status.json` arasında sayısal fark görünüyordu.
- **Çözüm:** `README.md` güncellenerek ilk doğrulama kaydı ile canlı `status.json` güncellemeleri arasındaki fark netleştirildi ve yeni arayüz özellikleri belgelendi.

---

## 3. Son Kullanıcı (End-User) Geri Bildirimleri ve Deneyim İyileştirmeleri

### UX-01 · Depoda hazır bulunan NDVI, NBR ve ΔNDVI görsellerinin arayüzde açılması
- **Geri Bildirim:** Platform her bölge için gerçek `before-ndvi.png`, `after-ndvi.png`, `before-nbr.png`, `after-nbr.png` ve `ndvi_delta.png` katmanlarını üretip doğruladığı hâlde, kullanıcı arayüzde yalnızca doğal renk (RGB) kaydırıcısını ve haritada yalnızca `dNBR` katmanını görebiliyordu. Metinde anlatılan NDVI ve NBR değişimlerini görsel olarak karşılaştırmak mümkün değildi.
- **Yapılan İyileştirme:**
  - `Comparison` bileşenine **Doğal renk (RGB)**, **Bitki örtüsü (NDVI)** ve **Yanık / nem (NBR)** görünüm seçicisi ile her katmana özel renk ölçeği açıklaması eklendi.
  - `PilotMap` bileşenine **dNBR** ve **ΔNDVI** katmanları arasında geçiş yapabilme seçeneği ve ilgili renk ölçeği eklendi.

### UX-02 · Bölgesel izleme adaylarının (`↓` / `↑`) bölge sayfasında incelenebilmesi ve derin bağlantı
- **Geri Bildirim:** Ana haritada bir değişim adayına tıklayıp `"Güncel görüntüleri karşılaştır →"` bağlantısına basan kullanıcı `/bolge/<slug>/#guncel-gozlemler` bölümüne geldiğinde 34 veya 24 adayın hangisinin azalış (`↓`), hangisinin artış (`↑`) olduğunu, alansal büyüklüklerini (`areaHa`) veya tıkladığı adayın hangisi olduğunu göremiyordu.
- **Yapılan İyileştirme:**
  - Ana haritadaki aday kartına bağlı piksel alanı (`ha`), yön bilgisi ve `?aday=<id>#guncel-gozlemler` derin bağlantısı eklendi.
  - Bölge sayfasındaki `RecentObservations` bölümüne azalış/artış aday dağılımı özeti ve alana göre sıralı, filtrelenebilir **İncelenecek Aday Değişim Alanları** listesi (seçili adayı otomatik vurgulama ve ana haritada gösterme bağlantısıyla) eklendi.

### UX-03 · Güncel gözlemi olmayan veya güncellik sınırını aşan bölgelerde anlaşılır durum anlatımı
- **Geri Bildirim:**
  - `Tuz Gölü` ve `Erçek Gölü` gibi düzenli tarama kapsamı dışındaki su olaylarında sayfanın en üstünde büyük bir boş izleme tablosu çıkması kafa karıştırıyordu.
  - `Marmaris` güncel izlemesinde son geçerli çift `22 Ekim → 30 Ekim 2026` olduğu için hem `"Son uydu çekimi: 30 Ekim 2026"` hem de `"Güncellik sınırı: 21 gün"` ifadelerinin yan yana açıklaması olmadan verilmesi çelişkili algılanıyordu.
- **Yapılan İyileştirme:**
  - Düzenli tarama dışındaki olaylarda izleme bilgisi sayfa başlığının altına alınarak sade ve tek bakışta anlaşılır bir kapsam notuna dönüştürüldü.
  - İzleme verisi yetersiz veya eski olduğunda katalogdaki son geçiş tarihi (`latestSceneAt`) ile önceki geçerli çekim çiftinin tarihi ayrıştırılarak neden güncel katmana alınmadığı açık biçimde gösterildi.

---

## 4. Özet İzlenebilirlik Tablosu

| Kod | Tür | Öncelik | İlgili Dosyalar | Durum |
| --- | --- | --- | --- | --- |
| QA-01 | Arama & Türkçe dil desteği | Yüksek | `web/lib/events.ts`, `web/tests/events.test.mjs` | Uygulandı |
| QA-02 | Semantik `h1` & sayfa akışı | Yüksek | `web/components/event-detail.tsx`, `pilot-viewer.tsx` | Uygulandı |
| QA-03 | Katman-panel senkronizasyonu | Orta | `web/components/country-map.tsx`, `turkey-explorer.tsx` | Uygulandı |
| QA-04 | Seçili aday görsel vurgusu | Orta | `web/components/country-map.tsx`, `globals.css` | Uygulandı |
| QA-05 | Kümeleme, mobil taşma & ResizeObserver | Yüksek | `web/components/country-map.tsx`, `globals.css` | Uygulandı |
| QA-06 | `br` boşlukları, lejant & Türkçe harita | Orta | `web/components/comparison.tsx`, `pilot-map.tsx`, `globals.css` | Uygulandı |
| QA-07 | Özel 404 & aktif menü durumu | Orta | `web/app/not-found.tsx`, `web/components/site-nav.tsx`, `layout.tsx` | Uygulandı |
| QA-08 | ESM paket uyarısı & test/yol kapsamı | Orta | `web/package.json`, `analysis/pyproject.toml`, `tools/validate_outputs.py` | Uygulandı |
| QA-09 | Dokümantasyon güncelliği | Düşük | `README.md`, `docs/qa-enduser-feedback.md` | Uygulandı |
| UX-01 | NDVI / NBR / ΔNDVI görsel seçicileri | Yüksek | `web/components/comparison.tsx`, `pilot-map.tsx` | Uygulandı |
| UX-02 | Aday kırılımı, alan (`ha`) & derin link | Yüksek | `web/components/recent-observations.tsx`, `turkey-explorer.tsx` | Uygulandı |
| UX-03 | Tarama dışı & eski veri açıklamaları | Orta | `web/components/recent-observations.tsx`, `web/lib/monitoring.ts` | Uygulandı |
