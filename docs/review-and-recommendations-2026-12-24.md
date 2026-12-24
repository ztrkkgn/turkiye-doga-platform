# Kapsamlı Depo İncelemesi ve İyileştirme Önerileri Raporu

İnceleme tarihi: **24 Aralık 2026**  
Önceki incelemeler: [28 Kasım 2026 QA & End-User Raporu](qa-enduser-feedback.md) · [9 Aralık 2026 Uydu Görüntüsü & Global Özellikler Raporu](qa-satellite-global-review-2026-12.md)  
İncelenen kapsam: 24 Aralık 2026 itibarıyla `origin/main` dalındaki güncel kod tabanı (`web/`, `analysis/`, `tools/`, `.github/workflows/`), günlük otomatik izleme çıktıları (`web/public/data/`), dokümantasyon (`README.md`, `docs/`) ve canlı masaüstü (`1440×900`) ile mobil (`390×844`) tarayıcı denetimleri.

---

## 1. Mevcut Durum Özeti

9 Aralık 2026 güncellemesiyle (`b3ad77a`) platforma yanlış renk SWIR (`B12-B8A-B04`), çoklu harita altlığı (`Harita / Uydu / Arazi`), Yamanlar 2024 tarihsel analizi, tam yörünge (`full-swath`) sahne seçimi ve Copernicus Browser doğrulama bağlantıları kazandırılmış; ardından günlük GitHub Actions iş akışı (`monitor.yml`) 24 Aralık 2026'ya kadar kesintisiz çalışarak 4 izleme bölgesini güncel tutmuştur (`25` incelenmemiş değişim adayı).

Yeni özelliklerin ve güncel Aralık 2026 uydu verilerinin uçtan uca incelenmesi sonucunda **veri-metin tutarlılığı, harita katman sıralaması, mobil harita ergonomisi, dönemler arası (yangın dönemi ↔ güncel) karşılaştırma, ana sayfa izleme entegrasyonu ve açık bilim/SEO keşfedilebilirliği** başlıklarında **8 somut iyileştirme önerisi** belirlenmiş ve tamamı uygulanmıştır.

---

## 2. Tespitler ve Uygulanan Öneriler

### ÖNERİ-01 (`REC-01`) · Mobil harita kontrol yoğunluğunun giderilmesi, katlanabilir lejant ve `z-index` düzeltmesi
- **Tespit:**
  1. Mobil görünümde (`390×844`) `PilotMap` bileşenine eklenen yeni altlık seçici, 4 katman düğmesi ve opaklık kaydırıcısı sonrasında üst araç çubuğu (`90px`) ile alt lejant kutusu (`244px`) harita yüksekliğinin **%83'ünü** kaplıyor; ortada yalnızca `~60px` açık harita alanı bırakıyordu.
  2. Bölgesel aday haritasında `↓`/`↑` aday işaretleri `z-index` sırası nedeniyle beyaz `.map-legend` kutusunun **üstüne** taşıyor ve lejant yazılarını kapatıyordu.
  3. Masaüstünde (`1440×900`) `PilotMap` üst çubuğu iki satıra kırılıp çalışma alanı sınırının sol üst köşesini örtüyor; opaklık göstergesi başlangıçta `%86` yazarken `step="5"` olan kaydırıcı değeri `85` ile uyumsuz görünüyordu.
- **Uygulanan Çözüm:**
  - `PilotMap` ve `CountryMap` alt katman/lejant panellerine dar ekranlarda varsayılan olarak kapalı açılan **katlanabilir (`Katmanlar & Ölçek ▾` / `Gizle ▴`)** yapı kazandırıldı; mobil haritada görünür alan %75'in üzerine çıkarıldı.
  - Harita araç çubuğu ve lejant panellerine açık `z-index` katmanı tanımlanarak işaretçilerin panel üstüne taşması engellendi; başlangıç opaklığı `%85` olarak hizalandı ve masaüstü üst çubuk kırılması giderildi.

