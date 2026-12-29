const mongoose = require('mongoose');
const LX = require('../public/js/latex-duzelt').metin; // v5.0.12.0

const SoruSchema = new mongoose.Schema({
    soruNo: { type: Number, unique: true, sparse: true, index: true },
    sinif: String, ders: String, unite: String, konu: String,
    ogrenmeCiktisi: String, surecBileseni: String,
    // v5.0.12.0: metin alanlarinda LaTeX her yazimda temizlenir (\\frac -> \frac, gorunmez [FF]rac -> \frac).
    //   Setter; new Soru, create, insertMany, findByIdAndUpdate ve $set guncellemelerinin hepsinde calisir.
    soruOnculu1: { type: String, set: LX }, soruOnculu1Resmi: String,
    soruOnculu2: { type: String, set: LX }, soruOnculu2Resmi: String,
    soruOnculu3: { type: String, set: LX }, soruOnculu3Resmi: String,
    soruResmi: String, soruMetni: { type: String, set: LX },
    secenekler: [{ metin: { type: String, set: LX }, gorsel: String }],
    sikDizilimi: { type: String, default: 'yatay' }, // v4.17.28-2: varsayilan Yatay (Yan Yana) — eskiden 'dikey'
    durum: { type: String, default: 'taslak' },
    yayinTarih: { type: Date, default: null },
    tabloBaslik: [String],
    dogruCevapIndex: Number,
    // v5.0.0.0: Soru tipi — 'coktan' (varsayilan, eski sorular) | 'bosluk' | 'eslestirme'. Ayrinti: services/soruTipi.js
    tip: { type: String, default: 'coktan' },
    bosluklar: [{ _id: false, cevaplar: [String] }],   // bosluk: [[n]] yer tutucusunun kabul edilen cevaplari
    eslestirmeSol: [{ type: String, set: LX }],                           // eslestirme: sol ogeler
    eslestirmeSag: [{ type: String, set: LX }],                           // eslestirme: eslestirmeSag[i] = eslestirmeSol[i]'nin dogru esi; fazlasi celdirici
    dogruYanlis: [{ _id: false, metin: { type: String, set: LX }, dogru: Boolean }], // v5.0.0.3 dogruyanlis: ifade ve dogru mu
    cozulmeSayisi: { type: Number, default: 0 },
    dogruSayisi: { type: Number, default: 0 },
    ortalamaSure: { type: Number, default: 0 },
    hamPuan: { type: Number, default: null },
    zorlukKatsayisi: { type: Number, default: 3 },
    cozumSureleriTum: [Number],
    dogruCevapSureleri: [Number]
});

// Index — yayında soru filtresi + zorluk sıralaması
SoruSchema.index({ durum: 1, zorlukKatsayisi: 1 });

module.exports = mongoose.model('Soru', SoruSchema);
