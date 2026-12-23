// routes/gorselliPdfYukle.js  —  v4.7.1  (ÇEKİRDEK)
// "Görselli PDF Yükle": mevcut PDF yükleme akışını AYNEN bırakır.
// Soru çıkarımı için mevcut  POST /pdf-analiz  (pdfyukle.js),
// kayıt için mevcut          POST /pdf-sorulari-kaydet  kullanılır.
// Bu dosyanın tek yeni sunucu işi: kırpılan görseli Cloudinary'ye yükleyip URL döndürmek.
const express = require('express');
const router  = express.Router();
const multer  = require('multer');
const { gorselYukle, gorselAdresiDuzenle } = require('../services/cloudinaryYukle');

// Kırpılan görseli multipart olarak alır (global express.json 100KB limitini baypas eder)
const gorselUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 }
});

// pdfyukle.js'teki ile birebir aynı session-aware admin kontrolü.
// (Mevcut dosya el değmesin diye kopyalandı; ortak servise almak istersen sonra refactor ederiz.)
function adminKontrol(req, res) {
    if (req.session && req.session.adminGirisli === true) return true;
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Basic ')) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Admin"');
        res.status(401).send('Giriş gerekli!');
        return false;
    }
    // v4.17.21: varsayilan sifre yok (services/adminYetki)
    if (require('../services/adminYetki').adminBasicDogruMu(authHeader)) {
        if (req.session) req.session.adminGirisli = true;
        return true;
    }
    res.status(401).send('Yetkisiz!');
    return false;
}

// Sayfayı aç
router.get('/admin/gorselli-pdf-yukle', (req, res) => {
    if (!adminKontrol(req, res)) return;
    res.render('gorselli-pdf-yukle');
});

