// v5.0.13.2: EGZERSIZ NUMARASI — Sorular'daki soruNo ile birebir ayni kural (services/soruNo.js bosSoruNo):
//   en kucuk KULLANILMAYAN pozitif numara verilir; silinen numaralar yeni eklemelerde tekrar kullanilir.
//   Numara eklenirken verilir. Numarasi olmayan eski maddeler (bu surumden once eklenenler) _id sirasiyla
//   numaralanir ("Numarasiz sorulari onar" ile ayni sira); sunucu acilisinda ve admin listesi acilirken kendiliginden.
const Egzersiz = require('../models/Egzersiz');

async function bosEgzersizNo(adet = 1) {
    const mevcut = await Egzersiz.find({ egzersizNo: { $exists: true, $ne: null } }, 'egzersizNo').lean();
    const kullanilan = new Set(mevcut.map(s => s.egzersizNo));
    const sonuc = [];
    let n = 1;
    while (sonuc.length < adet) {
        if (!kullanilan.has(n)) sonuc.push(n);
        n++;
    }
    return sonuc;
}

// Ayni anda iki islem ayni numarayi vermesin diye numara alma + kaydetme sirayla yurur
let _kuyruk = Promise.resolve();
function sirayla(is) {
    const p = _kuyruk.then(is);
    _kuyruk = p.catch(function () {});
    return p;
}

function numaralariTamamla() {
    return sirayla(async function () {
        const eksik = await Egzersiz.find({ $or: [{ egzersizNo: { $exists: false } }, { egzersizNo: null }] }, '_id').sort({ _id: 1 }).lean();
        if (!eksik.length) return 0;
        const nolar = await bosEgzersizNo(eksik.length);
        for (let i = 0; i < eksik.length; i++) {
            await Egzersiz.collection.updateOne({ _id: eksik[i]._id }, { $set: { egzersizNo: nolar[i] } });
        }
        return eksik.length;
    });
}

module.exports = { bosEgzersizNo, sirayla, numaralariTamamla };
