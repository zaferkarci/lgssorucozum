const mongoose = require('mongoose');

// v5.0.8.0: Egzersiz maddesi (puansiz, kisa cevapli). Ayristirma: services/egzersizAyristir.js
//   duzen 'dizi'  : her parca bir hucre (71 72 73 [ ][ ][ ])
//   duzen 'satir' : metin ve kutular yan yana (36 ÷ 4 = [ ])
//   parcalar: { v: 'verilen metin' } ya da { k: 'kabul edilen cevap(lar), | ile' }
const EgzersizSchema = new mongoose.Schema({
    sinif:    { type: String, index: true },
    ders:     { type: String, default: 'Matematik' },
    konu:     { type: String, index: true },
    yonerge:  { type: String, default: '' },
    duzen:    { type: String, default: 'satir' },
    parcalar: [{ _id: false, v: String, k: String }],
    gorsel:   { type: String, default: '' },  // v5.0.8.2: istege bagli gorsel (PDF'ten kirpilip Cloudinary'ye yuklenen link)
    baslangicKademe: { type: Number, default: 1, min: 1, max: 5 }, // istatistik yokken zorluk kademesi
    durum:    { type: String, default: 'yayinda' },                 // 'yayinda' | 'taslak'
    olusturma:{ type: Date, default: Date.now }
});

module.exports = mongoose.model('Egzersiz', EgzersizSchema);
