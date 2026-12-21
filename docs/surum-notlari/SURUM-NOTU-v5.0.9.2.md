# Sürüm Notu — v5.0.9.2 (22 Aralık 2026)

## Egzersiz zorluğu: yalnız egzersiz maddeleri arasında; ayrı zorluk raporu

Çoktan seçmeli soruların zorluk hesabına (Soru.zorlukKatsayisi) ve zorluk raporuna **dokunulmadı**; egzersiz ayrı hesaplanır
(`services/egzersizZorluk.js`) ve `Egzersiz.zorluk` alanına yazılır.

**Hesap (çoktan seçmeliyle aynı mantık):** Z = D × 0,6 + S × 0,4 (1 kolay – 5 zor)
- **D** — tam doğru oranı kademesi, aynı eşikler (>%80 → 1, ≤%80 → 2, ≤%60 → 3, ≤%40 → 4, ≤%20 → 5).
  Süresi dolan cevap yanlış sayılır.
- **S** — doğru cevap süresi kademesi, iki farkla:
  1. **Kutu başına:** 7 kutulu madde 1 kutuluyla adil karşılaştırılsın diye süre kutu sayısına bölünür.
  2. **Göreli:** eşikler sabit 30/60/90/120 sn değil, bütün egzersiz havuzundaki doğru kutu-başı sürelerin
     %20/%40/%60/%80 dilimleri. Havuzda 20'den az doğru cevap varsa S = 3.
- 5 çözüme ulaşana kadar admin'in verdiği **başlangıç kademesine** doğru çekilir; hiç çözülmemiş madde = başlangıç kademesi.
- **Her gece 05:10** günlük hesaplamanın sonunda (ayrı hata yakalama: başarısız olursa diğer hesapları etkilemez).

**Öğrenci sırası:** hesaplanan zorluk varsa o, yoksa başlangıç kademesi; eşitse alt sınıf önce (değişmedi).

**Admin › Egzersizler › 📊 Zorluk Raporu** (yeni sekme): sınıf/konu süzgeci; sıra (en zordan / en kolaydan / en çok çözülen);
"🔄 Zorlukları şimdi hesapla". Sütunlar: madde (+ÖNİZLE), sınıf/konu (taslak etiketi), başlangıç kademesi, zorluk (D ve S ile),
çözülme, tam doğru %, süre doldu, ortanca doğru süre (kutu başı), en çok yanlış yapılan kutu ve en sık yanlış cevap.
Üstte kullanılan süre eşikleri ve son hesap zamanı yazar.

## Değişen / yeni dosyalar
- services/egzersizZorluk.js (yeni)
- models/Egzersiz.js (zorluk, ist alanları)
- cronJobs.js (gece hesabına egzersiz adımı)
- routes/egzersiz.js (sıra hesaplanan zorluğa göre; rapor ve "şimdi hesapla" uçları)
- views/admin-egzersiz.ejs (Zorluk Raporu sekmesi)
- docs/surum-notlari/SURUM-NOTU-v5.0.9.2.md (yeni)
