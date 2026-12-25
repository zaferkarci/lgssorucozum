# Sürüm Notu — v5.0.11.0 (26 Aralık 2026)

## Formüller ham görünüyordu ("$\widehat{AOB}$", öğrenci: "hocam widehat ne")

**Belirti:** Admin › Soru listesi › "🔍 Soru Önizleme"de şıklar `$\widehat{AOB}$ ile $\widehat{COD}$` diye ham kalıyordu;
öğrenci de soruyu çözerken formül yerine kod gördü. Konsol: `IndexSizeError: Failed to execute 'splitText' on 'Text':
The offset 23 is larger than the Text node's length` (MathJax).

**Sebep:** MathJax çizdiği formülleri kendi listesinde tutar. Bir çizim yarıda kalınca (ör. sayfanın kendi tam-sayfa çizimi
MathJax'ın otomatik çizimiyle üst üste binince, metin o arada değişince) listede takılı formüller kalıyor ve **sonraki her
çizim** aynı hatayla düşüyordu — formüller ham kalıyordu.

**Düzeltme — `mjGuvenliCiz(el)`** (MathJax belgelerindeki yöntem):
1. Bütün çizimler sıraya konur (`MathJax.startup.promise`); üst üste binmez.
2. Her çizimden önce `MathJax.typesetClear()` eski listeyi temizler (çizilmiş formüller sayfada kalır).
3. Hata olursa liste temizlenip bir kez daha denenir. Öğrenci panelinde o da olmazsa **yedek görünüm** devreye girer
   (ham kod yerine "AOB̂ ile COD̂").
Admin sayfasındaki ikinci tam-sayfa çizimi de artık sırada bekler.

Uygulanan sayfalar: admin (soru önizleme penceresi dahil), öğrenci paneli, admin › kullanıcı detayı, öğretmen/veli takip
(öğrenci detayı) "Soruyu Gör".

## Öğrenci paneli: formüller tarayıcı çevirisinden korunur
Chrome/Google Çeviri sayfayı çevirirken metni parçalara bölüyor; `$\widehat{AOB}$` bölünce formül çizilemiyor.
Artık her `$...$` parçası `translate="no"` ile korunur; **sorunun geri kalanı çevrilmeye devam eder** (Türkçe bilmeyen
öğrenci soruyu çevirerek okuyabilir, formüller bozulmaz).

## Değişen dosyalar
- views/admin.ejs
- public/js/admin-soru-onizle.js
- views/panel.ejs
- views/admin-kullanici-detay.ejs
- views/takip-ogrenci-detay.ejs
- package.json (5.0.11)
- docs/surum-notlari/SURUM-NOTU-v5.0.11.0.md (yeni)