### ÖNERİ-02 (`REC-02`) · Ana haritada katman örtüşmesi (`live-rgb` / `dNBR`) ve bölgesel haritada `0 aday` / yığılma düzeltmesi
- **Tespit:**
  1. Ana haritada (`CountryMap`) varsayılan olarak açık gelen `Güncel Sentinel-2 görüntüleri · RGB` katmanı, uzaktan yüklendikten sonra MapLibre katman yığınında tarihsel `dNBR` katmanının **üstüne** ekleniyor; kullanıcı `Olay arşivi analizleri · dNBR` kutusunu işaretlediğinde güncel RGB görüntüsü alttaki `dNBR` yangın şiddeti katmanını tamamen gizliyordu.
  2. Bördübet gibi güncel dönemde `0` aday bulunan bölgelerde bölgesel `PilotMap` haritasının tam ortasına büyük koyu etiket iğnesi (`Bördübet · güncel bölge izlemesi`) yerleşerek uydu görüntüsünü kapatıyor ve lejantta `0 aday` durumu açıkça yazmıyordu.
  3. Yakın aday noktaları bölgesel haritada düşük yakınlaştırmada üst üste biniyordu.
- **Uygulanan Çözüm:**
  - `CountryMap` içinde tarihsel `analysis-*` (`dNBR`) katmanlarının her zaman `live-rgb-*` katmanlarının üstünde kalması (`moveLayer`) sağlandı; böylece iki katman birlikte açıkken `dNBR` değişimi güncel uydu bağlamı üzerinde net biçimde incelenebiliyor.
  - Bölgesel detay görünümünde (`detail=true`) görüntüyü kapatan merkez etiket iğnesi kaldırıldı, `0 aday` durumunda lejant notu `"Bu dönemde eşiği aşan otomatik değişim adayı bulunmadı (0 aday)"` olarak netleştirildi ve bölgesel haritaya yakınlaştırmaya duyarlı aday kümelemesi eklendi.

### ÖNERİ-03 (`REC-03`) · Yangın döneminden bugüne gözlem köprüsü ("Olay Dönemi ↔ Güncel Gözlem Karşılaştırması")
- **Tespit:**
  - Tarihsel analizi bulunan yangın sayfalarında (`Marmaris 2021`, `Manavgat 2021`, `Yamanlar 2024`) yalnızca `"Zaman serisi hazırlanacak."` yer tutucusu bulunuyor; aynı sayfada hem olay dönemi hem de Aralık 2026 güncel Sentinel-2 verisi yüklü olduğu hâlde kullanıcıya iki dönem arasında hiçbir karşılaştırma köprüsü sunulmuyordu.
  - Özellikle **İzmir / Yamanlar (`izmir-yamanlar-2024`)** sayfasında Ağustos 2024 tarihsel analizi ile Aralık 2026 güncel izlemesi **birebir aynı coğrafi pencereyi (`[27.10, 38.50, 27.22, 38.60]`, `525×557` piksel)** paylaştığı hâlde `2024 Yangın Sonrası ↔ Aralık 2026` doğrudan görsel karşılaştırması yapılamıyordu.
- **Uygulanan Çözüm:**
  - Analizli olay sayfalarına bilimsel sınırları koruyan **`PostFireBridge` ("Olay Döneminden Bugüne Gözlem Köprüsü")** bileşeni eklendi:
    1. **Üç Aşamalı Gözlem Özeti:** `Yangın Öncesi`, `Yangın Sonrası` ve `Son Güncel Gözlem` çekim tarihlerini, mevsim etiketlerini (`Yaz` / `Kış`), geçerli kara oranlarını ve ortalama `NDVI` / `NBR` değerlerini mevsimsel fenoloji uyarısıyla birlikte yan yana gösterir (yapay "iyileşme yüzdesi" üretmez).
    2. **Dönemler Arası Etkileşimli Karşılaştırma:** Tarihsel ve güncel çalışma pencereleri birebir aynı koordinat kutusunu paylaştığında (ör. Yamanlar 2024 ↔ Aralık 2026), kullanıcının **Yangın Sonrası ↔ Son Güncel Gözlem** veya **Yangın Öncesi ↔ Son Güncel Gözlem** çiftini `RGB`, `SWIR`, `NDVI` ve `NBR` katmanlarında sürgülü/yan yana/geçiş modlarıyla doğrudan karşılaştırmasını sağlar; pencere boyutları farklı bölgelerde (Marmaris, Manavgat) geometrik kaymayı önlemek için çerçeve farkını açıkça belirtir.

