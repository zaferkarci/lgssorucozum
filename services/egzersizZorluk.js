// services/egzersizZorluk.js — v5.0.9.2: EGZERSIZ ZORLUGU (yalniz egzersiz maddeleri ARASINDA)
//   Coktan secmeli sorularin zorluk hesabina (cronJobs.js / Soru.zorlukKatsayisi) KARISMAZ; ayri tutulur.
//   Ayni mantik: Z = D x 0,6 + S x 0,4 ; az cozulen madde baslangic kademesine dogru cekilir (5 cozum).
//   D : tam dogru orani kademesi (coktan secmeliyle ayni esikler: >%80 → 1 ... ≤%20 → 5). Suresi dolan cevap yanlis sayilir.
//   S : dogru cevap sureleri, KUTU BASINA (7 kutulu madde 1 kutuluyla adil karsilassin) ve GORELI:
//       esikler sabit 30/60/90/120 sn degil, butun egzersiz havuzundaki dogru kutu-basi surelerin %20/%40/%60/%80
//       dilimleri. Havuzda 20'den az dogru cevap varsa S = 3 (henuz olculemiyor).
//   Sonuc: Egzersiz.zorluk (1-5, ondalik) ve Egzersiz.ist. Siralama (routes/egzersiz.js) zorluk varsa onu kullanir.
const Egzersiz = require('../models/Egzersiz');
const EgzersizKaydi = require('../models/EgzersizKaydi');

const MINIMUM_COZUM = 5;
const HAVUZ_EN_AZ = 20;

function dogruOraniKademesi(oran) { // routes/panel.js ile ayni
    if (oran <= 0.20) return 5;
    if (oran <= 0.40) return 4;
    if (oran <= 0.60) return 3;
    if (oran <= 0.80) return 2;
    return 1;
}
function dilim(sirali, p) {
    if (!sirali.length) return null;
    const i = (sirali.length - 1) * p, a = Math.floor(i), b = Math.ceil(i);
    return sirali[a] + (sirali[b] - sirali[a]) * (i - a);
}
function medyan(l) { const s = l.slice().sort((a, b) => a - b); return s.length ? dilim(s, 0.5) : null; }
function kutuSayisi(m) { return Math.max(1, ((m && m.parcalar) || []).filter(p => p.k != null).length); }

// Saf hesap (test icin ayri): maddeler [{_id, baslangicKademe, parcalar}], kayitlar [{egzersizId, tamDogru, sure, zamanAsimi}]
function zorlukHesapla(maddeler, kayitlar) {
    const grup = {};
    kayitlar.forEach(k => { const id = String(k.egzersizId); (grup[id] = grup[id] || []).push(k); });
    const kutu = {};
    maddeler.forEach(m => { kutu[String(m._id)] = kutuSayisi(m); });
    // Havuz: butun dogru (suresi dolmamis) cevaplarin kutu-basi sureleri
    const havuz = [];
    Object.keys(grup).forEach(id => { if (!kutu[id]) return; grup[id].forEach(k => { if (k.tamDogru && !k.zamanAsimi && k.sure > 0) havuz.push(k.sure / kutu[id]); }); });
    havuz.sort((a, b) => a - b);
    const esik = havuz.length >= HAVUZ_EN_AZ ? [0.2, 0.4, 0.6, 0.8].map(p => dilim(havuz, p)) : null;
    function sureKademesi(t) { if (!esik) return 3; for (let i = 0; i < 4; i++) if (t <= esik[i]) return i + 1; return 5; }
    const sonuc = maddeler.map(m => {
        const id = String(m._id), l = grup[id] || [], n = l.length;
        const d = l.filter(k => k.tamDogru).length, za = l.filter(k => k.zamanAsimi).length;
        const dogruSure = l.filter(k => k.tamDogru && !k.zamanAsimi && k.sure > 0).map(k => k.sure / kutu[id]);
        const bas = Math.min(5, Math.max(1, m.baslangicKademe || 1));
        let Z = bas, D = null, S = null;
        if (n > 0) {
            D = dogruOraniKademesi(d / n);
            S = dogruSure.length ? dogruSure.reduce((a, t) => a + sureKademesi(t), 0) / dogruSure.length : 3;
            const agirlik = Math.min(n / MINIMUM_COZUM, 1);
            Z = agirlik * (D * 0.6 + S * 0.4) + (1 - agirlik) * bas;
        }
        return { _id: m._id, zorluk: Math.min(Math.max(Math.round(Z * 10) / 10, 1), 5),
                 ist: { n, d, za, D, S: S == null ? null : Math.round(S * 100) / 100, medyanKutuSure: dogruSure.length ? Math.round(medyan(dogruSure) * 10) / 10 : null, kutu: kutu[id] } };
    });
    return { sonuc, esik: esik ? esik.map(x => Math.round(x * 10) / 10) : null, havuz: havuz.length };
}

async function egzersizZorlukHesapla() {
    const maddeler = await Egzersiz.find({}, '_id baslangicKademe parcalar').lean();
    if (!maddeler.length) return { guncellenen: 0, esik: null, havuz: 0 };
    const kayitlar = await EgzersizKaydi.find({}, 'egzersizId tamDogru sure zamanAsimi').lean();
    const h = zorlukHesapla(maddeler, kayitlar);
    const simdi = new Date();
    const ops = h.sonuc.map(s => ({ updateOne: { filter: { _id: s._id }, update: { $set: { zorluk: s.zorluk, ist: Object.assign(s.ist, { guncelleme: simdi }) } } } }));
    if (ops.length) await Egzersiz.bulkWrite(ops, { ordered: false });
    return { guncellenen: ops.length, esik: h.esik, havuz: h.havuz };
}

module.exports = { egzersizZorlukHesapla, zorlukHesapla, dogruOraniKademesi };
