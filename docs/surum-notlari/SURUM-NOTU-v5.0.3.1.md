# Sürüm Notu — v5.0.3.1 (30 Kasım 2026)

## Tekrar Eden Soru Telafisi: kimler, ne zaman çözdü; yayın durumu

Her sorunun kutusuna eklendi:
- **Yayın durumu** rozeti (🟢 Yayında / 🟡 Taslak / ⏸️ Duraklatıldı / 🗄️ Arşivde). Tarama yalnız yayındaki
  soruları kapsadığı için listede normalde hep "Yayında" görünür.
- **👥 Kimler çözdü (n) · ilk – son tarih**: tıklayınca açılan liste; kullanıcı adı, ✅ Doğru / ❌ Yanlış ve
  çözüm tarihi-saati (Türkiye saati), eskiden yeniye. En çok 300 kayıt gösterilir.
- **İki soruyu da çözen öğrenciler** listede turuncu işaretlenir ve çiftin altında uyarı çıkar:
  "Aynı soru — telafi uygula" bu öğrencilerin **sonraki** çözümünü siler ve puanını geri alır.

Yalnız okuma; hiçbir kayıt değişmez. Telafi / farklı işlemleri aynı.

## Değişen dosyalar
- routes/admin.js (/admin/duplicate-telafi)
- docs/surum-notlari/SURUM-NOTU-v5.0.3.1.md (yeni)
