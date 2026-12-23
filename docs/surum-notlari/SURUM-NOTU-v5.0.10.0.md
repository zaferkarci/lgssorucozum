# Sürüm Notu — v5.0.10.0 (23 Aralık 2026)

## 1. Görselli PDF Yükle › Yarıda kalan PDF'ler: sınıf, ders, ünite ve konu görünür

Her bekleyen PDF satırında, henüz kaydedilmemiş sorulara göre:
- **Sınıf · ders** (ör. "8. sınıf · Matematik"; PDF'te birden çok varsa hepsi),
- **Ünite › konu** etiketleri ve her birinde kaç soru beklediği (ör. "Çarpanlar ve Katlar › EBOB-EKOK (4)").
  Ünite/konu seçilmemiş sorular "ünite/konu seçilmemiş (3)" diye görünür.
Soruda değer yoksa PDF yüklenirken üstte seçilen sınıf/ders/ünite/konu kullanılır. Kaydedilen ve çıkarılan sorular sayılmaz.

Birden çok bekleyen PDF varsa liste başlığında:
- **Süzgeç:** sınıf, ders.
- **Sıralama:** son işlem (varsayılan), en eski, sınıf (küçükten / büyükten), ünite/konu (A-Z), en çok soru kalan.

## 2. Görsel kırpma ekranı: görünür imleç, hızlı açılış

Görselli PDF Yükle ve Egzersiz PDF Yükle'deki kırpma penceresi:
- **İmleç:** sistemin artı imleci (Windows'ta altındaki renge göre tersine dönüyor; beyaz sayfada beyaz/siyah) yerine
  **kırmızı, beyaz kenarlı artı** — beyaz sayfada da koyu şekil üstünde de görünür.
- **Sayfalar bir kez çizilir:** önceden her "Kırp"ta PDF'in bütün sayfaları baştan çiziliyordu; artık ilk açılışta çizilip
  saklanır, sonraki açılışlar anında gelir (8 sayfada ~270 ms → ~45 ms; gerçek PDF'lerde fark daha büyük).
- **Kaldığın yerden açılır:** pencere, en son dikdörtgen çizdiğin yere kaydırılmış açılır (sorular sırayla gittiği için
  sonraki görsel genelde aynı ya da sonraki sayfadadır).
- **"✕ Kapat" üstte, "✂️ Kes ve Yükle" altta sabit:** sayfalar kayarken hep görünür; kesmek için en alta inmek gerekmez.

## Değişen dosyalar
- routes/gorselliPdfYukle.js (bekleyen listesi özetine sınıf/ders/ünite/konu)
- views/gorselli-pdf-yukle.ejs (liste görünümü, süzgeç, sıralama; kırpma ekranı)
- views/admin-egzersiz-pdf.ejs (kırpma ekranı)
- package.json (5.0.10)
- docs/surum-notlari/SURUM-NOTU-v5.0.10.0.md (yeni)
