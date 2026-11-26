// v5.0.0.4: Not Defteri (yalniz admin) — bir sinifin bir dersteki not listesi.
//   Notlar: s1, s2 (sinav), p1, p2 (proje), d1–d3 (ders etkinliklerine katilim). Bos = null.
//   Hesap: services/notHesap.js (e-Okul formulu; bos sinav/DEK 0 sayilir).
const mongoose = require('mongoose');

const NotSchema = new mongoose.Schema({
    s1: { type: Number, default: null }, s2: { type: Number, default: null },
    p1: { type: Number, default: null }, p2: { type: Number, default: null },
    d1: { type: Number, default: null }, d2: { type: Number, default: null }, d3: { type: Number, default: null }
}, { _id: false });

const OgrenciSchema = new mongoose.Schema({
    okulNo: { type: String, default: '' },
    ad: { type: String, required: true },
    n: { type: NotSchema, default: function () { return {}; } }
});

const NotDefteriSchema = new mongoose.Schema({
    sinif: { type: String, required: true },     // "5A"
    ders: { type: String, required: true },      // "Matematik"
    donem: { type: String, default: '' },        // istege bagli: "2025-2026 / 1. Dönem"
    sinavSayisi: { type: Number, default: 2 },   // 1–2
    dekSayisi: { type: Number, default: 3 },     // 1–3 (haftalik ders saati 2 ve alti: 2, fazlasi: 3)
    projeSayisi: { type: Number, default: 2 },   // 0–2 (yalniz girilen proje hesaba katilir)
    ogrenciler: [OgrenciSchema],
    olusturma: { type: Date, default: Date.now },
    guncelleme: { type: Date, default: Date.now }
});

module.exports = mongoose.model('NotDefteri', NotDefteriSchema);
