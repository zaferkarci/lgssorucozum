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
const EgzersizKonu = require('../models/EgzersizKonu'); // v5.0.13.5
const Kullanici = require('../models/Kullanici');
const ayristir = require('../services/egzersizAyristir');
const { egzersizHak } = require('../services/egzersizHak');
const egzersizAyar = require('../services/egzersizAyar');
const egzersizIlerleme = require('../services/egzersizIlerleme'); // v5.0.9.3: tam ogrenme sirasi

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
// v5.0.9.1: Sure — coktan secmeli sorulardaki gibi 5 dk (views/panel.ejs: 300 sn). Baslangic SUNUCUDA (session) tutulur:
//   sayfa yenilense / kapatilip acilsa da sure sifirlanmaz. 5 dk dolunca madde YANLIS sayilir ve gunluk haktan duser
//   (birakip giden ogrenci icin dezavantaj).
const SURE_SINIR = 300;
function baslangicAl(req, maddeId) {
    const s = req.session;
    if (!s) return Date.now();
    const b = s.egzersizBaslangic;
    if (b && b.id === maddeId && b.t) return b.t;
    s.egzersizBaslangic = { id: maddeId, t: Date.now() };
    return s.egzersizBaslangic.t;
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
// v5.0.8.2: gorsel linki — yalniz http(s) adresi
function gorselTemiz(v) { v = String(v == null ? '' : v).trim(); return /^https?:\/\/\S+$/i.test(v) ? v.slice(0, 500) : ''; }
function maddeJson(m) {
    return { _id: String(m._id), egzersizNo: m.egzersizNo || null, sinif: m.sinif, ders: m.ders, konu: m.konu, yonerge: m.yonerge, duzen: m.duzen, gorsel: m.gorsel || '',
             parcalar: (m.parcalar || []).map(p => (p.k != null ? { k: p.k } : { v: p.v })),
             baslangicKademe: m.baslangicKademe || 1, durum: m.durum || 'yayinda', satir: ayristir.satiraCevir(m),
             zorluk: (typeof m.zorluk === 'number') ? m.zorluk : null, ist: m.ist || null };
}

// ─── ADMIN ───────────────────────────────────────────────────────────────────
router.get('/admin/egzersiz', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        try { await require('../services/egzersizNo').numaralariTamamla(); } catch (e) { console.warn('[egzersizNo]', e.message); } // v5.0.13.2
        const maddeler = await Egzersiz.find({}).sort({ sinif: 1, konu: 1, baslangicKademe: 1, olusturma: 1 }).lean();
        const sayim = await EgzersizKaydi.aggregate([{ $group: { _id: '$egzersizId', n: { $sum: 1 }, d: { $sum: { $cond: ['$tamDogru', 1, 0] } } } }]);
        const ist = {}; sayim.forEach(s => { ist[String(s._id)] = { n: s.n, d: s.d }; });
        const ogrencilereAcik = await egzersizAyar.ogrencilereAcikMi();
        const kayitliKonular = (await EgzersizKonu.find({}).lean()).map(x => ({ sinif: x.sinif, konu: x.konu })); // v5.0.13.5
        res.render('admin-egzersiz', { kayitliKonular, ogrencilereAcik, maddeler: maddeler.map(m => Object.assign(maddeJson(m), { ist: ist[String(m._id)] || { n: 0, d: 0 } })), dersler: DERSLER, ayristirKaynak: ayristirKaynak() });
    } catch (e) { console.error('[admin egzersiz]', e.message); res.status(500).send('Hata: ' + e.message); }
});

