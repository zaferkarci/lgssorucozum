// routes/egzersiz.js — v5.0.8.0: EGZERSIZ (puansiz kisa cevapli maddeler)
//   Admin : /admin/egzersiz (liste, tek tek ekle, toplu ekle, otomatik uret)
//   Ogrenci: /egzersiz/:kullaniciAdi (konu listesi + cozme ekrani)
//   Cevaplar models/EgzersizKaydi'na yazilir; puan, siralama, duello, gunluk hedef ve dogru orani
//   hesaplarina GIRMEZ. Gunluk hak: services/egzersizHak.js (premium formulu, tum zamanlar ortalamasi).
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Egzersiz = require('../models/Egzersiz');
const EgzersizKaydi = require('../models/EgzersizKaydi');
const Kullanici = require('../models/Kullanici');
const ayristir = require('../services/egzersizAyristir');
const { egzersizHak } = require('../services/egzersizHak');
const egzersizAyar = require('../services/egzersizAyar');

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
// Ogrenci kendi sayfasi; admin onizleme (kayit yazilmaz)
// v5.0.8.1: demo her zaman; ogrenci yalniz "Ogrencilere acik" iken (services/egzersizAyar.js)
async function ogrenciKontrol(req, res, next) {
    const s = req.session || {};
    if (s.adminGirisli === true && s.kullaniciAdi !== req.params.kullaniciAdi) { req.adminGorunum = true; return next(); }
    if (!(s.kullaniciAdi && s.kullaniciAdi === req.params.kullaniciAdi)) return res.redirect('/');
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: s.kullaniciAdi }, 'rol').lean();
        if (k && await egzersizAyar.erisimVar(k.rol)) return next();
    } catch (e) { console.error('[egzersiz erisim]', e.message); }
    if (req.method === 'GET' && !req.path.endsWith('/sonraki')) return res.redirect('/panel/' + encodeURIComponent(s.kullaniciAdi));
    return res.status(403).json({ hata: 'Egzersiz şu an kapalı.' });
}
let _ayristirKaynak = null;
function ayristirKaynak() {
    if (_ayristirKaynak === null) _ayristirKaynak = require('fs').readFileSync(require('path').join(__dirname, '..', 'services', 'egzersizAyristir.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
    return _ayristirKaynak;
}
const DERSLER = ['Matematik', 'Türkçe', 'Fen Bilimleri', 'T.C. İnkılâp Tarihi', 'İngilizce', 'Din Kültürü', 'Hayat Bilgisi', 'Sosyal Bilgiler'];
function ustBilgi(b) {
    const k = parseInt(b.kademe, 10);
    return {
        sinif: String(b.sinif || '').trim(), ders: String(b.ders || 'Matematik').trim(),
        konu: String(b.konu || '').trim().slice(0, 120), yonerge: String(b.yonerge || '').trim().slice(0, 300),
        baslangicKademe: (k >= 1 && k <= 5) ? k : 1, durum: b.durum === 'taslak' ? 'taslak' : 'yayinda'
    };
}
function maddeJson(m) {
    return { _id: String(m._id), sinif: m.sinif, ders: m.ders, konu: m.konu, yonerge: m.yonerge, duzen: m.duzen,
             parcalar: (m.parcalar || []).map(p => (p.k != null ? { k: p.k } : { v: p.v })),
             baslangicKademe: m.baslangicKademe || 1, durum: m.durum || 'yayinda', satir: ayristir.satiraCevir(m) };
}

// ─── ADMIN ───────────────────────────────────────────────────────────────────
router.get('/admin/egzersiz', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const maddeler = await Egzersiz.find({}).sort({ sinif: 1, konu: 1, baslangicKademe: 1, olusturma: 1 }).lean();
        const sayim = await EgzersizKaydi.aggregate([{ $group: { _id: '$egzersizId', n: { $sum: 1 }, d: { $sum: { $cond: ['$tamDogru', 1, 0] } } } }]);
        const ist = {}; sayim.forEach(s => { ist[String(s._id)] = { n: s.n, d: s.d }; });
        const ogrencilereAcik = await egzersizAyar.ogrencilereAcikMi();
        res.render('admin-egzersiz', { ogrencilereAcik, maddeler: maddeler.map(m => Object.assign(maddeJson(m), { ist: ist[String(m._id)] || { n: 0, d: 0 } })), dersler: DERSLER, ayristirKaynak: ayristirKaynak() });
    } catch (e) { console.error('[admin egzersiz]', e.message); res.status(500).send('Hata: ' + e.message); }
});