// Kırpılan görseli Cloudinary'ye yükle → URL döndür (multipart: alan adı 'gorsel')
router.post('/gorselli-gorsel-yukle', gorselUpload.single('gorsel'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file || !req.file.buffer) return res.status(400).json({ hata: 'Görsel verisi gelmedi.' });
        const dataUri = 'data:' + (req.file.mimetype || 'image/png') + ';base64,' + req.file.buffer.toString('base64');
        // v4.17.28: Kesit yuksek cozunurlukte (ekran olceginin 2 veya 2,5 kati) cizildiyse dosya adi bunu tasir:
        //   hd_<rastgele>_d250 -> public/js/hd-gorsel.js gorseli ekranda eski boyutunda (piksel / 2,5) gosterir, keskin kalir.
        const yog = parseFloat(req.body && req.body.yogunluk);
        const secenek = {};
        if (yog === 2 || yog === 2.5) {
            secenek.publicId = 'hd_' + Date.now().toString(36) + require('crypto').randomBytes(4).toString('hex') + '_d' + Math.round(yog * 100);
        }
        // v4.17.33: kaydedilen adres beyaz zeminli (hd_ ise ayrica WebP/otomatik kalite) teslim edilir
        const url = gorselAdresiDuzenle(await gorselYukle(dataUri, 'lgs-sorular', secenek));
        res.json({ ok: true, url });
    } catch (err) {
        console.error('[Görselli PDF — Cloudinary yükleme]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

// ─── v5.0.7.0: YARIDA KALAN PDF'LER ─────────────────────────────────────────────
// Analizden sonra PDF (GridFS 'bekleyenPdf') ve sorular (models/BekleyenPdf) veritabaninda bekler.
// Her soru tek tek kaydedilir; butun sorular kaydedilince ya da cikarilinca PDF ve kayit silinir.
const mongoose = require('mongoose');
const Soru = require('../models/Soru');
const BekleyenPdf = require('../models/BekleyenPdf');
const { bosSoruNo } = require('../services/soruNo');

const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') cb(null, true);
        else cb(new Error('Sadece PDF dosyası kabul edilir.'));
    }
});
function kova() { return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'bekleyenPdf' }); }
function idGecerli(id) { return mongoose.Types.ObjectId.isValid(String(id || '')); }
const DURUMLAR = ['bekliyor', 'kaydediliyor', 'kaydedildi', 'cikarildi'];
function urlMu(v) { v = String(v == null ? '' : v).trim(); return /^https?:\/\//i.test(v) || v.charAt(0) === '/'; }
// Istemcinin gonderdigi soruyu (yalniz bilinen alanlar) temizle; sunucudaki _durum/_soruNo korunur
function soruTemiz(s) {
    s = s || {};
    const t = {};
    ['sinif', 'ders', 'unite', 'konu', 'soruOnculu1', 'soruOnculu2', 'soruOnculu3', 'soruMetni',
     'soruResmi', 'soruOnculu1Resmi', 'soruOnculu2Resmi', 'soruOnculu3Resmi', 'sikDizilimi'].forEach(a => {
        if (s[a] != null) t[a] = String(s[a]);
    });
    if (s.soruOnculu != null && t.soruOnculu1 == null) t.soruOnculu1 = String(s.soruOnculu);
    t.secenekler = (Array.isArray(s.secenekler) ? s.secenekler : []).slice(0, 4)
        .map(se => ({ metin: String((se && se.metin) || ''), gorsel: String((se && se.gorsel) || '') }));
    while (t.secenekler.length < 4) t.secenekler.push({ metin: '', gorsel: '' });
    const d = parseInt(s.dogruCevapIndex);
    t.dogruCevapIndex = (d >= 0 && d <= 3) ? d : null;
    if (s._sabitUnite) t._sabitUnite = true;
    if (s._sabitKonu) t._sabitKonu = true;
    return t;
}
// /pdf-sorulari-kaydet (routes/pdfyukle.js) ile ayni alan eslemesi; gorsel olmayan gorsel alanlari bosaltilir
function soruKaydi(s) {
    const g = v => (urlMu(v) ? String(v).trim() : '');
    return {
        sinif: s.sinif, ders: s.ders, konu: s.konu || '', unite: s.unite || '',
        soruOnculu1: s.soruOnculu1 || '', soruOnculu1Resmi: g(s.soruOnculu1Resmi),
        soruOnculu2: s.soruOnculu2 || '', soruOnculu2Resmi: g(s.soruOnculu2Resmi),
        soruOnculu3: s.soruOnculu3 || '', soruOnculu3Resmi: g(s.soruOnculu3Resmi),
        soruResmi: g(s.soruResmi), soruMetni: s.soruMetni,
        secenekler: (s.secenekler || []).map(se => ({ metin: se.metin || '', gorsel: g(se.gorsel) })),
        dogruCevapIndex: parseInt(s.dogruCevapIndex) >= 0 ? parseInt(s.dogruCevapIndex) : 0,
        sikDizilimi: ['dikey', 'yatay', 'ikili'].includes(s.sikDizilimi) ? s.sikDizilimi : 'yatay'
    };
}
function ozet(k) {
    const l = k.sorular || [];
    const say = d => l.filter(s => s && s._durum === d).length;
    const bekleyen = l.filter(s => !s || ['bekliyor', 'kaydediliyor'].includes(s._durum || 'bekliyor'));
    // v5.0.9.6: bekleyen sorularin sinif / ders / unite / konu ozeti (soruda yoksa ust formdaki deger)
    const u = k.ust || {};
    const enCok = (alan) => { const c = {}; bekleyen.forEach(s => { const v = String((s && s[alan]) || u[alan] || '').trim(); if (v) c[v] = (c[v] || 0) + 1; });
        return Object.keys(c).sort((a, b) => c[b] - c[a]); };
    const kg = {};
    bekleyen.forEach(s => { const un = String((s && s.unite) || u.unite || '').trim(), ko = String((s && s.konu) || u.konu || '').trim();
        const a = un + '||' + ko; kg[a] = kg[a] || { unite: un, konu: ko, n: 0 }; kg[a].n++; });
    return { id: String(k._id), ad: k.ad, boyut: k.boyut, olusturma: k.olusturma, guncelleme: k.guncelleme,
             toplam: l.length, kaydedilen: say('kaydedildi'), cikarilan: say('cikarildi'),
             kalan: bekleyen.length,
             siniflar: enCok('sinif'), dersler: enCok('ders'),
             konular: Object.values(kg).sort((a, b) => b.n - a.n) };
}
// Bekleyen soru kalmadiysa PDF'i ve kaydi sil. Doner: true = silindi (tamamlandi)
async function bittiyseSil(id) {
    const k = await BekleyenPdf.findById(id).lean();
    if (!k) return true;
    if (ozet(k).kalan > 0) return false;
    if (k.pdfId) { try { await kova().delete(k.pdfId); } catch (e) { console.error('[bekleyen-pdf sil]', e.message); } }
    await BekleyenPdf.deleteOne({ _id: id });
    return true;
}

// Liste
router.get('/admin/bekleyen-pdf', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const l = await BekleyenPdf.find({ tur: { $ne: 'egzersiz' } }, 'ad boyut olusturma guncelleme ust sorular._durum sorular.sinif sorular.ders sorular.unite sorular.konu').sort({ guncelleme: -1 }).lean(); // v5.0.8.3: egzersiz PDF'leri kendi sayfasinda
        res.json({ ok: true, liste: l.map(ozet) });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

// Olustur: multipart 'pdf' + 'veri' (JSON: { ust, sorular })
router.post('/admin/bekleyen-pdf', pdfUpload.single('pdf'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file || !req.file.buffer) return res.status(400).json({ hata: 'PDF gelmedi.' });
        const veri = JSON.parse((req.body && req.body.veri) || '{}');
        const sorular = (Array.isArray(veri.sorular) ? veri.sorular : []).map(s => Object.assign(soruTemiz(s), { _durum: 'bekliyor' }));
        if (!sorular.length) return res.status(400).json({ hata: 'Soru yok.' });
        const ad = String(req.file.originalname || 'soru.pdf').slice(0, 200);
        const pdfId = await new Promise((coz, red) => {
            const ak = kova().openUploadStream(ad, { contentType: 'application/pdf' });
            ak.on('error', red);
            ak.on('finish', () => coz(ak.id));
            ak.end(req.file.buffer);
        });
        const u = veri.ust || {};
        const k = await BekleyenPdf.create({ ad, boyut: req.file.size, pdfId, sorular,
            ust: { sinif: String(u.sinif || ''), ders: String(u.ders || ''), unite: String(u.unite || ''), konu: String(u.konu || '') } });
        res.json({ ok: true, id: String(k._id) });
    } catch (e) {
        console.error('[bekleyen-pdf olustur]', e.message);
        res.status(500).json({ hata: e.message });
    }
});

