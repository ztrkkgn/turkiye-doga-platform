# QA, Son Kullanıcı, Uydu Görüntüsü ve Global Örnekler İnceleme Raporu

İnceleme tarihi: **9 Aralık 2026**  
Önceki inceleme: [28 Kasım 2026 QA & End-User Raporu](qa-enduser-feedback.md)  
İncelenen kapsam: Python uydu işleme boru hattı (`analysis/src/doga/`), üretilmiş gerçek Sentinel-2 PNG/JSON çıktıları (`web/public/data/`), STAC katalog seçimi (`earth-search.aws.element84.com`), Next.js arayüzü (`web/`) ve yerel üretim derlemesi üzerinde masaüstü (`1440×900`) ile mobil (`390×844`) canlı tarayıcı denetimleri.

---

## 1. Uydu Görüntüleri Neden "Bozuk" veya "Güncel Değil" Algılanıyor? (Kök Neden Analizi)

Hem üretilmiş PNG varlıklarının doğrudan piksel denetimi hem de tarayıcı üzerinde karşılaştırma kaydırıcılarının incelenmesi, kullanıcının *"uydu görüntüleri bozuk ya da güncel değil gibi geldi"* gözleminin **6 somut teknik kök nedeni** olduğunu ortaya koydu:

### SAT-01 · Karşılaştırma kaydırıcısında şeffaf deliklerden diğer tarihin sızması (Kritik görsel hata)
- **Konum:** `web/app/globals.css` (`.comparison-base`, `.comparison-before`) ve `analysis/src/doga/raster.py` (`read_scene`)
- **Sorun:** `before` görüntüsü `after` görüntüsünün tam üstünde konumlanıyor ve `after` görüntüsü (`comparison-base`) ayırıcı çizginin sol tarafında kırpılmıyor (`clip-path` yok). `read_scene` bulut/gölge/tekne/kumsal piksellerini `alpha = 0` (tam şeffaf) yaptığı için, **ÖNCE/REFERANS tarafındaki her şeffaf delikten SONRA/GÜNCEL görüntüsü sızıyor**.
- **Canlı etki:**
  - **Manavgat 2021:** Yangın öncesi (`25 Temmuz 2021`) sağlıklı yeşil ormanın içindeki bulut deliklerinden yangın sonrası (`14 Ağustos 2021`) yanmış kahverengi orman sızıyor; yangın öncesi görüntü parçalanmış/bozuk görünüyor.
  - **Yamanlar 2026:** `24 Kasım` referans görüntüsündeki %34'lük bulut deliklerinden `4 Aralık` görüntüsü yamalı şekilde görünüyor.
  - **Bördübet 2026:** `24 Kasım` görüntüsündeki 40+ bulut deliğinden `7 Aralık` görüntüsü sızıyor.

### SAT-02 · Bördübet’te uydu yörünge kenarı (swath cut) nedeniyle sağ tarafın %30 kesik çıkması
- **Konum:** `analysis/src/doga/monitor.py` (`choose_usable`), `analysis/src/doga/catalog.py`
- **Sorun:** Bördübet (`35SNA`) hem kısmi örtüşmeli **R007** yörüngesi (pencerenin doğu %30’u uydu şeridi dışında `NoData`) hem de tam kapsayan **R107** yörüngesi tarafından görülüyor. `choose_usable()` yalnızca `validFraction >= 0.50` koşulunu geçen **ilk** kaydı aldığı için, R007 yörüngesindeki `%60` geçerli ancak **sağ tarafı çapraz boşluklu** `7 Aralık` çekimini, 3 gün önceki **%100 tam çerçeve, %0,9 bulutlu R107** (`4 Aralık`) çekimine tercih ediyor.

