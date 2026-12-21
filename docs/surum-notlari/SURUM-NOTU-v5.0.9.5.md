# Sürüm Notu — v5.0.9.5 (22 Aralık 2026)

## Panelde "Bugünkü egzersiz hedefin" kartı; egzersiz hakkı son 30 gün ortalamasıyla

**Kart** (günlük hedef kartının hemen altında, aynı görünüm): 🏋️ Bugünkü egzersiz hedefin — "Son 30 günlük ortalamana göre",
bugün/hedef sayacı (ör. 0/3), ilerleme çubuğu, "30 günlük ortalaman: 2 egzersiz/gün", "Kalan: 3 egzersiz" ya da
"✓ Bugünkü egzersiz hedefini tamamladın!", "🏋️ Egzersiz yap" düğmesi. Egzersizi görebilenlere çıkar (demo her zaman,
öğrenci "Öğrencilere açık" iken). Veri `/egzersiz/<kullanıcı>/hak` ucundan gelir.

**Hesap, günlük hedef kartıyla aynı mantık** (`services/egzersizHak.js`):
- hedef (= günlük egzersiz hakkı) = max(2, ortalamanın tam kısmı + 1)
- ortalama = **son 30 günde** yapılan egzersiz ÷ gün sayısı (en çok 30). Önceden "tüm zamanlar" idi.
- Gün sayısı, hedef kartındaki "üyelik günü"nün karşılığı olarak egzersize başlanan günden sayılır
  (yeni başlayan haksız düşük ortalama almasın).
- Bugünün egzersizleri ortalamaya girmez (gün içinde hak kendi kendine büyümesin).
Egzersiz sayfasındaki açıklama da "son 30 günlük ortalamana göre artar" oldu.

## Değişen dosyalar
- services/egzersizHak.js
- routes/egzersiz.js (/egzersiz/:kullaniciAdi/hak)
- views/panel.ejs (kart)
- views/egzersiz.ejs (açıklama metni)
- docs/surum-notlari/SURUM-NOTU-v5.0.9.5.md (yeni)