// Toplu (ve tek) ekleme: { sinif, ders, konu, yonerge, kademe, durum, satirlar: [..] }
router.post('/admin/egzersiz/kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const u = ustBilgi(req.body || {});
        if (!u.sinif || !u.konu) return res.status(400).json({ hata: 'Sınıf ve konu gerekli.' });
        const satirlar = Array.isArray(req.body.satirlar) ? req.body.satirlar : [];
        const sonuc = satirlar.map(s => ayristir.satirAyristir(s)).filter(Boolean);
        const hatali = sonuc.map((r, i) => (r.ok ? null : (i + 1) + '. satır: ' + r.hata)).filter(Boolean);
        if (hatali.length) return res.status(400).json({ hata: 'Hatalı satır var:\n' + hatali.join('\n') });
        if (!sonuc.length) return res.status(400).json({ hata: 'Kaydedilecek madde yok.' });
        if (sonuc.length > 500) return res.status(400).json({ hata: 'Tek seferde en çok 500 madde.' });
        const docs = sonuc.map((r, i) => Object.assign({}, u, { duzen: r.duzen, parcalar: r.parcalar, olusturma: new Date(Date.now() + i) }));
        await Egzersiz.insertMany(docs);
        res.json({ ok: true, eklenen: docs.length });
    } catch (e) { console.error('[egzersiz kaydet]', e.message); res.status(500).json({ hata: e.message }); }
});

