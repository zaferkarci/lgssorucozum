const mongoose = require('mongoose');

// v5.0.7.0: Gorselli PDF Yukle — yarida kalan PDF'ler.
//   Analizden sonra sorular (duzenlenmis hali) ve PDF dosyasi veritabaninda bekler; sayfa yeniden acilinca
//   kalan sorulara devam edilir. Her soru tek tek kaydedilir (durum 'kaydedildi'). Butun sorular kaydedilince
//   ya da cikarilinca kayit ve PDF (GridFS 'bekleyenPdf' kovasi) silinir.
//   PDF, 16 MB belge sinirina takilmamak icin GridFS'te durur (20 MB'a kadar).
const BekleyenPdfSchema = new mongoose.Schema({
    ad:        { type: String, default: '' },     // PDF dosya adi
    tur:       { type: String, default: '' },     // v5.0.8.3: '' = Gorselli PDF (soru), 'egzersiz' = Egzersiz PDF Yukle
    boyut:     { type: Number, default: 0 },      // bayt
    pdfId:     { type: mongoose.Schema.Types.ObjectId, default: null }, // GridFS dosya id
    ust:       { type: mongoose.Schema.Types.Mixed, default: {} },      // { sinif, ders, unite, konu } ust form
    // sorular[i]: analizden gelen soru alanlari + _durum: 'bekliyor' | 'kaydedildi' | 'cikarildi', _soruNo
    sorular:   { type: [mongoose.Schema.Types.Mixed], default: [] },
    olusturma: { type: Date, default: Date.now },
    guncelleme:{ type: Date, default: Date.now }
}, { minimize: false });

module.exports = mongoose.model('BekleyenPdf', BekleyenPdfSchema);
