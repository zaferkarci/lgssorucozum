// v5.0.12.0: LATEX TEMIZLEYICI — tarayicida (window.latexDuzelt) ve sunucuda (require) ayni kod.
// Sorun: PDF/Gemini aktarimi sirasinda JSON "\f" "\b" "\v" "\t" "\n" "\r" kacislarini GORUNMEZ kontrol karakterine
// cevirebiliyor (\frac -> [form-feed]rac). Eski "LaTeX onar" bunun onune bir \frac daha ekliyordu: metinde gorunmeyen
// karakterle ayrilmis "\\frac" kaliyordu; bir \ silinince gorunmez karakter tek basina kalip "Math input error" veriyordu.
// Bu fonksiyon yalnizca $...$ bloklarinin ICINDE calisir ve tekrar tekrar uygulansa da sonucu degistirmez:
//   1) gorunmez kontrol karakterlerini geri komuta cevirir ([FF]rac -> \frac, [TAB]imes -> \times ...) ya da siler;
//   2) harften once gelen 2+ ters boluyu teke indirir (\\frac, \\\frac -> \frac). Harf olmayan seyden onceki "\\"
//      (LaTeX satir sonu) korunur.
(function (kok) {
  'use strict';
  var KOMUT_TAB = /\t(?=(imes|ext|heta|riangle|ilde|an\b|au\b|o\b|op\b|frac))/g;
  var KOMUT_LF = /\n(?=(eq|e\b|ot\b|abla|u\b|i\b|parallel|leq|geq))/g;
  var KOMUT_CR = /\r(?=(ight|ho\b|angle|Rightarrow|m\b))/g;

  function blokTemizle(ic) {
    var d = ic
      .replace(/\f(?=[a-zA-Z])/g, '\\f')
      .replace(/\x08(?=[a-zA-Z])/g, '\\b')
      .replace(/\x0B(?=[a-zA-Z])/g, '\\v')
      .replace(KOMUT_TAB, '\\t')
      .replace(KOMUT_LF, '\\n')
      .replace(KOMUT_CR, '\\r')
      // geri kalan gorunmez kontrol karakterleri (tab/satir sonu haric) tamamen silinir
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    // harften once gelen 2+ ters bolu -> tek ters bolu
    d = d.replace(/\\{2,}(?=[a-zA-Z])/g, '\\');
    return d;
  }

  function metin(m) {
    if (typeof m !== 'string' || !m) return m;
    // hizli cikis: ne $ var ne de supheli karakter
    if (m.indexOf('$') === -1) return m;
    return m.replace(/\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g, function (tam, cift, tek) {
      if (cift !== undefined) return '$$' + blokTemizle(cift) + '$$';
      return '$' + blokTemizle(tek) + '$';
    });
  }

  var api = { metin: metin, blok: blokTemizle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else kok.latexDuzelt = api;
})(typeof window !== 'undefined' ? window : this);
