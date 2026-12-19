// services/egzersizAyristir.js — v5.0.8.0: Egzersiz maddeleri (ORTAK: sunucu + tarayici ayni kodu kullanir)
//   Toplu satir bicimi:  <verilen> → <cevaplar>
//     71 72 73 → 74 75 76 77 78 79 80      dizi: her verilen sayi bir hucre, her cevap bir kutu
//     36 ÷ 4 = → 9                          satir: metin + sonunda kutu(lar)
//     ☐ + 5 = 12 → 7                        satir: ☐ ya da [] kutunun yerini gosterir
//     yedinin bir fazlası → sekiz|8         | ile birden cok kabul edilen cevap
//   Cevaplar bosluk ile ayrilir; cevaplarda bosluk gerekiyorsa ; ile ayrilir (on iki; on uc).
//   → yerine -> ya da => da yazilabilir.
(function (kok) {
    'use strict';
    var KUTU = /☐|\[\]/g;
    function trKucuk(s) { return String(s == null ? '' : s).replace(/\u0130/g, 'i').replace(/I/g, '\u0131').toLowerCase(); }
    function normMetin(s) { return trKucuk(s).replace(/\s+/g, ' ').trim(); }
    // Sayi okuma: 12 | -3 | 0,5 | 0.5 | 1.250 (binlik) | 1.250,75 | 3/4 | -1/2 ; sayi degilse null
    function sayi(s) {
        var t = String(s == null ? '' : s).replace(/\s+/g, '').replace(/\u2212/g, '-');
        if (!t) return null;
        var m = /^(-?\d+)\/(\d+)$/.exec(t);
        if (m) { var b = parseInt(m[2], 10); return b ? parseInt(m[1], 10) / b : null; }
        if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
        else if (/^-?\d+,\d+$/.test(t)) t = t.replace(',', '.');
        if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
        return parseFloat(t);
    }
    function cevapUyar(girilen, kabul) {
        var g = String(girilen == null ? '' : girilen).trim();
        if (!g) return false;
        var gs = sayi(g), gm = normMetin(g);
        return String(kabul == null ? '' : kabul).split('|').some(function (a) {
            a = a.trim(); if (!a) return false;
            var as = sayi(a);
            if (gs !== null && as !== null) return Math.abs(gs - as) < 1e-9;
            return normMetin(a) === gm;
        });
    }
    // Basit islem hesabi: "36 ÷ 4 =" , "125 + 37 =" , "3 x (4 + 2) =" ; hesaplanamazsa null
    function islemHesapla(metin) {
        var t = String(metin || '').replace(/=\s*$/, '').trim();
        if (!t || !/^[\d\s+\-−×xX*÷\/:().,]+$/.test(t) || !/[+\-−×xX*÷\/:]/.test(t.replace(/^-/, ''))) return null;
        var parca = t.replace(/−/g, '-').replace(/[×xX*]/g, '*').replace(/[÷:]/g, '/').match(/\d+(?:[.,]\d+)?|[+\-*\/()]/g);
        if (!parca) return null;
        var i = 0;
        function oku() { return parca[i]; }
        function ifade() { var v = terim(); while (oku() === '+' || oku() === '-') { var o = parca[i++]; var r = terim(); if (v === null || r === null) return null; v = o === '+' ? v + r : v - r; } return v; }
        function terim() { var v = carpan(); while (oku() === '*' || oku() === '/') { var o = parca[i++]; var r = carpan(); if (v === null || r === null) return null; if (o === '/' && r === 0) return null; v = o === '*' ? v * r : v / r; } return v; }
        function carpan() { var p = parca[i++]; if (p === '-') { var x = carpan(); return x === null ? null : -x; } if (p === '(') { var v = ifade(); if (parca[i++] !== ')') return null; return v; } var n = sayi(p); return n; }
        var sonuc = ifade();
        if (i !== parca.length || sonuc === null || !isFinite(sonuc)) return null;
        return Math.round(sonuc * 1e9) / 1e9;
    }
    function bicimle(n) { return String(n).replace('.', ','); }
    // Tek satiri maddeye cevir. Doner: { ok, duzen, parcalar, kutuSayisi, uyari } ya da { ok:false, hata }
    function satirAyristir(satir) {
        var s = String(satir == null ? '' : satir).trim();
        if (!s) return null;
        var m = /^(.*?)\s*(?:→|->|=>)\s*(.*)$/.exec(s);
        if (!m) return { ok: false, hata: '→ işareti yok (verilen → cevaplar)' };
        var sol = m[1].trim(), sag = m[2].trim();
        if (!sag) return { ok: false, hata: 'Cevap yok' };
        var cevaplar = (sag.indexOf(';') >= 0 ? sag.split(';') : sag.split(/\s+/)).map(function (c) { return c.trim(); }).filter(Boolean);
        var parcalar = [], duzen, uyari = '';
        var kutuYer = (sol.match(KUTU) || []).length;
        if (kutuYer) {
            if (kutuYer !== cevaplar.length) return { ok: false, hata: kutuYer + ' kutu var ama ' + cevaplar.length + ' cevap yazılmış' };
            duzen = 'satir';
            var metinler = sol.split(KUTU);
            metinler.forEach(function (t, j) { if (t.trim()) parcalar.push({ v: t.trim() }); if (j < cevaplar.length) parcalar.push({ k: cevaplar[j] }); });
        } else {
            var jetonlar = sol ? sol.split(/\s+/) : [];
            if (jetonlar.length && jetonlar.every(function (j) { return sayi(j) !== null; })) {
                duzen = 'dizi';
                jetonlar.forEach(function (j) { parcalar.push({ v: j }); });
                cevaplar.forEach(function (c) { parcalar.push({ k: c }); });
                // Dizi kontrolu: verilenler sabit adimla gidiyorsa cevaplar da o adimla gitmeli
                var ns = jetonlar.map(sayi);
                if (ns.length >= 2) {
                    var adim = ns[1] - ns[0], duzgun = true;
                    for (var a = 2; a < ns.length; a++) if (Math.abs(ns[a] - ns[a - 1] - adim) > 1e-9) duzgun = false;
                    if (!duzgun) uyari = 'Verilen sayılar sabit adımla gitmiyor — kontrol et';
                    else {
                        var hatali = [];
                        cevaplar.forEach(function (c, ci) {
                            var bek = Math.round((ns[ns.length - 1] + adim * (ci + 1)) * 1e9) / 1e9;
                            if (!cevapUyar(bicimle(bek), c) && !cevapUyar(String(bek), c)) hatali.push((ci + 1) + '. kutu: ' + c + ' yerine ' + bicimle(bek) + '?');
                        });
                        if (hatali.length) uyari = 'Dizi kuralına uymuyor (adım ' + bicimle(adim) + '): ' + hatali.join(', ');
                    }
                }
            } else {
                duzen = 'satir';
                if (sol) parcalar.push({ v: sol });
                cevaplar.forEach(function (c) { parcalar.push({ k: c }); });
                if (cevaplar.length === 1) {
                    var h = islemHesapla(sol);
                    if (h !== null && !cevapUyar(bicimle(h), cevaplar[0]) && !cevapUyar(String(h), cevaplar[0])) uyari = 'İşlemin sonucu ' + bicimle(h) + ' çıkıyor, cevap ' + cevaplar[0];
                }
            }
        }
        return { ok: true, duzen: duzen, parcalar: parcalar, kutuSayisi: cevaplar.length, uyari: uyari };
    }
    function topluAyristir(metin) {
        return String(metin == null ? '' : metin).split(/\r?\n/).map(function (l, i) {
            var r = satirAyristir(l);
            if (!r) return null;
            r.satirNo = i + 1; r.kaynak = l.trim();
            return r;
        }).filter(Boolean);
    }
    // Maddeyi tekrar toplu satira cevir (duzenleme icin)
    function satiraCevir(madde) {
        var p = (madde && madde.parcalar) || [];
        var kutular = p.filter(function (x) { return x.k != null; }).map(function (x) { return x.k; });
        var bosluklu = kutular.some(function (k) { return /\s/.test(k); });
        var sag = kutular.join(bosluklu ? '; ' : ' ');
        var sol;
        if (madde.duzen === 'dizi') sol = p.filter(function (x) { return x.v != null; }).map(function (x) { return x.v; }).join(' ');
        else {
            var sondaKutular = true, gorulduKutu = false;
            p.forEach(function (x) { if (x.k != null) gorulduKutu = true; else if (gorulduKutu) sondaKutular = false; });
            sol = sondaKutular ? p.filter(function (x) { return x.v != null; }).map(function (x) { return x.v; }).join(' ')
                               : p.map(function (x) { return x.v != null ? x.v : '☐'; }).join(' ');
        }
        return (sol ? sol + ' ' : '') + '→ ' + sag;
    }
    // Ogrencinin cevaplarini degerlendir: doner { kutuDogru:[bool], tamDogru }
    function degerlendir(madde, girilenler) {
        var kutular = ((madde && madde.parcalar) || []).filter(function (x) { return x.k != null; });
        var g = Array.isArray(girilenler) ? girilenler : [];
        var kd = kutular.map(function (x, i) { return cevapUyar(g[i], x.k); });
        return { kutuDogru: kd, tamDogru: kd.length > 0 && kd.every(Boolean) };
    }
    var api = { sayi: sayi, cevapUyar: cevapUyar, islemHesapla: islemHesapla, satirAyristir: satirAyristir, topluAyristir: topluAyristir, satiraCevir: satiraCevir, degerlendir: degerlendir };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else kok.EgzersizAyristir = api;
})(this);