// Ac (devam et)
router.get('/admin/bekleyen-pdf/:id', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!idGecerli(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
    const k = await BekleyenPdf.findById(req.params.id).lean();
    if (!k) return res.status(404).json({ hata: 'Bu PDF artık beklemede değil (tamamlanmış ya da silinmiş).' });
    res.json({ ok: true, kayit: { id: String(k._id), ad: k.ad, ust: k.ust || {}, sorular: k.sorular || [] } });
});

// PDF dosyasi (kirpma icin)
router.get('/admin/bekleyen-pdf/:id/pdf', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!idGecerli(req.params.id)) return res.status(404).end();
    const k = await BekleyenPdf.findById(req.params.id, 'pdfId').lean();
    if (!k || !k.pdfId) return res.status(404).end();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    kova().openDownloadStream(k.pdfId).on('error', () => { if (!res.headersSent) res.status(404); res.end(); }).pipe(res);
});

// Ara kayit: sorularin duzenlenmis hali (kaydedilmis / cikarilmis sorulara dokunulmaz)
router.post('/admin/bekleyen-pdf/:id/sorular', express.json({ limit: '2mb' }), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!idGecerli(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
        const k = await BekleyenPdf.findById(req.params.id);
        if (!k) return res.status(404).json({ hata: 'Bulunamadı.' });
        const gelen = Array.isArray(req.body && req.body.sorular) ? req.body.sorular : [];
        const yeni = (k.sorular || []).map((eski, i) => {
            const d = (eski && eski._durum) || 'bekliyor';
            if (d !== 'bekliyor' || !gelen[i]) return eski;
            return Object.assign(soruTemiz(gelen[i]), { _durum: 'bekliyor' });
        });
        k.sorular = yeni; k.guncelleme = new Date(); k.markModified('sorular');
        await k.save();
        res.json({ ok: true });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

// Tek soruyu kaydet (body: { soru }) — tekrar gonderilirse ikinci kez eklemez
router.post('/admin/bekleyen-pdf/:id/kaydet/:i', express.json({ limit: '2mb' }), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const i = parseInt(req.params.i);
    const id = req.params.id;
    if (!idGecerli(id) || !(i >= 0)) return res.status(404).json({ hata: 'Bulunamadı.' });
    const yol = 'sorular.' + i;
    try {
        const s = soruTemiz(req.body && req.body.soru);
        if (!String(s.soruMetni || '').trim() && !s.soruResmi) return res.status(400).json({ hata: 'Soru metni boş.' });
        // Kilitle: yalniz 'bekliyor' durumundaki soru kaydedilir
        const kilit = await BekleyenPdf.updateOne({ _id: id, [yol + '._durum']: 'bekliyor' },
            { $set: { [yol]: Object.assign({}, s, { _durum: 'kaydediliyor' }), guncelleme: new Date() } });
        if (!kilit.modifiedCount) {
            const k = await BekleyenPdf.findById(id).lean();
            if (!k) return res.status(404).json({ hata: 'Bu PDF artık beklemede değil.' });
            const m = (k.sorular || [])[i];
            if (m && m._durum === 'kaydedildi') return res.json({ ok: true, soruNo: m._soruNo, zatenVardi: true, durum: ozet(k) });
            return res.status(409).json({ hata: 'Bu soru şu an kaydedilemez (durum: ' + ((m && m._durum) || 'yok') + ').' });
        }
        let soruNo;
        try {
            const kayit = soruKaydi(s);
            [soruNo] = await bosSoruNo(1);
            kayit.soruNo = soruNo;
            await Soru.create(kayit);
        } catch (e) {
            await BekleyenPdf.updateOne({ _id: id }, { $set: { [yol + '._durum']: 'bekliyor' } });
            throw e;
        }
        await BekleyenPdf.updateOne({ _id: id }, { $set: { [yol + '._durum']: 'kaydedildi', [yol + '._soruNo']: soruNo, guncelleme: new Date() } });
        const k = await BekleyenPdf.findById(id).lean();
        const durum = k ? ozet(k) : null;
        const tamamlandi = await bittiyseSil(id);
        res.json({ ok: true, soruNo, durum, tamamlandi });
    } catch (e) {
        console.error('[bekleyen-pdf kaydet]', e.message);
        res.status(500).json({ hata: e.message });
    }
});

// Soruyu cikar (eklenmeyecek) / geri al
router.post('/admin/bekleyen-pdf/:id/cikar/:i', express.json(), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const i = parseInt(req.params.i), id = req.params.id;
    if (!idGecerli(id) || !(i >= 0)) return res.status(404).json({ hata: 'Bulunamadı.' });
    try {
        const geri = !!(req.body && req.body.geri);
        const yol = 'sorular.' + i + '._durum';
        const r = await BekleyenPdf.updateOne({ _id: id, [yol]: geri ? 'cikarildi' : 'bekliyor' },
            { $set: { [yol]: geri ? 'bekliyor' : 'cikarildi', guncelleme: new Date() } });
        if (!r.modifiedCount) return res.status(409).json({ hata: 'Durum değiştirilemedi.' });
        const tamamlandi = geri ? false : await bittiyseSil(id);
        res.json({ ok: true, tamamlandi });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

// Bekleyen PDF'i tamamen sil (kaydedilmis sorular yerinde kalir)
router.post('/admin/bekleyen-pdf/:id/sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!idGecerli(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
    try {
        const k = await BekleyenPdf.findById(req.params.id, 'pdfId').lean();
        if (k && k.pdfId) { try { await kova().delete(k.pdfId); } catch (e) { console.error('[bekleyen-pdf sil]', e.message); } }
        await BekleyenPdf.deleteOne({ _id: req.params.id });
        res.json({ ok: true });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

module.exports = router;