### SAT-03 · Gerçek renk (RGB) görüntülerde bulut/gölge tamponuyla yapay delikler açılması ve kenar tırtıkları
- **Konum:** `analysis/src/doga/raster.py` (`read_scene`, `display_array`, `write_rgb`)
- **Sorun:**
  1. Bilimsel analiz (NDVI/NBR/dNBR/ΔNDVI) için gereken `60 m` bulut/gölge disk tamponu (`buffered_cloud_mask`), görsel bağlam olan **RGB PNG** çıktısına da uygulanıyor. Sen2Cor'un parlak tekneleri, kumsalları, taş ocaklarını veya çatıları yanlışlıkla bulut/kar (SCL 8/9/11) etiketlediği her yerde Marmaris koyu ve kıyılarında beyaz/şeffaf yuvarlak "delikler" (polka-dot) oluşuyor.
  2. `grid.mask` (UTM dikdörtgeni) `EPSG:3857` Web Mercator'a `Resampling.nearest` ile aktarılırken tüm görüntü kenarlarında 1–2 piksellik beyaz tırtıklar/çentikler oluşuyor ve RGB görüntüsü gereksiz yere pikselleşiyor.

### SAT-04 · Sahne seçiminde yalnızca tarih yakınlığına bakılması (bulutlu çekimin temiz çekime tercih edilmesi)
- **Konum:** `analysis/src/doga/catalog.py` (`candidates`), `analysis/src/doga/monitor.py` (`choose_usable`)
- **Sorun:** `candidates()` yalnız `abs(date - target)` değerine göre sıralıyor, `choose_usable()` ise `%50` barajını geçen ilk sahnede duruyor.
- **Canlı etki:**
  - **Yamanlar 2026 referansı:** %16 bulutlu (`validFraction: %66`) `24 Kasım` çekimi, aynı penceredeki çok daha temiz çekimler incelenmeden seçiliyor.
  - **Manavgat 2021 öncesi:** `20 Temmuz 2021` çekimi **%0,03 bulutlu** ve aynı yapılandırma penceresinin (`20–27 Temmuz`) içinde olmasına rağmen, `25 Temmuz 2021` (%14,25 bulutlu, %73,6 ortak geçerli alan) seçili kalmış.

### SAT-05 · İzleme `ΔNDVI` görsellerinin `[-1, +1]` ölçeğinde soluk/boş görünmesi
- **Konum:** `analysis/src/doga/raster.py` (`write_index`)
- **Sorun:** Kısa dönem bölgesel izlemede gerçek ΔNDVI değişimleri genelde `±0,08` ile `±0,30` aralığındadır. `[-1, 0, +1]` renk ölçeği bu değişimleri soluk bej tonlarına sıkıştırdığı için `ndvi_delta.png` katmanı neredeyse tek renk boş bir kare gibi görünmektedir.

### SAT-06 · "Güncel değil" algısı: Haritada uydu altlığı yok, güncel görüntüler haritada görünmüyor, 2024 Yamanlar analizi eksik
- **Sorun:**
  1. Ana harita ve pilot harita yalnızca solgunlaştırılmış **OpenStreetMap yol altlığı** sunuyor; uydu altlığı veya topoğrafik altlık seçeneği yok.
  2. Ana haritadaki katman aç/kapa kutusu yalnız **2021 tarihsel dNBR** katmanlarını gösteriyor; Aralık 2026 güncel uydu görüntüleri ve ΔNDVI katmanları haritada yok.
  3. Bölge sayfalarının `#guncel-gozlemler` bölümünde 17–50 arası değişim adayı listeleniyor ancak bu adayların konumunu güncel uydu görüntüsü üzerinde gösteren etkileşimli bir bölge haritası bulunmuyor.
  4. Ana sayfada her bir izlenen bölgenin son uydu çekim tazeliği (`1 gün önce`, `5 gün önce`) hızlıca görünmüyor; `README.md` de 28 Kasım tablosunda kalmış.
  5. İzmir Yamanlar (Ağustos 2024) yangını için Earth Search Sentinel-2 C1 L2A arşivinde **%0,00 bulutlu** önce (`14 Ağustos 2024`) ve sonra (`24 Ağustos 2024`) görüntüleri mevcut olduğu hâlde tarihsel analiz hâlâ "bekleniyor" durumunda.

---

## 2. QA Bulguları (Fonksiyonel, Görsel, Erişilebilirlik, Mobil ve Geliştirici Deneyimi)

