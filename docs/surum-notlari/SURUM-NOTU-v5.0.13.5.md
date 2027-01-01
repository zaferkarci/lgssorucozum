# v5.0.13.5 — Egzersiz konularını düzenleme ve önceden ekleme (1 Ocak 2027)

v5.0.13.0 ya da sonrası üzerine yüklenir; v5.0.13.1–v5.0.13.4 bu pakette dahildir.

## Yeni: Egzersizler > 📚 Konular sekmesi
- **Yeni konu ekle:** sınıf ve konu adı yazılır. Konu, madde eklerken ve PDF sayfasında konu listesinde görünür.
- **Adını değiştir:** o sınıftaki konunun bütün maddelerinde ad değişir. Bekleyen PDF'lerde seçili eski ad da güncellenir.
- Yeni ad aynı sınıfta zaten varsa onay sorulur; onaylanırsa iki konu birleşir (geri alınamaz).
- **Sil:** yalnız içinde egzersiz olmayan konularda görünür.

## Değişmeyen
- Madde eklerken "➕ Yeni konu…" ile elle konu yazma aynen çalışır.
- Öğrencinin ilerlemesi, cevapları ve altınları ad değişince etkilenmez (hesap madde bazlı).

## Değişen dosyalar (v5.0.13.4'e göre)
- models/EgzersizKonu.js (yeni)
- routes/egzersiz.js
- views/admin-egzersiz.ejs
