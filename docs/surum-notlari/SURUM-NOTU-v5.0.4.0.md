# Sürüm Notu — v5.0.4.0 (15 Aralık 2026)

## Yeni yönetim komutu: scripts/sembol-analiz.js (yalnız okur)

Soru metinlerindeki matematik kodlarını ($\frac{3}{4}$, $\sqrt{2}$ …) tarar ve öğrencinin "kod" görmesine yol
açabilecek **veri** sorunlarını soru numarasıyla listeler. Veritabanında hiçbir şey değişmez.

Bulduğu sorunlar: LaTeX kodu $...$ dışında · tek sayıda $ · $...$ içinde HTML etiketi · kaçışlanmış HTML (&lt;sup&gt;)
· \( \) / \[ \] ayracı · doldurulmamış kod ($\sqrt{}$) · çift ters bölü · yavaş bağlantıda yedek çeviricinin bozduğu
komutlar (\hat, \sqrt[3], \overline, \left/\right …).

    su - elcezeri -c "cd ~/lgssorucozum && node scripts/sembol-analiz.js --yayinda"
    su - elcezeri -c "cd ~/lgssorucozum && node scripts/sembol-analiz.js --soru=642,723"

## Araştırma bulgusu (henüz düzeltilmedi, karar bekliyor)

Öğrenci soru ekranında (views/panel.ejs) MathJax CDN'den 3 saniye içinde yüklenemezse "yedek çevirici"
(latexToHtml) devreye giriyor. Bu çevirici $ işaretlerini silip formülleri kendi bildiği kadarıyla dönüştürüyor:
\hat{A} → "{A}", \sqrt[3]{8} → "[3]{8}", \overline{AB} → "{AB}". MathJax sonradan yüklense bile $ işaretleri
silindiği için artık formülleri bulamıyor ve bozuk hâl kalıyor. Yavaş mobil bağlantıda öğrencinin kod görmesinin
sebebi bu (yerel denemede 4,5 sn gecikmeyle birebir tekrarlandı).

## Değişen dosyalar
- scripts/sembol-analiz.js (yeni, LF)
- package.json (5.0.4)
- docs/surum-notlari/SURUM-NOTU-v5.0.4.0.md (yeni)