// Toplu (ve tek) ekleme: { sinif, ders, konu, yonerge, kademe, durum, satirlar: [..] }
router.post('/admin/egzersiz/kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const u = ustBilgi(req.body || {});
        if (!u.sinif || !u.konu) return res.status(400).json({ hata: 'Sınıf ve konu gerekli.' });
        // v5.0.8.2: satir ya metin ya da { satir, gorsel }
        const satirlar = (Array.isArray(req.body.satirlar) ? req.body.satirlar : []).map(s => (s && typeof s === 'object') ? s : { satir: s });
        const sonuc = satirlar.map(s => { const r = ayristir.satirAyristir(s.satir); if (r && r.ok) r.gorsel = gorselTemiz(s.gorsel); return r; }).filter(Boolean);
        const hatali = sonuc.map((r, i) => (r.ok ? null : (i + 1) + '. satır: ' + r.hata)).filter(Boolean);
        if (hatali.length) return res.status(400).json({ hata: 'Hatalı satır var:\n' + hatali.join('\n') });
        if (!sonuc.length) return res.status(400).json({ hata: 'Kaydedilecek madde yok.' });
        if (sonuc.length > 500) return res.status(400).json({ hata: 'Tek seferde en çok 500 madde.' });
        const docs = sonuc.map((r, i) => Object.assign({}, u, { duzen: r.duzen, parcalar: r.parcalar, gorsel: r.gorsel || '', olusturma: new Date(Date.now() + i) }));
        // v5.0.13.2: numara eklerken verilir (Sorular'daki bosSoruNo ile ayni kural)
        const _en = require('../services/egzersizNo');
        await _en.sirayla(async function () { const nolar = await _en.bosEgzersizNo(docs.length); docs.forEach(function (d, i) { d.egzersizNo = nolar[i]; }); await Egzersiz.insertMany(docs); });
        res.json({ ok: true, eklenen: docs.length });
    } catch (e) { console.error('[egzersiz kaydet]', e.message); res.status(500).json({ hata: e.message }); }
});

// v5.0.13.5: KONULAR — onceden konu ekleme, konu adini degistirme (butun maddelerinde), bos konuyu silme.
//   Madde eklerken elle yeni konu yazma akisi aynen durur. Ogrenci ilerlemesi madde bazli oldugu icin ad degisince etkilenmez.
const konuTemiz = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 120);
const konuAnahtar = v => konuTemiz(v).toLocaleLowerCase('tr');
// Ayni sinifta, buyuk/kucuk harf farki gozetmeden ayni adli konu (haric: kendisi)
async function ayniKonu(sinif, konu, haric) {
    const a = konuAnahtar(konu);
    return ((await egzersizKonulari()).find(x => String(x.sinif) === sinif && x.konu !== haric && konuAnahtar(x.konu) === a) || {}).konu || '';
}
router.post('/admin/egzersiz/konu-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const sinif = String((req.body && req.body.sinif) || '').trim(), konu = konuTemiz(req.body && req.body.konu);
        if (!sinif || !konu) return res.status(400).json({ hata: 'Sınıf ve konu adı gerekli.' });
        const var1 = await ayniKonu(sinif, konu);
        if (var1) return res.status(400).json({ hata: sinif + '. sınıfta "' + var1 + '" konusu zaten var.' });
        await EgzersizKonu.create({ sinif, konu });
        res.json({ ok: true });
    } catch (e) { console.error('[egzersiz konu-ekle]', e.message); res.status(500).json({ hata: e.message }); }
});
router.post('/admin/egzersiz/konu-guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const b = req.body || {}, sinif = String(b.sinif || '').trim(), eski = String(b.eski || '');
        let yeni = konuTemiz(b.yeni);
        if (!sinif || !eski || !yeni) return res.status(400).json({ hata: 'Sınıf, eski ve yeni konu adı gerekli.' });
        if (yeni === eski) return res.json({ ok: true, guncellenen: 0 });
        const hedef = await ayniKonu(sinif, yeni, eski);
        if (hedef && b.birlestir !== true) return res.status(409).json({ hata: sinif + '. sınıfta "' + hedef + '" konusu zaten var.' });
        if (hedef) yeni = hedef; // birlestirmede var olan konunun yazimi kullanilir
        const idler = (await Egzersiz.find({ sinif, konu: eski }, '_id').lean()).map(x => x._id);
        if (idler.length) {
            await Egzersiz.updateMany({ _id: { $in: idler } }, { $set: { konu: yeni } });
            await EgzersizKaydi.updateMany({ egzersizId: { $in: idler } }, { $set: { konu: yeni } });
        }
        if (hedef) await EgzersizKonu.deleteMany({ sinif, konu: eski });
        else await EgzersizKonu.updateMany({ sinif, konu: eski }, { $set: { konu: yeni } });
        // Bekleyen PDF'lerde secili eski ad kalirsa sonraki kayitta eski konu yeniden olusurdu
        await BekleyenPdf.updateMany({ tur: 'egzersiz', 'ust.sinif': sinif, 'ust.konu': eski }, { $set: { 'ust.konu': yeni } });
        res.json({ ok: true, guncellenen: idler.length });
    } catch (e) { console.error('[egzersiz konu-guncelle]', e.message); res.status(500).json({ hata: e.message }); }
});
router.post('/admin/egzersiz/konu-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const sinif = String((req.body && req.body.sinif) || '').trim(), konu = String((req.body && req.body.konu) || '');
        const n = await Egzersiz.countDocuments({ sinif, konu });
        if (n) return res.status(400).json({ hata: 'Bu konuda ' + n + ' egzersiz var, silinemez.' });
        await EgzersizKonu.deleteMany({ sinif, konu });
        res.json({ ok: true });
    } catch (e) { console.error('[egzersiz konu-sil]', e.message); res.status(500).json({ hata: e.message }); }
});

