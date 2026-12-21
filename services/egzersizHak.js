// services/egzersizHak.js — v5.0.8.0: Egzersiz gunluk hakki (TUM kullanicilar premium mantigiyla)
//   hak = max(2, floor(ortalama) + 1)  — premium ders hedefiyle ayni formul (services/gunlukHedef.js)
//   v5.0.9.5: ortalama, gunluk hedef karti gibi SON 30 GUN: son 30 gunde (dun dahil) cozulen egzersiz / gun sayisi;
//     gun sayisi = min(30, egzersize baslanan gunden dune kadar gecen gun) — hedef kartindaki "uyelik gunu" bolenin
//     egzersizdeki karsiligi (yeni baslayan haksiz dusuk ortalama almasin).
//   Bugunun cevaplari ortalamaya girmez: gun icinde hak kendi kendine buyumesin (ilk gun 2, sinirsiz olmasin).
const EgzersizKaydi = require('../models/EgzersizKaydi');
const { bugunBaslangic } = require('./aktivite');

const GUN_MS = 24 * 60 * 60 * 1000;
const MIN_HAK = 2;
const ARALIK_GUN = 30; // v5.0.9.5
const IST_MS = 3 * 60 * 60 * 1000;

function gunBaslangici(t) { // Istanbul gun baslangici (aktivite.bugunBaslangic ile ayni kural)
    const d = new Date(new Date(t).getTime() + IST_MS);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - IST_MS);
}
function hakHesapla(oncekiSayi, gunSayisi) {
    const ortalama = gunSayisi > 0 ? oncekiSayi / gunSayisi : 0;
    return { ortalama: Math.round(ortalama * 100) / 100, hak: Math.max(MIN_HAK, Math.floor(ortalama + 1e-9) + 1) };
}
async function egzersizHak(kullaniciAdi) {
    const bugun = bugunBaslangic();
    const aralikBas = new Date(bugun.getTime() - ARALIK_GUN * GUN_MS); // v5.0.9.5: son 30 gun (bugun haric)
    const [ilk, bugunSayi, oncekiSayi] = await Promise.all([
        EgzersizKaydi.findOne({ kullaniciAdi }, 'tarih').sort({ tarih: 1 }).lean(),
        EgzersizKaydi.countDocuments({ kullaniciAdi, tarih: { $gte: bugun } }),
        EgzersizKaydi.countDocuments({ kullaniciAdi, tarih: { $gte: aralikBas, $lt: bugun } })
    ]);
    let gunSayisi = 0;
    if (ilk && ilk.tarih && new Date(ilk.tarih) < bugun) gunSayisi = Math.min(ARALIK_GUN, Math.max(1, Math.round((bugun - gunBaslangici(ilk.tarih)) / GUN_MS)));
    const h = hakHesapla(oncekiSayi, gunSayisi);
    return { hak: h.hak, ortalama: h.ortalama, bugun: bugunSayi, kalan: Math.max(0, h.hak - bugunSayi), gunSayisi };
}

module.exports = { egzersizHak, hakHesapla, MIN_HAK, ARALIK_GUN };
