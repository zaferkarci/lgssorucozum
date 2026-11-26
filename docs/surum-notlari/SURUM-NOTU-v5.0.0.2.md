# Sürüm Notu — v5.0.0.2 (25 Kasım 2026)

## Tablolu şıklarda başlık hizası

**Sorun:** Tablo şıklı sorularda (ör. Rakam | Basamak | Bölük) başlık satırı şıkların dışında sabit 48 px + 90 px'lik
hücrelerle çiziliyordu. Şıklar ise kutu içinde (kenarlık, iç boşluk, harf rozeti) olduğu için sütunlar kayıyordu:
admin önizlemesinde ~16 px, öğrenci ekranında ~55 px.

**Çözüm:** `public/js/tablo-hizala.js` başlığın boşluk hücresini ve sütun genişliklerini ilk şıkkın tablosundaki
gerçek hücre konumlarına göre ayarlar (ölçüm sonrası fark 0 px). Ekran boyutu değişince, görsel yüklenince,
"Soruyu Gör" / önizleme penceresi açılınca kendiliğinden yeniden hizalar. Kayıtlı sorulara dokunulmadı.

Çalıştığı yerler: öğrenci çözüm ekranı, "Soruyu Gör" (öğrenci, öğretmen/veli/kurum, admin kullanıcı detayı),
admin soru önizlemesi.

## Değişen dosyalar
- public/js/tablo-hizala.js (yeni)
- public/js/admin-soru-onizle.js
- views/panel.ejs, views/admin.ejs, views/takip-ogrenci-detay.ejs, views/admin-kullanici-detay.ejs
- docs/surum-notlari/SURUM-NOTU-v5.0.0.2.md (yeni)