// v5.0.13.4: TEKRAR EDEN EGZERSIZLER — Sorular > Tekrar Eden Sorular (/admin/duplicate-sorular) karsiligi
router.get('/admin/egzersiz/tekrar-eden', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { tekrarBul } = require('../services/egzersizTekrar');
        const filDers = String(req.query.ders || '');
        const benzerlikEsigi = Math.max(0.5, Math.min(1, parseFloat(req.query.esik) || 0.85));
        const maddeler = (await Egzersiz.find({}).lean()).sort((a, b) => (a.egzersizNo || 0) - (b.egzersizNo || 0)); // kucuk No solda
        const ciftler = tekrarBul(filDers ? maddeler.filter(m => m.ders === filDers) : maddeler, { benzerlikEsigi });
        const idler = [...new Set([].concat(...ciftler.map(c => [String(c.a._id), String(c.b._id)])))];
        const kayitlar = idler.length ? await EgzersizKaydi.find({ egzersizId: { $in: idler } }, 'egzersizId kullaniciAdi').lean() : [];
        const cozen = {};
        kayitlar.forEach(k => { const id = String(k.egzersizId); (cozen[id] = cozen[id] || new Set()).add(k.kullaniciAdi); });
        const bos = new Set();
        res.render('admin-egzersiz-tekrar', {
            ciftler: ciftler.map(c => {
                const ua = cozen[String(c.a._id)] || bos, ub = cozen[String(c.b._id)] || bos;
                const cakisan = [...ua].filter(u => ub.has(u)).length;
                return { a: maddeJson(c.a), b: maddeJson(c.b), tip: c.tip, benzerlik: c.benzerlik, aSayi: ua.size, bSayi: ub.size, cakisan,
                         senaryo: cakisan ? 'cakisma' : (!ua.size && !ub.size) ? 'ikisi_de_bos' : (!ua.size || !ub.size) ? 'biri_bos' : 'ayri_kullanicilar' };
            }),
            toplam: maddeler.length, tumDersler: [...new Set(maddeler.map(m => m.ders).filter(Boolean))].sort(), filDers, benzerlikEsigi
        });
    } catch (e) { console.error('[egzersiz tekrar]', e.message); res.status(500).send('Hata: ' + e.message); }
});

// v5.0.9.2: EGZERSIZ ZORLUK RAPORU (coktan secmeli zorluk raporundan ayri)
router.get('/admin/egzersiz/zorluk-raporu', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { zorlukHesapla } = require('../services/egzersizZorluk');
        const maddeler = await Egzersiz.find({}).lean();
        const kayitlar = await EgzersizKaydi.find({}, 'egzersizId tamDogru sure zamanAsimi kutuDogru verilen').lean();
        const canli = zorlukHesapla(maddeler, kayitlar); // yalniz esikler icin (kayitli zorluk gece / "simdi hesapla" ile yazilir)
        // Kutu kutu yanlis: en cok yanlis yapilan kutu ve en sik yanlis cevap (suresi dolanlar haric)
        const yanlis = {};
        kayitlar.forEach(k => {
            if (k.zamanAsimi || !Array.isArray(k.kutuDogru)) return;
            const id = String(k.egzersizId); const y = yanlis[id] = yanlis[id] || {};
            k.kutuDogru.forEach((dg, i) => { if (dg) return; const v = String((k.verilen || [])[i] || '').trim() || '(boş)'; y[i] = y[i] || { n: 0, cevap: {} }; y[i].n++; y[i].cevap[v] = (y[i].cevap[v] || 0) + 1; });
        });
        const satirlar = maddeler.map(m => {
            const y = yanlis[String(m._id)] || {};
            let enKutu = null;
            Object.keys(y).forEach(i => { if (!enKutu || y[i].n > enKutu.n) enKutu = { i: +i, n: y[i].n, cevap: y[i].cevap }; });
            let enCevap = null;
            if (enKutu) Object.keys(enKutu.cevap).forEach(c => { if (!enCevap || enKutu.cevap[c] > enCevap.n) enCevap = { c, n: enKutu.cevap[c] }; });
            const kutular = (m.parcalar || []).filter(p => p.k != null);
            return Object.assign(maddeJson(m), {
                enYanlis: enKutu ? { kutu: enKutu.i + 1, n: enKutu.n, dogru: String((kutular[enKutu.i] || {}).k || '').split('|')[0], cevap: enCevap && enCevap.c, cevapN: enCevap && enCevap.n } : null
            });
        });
        res.json({ ok: true, satirlar, esik: canli.esik, havuz: canli.havuz });
    } catch (e) { console.error('[egzersiz zorluk raporu]', e.message); res.status(500).json({ hata: e.message }); }
});
router.post('/admin/egzersiz/zorluk-hesapla', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try { const r = await require('../services/egzersizZorluk').egzersizZorlukHesapla(); res.json(Object.assign({ ok: true }, r)); }
    catch (e) { res.status(500).json({ hata: e.message }); }
});

