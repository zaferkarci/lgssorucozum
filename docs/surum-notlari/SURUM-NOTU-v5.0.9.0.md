# Sürüm Notu — v5.0.9.0 (22 Aralık 2026)

## Egzersiz: öğrenci görünümü önizlemesi

Soru listesindeki ÖNİZLE gibi: madde, öğrencinin göreceği ekranın aynısıyla telefon boyutunda bir pencerede açılır
(`public/js/egzersiz-onizle.js`). Taslak ya da yayında fark etmez. Kutulara yazıp "Kontrol et" ile sonucu da görürsün
(yeşil/kırmızı kutu, doğru cevap, bant); "↺ Tekrar dene" ile sıfırlanır. Hiçbir şey kaydedilmez, hak düşmez. Esc/✕ kapatır.

- Admin › Egzersizler › Liste: her satırda **ÖNİZLE**.
- Tek tek ekle: **👁 Önizle** (kaydetmeden önce; yönerge ve görsel dahil).
- Egzersiz PDF Yükle: her kartta **👁 Önizle** (kaydetmeden önce).

## Süre kaydı (bilgi)
Her egzersiz cevabında `EgzersizKaydi` şunları tutar: süre (`sure`, saniye; madde ekrana gelince başlar, "Kontrol et"
ile biter, en çok 3600), tarih, her kutuya yazılan (`verilen`), kutu kutu doğru/yanlış (`kutuDogru`), tam doğru (`tamDogru`).
Zorluk hesabı (2. paket) bunları kullanacak.

## Değişen / yeni dosyalar
- public/js/egzersiz-onizle.js (yeni)
- views/admin-egzersiz.ejs
- views/admin-egzersiz-pdf.ejs
- package.json (5.0.9)
- docs/surum-notlari/SURUM-NOTU-v5.0.9.0.md (yeni)
