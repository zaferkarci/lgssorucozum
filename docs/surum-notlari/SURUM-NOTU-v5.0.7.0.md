# Sürüm Notu — v5.0.7.0 (18 Aralık 2026)

## Görselli PDF Yükle: yarıda kalan PDF'ler veritabanında bekler, sorular tek tek kaydedilir

**Sorun:** Bir PDF'ten 8 soruya kadar çıkabiliyor. Hepsi tek seferde kaydedilmezse ya da internet kesilirse PDF baştan
yüklenip yeniden analiz ediliyordu.

**Yeni akış:**
1. Yapay zeka analizi bitince PDF ve çıkan sorular **veritabanında saklanır** (PDF GridFS'te, `bekleyenPdf` kovası;
   sorular `bekleyenpdfs` koleksiyonu). Durum satırı: "☁ Bu PDF sunucuda bekliyor: 1/3 soru kaydedildi, 2 kaldı".
2. Soru kartında yapılan her değişiklik (metin, şık, doğru cevap, ünite/konu, kırpılan görsel) ~1 sn sonra
   **otomatik kaydedilir**; sayfa kapanırken bekleyen değişiklik de gönderilir.
3. Her kartta **"💾 Bu soruyu kaydet"** ve **"🚫 Bu soruyu ekleme"** düğmeleri. Kaydedilen soru yeşil, kısa satıra
   döner (Soru No ile); çıkarılan soru gri satır olur ("↩ Geri al" ile geri alınır). "Seçilenleri Kaydet" de artık
   soruları tek tek kaydeder; biri başarısız olursa diğerleri etkilenmez, o soru beklemede kalır.
4. Sayfa yeniden açılınca üstte **"⏳ Yarıda kalan PDF'ler"** listesi: dosya adı, tarih, kaç soru kaydedildi/kaldı,
   "▶ Devam et" (sorular ve PDF sunucudan gelir, kırpma çalışır) ve "🗑 Sil".
5. Bütün sorular kaydedilince ya da çıkarılınca **PDF ve bekleyen kayıt kendiliğinden silinir**.
   "🗑 Sil" ile elle de silinebilir; daha önce kaydedilmiş sorular yerinde kalır.

**Güvenlik:** Aynı soru için kayıt isteği iki kez giderse (bağlantı koparken tekrar basılması gibi) ikinci kez
eklenmez; ilk kaydın Soru No'su döner. PDF sunucuda saklanamazsa uyarı çıkar, eski davranışla (bu oturumda) devam edilir.

Kaydetme alan eşlemesi `/pdf-sorulari-kaydet` ile aynıdır (görsel olmayan görsel alanları boş kaydedilir).
Normal "PDF Yükle" sayfası ve `/pdf-analiz` değişmedi.

## Değişen dosyalar
- models/BekleyenPdf.js (yeni)
- routes/gorselliPdfYukle.js
- views/gorselli-pdf-yukle.ejs
- package.json (5.0.7)
- docs/surum-notlari/SURUM-NOTU-v5.0.7.0.md (yeni)
