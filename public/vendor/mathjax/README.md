# MathJax 3.2.2 (yerel kopya)

v5.0.4.1: Matematik gosterimi dis CDN (jsdelivr) yerine kendi sunucumuzdan sunulur.
Kaynak: npm `mathjax@3.2.2` paketinin `es5/` klasorunden yalniz gereken dosyalar:

- `tex-chtml.js` — TeX girisi + HTML cikisi (tek dosya)
- `output/chtml/fonts/woff-v2/` — yazi tipleri
- `input/tex/extensions/` — gerektiginde otomatik yuklenen TeX eklentileri (\cancel, \color …)

Toplam ~2 MB. Lisans: Apache 2.0 (LICENSE). Guncellemek icin ayni dosyalari yeni surumden kopyala ve
gorunumlerdeki `?v=3.2.2` degerini degistir (tarayici onbellegi yenilensin).