| Kod | Öncelik | Bulgu | Etki / Çözüm |
| --- | --- | --- | --- |
| **QA-10** | Kritik | Karşılaştırma kaydırıcısında `before` şeffaf alanlarından `after` görüntüsü sızıyor; kaydırıcıyı sürüklerken sayfa metinleri seçiliyor ve tarayıcıda `IndexSizeError` oluşuyor. | `comparison-base` ve `comparison-before` ayrı `clip-path` ile izole edilmeli; maskeli alanlar nötr tarama/zemin göstermeli; sürüklemede `user-select: none` ve güvenli pointer/range yönetimi uygulanmalı. |
| **QA-11** | Yüksek | Ana haritada yakınlaştırınca değişim küme etiketleri (`3 değişim adayı` vb.) üst üste binip `Yamanlar` olay işaretini kapatıyor; mobilde (`390×844`) `111 aday` etiketi `4 olay` kümesinin üst kenarıyla çakışıyor. | Ekran-uzayı çakışma önleme, `event-marker` önceliği ve küme konum dengelemesi uygulanmalı. |
| **QA-12** | Yüksek | `"Türkiye’yi göster ↗"` düğmesi ilk açılıştan daha geniş bir alana (Kırım/Suriye) uzaklaşıyor ve Türkiye’yi `"3 olay"` + `"111 aday"` olarak daraltıyor. | Çift `fitBounds` tetiklenmesi giderilmeli; başlangıç ve sıfırlama sınırları (`TURKEY_BOUNDS` + padding) birebir eşitlenmeli. |
| **QA-13** | Yüksek | Ana harita üzerinde fare tekerleğiyle aşağı kaydırırken sayfa kaydırması yerine harita uzaklaşıyor (scroll-hijack). | MapLibre `cooperativeGestures: true` + Türkçe ipucu metinleri (`Ctrl/⌘ + kaydırma` / iki parmak) etkinleştirilmeli. |
| **QA-14** | Orta | Haritadaki tekil değişim adayı düğmeleri (`↓` / `↑`) ekran okuyucularda bölge, ΔNDVI ve alan bağlamı taşımıyor; mobilde üst menü ve sekme düğmeleri 44px dokunma hedefinin altında (`16–32px`). | Zengin `aria-label` (bölge + yön + ΔNDVI + hektar) ve mobil dokunma hedefleri (`min-height: 40–44px`) eklenmeli. |
| **QA-15** | Orta | `npm run dev` (Next.js 16 Turbopack) yerel ortamda PostCSS worker hatasıyla HTTP 500 verebiliyor (`npm run build -- --webpack` sorunsuz). | `web/package.json` içinde `dev` komutuna `--webpack` eklenerek yerel geliştirme tutarlı hâle getirilmeli. |

---

## 3. Global Örneklerden Uyarlanacak Fikirler (Ücretsiz, Açık Veri ve Anahtarsız)

Global doğa izleme ve uydu gözlem platformlarının en etkili kullanıcı deneyimi pratikleri, bu projenin **sıfır API anahtarı / sıfır ücret / tam bilimsel şeffaflık** ilkelerine birebir uyarlanarak uygulanacak:

