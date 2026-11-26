# Sürüm Notu — v5.0.1.0 (26 Kasım 2026)

Admin üst menüsüne **🧰 Araçlar** eklendi (Not Defteri + Etiket Yazdır). Her ikisi de yalnız admin girişiyle açılır.
package.json: 5.0.1. Bu tam paket v5.0.0.0–v5.0.0.3'ü de içerir.

## 📒 Not Defteri (`/admin/not-defteri`)
- **Excel'den içe aktar:** her sayfa bir sınıf (Ders Adı / Sınıf / Adı Soyadı başlıkları). Var olan listeyle
  **birleştirir**: okul no (yoksa ad) eşleşen öğrencinin dosyadaki dolu notları yazılır, boş hücre mevcut notu silmez,
  yeni öğrenciler eklenir. Seçmeli derslerde DEK sayısı 2, diğerlerinde 3 başlar.
- **Not girilecek sütun** seçilir. O sütunda notu olmayanlar üstte (hücre kırmızı), notu girilenler altta; iki grup da
  Türk alfabesine göre (boşluk önce: "EGE İYİGÜN" < "EGEBERK"). Not yazıp **Enter**: öğrenci alta geçer, imleç sıradaki
  eksik öğrenciye gider. ↑/↓ ile aynı sütunda gezilir. Her not anında kaydedilir; 0–100 dışı reddedilir.
- **Puanı (e-Okul):** (Proje ort. + DEK ort.) / 2 (proje yoksa yalnız DEK ort.); sonuç sınavlarla toplanıp
  (sınav sayısı + 1)'e bölünür. **Boş sınav ve DEK notu 0 sayılır** (Zafer'in kararı); proje yalnız girildiyse hesaba
  katılır. Tek kaynak `services/notHesap.js` — sayfa aynı dosyayı kullanır, sonuçlar birebir aynıdır.
  Kontrol: 47, 78, DEK 65/70/70 → 64,44 (e-Okul örneğiyle aynı).
- Sınıf ortalaması ve sütun ortalamaları, öğrenci ekle/sil, liste ayarları (sınav 1–2, DEK 1–3, proje 0–2, sınıf/ders adı),
  liste silme, **Excel'e aktar** (tek liste ya da tümü, hesaplanmış puanlarla).
- Not: gönderilen Excel'de proje ve DEK tek ortalamada birleşiyordu (e-Okul'dan farklı) ve 5B sayfasında Puanı
  formülü 2. Sınav'ı almıyordu. Not Defteri e-Okul formülünü kullanır.

## 🏷️ Etiket Yazdır (`/admin/etiket`)
- A4 8'li hazır etiket (2 × 4, 99,1 × 67,7 mm). Kullanılan etiketler işaretlenir, yazdırırken o alanlara hiçbir şey basılmaz.
- Görsel: dosya seç, sürükle-bırak ya da Ctrl+V; Sığdır / Doldur. Görseller sunucuya yüklenmez.
- Yazdırdıktan sonra "kullanıldı işaretle" onayı; durum sunucuda saklanır. Yeni etiket sayfası, hizalama testi,
  ölçü ve yazıcı kaydırma ayarları (mm).

## Yeni / değişen dosyalar
- yeni: models/NotDefteri.js, routes/notDefteri.js, services/notHesap.js, views/admin-not-defteri.ejs
- yeni: models/EtiketSayfasi.js, routes/etiket.js, views/admin-etiket.ejs
- değişen: server.js (iki rota), views/admin.ejs (🧰 Araçlar), package.json (5.0.1)
- docs/surum-notlari/SURUM-NOTU-v5.0.1.0.md (yeni)