// v5.0.9.4: Egzersiz duyurusunu kalici kapat ("Bir daha gosterme") — oyun duyurusuyla ayni yontem
router.post('/egzersiz-duyuru-goruldu', async (req, res) => {
    const su = req.session && req.session.kullaniciAdi;
    if (!su) return res.status(403).json({ ok: false });
    try { await Kullanici.updateOne({ kullaniciAdi: su }, { $set: { egzersizDuyuruGoruldu: true } }); res.json({ ok: true }); }
    catch (e) { res.status(500).json({ ok: false }); }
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
        const yeni = Object.assign({}, u, { duzen: r.duzen, parcalar: r.parcalar });
        if (Object.prototype.hasOwnProperty.call(req.body, 'gorsel')) yeni.gorsel = gorselTemiz(req.body.gorsel); // gonderilmezse mevcut gorsel korunur
        const g = await Egzersiz.updateOne({ _id: req.params.id }, { $set: yeni });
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
function ogrenciMadde(m) { // v5.0.8.2: sinif, konu ve kademe ogrenciye gonderilmez
    return { _id: String(m._id), yonerge: m.yonerge, duzen: m.duzen, gorsel: m.gorsel || '',
             parcalar: (m.parcalar || []).map(p => {
                 if (p.k == null) return { v: p.v };
                 const sayisal = String(p.k).split('|').every(a => /^\d+([.,]\d+)?$/.test(a.trim()));
                 return { k: true, tip: sayisal ? 'sayi' : 'metin' };
             }) };
}
// Siradaki madde: hic denenmemisler kolaydan zora; bitince tam dogru yapilamamislar, en uzun suredir
//   denenmeyenden baslayarak tekrar gelir.
// v5.0.8.2: Ogrencinin sinifina ve konuya BAKILMAZ — butun siniflarin maddeleri tek sirada:
//   1) zorluk (kademe) 2) sinif (1'den yukari) 3) eklenis sirasi. Ogrenci sinif/konu adini gormez.
// v5.0.9.2: hesaplanan zorluk varsa o (services/egzersizZorluk.js, yalniz egzersizler arasinda), yoksa baslangic kademesi
function etkinZorluk(m) { return (typeof m.zorluk === 'number') ? m.zorluk : (m.baslangicKademe || 1); }
function sinifNo(s) { const n = parseInt(s, 10); return Number.isFinite(n) ? n : 99; }
function siraKarsilastir(a, b) {
    return (etkinZorluk(a) - etkinZorluk(b)) || (sinifNo(a.sinif) - sinifNo(b.sinif)) ||
           (new Date(a.olusturma).getTime() - new Date(b.olusturma).getTime());
}
async function siradaki(kullaniciAdi) {
    const maddeler = (await Egzersiz.find({ durum: 'yayinda' }).lean()).sort(siraKarsilastir);
    if (!maddeler.length) return { madde: null, toplam: 0, tamam: 0 };
    const kayitlar = await EgzersizKaydi.find({ kullaniciAdi, egzersizId: { $in: maddeler.map(m => m._id) } }, 'egzersizId tamDogru tarih').lean();
    const tam = new Set(), son = {};
    kayitlar.forEach(k => { const id = String(k.egzersizId); if (k.tamDogru) tam.add(id); const t = new Date(k.tarih).getTime(); if (!son[id] || t > son[id]) son[id] = t; });
    let m = maddeler.find(x => !son[String(x._id)]);
    if (!m) {
        const kalan = maddeler.filter(x => !tam.has(String(x._id))).sort((a, b) => (son[String(a._id)] - son[String(b._id)]) || siraKarsilastir(a, b));
        m = kalan[0] || null;
    }
    return { madde: m, toplam: maddeler.length, tamam: maddeler.filter(x => tam.has(String(x._id))).length };
}

router.get('/egzersiz/:kullaniciAdi', ogrenciKontrol, async (req, res) => {
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi }, 'kullaniciAdi sinif rol').lean();
        if (!k) return res.status(404).send('Kullanıcı bulunamadı.');
        // v5.0.8.2: konu/sinif listesi yok; ogrenci dogrudan siradaki maddeyle baslar
        const hak = await egzersizHak(k.kullaniciAdi);
        res.render('egzersiz', { k, hak, onizleme: !!req.adminGorunum });
    } catch (e) { console.error('[egzersiz]', e.message); res.status(500).send('Hata: ' + e.message); }
});

