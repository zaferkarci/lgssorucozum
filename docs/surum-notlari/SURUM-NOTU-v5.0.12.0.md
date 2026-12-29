# v5.0.12.0 — LaTeX ters bölü sorunu kalıcı çözüm (29 Aralık 2026)

## Sorun
Soru Düzenle'de "LaTeX onarımı" sonrası öncülde `\\frac` görünüyor, önizleme "Math input error" veriyordu; bir `\` silinince de hata sürüyordu.

**Kök neden:** PDF/Gemini aktarımında JSON, `\frac` içindeki `\f`'yi **görünmez** bir kontrol karakterine (form-feed) çeviriyordu → `[FF]rac`. Eski onarım bunun önüne bir `\frac` daha ekliyordu: `\[FF]\frac`. Ekranda `\\frac` gibi görünüyordu, ama iki ters bölünün arasında görünmez karakter vardı. Bir `\` silinince görünmez karakter yalnız kalıyor ve MathJax'i bozuyordu.

## Çözüm (3 katman)
1. **Ortak temizleyici** `public/js/latex-duzelt.js` (tarayıcı + sunucu aynı kod). Yalnızca `$...$` içinde çalışır ve tekrar uygulansa da sonucu değişmez:
   - Görünmez karakterleri komuta geri çevirir: `[FF]rac`→`\frac`, `[TAB]imes`→`\times` vb. Diğer görünmez karakterler silinir.
   - Harften önce gelen 2+ ters bölüyü teke indirir: `\\frac`, `\\\frac` → `\frac`. Satır sonu `\\` (harf gelmiyorsa) korunur.
2. **Kayıtta otomatik temizlik** (`models/Soru.js` setter): soru metni, öncüller, şıklar, D/Y ifadeleri ve eşleştirme öğeleri her yazımda temizlenir. Elle düzenleme, PDF aktarımı ve toplu ekleme bundan geçer, bozuk LaTeX artık veritabanına giremez.
3. **Mevcut veriler kendiliğinden onarılır** (`services/latexOnarim.js`): sunucu her açıldığında 15 sn sonra arka planda bütün soruları tarar. Log'a yalnızca sayı yazar: `[latex-onarim] taranan: N | onarilan: M`. "LaTeX onar" butonu da artık aynı kodu kullanır ve ters bölü **eklemez**.

Ayrıca admin, panel, kullanıcı detay ve takip sayfalarının önizlemesi karışık yazımları (`\frac` + `\\frac` + görünmez karakter) da düzgün çizer.

## Test
- `$A = \frac{3}{16}, \quad B = \\frac{12}{61}, \quad C = \\frac{4}{21}$` → 3 kesir, hatasız.
- `\[FF]\frac`, `[FF]\frac`, `[FF]rac`, `\\\pi`, `\\sqrt` → hepsi hatasız (MathJax 3.2.2 ile tarayıcıda denendi).
- Kayıt setter'ı: new/create, findByIdAndUpdate, updateOne $set → temiz.

## Değişen dosyalar
- public/js/latex-duzelt.js (yeni)
- services/latexOnarim.js (yeni)
- models/Soru.js
- routes/admin.js
- server.js
- views/admin.ejs
- views/panel.ejs
- views/admin-kullanici-detay.ejs
- views/takip-ogrenci-detay.ejs
- package.json (5.0.12)
