# Sürüm Notu — v5.0.0.3 (25 Kasım 2026)

## Yeni soru tipi: Doğru / Yanlış

Boşluk doldurma ve eşleştirmenin yanına üçüncü yeni tip geldi (tek kaynak: `services/soruTipi.js`, tip adı `dogruyanlis`).

- **Admin:** Soru Tipi → "Doğru / Yanlış". "Doğru / Yanlış İfadeleri" kutusunda her satır bir ifade;
  doğru ifade `D:`, yanlış ifade `Y:` ile başlar (`D)`, `D -`, `D.` de olur). En çok 10 ifade.
  D/Y ile başlamayan satır "2. satır D: ya da Y: ile başlamalı" uyarısıyla reddedilir. Yönerge soru metnine yazılır.
- **Öğrenci:** Her ifadenin yanında büyük D / Y düğmeleri (seçilen D yeşil, Y kırmızı). Tüm ifadeler işaretlenmeden
  gönderilemez. Doğru cevaplar sayfaya yazılmaz.
- **Soruyu Gör** (öğrenci, öğretmen/veli/kurum, admin kullanıcı detayı): her ifade ✓ / ✗, verilen cevap ve doğrusu;
  "3 / 4 ifade doğru" özeti. Uzun ifadelerde cevap alt satıra geçer.
- **Moderatör / öğretmen örneği / admin önizlemesi:** cevap anahtarı.
- Tekrar eden soru kontrolü ifadeleri ve D/Y cevaplarını da karşılaştırır.

**Puanlama:** Diğer yeni tiplerle aynı: tüm ifadeler doğruysa soru doğru, değilse yanlış (karar bekliyor:
kısmi puan / puansız çalışma bölümü). Kayıtta öğrencinin cevabı `verilenCevap` = ["D","Y",…].

## Değişen dosyalar
- services/soruTipi.js
- models/Soru.js (dogruYanlis alanı), models/CevapKaydi.js (yalnız açıklama)
- routes/admin.js, routes/panel.js, routes/takip.js (soru sorgularına dogruYanlis alanı)
- views/soru-tip-alan.ejs, views/admin.ejs, views/panel.ejs, views/takip-ogrenci-detay.ejs, views/admin-kullanici-detay.ejs
- public/js/soru-tip-goster.js
- docs/surum-notlari/SURUM-NOTU-v5.0.0.3.md (yeni)