router.get('/egzersiz/:kullaniciAdi/sonraki', ogrenciKontrol, async (req, res) => {
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi }, 'kullaniciAdi sinif sonSinifAtlamaTarihi').lean();
        if (!k) return res.status(404).json({ hata: 'Kullanıcı bulunamadı.' });
        const hak = await egzersizHak(k.kullaniciAdi);
        // v5.0.9.3: 1. sinifin ilk konusundan; konu gecme son 20 cevapta %85 (services/egzersizIlerleme.js)
        const s = await egzersizIlerleme.siradaki(k);
        let gecen = 0;
        if (s.madde) gecen = Math.max(0, Math.floor((Date.now() - baslangicAl(req, String(s.madde._id))) / 1000));
        // Ogrenciye sinif/konu adi gonderilmez; yalniz bolum ilerlemesi
        const bolum = s.konu ? { n: s.konu.n, son20: s.konu.son20, oran: s.konu.oran, gerekli: s.konu.gerekli, sonN: egzersizIlerleme.SON_N } : null;
        res.json({ ok: true, hak, toplam: s.toplamKonu || 0, madde: s.madde ? ogrenciMadde(s.madde) : null, gecen, sureSinir: SURE_SINIR, bolum });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

// v5.0.9.5: panel karti icin gunluk egzersiz hedefi (hak) — erisimi olmayana 403 (ogrenciKontrol)
router.get('/egzersiz/:kullaniciAdi/hak', ogrenciKontrol, async (req, res) => {
    try { res.json({ ok: true, hak: await egzersizHak(req.params.kullaniciAdi) }); }
    catch (e) { res.status(500).json({ hata: e.message }); }
});

