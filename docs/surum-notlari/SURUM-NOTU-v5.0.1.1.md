# Sürüm Notu — v5.0.1.1 (26 Kasım 2026)

## Not Defteri: hiç notu girilmemiş sınav ortalamaya katılmaz

Sınıfta **hiç kimsenin** notu girilmemiş sınav sütunu (ör. henüz yapılmamış 2. Sınav) artık 0 sayılmaz ve
böleni büyütmez; o sınav hesaptan tamamen çıkar. Tabloda başlığın altında "hesap dışı" yazar, hücreleri pembe değildir.

Sütuna **tek bir not** girildiği anda o sınav herkes için hesaba girer; o sütunda boş kalanlar yine 0 sayılır
ve tüm sınıfın puanı anında yeniden hesaplanır. Excel çıktısı da aynı kuralı kullanır.

Örnek (2. Sınav henüz yok, DEK girilmemiş): 1. Sınav 86 → Puanı = (86 + 0) / 2 = 43,00 (önce 28,67 idi).
Sınıftan biri 2. Sınav notu alınca: (86 + 0 + 0) / 3 = 28,67.

DEK ve proje kuralları değişmedi (boş DEK 0; proje yalnız girildiyse).

## Değişen dosyalar
- services/notHesap.js (sinifDurumu, hesapla'ya sınıf durumu)
- routes/notDefteri.js
- views/admin-not-defteri.ejs
- docs/surum-notlari/SURUM-NOTU-v5.0.1.1.md (yeni)
