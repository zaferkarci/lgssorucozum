# Sürüm Notu — v5.0.3.0 (30 Kasım 2026)

(v5.0.2.0 hiç yüklenmedi; yerine bu sürüm geçerlidir. v5.0.2.0'daki görsel şık değişiklikleri geri alındı.)

## Tekrar eden soru taraması: "şıklar aynı" eşleşmesi soru metnine de bakar

**Sorun:** "Eşleşme: seçenekler" çiftleri yalnız şıklara bakılarak %100 sayılıyordu; soru metinleri hiç
karşılaştırılmıyordu. Şıkları görsel olan sorularda şık metinleri boş olduğu için hepsi "aynı" görünüyor ve
soru metinleri tamamen farklı çiftler listeleniyordu (ör. #642 – #723, #642 – #719).

**Düzeltme** (`services/duplicateTespit.js`, tek değişiklik): Şıkları aynı olan çiftte soru metinlerinin
benzerliği hesaplanır; seçilen eşiği geçmezse çift listelenmez. Gösterilen oran soru metinlerinin benzerliğidir.

Diğer eşleşmeler (tam, metin, benzer), şık karşılaştırması ve soru eklerken yapılan kontrol değişmedi.

## Değişen dosyalar
- services/duplicateTespit.js
- package.json (5.0.3)
- docs/surum-notlari/SURUM-NOTU-v5.0.3.0.md (yeni)
