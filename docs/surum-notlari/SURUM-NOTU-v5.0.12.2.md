# v5.0.12.2 — Öncül yazısı soru metniyle aynı boyutta (29 Aralık 2026)

Öncüller soru metninden küçük ve soluk görünüyordu: önizlemede 14 px'e karşı 17 px, öğrenci ekranında 13 px'e karşı 16 px. Artık ikisi aynı boyutta. Öncül rengi de soru metniyle aynı koyulukta (#202124). Soru metni yalnız kalın yazısıyla ayrılıyor.

- Admin önizleme (soru düzenle, soru listesi, rapor): 17 px. Dosya: public/js/admin-soru-onizle.js
- Öğrenci soru ekranı: masaüstü 17 px, mobil 16 px, dar ekran 15 px. Dosya: public/style.css
- Çözülen soru incelemesi (panel, kullanıcı detay, takip): 16 px. Dosyalar: views/panel.ejs, views/admin-kullanici-detay.ejs, views/takip-ogrenci-detay.ejs

Not: Tarayıcı eski CSS'i önbellekte tutabilir; değişiklik hemen görünmezse sayfayı Ctrl+F5 ile yenileyin.
