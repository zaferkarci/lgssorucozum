const mongoose = require('mongoose');

// v5.0.8.0: Ogrencinin egzersiz cevabi. CevapKaydi'ndan AYRI tutulur: puan, siralama, duello,
//   gunluk hedef ve dogru orani hesaplarina hic girmez.
const EgzersizKaydiSchema = new mongoose.Schema({
    kullaniciAdi: { type: String, index: true },
    egzersizId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Egzersiz', index: true },
    konu:         { type: String, default: '' },
    verilen:      [String],   // her kutuya yazilan
    kutuDogru:    [Boolean],
    tamDogru:     { type: Boolean, default: false },
    sure:         { type: Number, default: 0 }, // saniye (v5.0.9.1: sunucunun verdigi baslangictan olculur)
    zamanAsimi:   { type: Boolean, default: false }, // v5.0.9.1: 5 dk doldu → yanlis sayildi
    altin:        { type: Boolean, default: false }, // v5.0.9.3: bu cevap 1 altin kazandirdi (madde icin son sinif atlamadan beri ilk tam dogru)
    tarih:        { type: Date, default: Date.now, index: true }
});

module.exports = mongoose.model('EgzersizKaydi', EgzersizKaydiSchema);
