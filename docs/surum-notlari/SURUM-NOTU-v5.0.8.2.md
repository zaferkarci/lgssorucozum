# Sürüm Notu — v5.0.8.2 (19 Aralık 2026)

## Egzersiz: öğrenci sınıf/konu görmez; tek havuz, en kolaydan; admin'de konu listesi; görsel alanı

### Öğrenci
- **Konu ekranı kaldırıldı.** 🏋️ Egzersiz açılınca doğrudan sıradaki madde gelir. Sınıf, konu ve kademe öğrenciye
  hiç gönderilmez (ekranda da veride de yok).
- **Öğrencinin sınıfına bakılmaz:** bütün sınıfların yayındaki maddeleri tek havuzdur.
- **Sıra:** her zaman en kolaydan zora (kademe). Zorluk aynıysa **alt sınıf önce** (1. sınıf, 2. sınıf, …), sonra eklenme
  sırası. Hepsi denenince tam doğru yapılamayanlar (en uzun süredir denenmeyen önce, eşitse aynı sıra) tekrar gelir.
- Maddede görsel varsa kutuların üstünde gösterilir.

### Admin › Egzersizler
- **Konu alanı liste kutusu oldu:** seçilen sınıfta daha önce kullanılan konular listelenir; "➕ Yeni konu…" seçilince
  yazma kutusu açılır. Yeni kaydedilen konu hemen listeye eklenir. Sınıf değişince liste o sınıfa göre yenilenir.
- **Tek tek ekle'de "Görsel" alanı** (isteğe bağlı, http(s) linki; ör. Cloudinary). Önizlemede ve Liste'de görsel görünür.
  Toplu kaydetme `{ satir, gorsel }` da kabul eder (PDF'ten ekleme sayfası için hazırlık).
- Düzenlemede görsel gönderilmezse mevcut görsel korunur.

## Değişen dosyalar
- models/Egzersiz.js (gorsel alanı)
- routes/egzersiz.js
- views/egzersiz.ejs
- views/admin-egzersiz.ejs
- docs/surum-notlari/SURUM-NOTU-v5.0.8.2.md (yeni)
