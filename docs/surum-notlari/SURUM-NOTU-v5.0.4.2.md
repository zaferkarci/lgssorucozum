# Sürüm Notu — v5.0.4.2 (15 Aralık 2026)

## Yedek görünüme şekil sembolleri

v5.0.4.1 sonrası `sembol-analiz.js --yayinda`: veri sorunu 0; yedek görünümün tanımadığı komut 29 soruda (61 yer),
başta `\square` (□). Normalde MathJax kendi sunucumuzdan geldiği için bu sorular doğru görünür; liste yalnız MathJax
hiç yüklenemezse devreye giren yedek görünüm içindir.

- views/panel.ejs (latexToHtml): \square/\Box □, \blacksquare ■, \triangledown ▽, \bigcirc ○, \diamond ◇, \star ⋆,
  \checkmark ✓, \bullet •, \cong ≅, \sim ∼, \equiv ≡, \therefore ∴, \forall ∀, \exists ∃, \sum ∑, ok/ok işaretleri,
  ek Yunan harfleri (\delta, \omega, \phi, \Sigma …) eklendi.
- scripts/sembol-analiz.js: aynı liste eklendi; YEDEK_RISKI bölümünde artık tanınmayan komutların tam listesi
  (kaç yerde geçtiğiyle) yazılır.

Deneme: MathJax yüklenemezken "$6\square3\triangle$" → "6□3△"; yüklenince MathJax ile ◻ △.

## Değişen dosyalar
- views/panel.ejs
- scripts/sembol-analiz.js
- docs/surum-notlari/SURUM-NOTU-v5.0.4.2.md (yeni)
