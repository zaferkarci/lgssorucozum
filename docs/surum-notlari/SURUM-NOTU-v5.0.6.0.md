# Sürüm Notu — v5.0.6.0 (17 Aralık 2026)

## Soru güncellemede "Farklı sorular" işareti dikkate alınıyor

**Sorun:** 170 ve 794 numaralı sorular Telafi ekranında "Farklı sorular — bir daha gösterme" ile işaretlendiği hâlde
794 kaydedilirken "Bu degisiklik baska bir soruyla ayni olurdu (Soru No: 170). Kaydedilmedi." uyarısı çıkıyordu.
Kayıt anındaki kontrol (v4.16.35) yalnız soru metni + şık metinlerine bakıyor (görsellere bakmıyor) ve
DuplicateYoksay kayıtlarını okumuyordu.

**Düzeltme:** `/admin/soru-guncelle` artık bu soru için "farklı" işaretlenmiş çiftleri atlıyor. İşaretlenmemiş
gerçek tekrarlar eskisi gibi engelleniyor. Yeni soru ekleme (`/soru-ekle`) kontrolü değişmedi.

## Değişen dosyalar
- routes/admin.js
- package.json (5.0.6)
- docs/surum-notlari/SURUM-NOTU-v5.0.6.0.md (yeni)

Not: v5.0.5.0 (düşük doğru oranında düello saldırısı kapalı) da bu tam pakette.
