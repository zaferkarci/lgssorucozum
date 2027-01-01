# v5.0.13.4 — Tekrar eden egzersizler (1 Ocak 2027)

v5.0.13.0 üzerine doğrudan yüklenir; v5.0.13.1, v5.0.13.2 ve v5.0.13.3 bu pakette dahildir.

## Yeni: 🔍 Tekrar Eden Egzersizler (/admin/egzersiz/tekrar-eden)
Sorular'daki "Tekrar Eden Sorular" sayfasının egzersiz karşılığı: yan yana çiftler, ders ve benzerlik filtresi, kaç öğrencinin çözdüğü.
- **TAM:** verilen ve cevaplar aynı. Yazım farkı önemsiz: `36 ÷ 4 =` ile `36:4=`, `0,5` ile `0.5` aynı sayılır.
- **CEVAP FARKLI:** verilen ve yönerge aynı, cevaplar farklı. Biri hatalı ya da kutu sayısı farklı olabilir.
- **BENZER:** yalnız sözlü maddeler; metin benzer, sayılar ve cevaplar aynı.
- Her maddede SİL düğmesi var (onay sorar).
- Aynı dersin maddeleri karşılaştırılır; sınıf ve konu farklı olsa da bulunur.
- Görselleri farklı maddeler tekrar sayılmaz. `3 + 5` ile `5 + 3` de tekrar sayılmaz.

## Dahil olan ara sürümler
- v5.0.13.1–2: egzersiz numarası (Soru No ile aynı kural), Egzersiz Dağılımı
- v5.0.13.3: egzersiz listesi Sorular sayfasıyla aynı görünümde

## Değişen dosyalar (v5.0.13.0'a göre)
- models/Egzersiz.js
- services/egzersizNo.js (yeni)
- services/egzersizTekrar.js (yeni)
- routes/egzersiz.js
- server.js
- views/admin-egzersiz.ejs
- views/admin-egzersiz-tekrar.ejs (yeni)
