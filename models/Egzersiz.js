const mongoose = require('mongoose');

// v5.0.8.0: Egzersiz maddesi (puansiz, kisa cevapli). Ayristirma: services/egzersizAyristir.js
//   duzen 'dizi'  : her parca bir hucre (71 72 73 [ ][ ][ ])
//   duzen 'satir' : metin ve kutular yan yana (36 ÷ 4 = [ ])
//   parcalar: { v: 'verilen metin' } ya da { k: 'kabul edilen cevap(lar), | ile' }
const EgzersizSchema = new mongoose.Schema({
    // v5.0.13.2: sira numarasi (1, 2, 3 ...) — Sorular'daki soruNo kurali (services/egzersizNo.js): en kucuk bos numara, silinen numara tekrar kullanilir
    egzersizNo: { type: Number, unique: true, sparse: true, index: true },
    sinif:    { type: String, index: true },
    ders:     { type: String, default: 'Matematik' },
    konu:     { type: String, index: true },
    yonerge:  { type: String, default: '' },
    duzen:    { type: String, default: 'satir' },
    parcalar: [{ _id: false, v: String, k: String }],
    gorsel:   { type: String, default: '' },  // v5.0.8.2: istege bagli gorsel (PDF'ten kirpilip Cloudinary'ye yuklenen link)
    baslangicKademe: { type: Number, default: 1, min: 1, max: 5 }, // istatistik yokken zorluk kademesi
    durum:    { type: String, default: 'yayinda' },                 // 'yayinda' | 'taslak'
    // v5.0.9.2: hesaplanan zorluk (services/egzersizZorluk.js, her gece) — yalniz egzersizler arasinda; null = henuz hesaplanmadi
    zorluk:   { type: Number, default: null },
    ist:      { type: mongoose.Schema.Types.Mixed, default: null }, // { n, d, za, D, S, medyanKutuSure, kutu, guncelleme }
    olusturma:{ type: Date, default: Date.now }
});

module.exports = mongoose.model('Egzersiz', EgzersizSchema);
