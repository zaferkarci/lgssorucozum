const mongoose = require('mongoose');

// v5.0.13.5: Maddesi henuz olmayan (onceden eklenen) egzersiz konulari. Asil konu adi her maddede (Egzersiz.konu) durur;
//   burasi yalniz "bos konu"yu secim listelerinde gostermek icindir. Konunun kimligi sinif + konu adidir.
const EgzersizKonuSchema = new mongoose.Schema({
    sinif:     { type: String, required: true },
    konu:      { type: String, required: true },
    olusturma: { type: Date, default: Date.now }
});
EgzersizKonuSchema.index({ sinif: 1, konu: 1 }, { unique: true });

module.exports = mongoose.model('EgzersizKonu', EgzersizKonuSchema);
