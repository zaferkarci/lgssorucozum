# v5.0.13.3 — Egzersiz listesi, Sorular sayfasıyla aynı görünüm (1 Ocak 2027)

Egzersizler > Liste sekmesi artık Sorular sayfasının karşılığı. Kartlar ve düğmeler, style.css'teki Sorular kurallarının birebir kopyasıyla çiziliyor.

- **Egzersiz Filtrele:**
  - Sınıf / Ders / Konu seçimleri ve Filtrele düğmesi.
  - Filtre uygulandığında "✕ Filtreyi Temizle" bağlantısı görünür.
  - Sağda "N egzersiz listeleniyor".
  - Seçilenleri yayına al, taslağa al ve sil düğmeleri.
- **"N egzersiz — eklenme sırasına göre tek tek düzenle":** "İlk egzersizi düzenle ▶" düğmesi, filtredeki en küçük numaralı maddeyi açar.
- **Egzersizler listesi:**
  - Sol tarafta önizleme paneli: karta tıklayınca yönerge, görsel, kutular, kabul edilen cevaplar ve istatistik görünür.
  - Sağ tarafta 🟡 Taslak ve 🟢 Yayında grupları.
  - Her kartta: #No, [Sınıf - Ders - Konu] etiketi, Z / Kademe / Çözülme / Tam doğru bilgisi.
  - Kart düğmeleri: ÖNİZLE, DÜZENLE, ▶ Yayınla ya da ✎ Taslak, SİL.
- **Egzersiz Dağılımı:** Sorular'daki "Soru Dağılımı" gibi ayrı bir sekmeye taşındı.

## Değişen dosyalar
- views/admin-egzersiz.ejs