### ÖNERİ-04 (`REC-04`) · Ana sayfa sol panel izleme entegrasyonu, `#olaylar` sıralama/rozetleri ve `/?olay=<slug>` paylaşılabilir bağlantılar
- **Tespit:**
  1. Ana sayfadaki Tazelik Kartlarından birine (`Bördübet · 0 aday`, `Yamanlar · 8 aday` vb.) tıklandığında sol panel yalnızca tarihsel olayı anlatıyor; güncel çekim tarihini, aday sayısını veya doğrudan `#guncel-gozlemler` bağlantısını göstermiyordu.
  2. `#olaylar` arşiv listesinde sıralama seçeneği, güncel izleme aday rozeti ve ulusal veri indirme kısayolu yoktu.
  3. Seçili bir olayı harita üzerinde doğrudan paylaşacak `/?olay=<slug>` derin bağlantısı bulunmuyordu.
- **Uygulanan Çözüm:**
  - Seçili olay paneline **Güncel Bölgesel İzleme** bilgi kutusu ve `"Güncel gözlemleri aç →"` kısayolu eklendi.
  - `/?olay=<slug>` derin bağlantı desteği ve **"Harita bağlantısını kopyala"** düğmesi eklendi.
  - `#olaylar` bölümüne sıralama seçenekleri (**Önerilen sıra**, **En yeni olay**, **Güncel aday sayısı**, **Analizi hazır olanlar**), her satır için canlı izleme rozeti ve toplu izleme verisi (`status.json` / `changes.geojson`) indirme bağlantıları eklendi.

### ÖNERİ-05 (`REC-05`) · Yüksek bulutluluk / kısmi kapsama uyarısı ve `Comparison` erişilebilirlik/otomatik geçiş iyileştirmeleri
- **Tespit:**
  1. Bördübet `14 Aralık 2026` çekimi gibi karo bulutluluğu yüksek (`%78,1`) veya geçerli kara payı kısmi (`%55,7`) sahnelerde `RGB`/`SWIR` görüntüsündeki bulut örtüsünün analitik hesaplamadan (`NDVI`/`NBR`) dışlandığını vurgulayan belirgin bir uyarı yoktu.
  2. `Comparison` bileşeninde `Yan yana` ve `Geçiş` modlarında görsel yükleme hatası (`imageFailed`) uyarısı gösterilmiyor; `Geçiş` modunda klavye erişimi ve otomatik tarih değiştirme (`▶ Otomatik geçiş`) bulunmuyordu.
- **Uygulanan Çözüm:**
  - Bulutluluk `≥ %35` veya geçerli kara payı `< %65` olduğunda tek tıkla `"Analitik maskeyi (NDVI) göster"` kısayolu sunan açıklayıcı kalite şeridi eklendi.
  - Tüm görünüm modlarına yükleme hatası bildirimi, `Geçiş` moduna klavye desteği ve `prefers-reduced-motion` uyumlu **Otomatik geçiş (`▶ / ⏸`)** özelliği eklendi.

### ÖNERİ-06 (`REC-06`) · Veri-anlatı senkronizasyonu ve regresyon testi (`events-catalog.json`, `metodoloji`, `README`, `docs`)
- **Tespit:**
  - `web/lib/events-catalog.json` içinde Manavgat öyküsü eski **`25 Temmuz`** tarihini anmaya devam ediyor (gerçek veri **`20 Temmuz 2021`**); `web/app/metodoloji/page.tsx`, `README.md` ve `docs/events-sources.md` içinde Yamanlar 2024 tarihsel analizi ve 24 Aralık 2026 izleme durumu eksik/eski görünüyordu.
