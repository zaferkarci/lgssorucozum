# Sürüm Notu — v5.0.0.0 (18 Kasım 2026)

## Yeni soru tipleri: Boşluk Doldurma ve Eşleştirme

Çoktan seçmeliye ek iki soru tipi geldi (tek kaynak: `services/soruTipi.js`). Eski sorular değişmedi
(`tip` alanı olmayan her soru çoktan seçmeli sayılır).

**Puanlama değişmedi.** Tüm boşluklar / tüm eşleşmeler doğruysa soru **doğru**, değilse **yanlış** sayılır; kısmi puan yok.
Puan formülü, gece hesabı ve düello olduğu gibi çalışır (yalnız `dogruMu` ve süreye bakarlar). Zor sorularda doğru oranı
düşeceği için gece hesabı Z'yi kendiliğinden yükseltir; tam doğru yapan daha çok puan alır.

### Boşluk Doldurma
- Admin soru metninde boşlukların yerine `[[1]]`, `[[2]]` … yazar ("➕ Sıradaki boşluğu metne ekle" düğmesi).
- "Boşluk Cevapları" kutusunda her satır bir boşluk; birden çok doğru yazım `|` ile ayrılır: `klorofil | klorofil pigmenti`.
- Öğrenci cevabı klavyeyle yazar, **en çok 2 kelime** (40 karakter). 3. kelimede uyarı çıkar, gönderilmez.
- Büyük/küçük harf (I/ı/İ/i dahil), baştaki/sondaki ve fazla boşluklar, sondaki noktalama yok sayılır.
- Tek boşluklu soruda yer tutucu yazılmazsa cevap kutusu sorunun altında çıkar.

### Eşleştirme
- Sol sütunun 1. satırı sağ sütunun 1. satırıyla eşleşir, 2. satır 2. satırla… Sağ sütundaki fazla satırlar **çeldiricidir**.
- Sol 2–8 öğe, sağ en çok 10 öğe; sağda aynı öğe iki kez olamaz.
- Öğrenci sağ sütunu **kendine özel karışık** sırada (a, b, c…) görür, her sol öğe için açılır listeden seçer.
  Sayfaya doğru eşleşme yazılmaz; formda yalnız ekrandaki sıra gider, sunucu asıl eşleşmeyi kendisi bulur.

### Öğrenci / öğretmen ekranları
- Sonuç bandında yeni tiplerde "2 / 3 doğru" bilgisi.
- Öğrencinin verdiği cevap kaydedilir (`CevapKaydi.verilenCevap`). "Soruyu Gör" pencerelerinde (öğrenci, öğretmen/veli/kurum,
  admin kullanıcı detayı) her boşluk / eşleşme ✓ / ✗ ve doğrusuyla gösterilir.
- Moderatör, demo ve öğretmen örnek sorusunda cevap anahtarı görünür. Admin soru önizlemesi de yeni tipleri gösterir.
- Tekrar eden soru kontrolü yeni tiplerde boşluk cevaplarını / eşleştirme öğelerini de karşılaştırır.

### Bilinmesi gerekenler
- Görselli PDF Yükle / PDF içe aktarma şimdilik yalnız çoktan seçmeli üretir (sonraki aşama).
- `scripts/cevap-duzelt.js` yalnız çoktan seçmeli sorularda çalışır; yeni tiplerde uyarıp çıkar.
- Sürüm numarası: package.json `5.0.0`; aynı gün sonraki güncellemeler 4. haneyle (5.0.0.1, 5.0.0.2 …).

## Değişen dosyalar
- services/soruTipi.js (yeni)
- views/soru-tip-alan.ejs (yeni)
- public/js/soru-tip-goster.js (yeni)
- models/Soru.js, models/CevapKaydi.js
- routes/panel.js, routes/admin.js, routes/takip.js
- services/duplicateTespit.js
- server.js
- views/panel.ejs, views/admin.ejs, views/takip-ogrenci-detay.ejs, views/admin-kullanici-detay.ejs
- public/js/admin-soru-onizle.js
- scripts/cevap-duzelt.js
- package.json
- docs/surum-notlari/SURUM-NOTU-v5.0.0.0.md (yeni)
