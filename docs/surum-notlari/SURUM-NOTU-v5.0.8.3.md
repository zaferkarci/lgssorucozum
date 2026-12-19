# Sürüm Notu — v5.0.8.3 (20 Aralık 2026)

## 📄 Egzersiz PDF Yükle (`/admin/egzersiz-pdf`; Egzersizler sayfasında "📄 PDF'ten Yükle")

Görselli PDF Yükle'nin egzersiz hâli. Aynı yapay zekâ (Gemini 2.5 Flash, sunucudaki GEMINI_API_KEY) ve aynı kırpma ekranı.

1. Üstte sınıf, ders, **konu** (o sınıfın önceki konuları liste kutusunda + "➕ Yeni konu…"), başlangıç kademesi, durum.
2. PDF seç → **Analiz et**: yapay zekâ her maddenin yönergesini, verilen kısmını ve cevaplarını çıkarır (cevap anahtarı
   varsa oradan, yoksa kendisi çözer); resme/şekle bakılarak çözülen maddeleri "görselli" işaretler.
   PDF ve maddeler hemen veritabanında bekletilir (GridFS `bekleyenPdf`, BekleyenPdf `tur: 'egzersiz'`).
3. Her madde bir kart: Yönerge, Verilen, Cevaplar (düzenlenebilir), canlı önizleme ve kod kontrolü
   (✓ / ⚠ "4. kutu: 11 yerine 17?" / ✖ hata). Görselli maddelerde "⚠ Bu madde görselli görünüyor — kırp" rozeti.
4. **🖼️ Kırp**: PDF'te alanı işaretle → yüksek çözünürlükte Cloudinary'ye yüklenir → link maddeye yazılır.
5. Her kartta **"💾 Bu maddeyi kaydet"** ve **"🚫 Bu maddeyi ekleme"** (↩ Geri al). "Kalanların hepsini kaydet" yalnız
   hatasız, uyarısız ve görseli tamam maddeleri kaydeder; diğerlerini listeler.
6. Değişiklikler ~1 sn sonra otomatik kaydedilir. Sayfa kapanırsa üstte **"⏳ Yarıda kalan egzersiz PDF'leri"**:
   ▶ Devam et (üst bilgiler, maddeler ve PDF geri gelir) / 🗑 Sil.
7. Bütün maddeler kaydedilince ya da çıkarılınca **PDF ve bekleyen kayıt kendiliğinden silinir.**
   Aynı madde için kaydetme isteği iki kez giderse ikinci kez eklenmez.

Görselli PDF Yükle'nin "Yarıda kalan PDF'ler" listesi egzersiz PDF'lerini göstermez (tur süzgeci). Başka değişiklik yok.

## Öğrenci ekranı düzeltmesi
Satır içi maddelerde ("36 ÷ 4 = ☐", "☐ + 5 = 12", "Üçgen sayısı: ☐") kutu aşırı genişleyip alt satıra düşüyordu;
kutu genişliği sabitlendi (sayı 88 px, metin cevap 150 px).

## Kurulum notu
Sunucuda v5.0.8.2'nin views/egzersiz.ejs dosyası eksik kaldığı için öğrenci sayfası "konular is not defined" hatası
veriyordu. **Birleşik paket** (lgssorucozum-v5.0.8.3-birlesik.zip) v5.0.8.1'den bu yana değişen bütün dosyaların son
hâlini içerir (v5.0.8.2 + v5.0.8.3).

## Değişen / yeni dosyalar
- services/egzersizPdfOku.js (yeni)
- views/admin-egzersiz-pdf.ejs (yeni)
- routes/egzersiz.js
- views/admin-egzersiz.ejs ("📄 PDF'ten Yükle" düğmesi)
- models/BekleyenPdf.js (tur alanı)
- routes/gorselliPdfYukle.js (bekleyen listesinde tur süzgeci)
- views/egzersiz.ejs (kutu genişliği; v5.0.8.2 değişiklikleriyle birlikte)
- models/Egzersiz.js (v5.0.8.2: gorsel alanı)
- docs/surum-notlari/SURUM-NOTU-v5.0.8.2.md, SURUM-NOTU-v5.0.8.3.md
