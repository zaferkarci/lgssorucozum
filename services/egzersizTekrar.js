// services/egzersizTekrar.js — v5.0.13.4: TEKRAR EDEN EGZERSIZ tespiti (yalniz okur). Sorular'daki duplicateTespit.js'in
//   egzersiz karsiligi. Kisa islemlerde metin benzerligi yaniltir ("5 + 3" ile "5 + 8" cok benzer ama farkli), bu yuzden:
//   tam    : verilen + cevaplar + gorsel ayni (yazim farki onemsiz: 36÷4= / 36 : 4 =, 0,5 / 0.5)
//   metin  : verilen + yonerge + gorsel ayni, CEVAPLAR FARKLI (birinin cevabi yanlis ya da kutu sayisi farkli olabilir)
//   benzer : yalniz sozlu maddeler; metin benzer, icindeki sayilar ve cevaplar ayni
//   Gorselleri farkli maddeler karsilastirilmaz. Yalniz ayni dersin maddeleri karsilastirilir.
const { sayi } = require('./egzersizAyristir');
const { metinBenzerlik } = require('./duplicateTespit');

function kucuk(s) { return String(s == null ? '' : s).replace(/\u0130/g, 'i').replace(/I/g, '\u0131').toLowerCase(); }
function sayiBirlestir(t) { // 0,5 / 0.5 ve 1.250 / 1250 ayni yazilsin
    return t.replace(/\d+(?:[.,]\d+)*/g, x => { const n = sayi(x); return n === null ? x : String(n); });
}
function normVerilen(s) {
    return sayiBirlestir(kucuk(s))
        .replace(/[\u2212\u2013]/g, '-')
        .replace(/([\d)☐]\s*)[x*·](?=\s*[\d(☐])/g, '$1×')
        .replace(/([\d)☐]\s*)[:/](?=\s*[\d(☐])/g, '$1÷')
        .replace(/[;!?"'`\u2019]/g, '').replace(/[.,:](?=\s|$)/g, '')
        .replace(/\s*([+\-×÷=()])\s*/g, '$1')
        .replace(/\s+/g, ' ').trim();
}
function normCevap(k) {
    const a = String(k == null ? '' : k).split('|').map(x => x.trim()).filter(Boolean)
        .map(x => { const n = sayi(x); return n !== null ? String(Math.round(n * 1e9) / 1e9) : kucuk(x).replace(/\s+/g, ' '); });
    return [...new Set(a)].sort().join('|');
}
function imza(m) {
    const p = m.parcalar || [];
    const ham = p.map(x => (x.k != null ? '☐' : x.v)).join(' ').replace(/(\s*☐)+\s*$/, ''); // sondaki kutular: sayisi imzaya girmez
    const yonerge = normVerilen(m.yonerge);
    const verilen = normVerilen(ham).replace(/=$/, '');
    return {
        verilen: verilen || (yonerge ? 'yonerge:' + yonerge : ''),
        yonerge, gorsel: String(m.gorsel || '').trim(), ders: m.ders || '',
        cevap: p.filter(x => x.k != null).map(x => normCevap(x.k)).join(' ; ')
    };
}
function grupla(liste, anahtar) {
    const g = new Map();
    liste.forEach(x => { const a = JSON.stringify(anahtar(x)); if (!g.has(a)) g.set(a, []); g.get(a).push(x); });
    return [...g.values()].filter(x => x.length > 1);
}
function tekrarBul(maddeler, secenek) {
    const esik = (secenek && secenek.benzerlikEsigi) || 0.85;
    const l = (maddeler || []).map(m => ({ m, i: imza(m) })).filter(x => x.i.verilen || x.i.gorsel);
    const ciftler = [], eklendi = new Set();
    function ekle(x, y, tip, b) {
        const k = [String(x.m._id), String(y.m._id)].sort().join('_');
        if (eklendi.has(k)) return;
        eklendi.add(k);
        ciftler.push({ a: x.m, b: y.m, tip, benzerlik: Number((b * 100).toFixed(1)) });
    }
    function herCift(g, f) { for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) f(g[i], g[j]); }
    grupla(l, x => [x.i.ders, x.i.gorsel, x.i.verilen, x.i.cevap]).forEach(g => herCift(g, (x, y) => ekle(x, y, 'tam', 1)));
    grupla(l, x => [x.i.ders, x.i.gorsel, x.i.verilen, x.i.yonerge]).forEach(g => herCift(g, (x, y) => { if (x.i.cevap !== y.i.cevap) ekle(x, y, 'metin', 1); }));
    const sozlu = l.filter(x => /[a-zçğıöşü]{3,}/.test(x.i.verilen));
    grupla(sozlu, x => [x.i.ders, x.i.gorsel, x.i.cevap, x.i.verilen.match(/\d+(?:\.\d+)?/g) || []])
        .forEach(g => herCift(g, (x, y) => { const b = metinBenzerlik(x.i.verilen, y.i.verilen); if (b >= esik) ekle(x, y, 'benzer', b); }));
    const sira = { tam: 0, metin: 1, benzer: 2 };
    return ciftler.sort((x, y) => (sira[x.tip] - sira[y.tip]) || (y.benzerlik - x.benzerlik));
}
module.exports = { tekrarBul, imza };