| Kod | İlham Kaynağı | Global Pratik | Türkiye Doğa İzleme Uyarlaması |
| --- | --- | --- | --- |
| **GLOBAL-01** | **Global Forest Watch / MapBiomas / Copernicus Browser** | Çoklu harita altlığı (Sokak + Uydu + Topoğrafya) | Tüm haritalarda (`CountryMap`, `PilotMap`, güncel bölge haritası) tek tıkla anlık **Harita (OSM) / Uydu Altlığı (Esri) / Arazi (OpenTopoMap)** geçişi — haritayı yeniden yüklemeden, katmanları kaybetmeden. |
| **GLOBAL-02** | **Copernicus Browser (EO Browser)** | Hazır spektral görselleştirme profilleri | Mevcut bantlardan ekstra indirme yapmadan **False Color SWIR (`B12-B8A-B04`)** yanık/nem bileşimi üretimi! Karşılaştırma bileşeninde 4 katman: **RGB · SWIR (Yangın/Nem) · NDVI · NBR**. |
| **GLOBAL-03** | **Copernicus Browser / NASA Worldview** | Çok modlu görüntü karşılaştırma & opaklık | Karşılaştırma bileşeninde **Sürgülü (Split) / Yan yana (Side-by-Side) / Hızlı geçiş (Blink)** modları; harita üzerinde katman **opaklık kaydırıcısı (`%0–100`)**. |
| **GLOBAL-04** | **Global Forest Watch / Copernicus Browser** | Bölgesel izleme haritası & aday-harita senkronizasyonu | `#guncel-gozlemler` içine etkileşimli **Güncel Uydu & Aday Haritası**: son RGB, SWIR, ΔNDVI ve dNBR katmanları + tüm `↓`/`↑` adayları harita üzerinde; listeden adaya tıklayınca harita doğrudan o noktaya uçar. Ana haritada da güncel RGB/ΔNDVI katmanlarını açma seçeneği. |
| **GLOBAL-05** | **MapBiomas / Restor / Copernicus CDSE** | Açık veri dışa aktarımı & bağımsız doğrulama bağlantıları | Her gözlem ve aday için tek tıkla **Copernicus Browser’da aç ↗** (tarih ve koordinat ön-doldurulmuş), **Koordinatı kopyala**, **Adayları GeoJSON / CSV indir ↓** araçları. |
| **GLOBAL-06** | **Global Forest Watch / Restor** | Bölgesel tazelik ve sağlık şeridi | Ana sayfada 4 aktif izleme bölgesinin gerçek çekim tazeliğini (`1 gün önce`, `5 gün önce`), aday sayısını ve doğrudan karşılaştırma bağlantısını gösteren canlı **Tazelik Kartları**. |

---

## 4. Uygulanan Değişiklikler ve Doğrulanmış Sonuçlar

Tüm uydu boru hattı iyileştirmeleri, QA düzeltmeleri ve global özellik önerileri depoya uygulanmış ve gerçek Sentinel-2 Collection 1 L2A verileriyle uçtan uca doğrulanmıştır:

| Bölge / Kapsam | Önceki Durum | Yeni Doğrulanmış Durum |
| --- | --- | --- |
| **Bördübet (Güncel)** | R007 kısmi yörünge (sağ %30 çapraz kesik), %51,6 ortak alan (153.112 piksel), bulut delikli RGB | **R107 tam yörünge** (`30 Eki → 4 Ara 2026`), **%79,2** ortak geçerli alan (**234.971 piksel**, +81.859 piksel), sıfır çapraz kesik, temiz RGB + SWIR |
| **Yamanlar (Güncel)** | %16 bulutlu `24 Kas` referansı, %64,4 ortak alan (186.764 piksel), 50 gürültülü aday | Temiz `22 Kas → 4 Ara 2026` çifti, **%86,2** ortak geçerli alan (**249.864 piksel**, +63.100 piksel), **18** temiz aday |
| **Manavgat (2021 Tarihsel)** | %14,25 bulutlu `25 Tem 2021` öncesi, %73,6 ortak alan (327.249 piksel) | **%0,03 bulutlu `20 Tem → 14 Ağu 2021`**, **%85,7** ortak geçerli alan (**381.022 piksel**, +53.773 piksel), sıfır bulut deliği + SWIR |
| **Yamanlar (2024 Tarihsel)** | Analiz bekleniyor (`pending`) | **Yeni gerçek Sentinel-2 C1 analizi** (`14 Ağu → 24 Ağu 2024`, %0,00 bulut, **%96,4** ortak geçerli alan, **279.604 piksel**) |
| **Marmaris (2021 & Güncel)** | Kıyıda/denizde SCL tekne/bulut delikleri ve kenar tırtıkları | Tam çerçeve, kesintisiz bilinear RGB + SWIR, sıfır kenar tırtığı; analitik destek (`292.072` piksel) birebir korundu |
| **Arayüz & Global Özellikler** | Yalnız OSM altlığı, kaydırıcıda diğer tarih sızması, izleme haritası yok | **Harita/Uydu/Arazi** altlıkları, **SWIR** spektral görünüm, **Sürgülü/Yan yana/Geçiş** modları, sıfır sızma, bölgesel izleme haritası + opaklık, **GeoJSON/CSV** dışa aktarma, **Copernicus Browser** doğrulama bağlantıları, tazelik kartları, `cooperativeGestures` ve çakışmasız kümeleme |
