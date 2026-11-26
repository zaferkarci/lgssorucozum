// routes/notDefteri.js — v5.0.0.4: Not Defteri (yalniz admin, bireysel kullanim)
//   Siniflarin not listeleri: Excel'den ice aktarma, hucre hucre not girisi, e-Okul formuluyle puan, Excel'e aktarma.
//   Ogrenci adlari ve notlari kisisel veridir: tum uclar adminKontrol arkasindadir.
const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx');
const NotDefteri = require('../models/NotDefteri');
const notHesap = require('../services/notHesap');

const yukle = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: function (req, file, cb) { cb(null, /\.(xlsx|xls)$/i.test(file.originalname)); }
});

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

function sinirla(v, enAz, enCok, vars) { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(enCok, Math.max(enAz, n)) : vars; }
function defterJson(d) {
    return {
        _id: String(d._id), sinif: d.sinif, ders: d.ders, donem: d.donem || '',
        sinavSayisi: d.sinavSayisi, dekSayisi: d.dekSayisi, projeSayisi: d.projeSayisi,
        ogrenciler: (d.ogrenciler || []).map(function (o) {
            const n = {}; notHesap.ALANLAR.forEach(function (a) { n[a] = (o.n && o.n[a] != null) ? o.n[a] : null; });
            return { _id: String(o._id), okulNo: o.okulNo || '', ad: o.ad, n: n };
        })
    };
}
// Sayfadaki hesap, sunucudakiyle birebir ayni olsun diye services/notHesap.js tarayiciya oldugu gibi verilir
let _hesapKaynak = null;
function hesapKaynak() {
    if (_hesapKaynak === null) _hesapKaynak = require('fs').readFileSync(require('path').join(__dirname, '..', 'services', 'notHesap.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
    return _hesapKaynak;
}
function ozet(d) { return { _id: String(d._id), sinif: d.sinif, ders: d.ders, sayi: (d.ogrenciler || []).length }; }

router.get('/admin/not-defteri', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const tum = await NotDefteri.find({}).sort({ sinif: 1, ders: 1 });
        let secili = tum.find(function (d) { return String(d._id) === String(req.query.d || ''); }) || tum[0] || null;
        res.render('admin-not-defteri', { liste: tum.map(ozet), defter: secili ? defterJson(secili) : null, hesapKaynak: hesapKaynak() });
    } catch (err) {
        console.error('[not-defteri]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});

// Excel'den ice aktar: her sayfa bir sinif. Ayni sinif+ders varsa BIRLESTIRIR:
//   okul no (yoksa ad) eslesen ogrencinin dosyadaki DOLU notlari yazilir, bos hucreler mevcut notu silmez;
//   yeni ogrenciler eklenir, dosyada olmayan ogrenciler silinmez.
router.post('/admin/not-defteri/ice-aktar', yukle.single('dosya'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file) return res.status(400).json({ hata: 'Excel dosyası seçilmedi (.xlsx / .xls, en çok 5 MB).' });
        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sonuc = [];
        for (const sayfaAdi of wb.SheetNames) {
            const satirlar = XLSX.utils.sheet_to_json(wb.Sheets[sayfaAdi], { header: 1, defval: null, raw: true });
            // Basliklari bul: "Adı Soyadı" iceren satir
            const bi = satirlar.findIndex(function (r) { return (r || []).some(function (c) { return /ad[ıi]\s*soyad[ıi]/i.test(String(c || '')); }); });
            if (bi < 0) continue;
            const ust = satirlar.slice(0, bi).reduce(function (a, r) { return a.concat(r || []); }, []);
            const etiketSonrasi = function (re) { const i = ust.findIndex(function (c) { return re.test(String(c || '')); }); if (i < 0) return ''; for (let j = i + 1; j < ust.length; j++) if (ust[j] != null && String(ust[j]).trim()) return String(ust[j]).trim(); return ''; };
            const ders = etiketSonrasi(/ders\s*ad/i) || 'Ders';
            const sinif = etiketSonrasi(/s[ıi]n[ıi]f/i) || sayfaAdi;
            const b = satirlar[bi].map(function (c) { return String(c || '').toLowerCase().replace(/\s+/g, ''); });
            const sutun = function (re) { return b.findIndex(function (c) { return re.test(c); }); };
            const kNo = sutun(/okulno/), kAd = sutun(/ad[ıi]soyad[ıi]/);
            const k = {
                s1: sutun(/^1\.?s[ıi]nav/), s2: sutun(/^2\.?s[ıi]nav/),
                p1: sutun(/^1\.?proje/), p2: sutun(/^2\.?proje/),
                d1: sutun(/^1\.?dersEt/i), d2: sutun(/^2\.?dersEt/i), d3: sutun(/^3\.?dersEt/i)
            };
            ['d1', 'd2', 'd3'].forEach(function (a, i) { if (k[a] < 0) k[a] = sutun(new RegExp('^' + (i + 1) + '\\.?(ders|dek|performans)')); });
            const ogr = [];
            for (let i = bi + 1; i < satirlar.length; i++) {
                const r = satirlar[i] || [];
                const ad = kAd >= 0 && r[kAd] != null ? String(r[kAd]).replace(/\s+/g, ' ').trim() : '';
                if (!ad || ad.length > 80 || /^•/.test(ad)) continue;
                const n = {};
                Object.keys(k).forEach(function (a) { if (k[a] >= 0) { const v = notHesap.degerAl(r[k[a]]); if (!v.hata) n[a] = v.deger; } });
                ogr.push({ okulNo: kNo >= 0 && r[kNo] != null ? String(r[kNo]).trim() : '', ad: ad, n: n });
            }
            if (!ogr.length) continue;
            let d = await NotDefteri.findOne({ sinif: sinif, ders: ders });
            let yeni = 0, guncel = 0;
            if (!d) {
                // Secmeli dersler haftada 2 saat → 2 DEK (bos 3. DEK 0 sayilip puani dusurmesin). Ayarlardan degistirilebilir.
                d = new NotDefteri({ sinif: sinif, ders: ders, ogrenciler: ogr, dekSayisi: /se[çc]meli/i.test(ders) ? 2 : 3 });
                yeni = ogr.length;
            } else {
                ogr.forEach(function (o) {
                    const m = d.ogrenciler.find(function (x) { return (o.okulNo && x.okulNo === o.okulNo) || (!o.okulNo && x.ad === o.ad); });
                    if (m) {
                        m.ad = o.ad; if (o.okulNo) m.okulNo = o.okulNo;
                        Object.keys(o.n).forEach(function (a) { if (o.n[a] != null) m.n[a] = o.n[a]; });
                        guncel++;
                    } else { d.ogrenciler.push(o); yeni++; }
                });
                d.markModified('ogrenciler');
            }
            d.guncelleme = new Date();
            await d.save();
            sonuc.push({ _id: String(d._id), sinif: sinif, ders: ders, yeni: yeni, guncel: guncel });
        }
        if (!sonuc.length) return res.status(400).json({ hata: 'Dosyada "Adı Soyadı" başlıklı bir öğrenci listesi bulunamadı.' });
        res.json({ ok: true, sonuc: sonuc });
    } catch (err) {
        console.error('[not-defteri ice-aktar]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

// Tek hucre: { d, o, alan, deger }
router.post('/admin/not-defteri/not', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const b = req.body || {};
        if (notHesap.ALANLAR.indexOf(b.alan) === -1) return res.status(400).json({ hata: 'Geçersiz sütun.' });
        const v = notHesap.degerAl(b.deger);
        if (v.hata) return res.status(400).json({ hata: v.hata });
        const d = await NotDefteri.findById(b.d);
        if (!d) return res.status(404).json({ hata: 'Liste bulunamadı.' });
        const o = d.ogrenciler.id(b.o);
        if (!o) return res.status(404).json({ hata: 'Öğrenci bulunamadı.' });
        if (!o.n) o.n = {};
        o.n[b.alan] = v.deger;
        d.markModified('ogrenciler'); d.guncelleme = new Date();
        await d.save();
        res.json({ ok: true, deger: v.deger, hesap: notHesap.hesapla(o.n, d, notHesap.sinifDurumu(d.ogrenciler, d)) });
    } catch (err) {
        console.error('[not-defteri not]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

router.post('/admin/not-defteri/ayar', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const b = req.body || {};
        const d = await NotDefteri.findById(b.d);
        if (!d) return res.status(404).json({ hata: 'Liste bulunamadı.' });
        d.sinavSayisi = sinirla(b.sinavSayisi, 1, 2, d.sinavSayisi);
        d.dekSayisi = sinirla(b.dekSayisi, 1, 3, d.dekSayisi);
        d.projeSayisi = sinirla(b.projeSayisi, 0, 2, d.projeSayisi);
        if (typeof b.sinif === 'string' && b.sinif.trim()) d.sinif = b.sinif.trim().slice(0, 20);
        if (typeof b.ders === 'string' && b.ders.trim()) d.ders = b.ders.trim().slice(0, 80);
        if (typeof b.donem === 'string') d.donem = b.donem.trim().slice(0, 60);
        d.guncelleme = new Date();
        await d.save();
        res.json({ ok: true, defter: defterJson(d) });
    } catch (err) { res.status(500).json({ hata: err.message }); }
});

router.post('/admin/not-defteri/yeni', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const b = req.body || {};
        const sinif = String(b.sinif || '').trim().slice(0, 20), ders = String(b.ders || '').trim().slice(0, 80);
        if (!sinif || !ders) return res.status(400).json({ hata: 'Sınıf ve ders adı gerekli.' });
        const d = await new NotDefteri({ sinif: sinif, ders: ders }).save();
        res.json({ ok: true, _id: String(d._id) });
    } catch (err) { res.status(500).json({ hata: err.message }); }
});

router.post('/admin/not-defteri/ogrenci-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const b = req.body || {};
        const ad = String(b.ad || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!ad) return res.status(400).json({ hata: 'Öğrenci adı gerekli.' });
        const d = await NotDefteri.findById(b.d);
        if (!d) return res.status(404).json({ hata: 'Liste bulunamadı.' });
        d.ogrenciler.push({ okulNo: String(b.okulNo || '').trim().slice(0, 12), ad: ad, n: {} });
        d.guncelleme = new Date();
        await d.save();
        res.json({ ok: true, defter: defterJson(d) });
    } catch (err) { res.status(500).json({ hata: err.message }); }
});

router.post('/admin/not-defteri/ogrenci-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const b = req.body || {};
        const d = await NotDefteri.findById(b.d);
        if (!d) return res.status(404).json({ hata: 'Liste bulunamadı.' });
        const o = d.ogrenciler.id(b.o);
        if (o) o.deleteOne();
        d.guncelleme = new Date();
        await d.save();
        res.json({ ok: true, defter: defterJson(d) });
    } catch (err) { res.status(500).json({ hata: err.message }); }
});