- **Uygulanan Çözüm:**
  - Tüm katalog, metodoloji ve dokümantasyon dosyaları gerçek veri çıktılarıyla birebir eşitlendi.
  - `web/tests/events.test.mjs` içine olay anlatılarındaki tarih ifadelerinin gerçek `summary.json` gözlem tarihleriyle çelişmemesini denetleyen otomatik regresyon testi eklendi.

### ÖNERİ-07 (`REC-07`) · Bölgesel `candidates.geojson` çevrimdışı bütünlük doğrulaması (`tools/validate_outputs.py`)
- **Tespit:**
  - `tools/validate_outputs.py` yalnızca toplu `monitoring/changes.geojson` dosyasını doğruluyor, `monitor-*/candidates.geojson` dosyalarının `status.json` ve `changes.geojson` ile tutarlılığını kontrol etmiyordu.
- **Uygulanan Çözüm:**
  - `validate_monitoring()` fonksiyonuna bölgesel `candidates.geojson` varlık ve içerik tutarlılığı kontrolü eklendi (bilimsel `analysis/src/doga/*.py` SHA256 zinciri bozulmadan).

### ÖNERİ-08 (`REC-08`) · Açık bilim keşfedilebilirliği, statik `sitemap.xml`, `robots.txt` ve yapılandırılmış veri (`JSON-LD` / `OpenGraph`)
- **Tespit:**
  - Statik dışa aktarımda `sitemap.xml`, `robots.txt`, bölge bazlı `OpenGraph` önizleme görselleri ve bilimsel veri arama motorları (ör. Google Dataset Search) için Schema.org `Dataset` / `WebSite` yapılandırılmış verisi bulunmuyordu.
- **Uygulanan Çözüm:**
  - `web/app/sitemap.ts` ve `web/app/robots.ts` (`force-static`) eklendi; bölge sayfalarına gerçek Sentinel-2 `after-rgb.png` OpenGraph görseli, kanonik URL ve `Dataset` JSON-LD şeması tanımlandı.

---

## 3. Özet Uygulama Tablosu

| Kod | Kategori | Öncelik | İlgili Dosyalar | Durum |
| --- | --- | --- | --- | --- |
| `REC-01` | Mobil harita ergonomisi & katlanabilir lejant | Yüksek | `pilot-map.tsx`, `country-map.tsx`, `globals.css` | Uygulandı |
| `REC-02` | Katman sırası (`dNBR` > `RGB`) & `0 aday` / kümeleme | Yüksek | `country-map.tsx`, `pilot-map.tsx` | Uygulandı |
| `REC-03` | Yangın dönemi ↔ güncel gözlem köprüsü | Yüksek | `post-fire-bridge.tsx`, `event-detail.tsx`, `pilot-viewer.tsx` | Uygulandı |
| `REC-04` | Sol panel izleme kartı, sıralama & `/?olay=` linki | Yüksek | `turkey-explorer.tsx`, `globals.css` | Uygulandı |
| `REC-05` | Bulut/maske şeridi & otomatik `Geçiş` modu | Orta | `comparison.tsx`, `comparison.css` | Uygulandı |
| `REC-06` | Katalog/metodoloji/README veri senkronu + test | Yüksek | `events-catalog.json`, `metodoloji/page.tsx`, `README.md`, `docs/events-sources.md`, `events.test.mjs` | Uygulandı |
| `REC-07` | Bölgesel `candidates.geojson` doğrulaması | Orta | `tools/validate_outputs.py` | Uygulandı |
| `REC-08` | Statik `sitemap.xml`, `robots.txt`, OG & JSON-LD | Orta | `sitemap.ts`, `robots.ts`, `bolge/[slug]/page.tsx`, `layout.tsx` | Uygulandı |
