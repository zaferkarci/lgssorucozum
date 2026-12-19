# Sürüm Notu — v5.0.8.0 (19 Aralık 2026)

## Egzersiz — 1. paket: kayıtlar, admin ekleme, öğrenci çözme ekranı

Puansız, kısa cevaplı maddeler (ör. "71 72 73 → ☐ ☐ ☐ …", "36 ÷ 4 = ☐"). Öğrenci cevapları ayrı bir kayıtta
(`EgzersizKaydi`) tutulur; **puan, sıralama, düello, günlük hedef ve doğru oranı hesaplarına girmez.**

### Admin › İçerik › 🏋️ Egzersizler (`/admin/egzersiz`)
- **Liste:** sınıf/konu süzgeci, görünüm, başlangıç kademesi, durum, çözülme (kaç kez, % tam doğru); seçilenleri
  yayına al / taslağa al / sil; "Düzenle".
- **Tek tek ekle:** "Verilen" ve "Cevaplar" alanları, canlı önizleme.
- **Toplu ekle:** her satır bir madde — `verilen → cevaplar`. Cevaplar boşlukla; birden çok doğru cevap `|` ile
  (`sekiz|8`); boşluklu cevaplar `;` ile; kutunun yeri `☐` ya da `[]` ile (`☐ + 5 = 12 → 7`). "Önizle" tablosu:
  ✓ / ⚠ uyarı / ✖ hata. Hatalı satır varken kaydedilmez.
- **Otomatik üret:** sayı dizisi (başlangıç aralığı, adım, verilen sayısı, kutu sayısı, madde sayısı, rastgele/sıralı)
  → satırlar Toplu ekle'ye yazılır.
- **Otomatik kontrol** (`services/egzersizAyristir.js`): sayı dizilerinde adım kuralına uymayan cevap ("70 yerine 80?"),
  işlemlerde (+ − × ÷, parantez) sonucu tutmayan cevap ("sonuç 162 çıkıyor, cevap 152") sarı uyarı verir.
- Cevap karşılaştırma: büyük/küçük harf ve boşluk fark etmez; sayılarda 0,5 = 0.5 = 1/2, 1.250 = 1250.

### Öğrenci › 🏋️ Egzersiz (`/egzersiz/<kullanıcı>`; panel üst menüsünde, öğrenci/demo)
- Konu kartları (kaç madde tam doğru, ilerleme çubuğu) → çözme ekranı.
- Dizi maddeleri hücre hücre (telefonda satır başına ~5 hücre), işlemler satır içinde. Sayı kutularında sayı klavyesi;
  Enter sonraki kutuya geçer.
- "Kontrol et" → doğru kutu yeşil, yanlış kutu kırmızı ve altında doğru cevap. Cevaplar sunucuda değerlendirilir;
  doğru cevaplar cevaplamadan önce tarayıcıya gönderilmez.
- Sıra (bu pakette): hiç denenmemiş maddeler kolaydan zora (başlangıç kademesi, eklenme sırası); hepsi denenince tam doğru
  yapılamayanlar tekrar gelir.
- **Günlük hak** (`services/egzersizHak.js`, tüm kullanıcılar premium formülüyle): `max(2, floor(ortalama) + 1)`;
  ortalama = ilk egzersiz gününden DÜNE kadar çözülen madde / gün (tüm zamanlar). Bugünkü cevaplar ortalamaya girmez
  (gün içinde hak kendiliğinden büyümesin). Hak dolunca "Bugünlük egzersiz hakkın bitti"; sunucu da fazla cevabı reddeder.
- Yönetici önizlemesi: admin öğrencinin sayfasını açabilir; cevaplar kaydedilmez.

### Sonraki paket (v5.0.8.x / sonraki gün)
Kademe ilerlemesi (%85), ilk tam doğruda 1 altın, her 10 maddede 1 çoktan seçmeli soru, istatistikten zorluk hesabı.
Ardından PDF'ten okuma.

## Değişen / yeni dosyalar
- models/Egzersiz.js (yeni), models/EgzersizKaydi.js (yeni)
- services/egzersizAyristir.js (yeni), services/egzersizHak.js (yeni)
- routes/egzersiz.js (yeni)
- views/admin-egzersiz.ejs (yeni), views/egzersiz.ejs (yeni)
- server.js (rota), views/panel.ejs (menü linki), views/admin.ejs (menü linki)
- package.json (5.0.8)
