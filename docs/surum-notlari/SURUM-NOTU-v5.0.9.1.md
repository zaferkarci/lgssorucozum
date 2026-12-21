# Sürüm Notu — v5.0.9.1 (22 Aralık 2026)

## Egzersiz süresi: çoktan seçmeli sorulardaki gibi 5 dakika; bırakıp gidene dezavantaj

- Madde kartının sağ üstünde **⏱ dk:sn sayacı** (son 1 dakikada kırmızı). Sınır **5 dakika** (çoktan seçmelideki 300 sn).
- **Başlangıç zamanı sunucuda** (oturumda) tutulur: sayfayı yenilemek, kapatıp açmak süreyi sıfırlamaz; sayaç kaldığı
  yerden devam eder. Kaydedilen süre de sunucudaki başlangıçtan hesaplanır (tarayıcının bildirdiği süreye güvenilmez).
- **5 dakika dolunca:** madde **yanlış sayılır ve günlük haktan düşer** (`EgzersizKaydi.zamanAsimi = true`, süre 300).
  Öğrenci "⏰ Süre doldu" bandını ve doğru cevapları görür; madde sonra tekrar gelir.
- **Bırakıp giden öğrenci:** yarım bıraktığı madde, döndüğünde açılır açılmaz süresi dolmuş olarak yanlış kaydedilir.
  (Günlük hakkı bitmişse kayıt yapılmaz; ertesi gün açınca yine süre dolmuş sayılır.)

## Değişen dosyalar
- routes/egzersiz.js
- views/egzersiz.ejs
- models/EgzersizKaydi.js (zamanAsimi alanı)
- docs/surum-notlari/SURUM-NOTU-v5.0.9.1.md (yeni)