// v5.0.8.1: "Ogrencilere acik" anahtari
router.post('/admin/egzersiz/ayar', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await egzersizAyar.ayarla(req.body && req.body.ogrencilereAcik === true);
        res.json({ ok: true, ogrencilereAcik: await egzersizAyar.ogrencilereAcikMi() });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

router.post('/admin/egzersiz/:id/guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
        const u = ustBilgi(req.body || {});
        if (!u.sinif || !u.konu) return res.status(400).json({ hata: 'Sınıf ve konu gerekli.' });
        const r = ayristir.satirAyristir(req.body.satir);
        if (!r || !r.ok) return res.status(400).json({ hata: (r && r.hata) || 'Madde boş.' });
        const g = await Egzersiz.updateOne({ _id: req.params.id }, { $set: Object.assign({}, u, { duzen: r.duzen, parcalar: r.parcalar }) });
        if (!g.matchedCount) return res.status(404).json({ hata: 'Bulunamadı.' });
        res.json({ ok: true });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

router.post('/admin/egzersiz/sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const ids = (Array.isArray(req.body && req.body.ids) ? req.body.ids : []).filter(i => mongoose.Types.ObjectId.isValid(i));
        if (!ids.length) return res.status(400).json({ hata: 'Seçili madde yok.' });
        const r = await Egzersiz.deleteMany({ _id: { $in: ids } });
        res.json({ ok: true, silinen: r.deletedCount });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

router.post('/admin/egzersiz/durum', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const ids = (Array.isArray(req.body && req.body.ids) ? req.body.ids : []).filter(i => mongoose.Types.ObjectId.isValid(i));
        const durum = req.body.durum === 'taslak' ? 'taslak' : 'yayinda';
        if (!ids.length) return res.status(400).json({ hata: 'Seçili madde yok.' });
        const r = await Egzersiz.updateMany({ _id: { $in: ids } }, { $set: { durum } });
        res.json({ ok: true, degisen: r.modifiedCount });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

// ─── OGRENCI ─────────────────────────────────────────────────────────────────
// Ogrenciye giden madde: cevaplar GIZLI; her kutu icin yalniz tip (sayi klavyesi icin)
function ogrenciMadde(m) {
    return { _id: String(m._id), konu: m.konu, yonerge: m.yonerge, duzen: m.duzen, kademe: m.baslangicKademe || 1,
             parcalar: (m.parcalar || []).map(p => {
                 if (p.k == null) return { v: p.v };
                 const sayisal = String(p.k).split('|').every(a => /^\d+([.,]\d+)?$/.test(a.trim()));
                 return { k: true, tip: sayisal ? 'sayi' : 'metin' };
             }) };
}
// Siradaki madde (v5.0.8.0 basit sira): hic denenmemisler kolaydan zora (baslangic kademesi, eklenis sirasi);
//   bitince tam dogru yapilamamislar, en uzun suredir denenmeyenden baslayarak tekrar gelir.
async function siradaki(kullaniciAdi, sinif, konu) {
    const maddeler = await Egzersiz.find({ sinif: String(sinif), konu, durum: 'yayinda' }).sort({ baslangicKademe: 1, olusturma: 1 }).lean();
    if (!maddeler.length) return { madde: null, toplam: 0, tamam: 0 };
    const kayitlar = await EgzersizKaydi.find({ kullaniciAdi, egzersizId: { $in: maddeler.map(m => m._id) } }, 'egzersizId tamDogru tarih').lean();
    const tam = new Set(), son = {};
    kayitlar.forEach(k => { const id = String(k.egzersizId); if (k.tamDogru) tam.add(id); const t = new Date(k.tarih).getTime(); if (!son[id] || t > son[id]) son[id] = t; });
    let m = maddeler.find(x => !son[String(x._id)]);
    if (!m) {
        const kalan = maddeler.filter(x => !tam.has(String(x._id))).sort((a, b) => son[String(a._id)] - son[String(b._id)]);
        m = kalan[0] || null;
    }
    return { madde: m, toplam: maddeler.length, tamam: maddeler.filter(x => tam.has(String(x._id))).length };
}

router.get('/egzersiz/:kullaniciAdi', ogrenciKontrol, async (req, res) => {
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi }, 'kullaniciAdi sinif rol').lean();
        if (!k) return res.status(404).send('Kullanıcı bulunamadı.');
        const sinif = String(k.sinif || '');
        const ozet = await Egzersiz.aggregate([{ $match: { sinif, durum: 'yayinda' } }, { $group: { _id: '$konu', ders: { $first: '$ders' }, n: { $sum: 1 }, ids: { $push: '$_id' } } }, { $sort: { _id: 1 } }]);
        const tumIds = [].concat(...ozet.map(o => o.ids));
        const tamlar = tumIds.length ? await EgzersizKaydi.distinct('egzersizId', { kullaniciAdi: k.kullaniciAdi, tamDogru: true, egzersizId: { $in: tumIds } }) : [];
        const tamSet = new Set(tamlar.map(String));
        const konular = ozet.map(o => ({ konu: o._id, ders: o.ders, toplam: o.n, tamam: o.ids.filter(i => tamSet.has(String(i))).length }));
        const hak = await egzersizHak(k.kullaniciAdi);
        res.render('egzersiz', { k, konular, hak, onizleme: !!req.adminGorunum });
    } catch (e) { console.error('[egzersiz]', e.message); res.status(500).send('Hata: ' + e.message); }
});

router.get('/egzersiz/:kullaniciAdi/sonraki', ogrenciKontrol, async (req, res) => {
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi }, 'kullaniciAdi sinif').lean();
        if (!k) return res.status(404).json({ hata: 'Kullanıcı bulunamadı.' });
        const konu = String(req.query.konu || '');
        const hak = await egzersizHak(k.kullaniciAdi);
        const s = await siradaki(k.kullaniciAdi, k.sinif, konu);
        res.json({ ok: true, hak, toplam: s.toplam, tamam: s.tamam, madde: s.madde ? ogrenciMadde(s.madde) : null });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

router.post('/egzersiz/:kullaniciAdi/cevap', ogrenciKontrol, async (req, res) => {
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi }, 'kullaniciAdi sinif rol').lean();
        if (!k) return res.status(404).json({ hata: 'Kullanıcı bulunamadı.' });
        const id = String((req.body && req.body.id) || '');
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ hata: 'Madde yok.' });
        const m = await Egzersiz.findOne({ _id: id, sinif: String(k.sinif), durum: 'yayinda' }).lean();
        if (!m) return res.status(404).json({ hata: 'Madde bulunamadı.' });
        const kaydet = !req.adminGorunum && ['ogrenci', 'demo'].includes(k.rol);
        let hak = await egzersizHak(k.kullaniciAdi);
        if (kaydet && hak.kalan <= 0) return res.status(403).json({ hata: 'Bugünlük egzersiz hakkın bitti.', hak });
        const cevaplar = (Array.isArray(req.body.cevaplar) ? req.body.cevaplar : []).map(c => String(c == null ? '' : c).slice(0, 60));
        const d = ayristir.degerlendir(m, cevaplar);
        const sure = Math.min(3600, Math.max(0, Math.round(Number(req.body.sure) || 0)));
        if (kaydet) {
            await EgzersizKaydi.create({ kullaniciAdi: k.kullaniciAdi, egzersizId: m._id, konu: m.konu, verilen: cevaplar, kutuDogru: d.kutuDogru, tamDogru: d.tamDogru, sure });
            hak = await egzersizHak(k.kullaniciAdi);
        }
        const dogrular = (m.parcalar || []).filter(p => p.k != null).map(p => String(p.k).split('|')[0].trim());
        res.json({ ok: true, kutuDogru: d.kutuDogru, tamDogru: d.tamDogru, dogrular, hak, kaydedildi: kaydet });
    } catch (e) { console.error('[egzersiz cevap]', e.message); res.status(500).json({ hata: e.message }); }
});

module.exports = router;