router.post('/egzersiz/:kullaniciAdi/cevap', ogrenciKontrol, async (req, res) => {
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi }, 'kullaniciAdi sinif rol sonSinifAtlamaTarihi').lean();
        if (!k) return res.status(404).json({ hata: 'Kullanıcı bulunamadı.' });
        const id = String((req.body && req.body.id) || '');
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ hata: 'Madde yok.' });
        const m = await Egzersiz.findOne({ _id: id, durum: 'yayinda' }).lean(); // v5.0.8.2: sinif kisiti yok
        if (!m) return res.status(404).json({ hata: 'Madde bulunamadı.' });
        const kaydet = !req.adminGorunum && ['ogrenci', 'demo'].includes(k.rol);
        let hak = await egzersizHak(k.kullaniciAdi);
        if (kaydet && hak.kalan <= 0) return res.status(403).json({ hata: 'Bugünlük egzersiz hakkın bitti.', hak });
        const cevaplar = (Array.isArray(req.body.cevaplar) ? req.body.cevaplar : []).map(c => String(c == null ? '' : c).slice(0, 60));
        let d = ayristir.degerlendir(m, cevaplar);
        // v5.0.9.1: sure sunucudaki baslangictan (yoksa istemcinin bildirdigi); 5 dk dolduysa yanlis
        const b = req.session && req.session.egzersizBaslangic;
        let sure = (b && b.id === id && b.t) ? Math.round((Date.now() - b.t) / 1000) : Math.round(Number(req.body.sure) || 0);
        sure = Math.max(0, sure);
        const zamanAsimi = !!(req.body && req.body.zamanAsimi) || sure >= SURE_SINIR;
        if (zamanAsimi) { sure = SURE_SINIR; d = { kutuDogru: d.kutuDogru.map(() => false), tamDogru: false }; }
        // v5.0.9.3: 1 altin — bu madde icin son sinif atlamadan beri ILK tam dogru (oyun bakiyesine eklenir, puana degil)
        let altin = false;
        if (kaydet && d.tamDogru) {
            const onceki = await EgzersizKaydi.findOne({ kullaniciAdi: k.kullaniciAdi, egzersizId: m._id, tamDogru: true, tarih: { $gte: k.sonSinifAtlamaTarihi || new Date(0) } }, '_id').lean();
            altin = !onceki;
        }
        if (kaydet) {
            await EgzersizKaydi.create({ kullaniciAdi: k.kullaniciAdi, egzersizId: m._id, konu: m.konu, verilen: cevaplar, kutuDogru: d.kutuDogru, tamDogru: d.tamDogru, sure, zamanAsimi, altin });
            hak = await egzersizHak(k.kullaniciAdi);
        }
        if (req.session && b && b.id === id) delete req.session.egzersizBaslangic;
        const dogrular = (m.parcalar || []).filter(p => p.k != null).map(p => String(p.k).split('|')[0].trim());
        res.json({ ok: true, kutuDogru: d.kutuDogru, tamDogru: d.tamDogru, dogrular, hak, kaydedildi: kaydet, zamanAsimi, sure, altin });
    } catch (e) { console.error('[egzersiz cevap]', e.message); res.status(500).json({ hata: e.message }); }
});

// ─── v5.0.8.3: EGZERSIZ PDF YUKLE ─────────────────────────────────────────────
//   PDF → yapay zeka (services/egzersizPdfOku.js) maddeleri okur → PDF (GridFS 'bekleyenPdf') ve maddeler
//   (BekleyenPdf, tur:'egzersiz') veritabaninda bekler → her madde tek tek kaydedilir, gorseli PDF'ten kirpilir.
//   Butun maddeler kaydedilince ya da cikarilinca PDF ve bekleyen kayit silinir.
const multer = require('multer');
const BekleyenPdf = require('../models/BekleyenPdf');
const egzersizPdf = require('../services/egzersizPdfOku');
const pdfUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (req, file, cb) => { if (file.mimetype === 'application/pdf') cb(null, true); else cb(new Error('Sadece PDF dosyası kabul edilir.')); } });
function kova() { return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'bekleyenPdf' }); }
function idOk(id) { return mongoose.Types.ObjectId.isValid(String(id || '')); }
function maddeTemiz(m) {
    m = m || {};
    return { yonerge: String(m.yonerge || '').slice(0, 300), satir: String(m.satir || '').slice(0, 1000),
             gorsel: gorselTemiz(m.gorsel), gorselVar: !!m.gorselVar };
}
function pdfOzet(k) {
    const l = k.sorular || [];
    const say = d => l.filter(s => s && s._durum === d).length;
    return { id: String(k._id), ad: k.ad, olusturma: k.olusturma, guncelleme: k.guncelleme, ust: k.ust || {},
             toplam: l.length, kaydedilen: say('kaydedildi'), cikarilan: say('cikarildi'),
             kalan: l.filter(s => !s || ['bekliyor', 'kaydediliyor'].includes(s._durum || 'bekliyor')).length };
}
async function pdfBittiyseSil(id) {
    const k = await BekleyenPdf.findById(id).lean();
    if (!k) return true;
    if (pdfOzet(k).kalan > 0) return false;
    if (k.pdfId) { try { await kova().delete(k.pdfId); } catch (e) { console.error('[egzersiz-pdf sil]', e.message); } }
    await BekleyenPdf.deleteOne({ _id: id });
    return true;
}
async function egzersizKonulari() {
    const l = await Egzersiz.aggregate([{ $group: { _id: { sinif: '$sinif', konu: '$konu' } } }]);
    const sonuc = l.map(x => ({ sinif: x._id.sinif, konu: x._id.konu })).filter(x => x.konu);
    (await EgzersizKonu.find({}).lean()).forEach(x => { if (!sonuc.some(y => String(y.sinif) === x.sinif && y.konu === x.konu)) sonuc.push({ sinif: x.sinif, konu: x.konu }); }); // v5.0.13.5: onceden eklenen bos konular
    return sonuc;
}

