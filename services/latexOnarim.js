// v5.0.12.0: SORULARDAKI BOZUK LATEX'I TOPLU ONARIR (idempotent; kac kez calissa da ayni sonuc).
//   - Gorunmez kontrol karakterleri ([FF]rac -> \frac) ve harften onceki 2+ ters bolu (\\frac -> \frac): public/js/latex-duzelt.js
//   - Eski PDF aktarimlarinda $ icinde ters bolusu tamamen kaybolmus komutlar (rac{ -> \frac{, qrt{ -> \sqrt{ ...)
// Sunucu her acildiginda bir kez arka planda calisir; admin "LaTeX onar" butonu da bunu kullanir.
// Log'a yalnizca sayilar yazilir.
const Soru = require('../models/Soru');
const LX = require('../public/js/latex-duzelt').metin;

function kayipKomutlar(metin) {
    return metin.replace(/\$([^$]*)\$/g, function (blok, ic) {
        const d = ic
            .replace(/\\rac\{/g, '\\frac{')
            .replace(/\\qrt([{[])/g, '\\sqrt$1')
            .replace(/\\inom\{/g, '\\binom{')
            .replace(/\\oxed\{/g, '\\boxed{')
            .replace(/\\orall\b/g, '\\forall')
            .replace(/(^|[^a-zA-Z\\])rac\{/g, '$1\\frac{')
            .replace(/(^|[^a-zA-Z\\])qrt\{/g, '$1\\sqrt{')
            .replace(/(^|[^a-zA-Z\\])qrt\[/g, '$1\\sqrt[')
            .replace(/(^|[^a-zA-Z\\])inom\{/g, '$1\\binom{')
            .replace(/(^|[^a-zA-Z\\])oxed\{/g, '$1\\boxed{')
            .replace(/(^|[^a-zA-Z\\])orall\b/g, '$1\\forall');
        return '$' + d + '$';
    });
}

function temizle(m) {
    if (typeof m !== 'string' || !m || m.indexOf('$') === -1) return m;
    return LX(kayipKomutlar(LX(m)));
}

const TEK = ['soruMetni', 'soruOnculu1', 'soruOnculu2', 'soruOnculu3'];

async function tumSorulariOnar() {
    let taranan = 0, onarilan = 0;
    const cursor = Soru.find({}, { soruMetni: 1, soruOnculu1: 1, soruOnculu2: 1, soruOnculu3: 1, secenekler: 1, eslestirmeSol: 1, eslestirmeSag: 1, dogruYanlis: 1 }).lean().cursor();
    for await (const s of cursor) {
        taranan++;
        const set = {};
        TEK.forEach(function (a) { const y = temizle(s[a]); if (y !== s[a]) set[a] = y; });
        if (Array.isArray(s.secenekler)) {
            let deg = false;
            const yeni = s.secenekler.map(function (k) { const y = temizle(k && k.metin); if (k && y !== k.metin) { deg = true; return Object.assign({}, k, { metin: y }); } return k; });
            if (deg) set.secenekler = yeni;
        }
        ['eslestirmeSol', 'eslestirmeSag'].forEach(function (a) {
            if (!Array.isArray(s[a])) return;
            const yeni = s[a].map(temizle);
            if (yeni.some(function (v, i) { return v !== s[a][i]; })) set[a] = yeni;
        });
        if (Array.isArray(s.dogruYanlis)) {
            let deg = false;
            const yeni = s.dogruYanlis.map(function (k) { const y = temizle(k && k.metin); if (k && y !== k.metin) { deg = true; return Object.assign({}, k, { metin: y }); } return k; });
            if (deg) set.dogruYanlis = yeni;
        }
        if (Object.keys(set).length) {
            await Soru.collection.updateOne({ _id: s._id }, { $set: set });
            onarilan++;
        }
    }
    return { taranan, onarilan };
}

module.exports = { tumSorulariOnar, temizle };
