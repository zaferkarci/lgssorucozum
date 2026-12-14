# Sürüm Notu — v5.0.4.1 (15 Aralık 2026)

## Matematik sembolleri: kod görünmesi düzeltildi

**Sebep:** MathJax (formülleri sembole çeviren kütüphane) dış CDN'den (jsdelivr) geliyordu. Öğrenci soru ekranında
3 sn içinde gelmezse "yedek çevirici" devreye giriyor, $ işaretlerini silip formülleri kalıcı olarak bozuyordu
(\hat{A} → "{A}", \sqrt[3]{8} → "[3]{8}", \overline{AB} → "{AB}"); MathJax sonradan gelse de düzeltemiyordu.
Admin sayfasında yedek çevirici yok; CDN yavaşken formüller ham kod görünüyor, gelince sembole dönüyordu.
`scripts/sembol-analiz.js` yayındaki 744 sorunun verisinde kod görünmesine yol açan sorun bulmadı (0);
yavaş bağlantıda bozulan komut 48 soruda (125 yer) vardı.

**Düzeltme:**
1. **MathJax kendi sunucumuzdan:** `public/vendor/mathjax/` (MathJax 3.2.2; tex-chtml.js, yazı tipleri, TeX
   eklentileri — 2,1 MB, 61 dosya). `npm install` gerekmez. `/vendor` dosyaları tarayıcıda 30 gün saklanır
   (her öğrenci bir kez indirir, ~1,2 MB). panel.ejs, admin.ejs, takip-ogrenci-detay.ejs, admin-kullanici-detay.ejs
   artık dış CDN'e bağlanmaz.
2. **Yedek çevirici zararsız (panel.ejs):** özgün $...$ metni `span.mj-yedek[data-tex]` içinde saklanır;
   MathJax yüklenince `yedekGeriAl()` geri koyar ve formüller tam doğru çizilir. Yaklaşık gösterim iç içe {} ve
   \sqrt[n], \hat, \overline, \vec, \text, \left/\right, \angle, \triangle, \perp, \in … destekler.
3. `scripts/sembol-analiz.js` yeni yedek çeviriciye göre güncellendi (yavaş bağlantı riski: 0 beklenir).

Deneme (gerçek sayfa koduyla): hızlı yükleme → tam sembol; 4,5 sn gecikme → önce okunur yaklaşık görünüm,
sonra tam sembol; MathJax hiç yüklenemezse → okunur yaklaşık görünüm, bozuk kod yok.

## Değişen dosyalar
- public/vendor/mathjax/ (yeni klasör: tex-chtml.js, output/chtml/fonts/woff-v2/, input/tex/extensions/, LICENSE, README.md)
- server.js (/vendor önbellek ayarı)
- views/panel.ejs, views/admin.ejs, views/takip-ogrenci-detay.ejs, views/admin-kullanici-detay.ejs
- scripts/sembol-analiz.js
- docs/surum-notlari/SURUM-NOTU-v5.0.4.1.md (yeni)