router.get('/admin/egzersiz-pdf', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try { res.render('admin-egzersiz-pdf', { konular: await egzersizKonulari(), dersler: DERSLER, ayristirKaynak: ayristirKaynak() }); }
    catch (e) { res.status(500).send('Hata: ' + e.message); }
});

// Analiz + bekletme (tek istek): multipart 'pdf' + ust alanlar
router.post('/admin/egzersiz-pdf/analiz', pdfUpload.single('pdf'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file || !req.file.buffer) return res.status(400).json({ hata: 'PDF gelmedi.' });
        const u = ustBilgi(req.body || {});
        const okunan = await egzersizPdf.egzersizPdfOku(req.file.buffer);
        if (!okunan.length) return res.status(422).json({ hata: 'PDF\'te madde bulunamadı.' });
        const maddeler = okunan.map(o => Object.assign(maddeTemiz({ yonerge: o.yonerge, satir: egzersizPdf.satirYap(o), gorselVar: o.gorselVar }), { _durum: 'bekliyor' }));
        const ad = String(req.file.originalname || 'egzersiz.pdf').slice(0, 200);
        const pdfId = await new Promise((coz, red) => {
            const ak = kova().openUploadStream(ad, { contentType: 'application/pdf' });
            ak.on('error', red); ak.on('finish', () => coz(ak.id)); ak.end(req.file.buffer);
        });
        const k = await BekleyenPdf.create({ tur: 'egzersiz', ad, boyut: req.file.size, pdfId, sorular: maddeler, ust: u });
        res.json({ ok: true, id: String(k._id), maddeler });
    } catch (e) { console.error('[egzersiz-pdf analiz]', e.message); res.status(500).json({ hata: e.message }); }
});

router.get('/admin/egzersiz-pdf/bekleyen', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const l = await BekleyenPdf.find({ tur: 'egzersiz' }, 'ad olusturma guncelleme ust sorular._durum').sort({ guncelleme: -1 }).lean();
        res.json({ ok: true, liste: l.map(pdfOzet) });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});
router.get('/admin/egzersiz-pdf/bekleyen/:id', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!idOk(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
    const k = await BekleyenPdf.findOne({ _id: req.params.id, tur: 'egzersiz' }).lean();
    if (!k) return res.status(404).json({ hata: 'Bu PDF artık beklemede değil (tamamlanmış ya da silinmiş).' });
    res.json({ ok: true, kayit: { id: String(k._id), ad: k.ad, ust: k.ust || {}, maddeler: k.sorular || [] } });
});
router.get('/admin/egzersiz-pdf/bekleyen/:id/pdf', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!idOk(req.params.id)) return res.status(404).end();
    const k = await BekleyenPdf.findOne({ _id: req.params.id, tur: 'egzersiz' }, 'pdfId').lean();
    if (!k || !k.pdfId) return res.status(404).end();
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Cache-Control', 'private, no-store');
    kova().openDownloadStream(k.pdfId).on('error', () => { if (!res.headersSent) res.status(404); res.end(); }).pipe(res);
});
// Ara kayit: { ust, maddeler } — kaydedilmis/cikarilmis maddelere dokunulmaz
router.post('/admin/egzersiz-pdf/bekleyen/:id/ara', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!idOk(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
        const k = await BekleyenPdf.findOne({ _id: req.params.id, tur: 'egzersiz' });
        if (!k) return res.status(404).json({ hata: 'Bulunamadı.' });
        const gelen = Array.isArray(req.body && req.body.maddeler) ? req.body.maddeler : [];
        k.sorular = (k.sorular || []).map((eski, i) => (((eski && eski._durum) || 'bekliyor') !== 'bekliyor' || !gelen[i]) ? eski : Object.assign(maddeTemiz(gelen[i]), { _durum: 'bekliyor' }));
        if (req.body && req.body.ust) k.ust = ustBilgi(req.body.ust);
        k.guncelleme = new Date(); k.markModified('sorular'); k.markModified('ust');
        await k.save();
        res.json({ ok: true });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});
