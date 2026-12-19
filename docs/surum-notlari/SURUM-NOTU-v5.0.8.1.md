# Sürüm Notu — v5.0.8.1 (19 Aralık 2026)

## Egzersiz: şimdilik yalnız demo hesaplar; öğrencilere tek düğmeyle açılır

- Admin › İçerik › 🏋️ Egzersizler sayfasının üstünde **"Öğrencilere açık"** anahtarı (onay sorar).
  Ayar: `egzersiz_ogrencilere_acik` (Ayar koleksiyonu). **Varsayılan: kapalı.** Kod değişikliği gerekmez.
- **Kapalıyken:** panel menüsünde 🏋️ Egzersiz yalnız **demo** hesaplarda görünür. Öğrenci adresi elle yazsa
  panele yönlendirilir; cevap/sıradaki madde istekleri 403 döner.
- **Açıkken:** öğrenciler de görür (değişiklik en geç 30 sn içinde her yere yansır).
- Öğretmen/veli/kurumsal hesaplar her iki durumda da görmez. Admin önizlemesi her zaman çalışır.

## Değişen dosyalar
- services/egzersizAyar.js (yeni)
- routes/egzersiz.js
- views/admin-egzersiz.ejs
- views/panel.ejs
- server.js
- docs/surum-notlari/SURUM-NOTU-v5.0.8.1.md (yeni)
