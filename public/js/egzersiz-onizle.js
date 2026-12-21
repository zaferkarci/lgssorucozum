// public/js/egzersiz-onizle.js — v5.0.9.0: Egzersiz maddesinin OGRENCI GORUNUMU onizlemesi (admin)
//   egzersizOnizle({ yonerge, duzen, parcalar:[{v}|{k}], gorsel }) → telefon boyutunda pencere.
//   Gorunum views/egzersiz.ejs ile ayni. "Kontrol et" tarayicida degerlendirir (window.EgzersizAyristir);
//   hicbir sey kaydedilmez, hak dusmez. Taslak/yayinda ya da henuz kaydedilmemis madde icin calisir.
(function () {
  'use strict';
  var CSS = '' +
    '#egOnz{display:none;position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:3000;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 10px;font-family:"Segoe UI",Roboto,Arial,sans-serif}' +
    '#egOnz .cerceve{width:390px;max-width:100%;background:#f0f2f5;border-radius:22px;padding:14px;box-shadow:0 10px 40px rgba(0,0,0,.35);position:relative;color:#202124}' +
    '#egOnz .kapat{position:absolute;top:-12px;right:-12px;background:#e74c3c;color:#fff;border:0;width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:16px}' +
    '#egOnz .ust{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}' +
    '#egOnz .ust h2{margin:0;font-size:19px}#egOnz .rozet{background:#fff8e1;color:#8d6e00;font-weight:700;border-radius:20px;padding:4px 12px;font-size:12px}' +
    '#egOnz .kart{background:#fff;border-radius:14px;padding:14px;margin-bottom:10px;box-shadow:0 1px 3px rgba(0,0,0,.06)}' +
    '#egOnz .yon{font-size:15px;color:#444;margin:2px 0 12px}' +
    '#egOnz .dizi{display:grid;grid-template-columns:repeat(auto-fill,minmax(58px,1fr));gap:6px}' +
    '#egOnz .satir{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:22px;justify-content:center}' +
    '#egOnz .h{height:48px;border:1.5px solid #333;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:19px;background:#fff;position:relative}' +
    '#egOnz .h.ver{background:#f1f3f4;font-weight:600}' +
    '#egOnz .satir .h{flex:0 0 auto;width:88px;padding:0 2px}#egOnz .satir .h.metin{width:150px}' +
    '#egOnz .h input{width:100%;min-width:0;height:100%;border:0;text-align:center;font-size:19px;background:transparent;border-radius:6px;color:#202124;font-family:inherit}' +
    '#egOnz .h input:focus{outline:2px solid #1a73e8}' +
    '#egOnz .h.dogru{border-color:#43a047;background:#f1f8e9}#egOnz .h.dogru input{color:#2e7d32;font-weight:700}' +
    '#egOnz .h.yanlis{border-color:#e53935;background:#ffebee}#egOnz .h.yanlis input{color:#c62828;font-weight:700;height:62%}' +
    '#egOnz .h.yanlis small{position:absolute;bottom:2px;left:0;right:0;text-align:center;font-size:11px;color:#2e7d32;font-weight:700}' +
    '#egOnz .bant{border-radius:12px;padding:12px 14px;font-weight:600;margin-bottom:10px}' +
    '#egOnz .b-yesil{background:#e8f5e9;color:#2e7d32}#egOnz .b-kirmizi{background:#ffebee;color:#c62828}' +
    '#egOnz .btn{display:inline-block;border:0;border-radius:10px;padding:12px 40px;font-weight:600;font-size:14px;color:#fff;background:#1a73e8;cursor:pointer}' +
    '#egOnz .orta{text-align:center;margin-top:16px}#egOnz .not{font-size:12px;color:#777;text-align:center;margin-top:8px}';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sayisal(k) { return String(k).split('|').every(function (a) { return /^\d+([.,]\d+)?$/.test(a.trim()); }); }
  var _m = null;
  function kur() {
    if (document.getElementById('egOnz')) return;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var d = document.createElement('div'); d.id = 'egOnz';
    d.addEventListener('click', function (e) { if (e.target === d) kapat(); });
    d.innerHTML = '<div class="cerceve"><button class="kapat" type="button" title="Kapat">✕</button>' +
      '<div class="ust"><h2>🏋️ Egzersiz</h2><span class="rozet">Önizleme</span></div><div id="egOnzBant"></div><div class="kart" id="egOnzKart"></div>' +
      '<div class="not">Öğrencinin göreceği görünüm. Cevap yazıp deneyebilirsin; kaydedilmez.</div></div>';
    document.body.appendChild(d);
    d.querySelector('.kapat').addEventListener('click', kapat);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && d.style.display === 'flex') kapat(); });
  }
  function kapat() { var d = document.getElementById('egOnz'); if (d) d.style.display = 'none'; }
  function ciz() {
    var m = _m, ki = 0;
    document.getElementById('egOnzBant').innerHTML = '';
    var govde = (m.parcalar || []).map(function (p) {
      if (p.k == null) return m.duzen === 'dizi' ? '<div class="h ver">' + esc(p.v) + '</div>' : '<span>' + esc(p.v) + '</span>';
      var i = ki++, sy = sayisal(p.k);
      return '<div class="h' + (m.duzen !== 'dizi' && !sy ? ' metin' : '') + '" id="egOnzH' + i + '"><input id="egOnzG' + i + '" autocomplete="off" spellcheck="false" ' + (sy ? 'inputmode="decimal"' : '') + '></div>';
    }).join('');
    document.getElementById('egOnzKart').innerHTML = (m.yonerge ? '<div class="yon">' + esc(m.yonerge) + '</div>' : '') +
      (m.gorsel ? '<div style="text-align:center;margin-bottom:12px;"><img src="' + esc(m.gorsel) + '" alt="" style="max-width:100%;max-height:45vh;border-radius:8px;"></div>' : '') +
      '<div class="' + (m.duzen === 'dizi' ? 'dizi' : 'satir') + '">' + govde + '</div>' +
      '<div class="orta"><button class="btn" type="button" id="egOnzBtn">Kontrol et</button></div>';
    var gir = document.querySelectorAll('#egOnzKart input');
    Array.prototype.forEach.call(gir, function (inp, i) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (i < gir.length - 1) gir[i + 1].focus(); else kontrol(); } });
    });
    document.getElementById('egOnzBtn').addEventListener('click', kontrol);
    if (gir[0]) gir[0].focus();
  }
  function kontrol() {
    var gir = Array.prototype.slice.call(document.querySelectorAll('#egOnzKart input'));
    var A = window.EgzersizAyristir;
    var d = A ? A.degerlendir(_m, gir.map(function (i) { return i.value; })) : { kutuDogru: [], tamDogru: false };
    var kutular = (_m.parcalar || []).filter(function (p) { return p.k != null; });
    gir.forEach(function (inp, i) {
      inp.readOnly = true;
      var h = document.getElementById('egOnzH' + i);
      if (d.kutuDogru[i]) h.classList.add('dogru');
      else { h.classList.add('yanlis'); h.insertAdjacentHTML('beforeend', '<small>' + esc(String(kutular[i].k).split('|')[0]) + '</small>'); }
    });
    var y = d.kutuDogru.filter(function (x) { return !x; }).length;
    document.getElementById('egOnzBant').innerHTML = d.tamDogru ? '<div class="bant b-yesil">✅ Hepsi doğru!</div>'
      : '<div class="bant b-kirmizi">❌ ' + y + ' kutu yanlış. Kırmızı kutunun altında doğru cevap yazıyor. Bu madde sonra tekrar gelecek.</div>';
    var b = document.getElementById('egOnzBtn'); b.textContent = '↺ Tekrar dene';
    b.replaceWith(b.cloneNode(true)); document.getElementById('egOnzBtn').addEventListener('click', ciz);
  }
  window.egzersizOnizle = function (madde) {
    if (!madde || !(madde.parcalar || []).length) { alert('Önizlenecek madde yok (verilen → cevaplar hatalı olabilir).'); return; }
    kur(); _m = madde; ciz();
    document.getElementById('egOnz').style.display = 'flex';
  };
})();
