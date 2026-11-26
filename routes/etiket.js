// routes/etiket.js — v5.0.0.4: Etiket Yazdir (yalniz admin, bireysel kullanim)
//   A4 8'li hazir etiket sayfasinda kullanilan etiketleri isaretler; yazdirirken o alanlara hicbir sey basilmaz.
//   Gorseller sunucuya gonderilmez (tarayicida kalir). Sunucu yalniz sayfa durumunu ve olculeri saklar.
const express = require('express');
const router = express.Router();
const EtiketSayfasi = require('../models/EtiketSayfasi');

// gorselliPdfYukle.js'teki ile ayni session-aware admin kontrolu
function adminKontrol(req, res) {
    if (req.session && req.session.adminGirisli === true) return true;
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Basic ')) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Admin"');
        res.status(401).send('Giriş gerekli!');
        return false;
    }
    if (require('../services/adminYetki').adminBasicDogruMu(authHeader)) {
        if (req.session) req.session.adminGirisli = true;
        return true;
    }
    res.status(401).send('Yetkisiz!');
    return false;
}

async function aktifSayfa() {
    let d = await EtiketSayfasi.findOne({ anahtar: 'aktif' });
    if (!d) d = await new EtiketSayfasi({ anahtar: 'aktif' }).save();
    return d;
}
function sayi(v, enAz, enCok, vars) {
    const n = parseFloat(v);
    return Number.isFinite(n) ? Math.min(enCok, Math.max(enAz, n)) : vars;
}
function durumJson(d) {
    const a = d.ayar || {};
    return {
        kullanilan: d.kullanilan, bitenSayfa: d.bitenSayfa || 0,
        ayar: { sutun: a.sutun, satir: a.satir, genislik: a.genislik, yukseklik: a.yukseklik, ustKenar: a.ustKenar,
                solKenar: a.solKenar, yatayAralik: a.yatayAralik, dikeyAralik: a.dikeyAralik,
                kaydirX: a.kaydirX, kaydirY: a.kaydirY, icBosluk: a.icBosluk }
    };
}

router.get('/admin/etiket', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const d = await aktifSayfa();
        res.render('admin-etiket', { durum: durumJson(d) });
    } catch (err) {
        console.error('[etiket]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});

// Durumu kaydet: { kullanilan:[bool…], ayar:{…} } ya da { islem:'yeni-sayfa' }
router.post('/admin/etiket/kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const d = await aktifSayfa();
        const b = req.body || {};
        if (b.ayar && typeof b.ayar === 'object') {
            const a = d.ayar || {}, y = b.ayar;
            d.ayar = {
                sutun: Math.round(sayi(y.sutun, 1, 6, a.sutun)),
                satir: Math.round(sayi(y.satir, 1, 12, a.satir)),
                genislik: sayi(y.genislik, 10, 210, a.genislik),
                yukseklik: sayi(y.yukseklik, 10, 297, a.yukseklik),
                ustKenar: sayi(y.ustKenar, 0, 100, a.ustKenar),
                solKenar: sayi(y.solKenar, 0, 100, a.solKenar),
                yatayAralik: sayi(y.yatayAralik, 0, 50, a.yatayAralik),
                dikeyAralik: sayi(y.dikeyAralik, 0, 50, a.dikeyAralik),
                kaydirX: sayi(y.kaydirX, -15, 15, a.kaydirX),
                kaydirY: sayi(y.kaydirY, -15, 15, a.kaydirY),
                icBosluk: sayi(y.icBosluk, 0, 15, a.icBosluk)
            };
        }
        const adet = d.ayar.sutun * d.ayar.satir;
        if (b.islem === 'yeni-sayfa') {
            d.kullanilan = new Array(adet).fill(false);
            d.bitenSayfa = (d.bitenSayfa || 0) + 1;
        } else if (Array.isArray(b.kullanilan)) {
            d.kullanilan = Array.from({ length: adet }, function (_, i) { return b.kullanilan[i] === true; });
        } else if ((d.kullanilan || []).length !== adet) {
            d.kullanilan = Array.from({ length: adet }, function (_, i) { return !!(d.kullanilan || [])[i]; });
        }
        d.guncelleme = new Date();
        d.markModified('kullanilan'); d.markModified('ayar');
        await d.save();
        res.json({ ok: true, durum: durumJson(d) });
    } catch (err) {
        console.error('[etiket kaydet]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

module.exports = router;
