// v5.0.0.0: "Soruyu Gör" pencerelerinde bosluk doldurma / eslestirme sorularinin gorunumu.
//   panel.ejs, takip-ogrenci-detay.ejs ve admin-kullanici-detay.ejs ortak kullanir.
//   s  : soruVerileri kaydi (tip, soruMetni, bosluklar, eslestirmeSol, eslestirmeSag)
//   gv : { v: ogrencinin verdigi cevaplar, d: her parca dogru mu } — eski kayitta / ornekte null
(function () {
  function kac(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var KUTU = 'display:inline-block; min-width:60px; padding:0 6px; margin:0 2px; border-bottom:2px solid #1a73e8; color:#1a73e8; font-weight:600;';

  // Soru metnindeki [[n]] yer tutucularini kutuya cevir
  window.soruTipMetin = function (s) {
    var m = (s && s.soruMetni) || '';
    if (!s || s.tip !== 'bosluk') return m;
    return m.replace(/\[\[(\d{1,2})\]\]/g, function (_, n) { return '<span style="' + KUTU + '">(' + n + ') ____</span>'; });
  };

  function satir(dogru, icerik) {
    var renk = dogru === true ? '#43a047' : dogru === false ? '#e53935' : '#e0e0e0';
    var zemin = dogru === true ? '#f1f8e9' : dogru === false ? '#ffebee' : 'white';
    var isaret = dogru === true ? '<span style="margin-left:auto; color:#43a047; font-weight:700; font-size:12px;">✓</span>'
               : dogru === false ? '<span style="margin-left:auto; color:#e53935; font-weight:700; font-size:12px;">✗</span>' : '';
    return '<div style="display:flex; align-items:center; gap:10px; padding:10px 14px; border-radius:10px; border:1.5px solid ' + renk + '; background:' + zemin + '; margin-bottom:6px; font-size:13px; flex-wrap:wrap;">' + icerik + isaret + '</div>';
  }
  function no(x) {
    return '<span style="min-width:28px; height:28px; border-radius:8px; background:#f0f2f5; color:#555; display:inline-flex; align-items:center; justify-content:center; font-size:12px; font-weight:700; flex-shrink:0;">' + x + '</span>';
  }

  // Siklar yerine gosterilecek HTML ('' → coktan secmeli, eski gorunum kullanilir)
  window.soruTipHtml = function (s, gv, onizleme) {
    if (!s || (s.tip !== 'bosluk' && s.tip !== 'eslestirme' && s.tip !== 'dogruyanlis')) return '';
    var v = (gv && gv.v) || null, d = (gv && gv.d) || [];
    var html = '<div style="margin-bottom:16px;">';
    if (s.tip === 'bosluk') {
      (s.bosluklar || []).forEach(function (b, i) {
        var cev = (b.cevaplar || []);
        var ic = no('(' + (i + 1) + ')');
        if (v) {
          ic += '<span>Yazılan: <b>' + (v[i] ? kac(v[i]) : '<i style="color:#999;">boş</i>') + '</b></span>';
          if (!d[i]) ic += '<span style="color:#2e7d32;">· Doğrusu: <b>' + kac(cev[0] || '') + '</b></span>';
        } else {
          ic += '<span style="color:#2e7d32;">Doğrusu: <b>' + kac(cev.join(' • ')) + '</b></span>';
        }
        html += satir(v ? !!d[i] : null, ic);
      });
    } else if (s.tip === 'dogruyanlis') {
      // v5.0.0.3: Dogru / Yanlis
      (s.dogruYanlis || []).forEach(function (x, i) {
        var ic = no(i + 1) + '<span style="flex:1 1 200px; min-width:0;">' + x.metin + '</span>';  // uzun ifadede cevap alt satira gecer
        var dc = x.dogru ? 'D' : 'Y';
        if (v) {
          ic += '<span>Cevap: <b>' + (v[i] ? v[i] : '<i style="color:#999;">boş</i>') + '</b></span>';
          if (!d[i]) ic += '<span style="color:#2e7d32;">· Doğrusu: <b>' + dc + '</b></span>';
        } else {
          ic += '<span style="color:#2e7d32;"><b>' + (x.dogru ? 'Doğru' : 'Yanlış') + '</b></span>';
        }
        html += satir(v ? !!d[i] : null, ic);
      });
    } else {
      var sol = s.eslestirmeSol || [], sag = s.eslestirmeSag || [];
      sol.forEach(function (x, i) {
        var ic = no(i + 1) + '<span style="font-weight:500;">' + x + '</span><span style="color:#999;">→</span>';
        if (v) {
          var a = parseInt(v[i], 10);
          ic += (a >= 0 && sag[a] != null) ? '<span>' + sag[a] + '</span>' : '<i style="color:#999;">boş</i>';
          if (!d[i]) ic += '<span style="color:#2e7d32;">· Doğrusu: <b>' + (sag[i] || '') + '</b></span>';
        } else {
          ic += '<span style="color:#2e7d32;">' + (sag[i] || '') + '</span>';
        }
        html += satir(v ? !!d[i] : null, ic);
      });
      if (sag.length > sol.length) {
        html += '<div style="font-size:12px; color:#8d6e63; margin-top:4px;">Çeldiriciler: ' + sag.slice(sol.length).join(' • ') + '</div>';
      }
    }
    html += '</div>';
    if (v) {
      var dg = d.filter(Boolean).length;
      html += '<div style="background:' + (dg === d.length ? '#e8f5e9' : '#fff8e1') + '; border:1px solid ' + (dg === d.length ? '#a5d6a7' : '#ffe082') + '; border-radius:10px; padding:10px 14px; font-size:13px; color:#555; font-weight:500;">' +
              dg + ' / ' + d.length + (s.tip === 'bosluk' ? ' boşluk' : s.tip === 'dogruyanlis' ? ' ifade' : ' eşleşme') + ' doğru' +
              (dg === d.length ? '' : ' · Soru, hepsi doğru olunca doğru sayılır.') + '</div>';
    } else if (!onizleme) {
      html += '<div style="font-size:12px; color:#999;">Bu cevabın ayrıntısı kayıtlı değil; doğru cevaplar gösteriliyor.</div>';
    }
    return html;
  };
})();