// Tek maddeyi kaydet: { ust, madde } — tekrar gonderilirse ikinci kez eklemez
router.post('/admin/egzersiz-pdf/bekleyen/:id/kaydet/:i', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const i = parseInt(req.params.i, 10), id = req.params.id, yol = 'sorular.' + i;
    if (!idOk(id) || !(i >= 0)) return res.status(404).json({ hata: 'Bulunamadı.' });
    try {
        const u = ustBilgi((req.body && req.body.ust) || {});
        if (!u.sinif || !u.konu) return res.status(400).json({ hata: 'Sınıf ve konu gerekli.' });
        const m = maddeTemiz(req.body && req.body.madde);
        const r = ayristir.satirAyristir(m.satir);
        if (!r || !r.ok) return res.status(400).json({ hata: (r && r.hata) || 'Madde boş.' });
        const kilit = await BekleyenPdf.updateOne({ _id: id, tur: 'egzersiz', [yol + '._durum']: 'bekliyor' },
            { $set: { [yol]: Object.assign({}, m, { _durum: 'kaydediliyor' }), guncelleme: new Date() } });
        if (!kilit.modifiedCount) {
            const k = await BekleyenPdf.findById(id).lean();
            if (!k) return res.status(404).json({ hata: 'Bu PDF artık beklemede değil.' });
            const x = (k.sorular || [])[i];
            if (x && x._durum === 'kaydedildi') return res.json({ ok: true, zatenVardi: true, egzersizId: x._egzersizId });
            return res.status(409).json({ hata: 'Bu madde şu an kaydedilemez (durum: ' + ((x && x._durum) || 'yok') + ').' });
        }
        let yeni;
        try {
            const _en = require('../services/egzersizNo'); // v5.0.13.2: numara eklerken verilir
            yeni = await _en.sirayla(async function () { const [egzersizNo] = await _en.bosEgzersizNo(1); return Egzersiz.create(Object.assign({}, u, { egzersizNo, yonerge: m.yonerge || u.yonerge, duzen: r.duzen, parcalar: r.parcalar, gorsel: m.gorsel })); });
        } catch (e) {
            await BekleyenPdf.updateOne({ _id: id }, { $set: { [yol + '._durum']: 'bekliyor' } });
            throw e;
        }
        await BekleyenPdf.updateOne({ _id: id }, { $set: { [yol + '._durum']: 'kaydedildi', [yol + '._egzersizId']: String(yeni._id), ust: u, guncelleme: new Date() } });
        const tamamlandi = await pdfBittiyseSil(id);
        res.json({ ok: true, egzersizId: String(yeni._id), tamamlandi });
    } catch (e) { console.error('[egzersiz-pdf kaydet]', e.message); res.status(500).json({ hata: e.message }); }
});
router.post('/admin/egzersiz-pdf/bekleyen/:id/cikar/:i', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const i = parseInt(req.params.i, 10), id = req.params.id;
    if (!idOk(id) || !(i >= 0)) return res.status(404).json({ hata: 'Bulunamadı.' });
    try {
        const geri = !!(req.body && req.body.geri), yol = 'sorular.' + i + '._durum';
        const r = await BekleyenPdf.updateOne({ _id: id, tur: 'egzersiz', [yol]: geri ? 'cikarildi' : 'bekliyor' }, { $set: { [yol]: geri ? 'bekliyor' : 'cikarildi', guncelleme: new Date() } });
        if (!r.modifiedCount) return res.status(409).json({ hata: 'Durum değiştirilemedi.' });
        res.json({ ok: true, tamamlandi: geri ? false : await pdfBittiyseSil(id) });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});
router.post('/admin/egzersiz-pdf/bekleyen/:id/sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!idOk(req.params.id)) return res.status(404).json({ hata: 'Bulunamadı.' });
    try {
        const k = await BekleyenPdf.findOne({ _id: req.params.id, tur: 'egzersiz' }, 'pdfId').lean();
        if (k && k.pdfId) { try { await kova().delete(k.pdfId); } catch (e) { console.error('[egzersiz-pdf sil]', e.message); } }
        if (k) await BekleyenPdf.deleteOne({ _id: req.params.id });
        res.json({ ok: true });
    } catch (e) { res.status(500).json({ hata: e.message }); }
});

module.exports = router;
