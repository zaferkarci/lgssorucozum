const mongoose = require('mongoose');

const SoruSchema = new mongoose.Schema({
    soruNo: { type: Number, unique: true, sparse: true, index: true },
    sinif: String, ders: String, unite: String, konu: String,
    ogrenmeCiktisi: String, surecBileseni: String,
    soruOnculu1: String, soruOnculu1Resmi: String,
    soruOnculu2: String, soruOnculu2Resmi: String,
    soruOnculu3: String, soruOnculu3Resmi: String,
    soruResmi: String, soruMetni: String,
    secenekler: [{ metin: String, gorsel: String }],
    sikDizilimi: { type: String, default: 'yatay' }, // v4.17.28-2: varsayilan Yatay (Yan Yana) — eskiden 'dikey'
    durum: { type: String, default: 'taslak' },
    yayinTarih: { type: Date, default: null },
    tabloBaslik: [String],
    dogruCevapIndex: Number,
    // v5.0.0.0: Soru tipi — 'coktan' (varsayilan, eski sorular) | 'bosluk' | 'eslestirme'. Ayrinti: services/soruTipi.js
    tip: { type: String, default: 'coktan' },
    bosluklar: [{ _id: false, cevaplar: [String] }],   // bosluk: [[n]] yer tutucusunun kabul edilen cevaplari
    eslestirmeSol: [String],                           // eslestirme: sol ogeler
    eslestirmeSag: [String],                           // eslestirme: eslestirmeSag[i] = eslestirmeSol[i]'nin dogru esi; fazlasi celdirici
    dogruYanlis: [{ _id: false, metin: String, dogru: Boolean }], // v5.0.0.3 dogruyanlis: ifade ve dogru mu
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
