// v5.0.0.4: Etiket Yazdir (admin, bireysel kullanim) — A4 8'li etiket sayfasinin durumu.
//   Tek belge tutulur: hangi etiketler kullanildi + sayfa olculeri / kalibrasyon.
//   Gorseller sunucuya yuklenmez; yalniz admin'in tarayicisinda yazdirilir.
const mongoose = require('mongoose');

const EtiketSayfasiSchema = new mongoose.Schema({
    anahtar: { type: String, default: 'aktif', unique: true },
    kullanilan: { type: [Boolean], default: function () { return [false, false, false, false, false, false, false, false]; } },
    // Sayfa duzeni (mm). Varsayilan: A4, 2 x 4, 99,1 x 67,7 mm (L7165 standardi)
    ayar: {
        sutun: { type: Number, default: 2 },
        satir: { type: Number, default: 4 },
        genislik: { type: Number, default: 99.1 },
        yukseklik: { type: Number, default: 67.7 },
        ustKenar: { type: Number, default: 13.1 },
        solKenar: { type: Number, default: 4.65 },
        yatayAralik: { type: Number, default: 2.5 },
        dikeyAralik: { type: Number, default: 0 },
        kaydirX: { type: Number, default: 0 },     // yazicinin kaymasini duzeltme (+ saga)
        kaydirY: { type: Number, default: 0 },     // (+ asagi)
        icBosluk: { type: Number, default: 2 }     // gorselin etiket kenarindan uzakligi
    },
    bitenSayfa: { type: Number, default: 0 },
    guncelleme: { type: Date, default: Date.now }
});

module.exports = mongoose.model('EtiketSayfasi', EtiketSayfasiSchema);