router.post('/admin/not-defteri/sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await NotDefteri.deleteOne({ _id: (req.body || {}).d });
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ hata: err.message }); }
});

// Excel'e aktar: tek liste (?d=) ya da tumu; degerler e-Okul formuluyle hesaplanmis olarak yazilir
router.get('/admin/not-defteri/excel', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const filtre = req.query.d ? { _id: req.query.d } : {};
        const defterler = await NotDefteri.find(filtre).sort({ sinif: 1, ders: 1 });
        if (!defterler.length) return res.status(404).send('Liste yok.');
        const wb = XLSX.utils.book_new();
        const turkce = function (a, b) { return a.localeCompare(b, 'tr'); };
        defterler.forEach(function (d) {
            const alanlar = notHesap.kullanilanAlanlar(d);
            const rows = [['Ders Adı:', d.ders, '', 'Sınıf:', d.sinif, d.donem || ''], [],
                ['Sıra', 'Okul No', 'Adı Soyadı'].concat(alanlar.map(function (a) { return notHesap.BASLIK[a]; }), ['Proje-Ders Etk. Ort.', 'Puanı'])];
            const durum = notHesap.sinifDurumu(d.ogrenciler, d);   // v5.0.1.1: sinifta hic girilmemis sinav hesap disi
            d.ogrenciler.slice().sort(function (a, b) { return turkce(a.ad, b.ad); }).forEach(function (o, i) {
                const h = notHesap.hesapla(o.n, d, durum);
                rows.push([i + 1, o.okulNo, o.ad].concat(alanlar.map(function (a) { return o.n && o.n[a] != null ? o.n[a] : null; }), [h.ara, h.puan]));
            });
            rows.push([]);
            rows.push(['• Puanı = (sınavlar + (Proje ort. + Ders Etk. ort.) / 2) / (sınav sayısı + 1); proje yoksa yalnız Ders Etk. ort. Boş sınav ve ders etkinliği notu 0 sayılır; sınıfta hiç notu girilmemiş sınav hesaba katılmaz.']);
            const ws = XLSX.utils.aoa_to_sheet(rows);
            ws['!cols'] = [{ wch: 5 }, { wch: 8 }, { wch: 28 }].concat(alanlar.map(function () { return { wch: 11 }; }), [{ wch: 12 }, { wch: 9 }]);
            XLSX.utils.book_append_sheet(wb, ws, (d.sinif + ' ' + d.ders).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31));
        });
        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        const ad = defterler.length === 1 ? ('Not_' + defterler[0].sinif + '_' + defterler[0].ders) : 'Not_Listeleri';
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(ad.replace(/\s+/g, '_') + '.xlsx'));
        res.send(buf);
    } catch (err) {
        console.error('[not-defteri excel]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});

module.exports = router;
