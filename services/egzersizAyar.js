// services/egzersizAyar.js — v5.0.8.1: Egzersiz kimlere acik?
//   Demo hesaplar her zaman gorur. Ogrenciler, admin › Egzersizler sayfasindaki "Ogrencilere acik" anahtari
//   acilinca gorur (Ayar: egzersiz_ogrencilere_acik). Kod degisikligi gerekmez. Varsayilan: KAPALI.
const Ayar = require('../models/Ayar');
const ANAHTAR = 'egzersiz_ogrencilere_acik';
let _onbellek = null, _zaman = 0;

async function ogrencilereAcikMi() {
    if (_onbellek !== null && Date.now() - _zaman < 30000) return _onbellek;
    try {
        const a = await Ayar.findOne({ anahtar: ANAHTAR }).lean();
        _onbellek = !!(a && a.deger === true);
    } catch (e) { _onbellek = false; }
    _zaman = Date.now();
    return _onbellek;
}
async function ayarla(acik) {
    await Ayar.updateOne({ anahtar: ANAHTAR }, { $set: { deger: !!acik, guncelleme: new Date() } }, { upsert: true });
    _onbellek = !!acik; _zaman = Date.now();
}
// rol: 'demo' her zaman; 'ogrenci' yalniz acikken; digerleri hayir
async function erisimVar(rol) {
    if (rol === 'demo') return true;
    if (rol === 'ogrenci') return ogrencilereAcikMi();
    return false;
}
// Sayfalar (panel menusu) icin res.locals.egzersizOgrenciAcik
async function yerelDegisken(req, res, next) {
    try { res.locals.egzersizOgrenciAcik = await ogrencilereAcikMi(); } catch (e) { res.locals.egzersizOgrenciAcik = false; }
    next();
}

module.exports = { ogrencilereAcikMi, ayarla, erisimVar, yerelDegisken };
