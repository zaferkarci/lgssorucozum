const express = require('express');
const router = express.Router();
// v4.17.21: Yonetici sayfalari (mesajlar dahil) tarayici/proxy onbellegine YAZILMAZ;
//   ortak bilgisayarda cikistan sonra "geri" tusuyla icerik gorunmesin.
router.use(function (req, res, next) {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    next();
});
const Kullanici = require('../models/Kullanici');
const OyunOyuncu = require('../models/OyunOyuncu');
const OyunHucre = require('../models/OyunHucre');
const DuelloKayit = require('../models/DuelloKayit');
const Ayar = require('../models/Ayar');
const Soru = require('../models/Soru');
const Okul = require('../models/Okul');
const Unite = require('../models/Unite');
const KonuIzin = require('../models/KonuIzin');
const { bosSoruNo } = require('../services/soruNo');
const CevapKaydi = require('../models/CevapKaydi');
const ReferansKodu = require('../models/ReferansKodu');
const Haber = require('../models/Haber');
const Mesaj = require('../models/Mesaj');
const Duyuru = require('../models/Duyuru');
let YasakliKelime = null;
try {
    YasakliKelime = require('../models/YasakliKelime');
} catch (e) {
    console.warn('[admin] models/YasakliKelime.js bulunamadı; yasaklı kelime özelliği devre dışı.');
}
const { referansKoduUret } = require('./auth');
const multer = require('multer');

// ── Multer: Excel yüklemeleri ────────────────────────────────────────────────
const uploadExcel = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.originalname.match(/\.(xlsx|xls)$/i)) cb(null, true);
        else cb(new Error('Sadece Excel dosyası (.xlsx/.xls) kabul edilir.'));
    }
});

const uploadOkulExcel = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.originalname.match(/\.(xlsx|xls)$/i)) cb(null, true);
        else cb(new Error('Sadece Excel dosyası kabul edilir.'));
    }
});

// v4.16.47: Yedek (JSON) yükleme — veritabanı büyüyebileceği için limit geniş tutuldu.
const uploadYedek = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 200 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.originalname.match(/\.json$/i)) cb(null, true);
        else cb(new Error('Sadece .json yedek dosyası kabul edilir.'));
    }
});

// ── Yetki kontrolü ───────────────────────────────────────────────────────────
// v4.1.24: Bir kez başarılı Basic Auth girilince session'a "adminGirisli" işareti
// koyuluyor. Sonraki admin isteklerinde browser şifre sormuyor (session 7 gün geçerli).
// Mevcut AJAX'ler Authorization header'ını yine gönderdiği için geriye uyumlu.
function adminKontrol(req, res) {
    // 1) Session'da daha önce admin doğrulandıysa direkt geç
    if (req.session && req.session.adminGirisli === true) return true;

    // 2) Basic Auth header kontrolü
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Basic ')) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Admin"');
        res.status(401).send('Giriş gerekli!');
        return false;
    }
    // v4.17.21: Varsayilan sifre YOK (services/adminYetki). .env'de tanimli degilse giris kapali.
    if (require('../services/adminYetki').adminBasicDogruMu(authHeader)) {
        // İlk başarılı girişte session'a kaydet — bir daha şifre sorulmasın
        if (req.session) req.session.adminGirisli = true;
        return true;
    }
    res.status(401).send('Yetkisiz!');
    return false;
}

// ── Admin ana sayfa ──────────────────────────────────────────────────────────
router.get('/admin', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
    const editSoru = req.query.duzenle ? await Soru.findById(req.query.duzenle) : null;
    // Soru filtreleri
    const filSinif  = req.query.filSinif  || '';
    const filDers   = req.query.filDers   || '';
    const filUnite  = req.query.filUnite  || '';
    const filKonu   = req.query.filKonu   || '';
    const filCikti  = req.query.filCikti  || '';
    const filSurec  = req.query.filSurec  || '';
    const soruFiltre = {};
    if (filSinif)  soruFiltre.sinif  = filSinif;
    if (filDers)   soruFiltre.ders   = filDers;
    if (filUnite)  soruFiltre.unite  = filUnite;
    if (filKonu)   soruFiltre.konu   = filKonu;
    if (filCikti)  soruFiltre.ogrenmeCiktisi = filCikti;
    if (filSurec)  soruFiltre.surecBileseni  = filSurec;
    const tumSorular = await Soru.collection.find(soruFiltre).sort({ soruNo: 1 }).toArray();
    const dersler = ["Matematik", "Türkçe", "Fen Bilimleri", "T.C. İnkılâp Tarihi", "İngilizce", "Din Kültürü"];
    const mod = req.query.mod || (req.query.duzenle ? 'soruEkle' : 'soruListesi');
    // Kullanıcı filtreleri
    const filIl = req.query.il || '';
    const filIlce = req.query.ilce || '';
    const filOkul = req.query.okul || '';
    // v4.3.60: Kullanıcı listesi için sınıf seviyesi filtresi (6/7/8)
    // (NOT: filSinif zaten soru filtresi için kullanılıyor — bu yüzden ayrı bir
    // parametre adı: filKullaniciSinif)
    const filKullaniciSinif = req.query.kullaniciSinif || '';
    const tumKullanicilar = await Kullanici.find({}, 'kullaniciAdi puan soruIndex sinif sube il ilce okul rol rolListesi siralamaCache sonGiris');
    const tumOkullar = await Okul.find().sort({ il: 1, ilce: 1, ad: 1 });
    // v4.17.29-1: Sinif filtresi sube de alabilir: "7" = tum 7. siniflar, "7-A" = yalniz 7A.
    const _subeYaz = s => String(s == null ? '' : s).trim().toLocaleUpperCase('tr-TR');
    const _sfM = /^(\d{1,2})-(.+)$/.exec(String(filKullaniciSinif));
    const filSinifSeviye = _sfM ? _sfM[1] : filKullaniciSinif;
    const filSinifSube = _sfM ? _subeYaz(_sfM[2]) : '';
    const _konumUygun = k => (!filIl || k.il === filIl) && (!filIlce || k.ilce === filIlce) && (!filOkul || k.okul === filOkul);
    const filtreliKullanicilar = tumKullanicilar.filter(k =>
        _konumUygun(k)
        && (!filSinifSeviye || (k.rol === 'ogrenci' && String(k.sinif) === String(filSinifSeviye)
            && (!filSinifSube || _subeYaz(k.sube) === filSinifSube)))
    );
    // v4.17.29-1: Filtre listesi icin mevcut sinif/subeler (secili il/ilce/okul icindeki ogrencilerden):
    //   [{ sinif:'7', subeler:['A','B'] }, ...]
    const _ssMap = {};
    tumKullanicilar.forEach(k => {
        if (k.rol !== 'ogrenci' || !_konumUygun(k)) return;
        const sn = String(Number(k.sinif) || ''); if (!sn) return;
        if (!_ssMap[sn]) _ssMap[sn] = new Set();
        const sb = _subeYaz(k.sube); if (sb) _ssMap[sn].add(sb);
    });
    const sinifSubeSecenekleri = Object.keys(_ssMap).sort((a, b) => a - b)
        .map(sn => ({ sinif: sn, subeler: [..._ssMap[sn]].sort((a, b) => a.localeCompare(b, 'tr')) }));
    const iller = [...new Set(tumKullanicilar.map(k => k.il).filter(Boolean))].sort();
    const ilceler = filIl ? [...new Set(tumKullanicilar.filter(k => k.il === filIl).map(k => k.ilce).filter(Boolean))].sort() : [];
    const okullar = filIlce ? [...new Set(tumKullanicilar.filter(k => k.ilce === filIlce).map(k => k.okul).filter(Boolean))].sort() : [];
    // v4.17.21: Yonetici sifresi ARTIK SAYFA KAYNAGINA GOMULMEZ (base64 kolayca cozulur).
    //   Sayfadaki tum AJAX uclari once oturuma (adminGirisli) bakar; baslik gerekmez.
    const adminToken = '';
    let tumReferanslar = mod === 'referans' ? await ReferansKodu.find().sort({ olusturmaTarih: -1 }).lean() : [];
    // v4.3.30: tip='veli' kodu çift amaçlı. Bir veli kullanıcının ürettiği
    // 'veli' kodu aslında ÖĞRENCİ kaydı yaptırır. Listede doğru etiket için
    // her referansa gercekTip eklenir.
    if (tumReferanslar.length > 0) {
        const veliKodOlusturanlar = [...new Set(
            tumReferanslar.filter(r => r.tip === 'veli' && r.olusturan && r.olusturan !== 'admin')
                          .map(r => r.olusturan)
        )];
        let veliSet = new Set();
        if (veliKodOlusturanlar.length > 0) {
            const veliKullanicilar = await Kullanici.find(
                { kullaniciAdi: { $in: veliKodOlusturanlar }, rol: 'veli' }, 'kullaniciAdi'
            ).lean();
            veliSet = new Set(veliKullanicilar.map(v => v.kullaniciAdi));
        }
        tumReferanslar = tumReferanslar.map(r => {
            let gercekTip = r.tip;
            // Veli'nin ürettiği 'veli' kodu → öğrenci daveti
            if (r.tip === 'veli' && r.olusturan && veliSet.has(r.olusturan)) {
                gercekTip = 'ogrenci';
            }
            return Object.assign({}, r, { gercekTip });
        });
    }
    const yasakliKelimeler = (mod === 'kullanicilar' && YasakliKelime) ? await YasakliKelime.find().sort({ _id: -1 }).lean() : [];
    // v4.16.40: Sistem>Ayarlar — sıralama 30 günlük ortalama eşiği
    let ayarMinOrt30 = -1;
    let ayarStandartLimit = 2; // v4.16.50: varsayilan 2 soru/gun
    let ayarAnalizLimit = 20;  // v4.16.56: analiz surerken gunluk limit
    let ayarTamSoru = 10;      // v4.17.0: tam ogrenme konu basina soru (0 = pasif)
    let ayarTamEsik = 85;      // v4.17.0: tam ogrenme basari esigi (%)
    if (mod === 'ayarlar' || mod === 'ayar-siralama' || mod === 'ayar-limit' || mod === 'ayar-tam-ogrenme') {
        try { const _a = await Ayar.findOne({ anahtar: 'siralama_min_ort30' }).lean(); if (_a && typeof _a.deger === 'number') ayarMinOrt30 = _a.deger; } catch (e) {}
        // v4.16.50: Standart uyeler icin gunluk toplam soru limiti
        try { const _b = await Ayar.findOne({ anahtar: 'standart_gunluk_limit' }).lean(); if (_b && typeof _b.deger === 'number') ayarStandartLimit = _b.deger; } catch (e) {}
        try { const _c = await Ayar.findOne({ anahtar: 'analiz_gunluk_limit' }).lean(); if (_c && typeof _c.deger === 'number') ayarAnalizLimit = _c.deger; } catch (e) {}
        try { const _d = await Ayar.findOne({ anahtar: 'tam_ogrenme_soru' }).lean(); if (_d && typeof _d.deger === 'number') ayarTamSoru = _d.deger; } catch (e) {}
        try { const _e = await Ayar.findOne({ anahtar: 'tam_ogrenme_esik' }).lean(); if (_e && typeof _e.deger === 'number') ayarTamEsik = _e.deger; } catch (e) {}
    }
    const tumHaberler = (mod === 'haberler') ? await Haber.find().sort({ yayinTarih: -1 }).lean() : [];
    // v4.17.20: kaynak:'sistem' kayitlari kullaniciya giden otomatik bildirimlerdir; gelen kutusunda gosterilmez.
    const tumMesajlar = (mod === 'mesajlar') ? await Mesaj.find({ kaynak: { $ne: 'sistem' } }).sort({ yazilmaTarih: -1 }).lean() : [];
    // v4.16.46: Sistem>Duyuru — aktif duyuru + hedefleme icin ogrenci listesi
    let aktifDuyuru = null, duyuruOgrenciler = [];
    if (mod === 'duyuru') {
        try {
            aktifDuyuru = await Duyuru.findOne({ aktif: true }).sort({ yayinTarih: -1 }).lean();
            duyuruOgrenciler = await Kullanici.find(
                { rol: { $nin: ['ogretmen', 'kurumsal', 'veli', 'moderator'] } },
                'kullaniciAdi sinif okul'
            ).sort({ sinif: 1, kullaniciAdi: 1 }).lean();
        } catch (e) { console.error('[duyuru veri]', e.message); }
    }

    // v4.16.33: Düello ekranı verisi (rumuz<->kullanici, hucre sayilari, duello istatistikleri)
    let duelloVeri = null;
    if (mod === 'duello') {
        const dSinif = (req.query.dSinif || '').trim();
        const oyuncuFiltre = dSinif ? { sinif: dSinif } : {};
        const oyuncular = await OyunOyuncu.find(oyuncuFiltre).sort({ sinif: 1, rumuz: 1 }).lean();
        const hucreGrup = await OyunHucre.aggregate([
            ...(dSinif ? [{ $match: { sinif: dSinif } }] : []),
            { $group: { _id: { sinif: '$sinif', sahip: '$sahip' }, n: { $sum: 1 } } }
        ]);
        const hucreMap = {};
        hucreGrup.forEach(h => { hucreMap[h._id.sinif + '|' + h._id.sahip] = h.n; });
        oyuncular.forEach(o => { o.hucreSayisi = hucreMap[o.sinif + '|' + o.kullaniciAdi] || 0; });
        const kayitFiltre = dSinif ? { sinif: dSinif } : {};
        const kayitlar = await DuelloKayit.find(kayitFiltre).sort({ tarih: -1 }).limit(300).lean();
        const istat = {};
        const gir = (ad, rumuz) => { if (!istat[ad]) istat[ad] = { ad, rumuz: rumuz || ad, toplam: 0, galip: 0, maglup: 0 }; return istat[ad]; };
        kayitlar.forEach(k => {
            const a = gir(k.saldiranAd, k.saldiranRumuz), r = gir(k.rakipAd, k.rakipRumuz);
            a.toplam++; r.toplam++;
            if (k.kazananAd === k.saldiranAd) { a.galip++; r.maglup++; } else { r.galip++; a.maglup++; }
        });
        const istatListe = Object.values(istat).sort((x, y) => y.galip - x.galip || y.toplam - x.toplam);
        const dSiniflar = (await OyunOyuncu.distinct('sinif')).filter(Boolean).sort();
        duelloVeri = { dSinif, oyuncular, kayitlar, istatListe, dSiniflar };
    }
    // v4.17.37-2: Duello Analizi — sans eseri kisa surelerle kazanilan duellolar ve hizli isaretleyen oyuncular
    let duelloAnalizVeri = null;
    if (mod === 'duelloAnaliz') {
        try {
            const daGun = Math.max(0, parseInt(req.query.daGun, 10) || 0);
            const daKullanici = String(req.query.daKullanici || '').trim().slice(0, 60);
            const daTumu = req.query.daTumu === '1';
            duelloAnalizVeri = await require('../services/duelloKural').duelloAnaliz({ gun: daGun, kullanici: daKullanici });
            const tumAdlar = new Set([...(await DuelloKayit.distinct('saldiranAd')), ...(await DuelloKayit.distinct('rakipAd'))].filter(Boolean));
            Object.assign(duelloAnalizVeri, { daGun, daKullanici, daTumu, tumAdlar: [...tumAdlar].sort() });
        } catch (e) { console.error('[duello analiz]', e.message); duelloAnalizVeri = { hata: e.message }; }
    }
    // Tüm sekmelerde nav rozeti için okunmamış sayısı
    const okunmamisMesajSayisi = await Mesaj.countDocuments({ okundu: false });
    // v4.3.29: Filtre seçenekleri (sınıf/ders/ünite/konu) artık Unite
    // koleksiyonundan üretilir — soru filtreleme, zorluk raporu, soru ekle
    // ve pdf yükle hep aynı ünite kayıtlarından beslenir. Kademeli: sınıf
    // seçilince o sınıfın dersleri, ders seçilince üniteleri, vb.
    const tumUniteKayitlari = await Unite.find().lean();
    const uniteSinifEsle = (u, s) => String(u.sinif || '') === String(s) || !u.sinif;
    const tumSoruSiniflar = [...new Set(tumUniteKayitlari.map(u => u.sinif).filter(Boolean).map(String))].sort();
    const tumSoruDersler  = [...new Set(
        tumUniteKayitlari
            .filter(u => !filSinif || uniteSinifEsle(u, filSinif))
            .map(u => u.ders).filter(Boolean)
    )].sort();
    const tumSoruUniteler = [...new Set(
        tumUniteKayitlari
            .filter(u => (!filSinif || uniteSinifEsle(u, filSinif)) && (!filDers || u.ders === filDers))
            .map(u => u.uniteAdi).filter(Boolean)
    )].sort();
    const tumSoruKonular  = [...new Set(
        tumUniteKayitlari
            .filter(u => (!filSinif || uniteSinifEsle(u, filSinif)) && (!filDers || u.ders === filDers) && (!filUnite || u.uniteAdi === filUnite))
            .flatMap(u => u.konular || []).filter(Boolean)
    )].sort();
    // v4.3.69: Bugünün aktivite özeti (yalnızca kullanicilar mod'unda hesapla)
    let aktiviteOzetiData = null;
    if (mod === 'kullanicilar') {
        try {
            const { aktiviteOzeti, bugunBaslangic } = require('../services/aktivite');
            aktiviteOzetiData = await aktiviteOzeti(tumKullanicilar, bugunBaslangic());
        } catch (e) {
            console.warn('[admin] aktivite ozeti hesaplanamadi:', e.message);
        }
    }
    // v4.17.37: Soru havuzu (sinif seviyesi > konu; en cok cozen ogrenciye gore kalan soru) — yalniz kullanicilar mod'unda
    let soruHavuzu = null;
    if (mod === 'kullanicilar') {
        try {
            soruHavuzu = await require('../services/soruHavuzu').soruHavuzuHesapla(tumKullanicilar);
        } catch (e) {
            console.warn('[admin] soru havuzu hesaplanamadi:', e.message);
        }
    }
    res.render('admin', {
        mod, editSoru, tumSorular, dersler,
        tumKullanicilar, filtreliKullanicilar,
        iller, ilceler, okullar,
        filIl, filIlce, filOkul,
        filSinif, filDers, filUnite, filKonu, filCikti, filSurec,
        filKullaniciSinif, sinifSubeSecenekleri,
        tumSoruSiniflar, tumSoruDersler, tumSoruUniteler, tumSoruKonular,
        tumOkullar, adminToken,
        tumUniteler: await Unite.find().sort({ sinif:1, ders:1, sira:1, uniteNo:1 }),
        tumReferanslar, yasakliKelimeler, tumHaberler, tumMesajlar, okunmamisMesajSayisi, duelloVeri, duelloAnalizVeri, ayarMinOrt30, ayarStandartLimit, ayarAnalizLimit, ayarTamSoru, ayarTamEsik, aktifDuyuru, duyuruOgrenciler,
        aktiviteOzetiData, soruHavuzu
    });
    } catch (err) {
        console.error('[/admin] HATA:', err);
        res.status(500).send('<pre style="font-family:monospace; padding:20px; background:#fee; border:1px solid #f99;">'
            + '<b>Admin Sayfası Hatası</b>\n\n'
            + 'Mod: ' + (req.query.mod || '(yok)') + '\n\n'
            + 'Mesaj: ' + (err.message || err) + '\n\n'
            + 'Stack:\n' + (err.stack || '') + '</pre>');
    }
});

// ── Soru CRUD ────────────────────────────────────────────────────────────────
// v5.0.0.0: Soru tipi (coktan / bosluk / eslestirme) — tipe ozel alanlar ve dogrulama services/soruTipi.js'te
const soruTipi = require('../services/soruTipi');
function tipAlanlari(body) {
    const f = soruTipi.formdanAl(body);
    if (f.tip === 'coktan') return { tip: 'coktan', bosluklar: [], eslestirmeSol: [], eslestirmeSag: [], dogruYanlis: [] };
    // Yeni tiplerde sik ve dogru cevap indexi tutulmaz
    return Object.assign(f, { secenekler: [], dogruCevapIndex: null, tabloBaslik: [] });
}
function soruDogrula(body) {
    if (!body.soruMetni || !body.soruMetni.trim()) return 'Soru metni boş olamaz.';
    if (soruTipi.formdanAl(body).tip !== 'coktan') {
        const h = soruTipi.formDogrula(body);
        return h ? h.replace(/['\\<>\r\n]/g, ' ') : null; // alert('...') icine guvenle girsin
    }
    for (var i = 0; i < 4; i++) {
        var m = (body['metin' + i] || '').trim();
        var g = (body['gorsel' + i] || '').trim();
        if (!m && !g) return (String.fromCharCode(65+i) + ' şıkkı boş olamaz. Metin veya görsel girin.');
    }
    if (body.dogruCevap === undefined || body.dogruCevap === '' || isNaN(parseInt(body.dogruCevap))) return 'Doğru cevap belirtilmeli.';
    return null;
}

router.post('/soru-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    var hata = soruDogrula(req.body);
    if (hata) return res.send("<script>alert('" + hata + "'); window.history.back();</script>");
    // v4.16.35: ONLEME — ayni metin+siklar (ayni sinif/ders) zaten var mi?
    try {
        const { soruImza } = require('../services/duplicateTespit');
        const yeniImza = soruImza(Object.assign({ soruMetni: req.body.soruMetni, secenekler: [
            { metin: req.body.metin0 }, { metin: req.body.metin1 }, { metin: req.body.metin2 }, { metin: req.body.metin3 }
        ] }, tipAlanlari(req.body))).tam;
        const adaylar = await Soru.find({ sinif: req.body.sinif, ders: req.body.ders }, 'soruNo soruMetni secenekler tip bosluklar eslestirmeSol eslestirmeSag dogruYanlis').lean();
        const ayni = adaylar.find(a => soruImza(a).tam === yeniImza);
        if (ayni) {
            return res.send("<script>alert('Bu soru zaten kayitli (Soru No: " + (ayni.soruNo || '?') + "). Ayni metin ve siklara sahip soru tekrar eklenemez.'); window.history.back();</script>");
        }
    } catch (e) { console.error('[soru-ekle dup-kontrol]', e.message); }
    // v4.8.14: soruNo — en kucuk bos numarayi doldur (silinen numara tekrar kullanilir)
    const [yeniNo] = await bosSoruNo(1);
    await new Soru({ soruNo: yeniNo, sinif: req.body.sinif, ders: req.body.ders, konu: req.body.konu, ogrenmeCiktisi: req.body.ogrenmeCiktisi||'', surecBileseni: req.body.surecBileseni||'', unite: req.body.unite||'', soruOnculu1: req.body.soruOnculu1||'', soruOnculu1Resmi: req.body.soruOnculu1Resmi||'', soruOnculu2: req.body.soruOnculu2||'', soruOnculu2Resmi: req.body.soruOnculu2Resmi||'', soruOnculu3: req.body.soruOnculu3||'', soruOnculu3Resmi: req.body.soruOnculu3Resmi||'', soruMetni: req.body.soruMetni, sikDizilimi: req.body.sikDizilimi||'yatay', durum: req.body.durum||'taslak', tabloBaslik: req.body.tabloBaslik ? JSON.parse(req.body.tabloBaslik) : [], secenekler: [{ metin: req.body.metin0, gorsel: req.body.gorsel0 }, { metin: req.body.metin1, gorsel: req.body.gorsel1 }, { metin: req.body.metin2, gorsel: req.body.gorsel2 }, { metin: req.body.metin3, gorsel: req.body.gorsel3 }], dogruCevapIndex: parseInt(req.body.dogruCevap), ...tipAlanlari(req.body) }).save();
    res.redirect('/admin?mod=soruListesi');
});

router.post('/soru-guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    var hata = soruDogrula(req.body);
    if (hata) return res.send("<script>alert('" + hata + "'); window.history.back();</script>");
    // v4.16.35: ONLEME — guncelleme sonrasi BASKA bir soruyla ayni metin+siklar olmasin
    try {
        const { soruImza } = require('../services/duplicateTespit');
        const yeniImza = soruImza(Object.assign({ soruMetni: req.body.soruMetni, secenekler: [
            { metin: req.body.metin0 }, { metin: req.body.metin1 }, { metin: req.body.metin2 }, { metin: req.body.metin3 }
        ] }, tipAlanlari(req.body))).tam;
        const adaylar = await Soru.find({ sinif: req.body.sinif, ders: req.body.ders, _id: { $ne: req.body.id } }, 'soruNo soruMetni secenekler tip bosluklar eslestirmeSol eslestirmeSag dogruYanlis').lean();
        // v5.0.6.0: Telafi ekraninda "Farkli sorular" denen ciftler (DuplicateYoksay) burada da engel olmaz
        //   (imza yalniz soru metni + sik metinlerine bakar; gorseli farkli sorular ayni gorunebilir).
        const DuplicateYoksay = require('../models/DuplicateYoksay');
        const yoksay = new Set((await DuplicateYoksay.find({ $or: [{ aId: req.body.id }, { bId: req.body.id }] }, 'anahtar').lean()).map(y => y.anahtar));
        const ayni = adaylar.find(a => soruImza(a).tam === yeniImza && !yoksay.has(DuplicateYoksay.anahtarUret(req.body.id, a._id)));
        if (ayni) {
            return res.send("<script>alert('Bu degisiklik baska bir soruyla ayni olurdu (Soru No: " + (ayni.soruNo || '?') + "). Kaydedilmedi.'); window.history.back();</script>");
        }
    } catch (e) { console.error('[soru-guncelle dup-kontrol]', e.message); }
    var ekGuncelleme = {};
    if (req.body.durum === 'yayinda') ekGuncelleme.yayinTarih = new Date();
    // Numarasız soruya numara ata (özellikle PDF'den gelen taslakta soruNo yoksa)
    const mevcut = await Soru.findById(req.body.id).select('soruNo').lean();
    if (!mevcut || !mevcut.soruNo) {
        const [bosNo] = await bosSoruNo(1);
        ekGuncelleme.soruNo = bosNo;
    }
    await Soru.findByIdAndUpdate(req.body.id, { sinif: req.body.sinif, ders: req.body.ders, konu: req.body.konu, ogrenmeCiktisi: req.body.ogrenmeCiktisi||'', surecBileseni: req.body.surecBileseni||'', unite: req.body.unite||'', soruOnculu1: req.body.soruOnculu1||'', soruOnculu1Resmi: req.body.soruOnculu1Resmi||'', soruOnculu2: req.body.soruOnculu2||'', soruOnculu2Resmi: req.body.soruOnculu2Resmi||'', soruOnculu3: req.body.soruOnculu3||'', soruOnculu3Resmi: req.body.soruOnculu3Resmi||'', soruMetni: req.body.soruMetni, sikDizilimi: req.body.sikDizilimi||'yatay', durum: req.body.durum||'taslak', tabloBaslik: req.body.tabloBaslik ? JSON.parse(req.body.tabloBaslik) : [], secenekler: [{ metin: req.body.metin0, gorsel: req.body.gorsel0 }, { metin: req.body.metin1, gorsel: req.body.gorsel1 }, { metin: req.body.metin2, gorsel: req.body.gorsel2 }, { metin: req.body.metin3, gorsel: req.body.gorsel3 }], dogruCevapIndex: parseInt(req.body.dogruCevap), ...tipAlanlari(req.body), ...ekGuncelleme });
    // v4.16.21: kaydetten sonra AYNI filtreye geri don (sinif/ders tekrar secilmesin)
    // v4.16.32: kaydetten sonra AYNI duzenleme sayfasinda kal (listeye donme)
    const _gqs = new URLSearchParams({ mod: 'soruEkle', duzenle: String(req.body.id || '') });
    ['filSinif','filDers','filUnite','filKonu','filCikti','filSurec'].forEach(f => { if (req.body[f]) _gqs.set(f, req.body[f]); });
    res.redirect('/admin?' + _gqs.toString());
});

// v4.16.40: Sistem ayarlarini kaydet (30 gunluk ortalama esigi). deger < 0 => filtre kapali.
// v4.16.46: DUYURU — yayinla (varsa oncekini pasife ceker) / kaldir.
//   Gorsel base64 olarak gelir, Cloudinary'ye yuklenir (mevcut altyapi).
// v4.16.47: YEDEKLEME — tum koleksiyonlari JSON olarak indir.
router.get('/admin/yedek-al', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { yedekAl } = require('../services/yedekleme');
        const yedek = await yedekAl();
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        const dosyaAdi = 'lgs-yedek-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="' + dosyaAdi + '"');
        res.send(JSON.stringify(yedek));
    } catch (e) {
        console.error('[yedek-al] HATA:', e.message);
        res.status(500).send('Yedek alinamadi: ' + e.message);
    }
});

// v4.16.47: GERI YUKLEME — yuklenen JSON yedegini uygular.
//   mod 'birlestir' (varsayilan): ayni _id uzerine yazilir, digerleri korunur.
//   mod 'sifirla': koleksiyonlar once TAMAMEN silinir, sonra yedek yazilir.
router.post('/admin/yedek-geri-yukle', uploadYedek.single('yedekDosya'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file || !req.file.buffer) {
            return res.send("<script>alert('Yedek dosyasi secilmedi.'); window.history.back();</script>");
        }
        const onay = (req.body.onayMetni || '').trim();
        if (onay !== 'GERI YUKLE') {
            return res.send("<script>alert('Onay metni hatali. Kutuya tam olarak: GERI YUKLE yazmalisiniz.'); window.history.back();</script>");
        }
        const mod = (req.body.yukleModu === 'sifirla') ? 'sifirla' : 'birlestir';

        let yedek;
        try {
            yedek = JSON.parse(req.file.buffer.toString('utf8'));
        } catch (pe) {
            return res.send("<script>alert('Dosya okunamadi: gecerli bir JSON yedegi degil.'); window.history.back();</script>");
        }

        const { geriYukle } = require('../services/yedekleme');
        const sonuc = await geriYukle(yedek, mod);

        const esc = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Geri Yukleme Sonucu</title>';
        h += '<style>body{font-family:system-ui,Arial,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#222;}';
        h += 'table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;}th,td{padding:7px 9px;border-bottom:1px solid #eee;text-align:left;}';
        h += 'th{background:#f5f5f5;}.ok{background:#2e7d32;color:#fff;padding:10px 14px;border-radius:8px;}';
        h += '.btn{display:inline-block;padding:9px 18px;border-radius:6px;text-decoration:none;font-weight:600;background:#eee;color:#333;margin-top:18px;}</style></head><body>';
        h += '<h2>♻️ Geri Yukleme Tamamlandi</h2>';
        h += '<p class="ok">Yedek uygulandi. Mod: <b>' + (mod === 'sifirla' ? 'Sifirla ve yukle' : 'Birlestir (uzerine yaz)') + '</b>';
        if (yedek && yedek.tarih) h += ' &middot; Yedek tarihi: ' + esc(yedek.tarih);
        h += '</p>';
        h += '<table><thead><tr><th>Koleksiyon</th><th>Kayit</th><th>Durum</th></tr></thead><tbody>';
        sonuc.forEach(r => {
            h += '<tr><td>' + esc(r.koleksiyon) + '</td><td>' + esc(r.adet) + '</td><td>' + esc(r.durum) + '</td></tr>';
        });
        h += '</tbody></table>';
        h += '<p style="font-size:13px; color:#666; margin-top:14px;">Not: Siralamalar ve puanlar bir sonraki gece hesabinda ya da admin panelindeki "⏰ Hesapla" ile tazelenir.</p>';
        h += '<a class="btn" href="/admin?mod=yedek">Yedekleme ekranina don</a>';
        h += '</body></html>';
        res.send(h);
    } catch (e) {
        console.error('[yedek-geri-yukle] HATA:', e.message);
        res.status(500).send('Geri yukleme hatasi: ' + e.message);
    }
});

router.post('/admin/duyuru-yayinla', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const metin    = (req.body.metin || '').trim();
        const kilitli  = req.body.kilitli === '1';
        const hedefTip = ['hepsi', 'sinif', 'kullanicilar'].includes(req.body.hedefTip) ? req.body.hedefTip : 'hepsi';

        let hedefSiniflar = [];
        if (hedefTip === 'sinif') {
            const ham = req.body.hedefSiniflar;
            const dizi = Array.isArray(ham) ? ham : (ham ? [ham] : []);
            hedefSiniflar = dizi.map(x => Number(x)).filter(x => Number.isFinite(x) && x >= 1 && x <= 13);
            if (!hedefSiniflar.length) {
                return res.send("<script>alert('En az bir sinif seviyesi secmelisiniz.'); window.history.back();</script>");
            }
        }
        let hedefKullanicilar = [];
        if (hedefTip === 'kullanicilar') {
            const ham = req.body.hedefKullanicilar;
            const dizi = Array.isArray(ham) ? ham : (ham ? [ham] : []);
            hedefKullanicilar = dizi.map(x => String(x).trim()).filter(Boolean);
            if (!hedefKullanicilar.length) {
                return res.send("<script>alert('En az bir kullanici secmelisiniz.'); window.history.back();</script>");
            }
        }

        // Gorsel: yeni base64 geldiyse yukle, yoksa mevcut url korunur
        let gorselUrl = (req.body.mevcutGorselUrl || '').trim();
        const gorselVeri = (req.body.gorselVeri || '').trim();
        if (gorselVeri) {
            try {
                const { gorselYukle } = require('../services/cloudinaryYukle');
                gorselUrl = await gorselYukle(gorselVeri, 'lgs-duyuru');
            } catch (ge) {
                console.error('[duyuru gorsel]', ge.message);
                return res.send("<script>alert('Gorsel yuklenemedi: " + String(ge.message).replace(/'/g, "") + "'); window.history.back();</script>");
            }
        }

        if (!metin && !gorselUrl) {
            return res.send("<script>alert('Duyuru icin en az bir metin veya gorsel gerekli.'); window.history.back();</script>");
        }

        await Duyuru.updateMany({ aktif: true }, { $set: { aktif: false } });
        await new Duyuru({
            aktif: true, metin, gorselUrl, kilitli, hedefTip, hedefSiniflar, hedefKullanicilar
        }).save();

        res.redirect('/admin?mod=duyuru&yayinlandi=1');
    } catch (e) {
        console.error('[duyuru-yayinla] HATA:', e.message);
        res.status(500).send('Duyuru yayinlanamadi: ' + e.message);
    }
});

router.post('/admin/duyuru-kaldir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Duyuru.updateMany({ aktif: true }, { $set: { aktif: false } });
        res.redirect('/admin?mod=duyuru&kaldirildi=1');
    } catch (e) {
        console.error('[duyuru-kaldir] HATA:', e.message);
        res.status(500).send('Duyuru kaldirilamadi: ' + e.message);
    }
});

// v4.16.58: Ayarlar kart/alt-sayfa yapisina bolundu. Her alt sayfa KENDI alanini
//   gonderdigi icin, burada SADECE gonderilen alanlar guncellenir. (Onceki surumde
//   ucu birden yazildigindan, tek alanli form digerlerini varsayilana dondururdu.)
router.post('/admin/ayar-kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const yaz = async (anahtar, deger) => {
            await Ayar.updateOne({ anahtar }, { $set: { deger, guncelleme: new Date() } }, { upsert: true });
        };

        if (Object.prototype.hasOwnProperty.call(req.body, 'siralamaMinOrt30')) {
            let ham = String(req.body.siralamaMinOrt30 == null ? '' : req.body.siralamaMinOrt30).trim().replace(',', '.');
            let deger = (ham === '') ? -1 : parseFloat(ham);
            if (!isFinite(deger)) deger = -1;
            await yaz('siralama_min_ort30', deger);
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'standartGunlukLimit')) {
            let limit = parseInt(String(req.body.standartGunlukLimit == null ? '' : req.body.standartGunlukLimit).trim(), 10);
            if (!Number.isFinite(limit) || limit < 1) limit = 2;
            if (limit > 500) limit = 500;
            await yaz('standart_gunluk_limit', limit);
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'tamOgrenmeSoru')) {
            let t = parseInt(String(req.body.tamOgrenmeSoru == null ? '' : req.body.tamOgrenmeSoru).trim(), 10);
            if (!Number.isFinite(t) || t < 0) t = 10;
            if (t > 200) t = 200;
            await yaz('tam_ogrenme_soru', t);
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'tamOgrenmeEsik')) {
            let e2 = parseInt(String(req.body.tamOgrenmeEsik == null ? '' : req.body.tamOgrenmeEsik).trim(), 10);
            if (!Number.isFinite(e2) || e2 < 1) e2 = 85;
            if (e2 > 100) e2 = 100;
            await yaz('tam_ogrenme_esik', e2);
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'analizGunlukLimit')) {
            let aLimit = parseInt(String(req.body.analizGunlukLimit == null ? '' : req.body.analizGunlukLimit).trim(), 10);
            if (!Number.isFinite(aLimit) || aLimit < 1) aLimit = 20;
            if (aLimit > 999) aLimit = 999;
            await yaz('analiz_gunluk_limit', aLimit);
        }

        const donus = (typeof req.body.donus === 'string' && req.body.donus.indexOf('/admin') === 0)
            ? req.body.donus : '/admin?mod=ayarlar';
        res.redirect(donus + (donus.indexOf('?') === -1 ? '?' : '&') + 'kaydedildi=1');
    } catch (e) {
        console.error('[ayar-kaydet] HATA:', e.message);
        res.send("<script>alert('Ayar kaydedilemedi: " + e.message + "'); location.href='/admin?mod=ayarlar';</script>");
    }
});

router.post('/soru-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    await Soru.findByIdAndDelete(req.body.id);
    res.redirect('/admin?mod=soruListesi');
});

// v4.14.0: Sorular listesinden HIZLI durum degistirme (yayinda / taslak / duraklat).
//   soru-guncelle ile ayni yan etkiler: yayina alirken yayinTarih ve numarasiz
//   soruya numara atanir. Diger alanlar korunur.
router.post('/soru-durum-degistir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const id = req.body.id;
    const durum = req.body.durum;
    // v4.14.1: islem sonrasi AYNI filtreye (sinif/ders/unite/konu) geri don
    const qs = new URLSearchParams({ mod: 'soruListesi' });
    ['filSinif', 'filDers', 'filUnite', 'filKonu', 'filCikti', 'filSurec'].forEach(f => { if (req.query[f]) qs.set(f, req.query[f]); });
    const geri = '/admin?' + qs.toString();
    if (['taslak', 'yayinda', 'duraklat'].indexOf(durum) === -1) return res.redirect(geri);
    const ek = { durum };
    if (durum === 'yayinda') {
        ek.yayinTarih = new Date();
        const mevcut = await Soru.findById(id).select('soruNo').lean();
        if (!mevcut || !mevcut.soruNo) { const [bosNo] = await bosSoruNo(1); ek.soruNo = bosNo; }
    }
    await Soru.findByIdAndUpdate(id, ek);
    res.redirect(geri);
});

router.post('/soru-istatistik-sifirla', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Soru.updateMany({}, { $set: { cozulmeSayisi: 0, dogruSayisi: 0, ortalamaSure: 0, hamPuan: null, zorlukKatsayisi: 3, cozumSureleriTum: [], dogruCevapSureleri: [] } });
        await Kullanici.updateMany({}, { $set: { soruIndex: 0 } });
        await CevapKaydi.deleteMany({});
        res.send('<script>alert("Soru istatistikleri sıfırlandı!"); window.location.href="/admin?mod=sifirla";</script>');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// ── Kullanıcı ────────────────────────────────────────────────────────────────
// v4.9.1: Analiz etiketi onarimi. v4.8.19 ONCESI cevap vermis kullanicilarin
//   analiz sorulari etiketsiz oldugundan gunluk hedefe yansiyordu. Bu arac,
//   kullanicinin TUM cevaplarini kronolojik replay edip analiz donemindekileri
//   (canli etiketleme ile ayni mantik) geriye donuk 'analiz:true' yapar.
//   Kuru calisma: /admin/analiz-etiket-onar?kullanici=ADI
//   Uygula:       /admin/analiz-etiket-onar?kullanici=ADI&uygula=1
// v4.16.8: Mukerrer (cift-POST) CevapKaydi temizleme — ADMIN SAYFASI.
//   /admin/mukerrer-temizle          -> KURU CALISMA (kac mukerrer var, SILMEZ)
//   /admin/mukerrer-temizle?uygula=1 -> gercekten siler
//   Kural: her (kullaniciAdi,soruId) icin ilk kayit tutulur; son tutulandan
//   <= 5 sn sonrasi mukerrer sayilip silinir. Gercek tekrar cozum (dk/saat sonra) korunur.
router.get('/admin/mukerrer-temizle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const uygula = req.query.uygula === '1';
    const PENCERE_MS = 5000;
    try {
        const tum = await CevapKaydi.find({}, '_id kullaniciAdi soruId tarih dogruMu sure')
            .sort({ kullaniciAdi: 1, soruId: 1, tarih: 1 }).lean();
        const silinecek = [];
        const ciftler = []; // { tutulan, silinen }
        let prevKey = null, sonTutulan = null;
        for (const r of tum) {
            const key = r.kullaniciAdi + '|' + String(r.soruId);
            const ts = r.tarih ? new Date(r.tarih).getTime() : 0;
            const sonTs = (sonTutulan && sonTutulan.tarih) ? new Date(sonTutulan.tarih).getTime() : null;
            if (key === prevKey && sonTs != null && (ts - sonTs) <= PENCERE_MS) {
                silinecek.push(r._id);
                ciftler.push({ tutulan: sonTutulan, silinen: r });
            } else {
                prevKey = key; sonTutulan = r;
            }
        }
        let silindi = 0;
        if (uygula && silinecek.length) {
            const sonuc = await CevapKaydi.deleteMany({ _id: { $in: silinecek } });
            silindi = sonuc.deletedCount || 0;
        }

        const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const fmtT = (x) => { try { return new Date(x).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', hour12: false }) + '.' + String(new Date(x).getMilliseconds()).padStart(3, '0'); } catch (e) { return esc(x); } };
        const dg = (b) => b ? '<span style="color:#137333;">dogru</span>' : '<span style="color:#c62828;">yanlis</span>';

        const LIMIT = 3000;
        const gosterilen = ciftler.slice(0, LIMIT);
        let satirlar = '';
        for (let i = 0; i < gosterilen.length; i++) {
            const c = gosterilen[i];
            const tut = c.tutulan, sil = c.silinen;
            const farkMs = (new Date(sil.tarih).getTime() - new Date(tut.tarih).getTime());
            const fark = (farkMs / 1000).toFixed(1) + ' sn';
            // Tutulan satiri
            satirlar += '<tr style="border-top:2px solid #999;">'
                + '<td style="text-align:right; color:#888;">' + (i + 1) + '</td>'
                + '<td style="color:#137333; font-weight:600;">TUTULAN</td>'
                + '<td>' + esc(tut.kullaniciAdi) + '</td>'
                + '<td style="font-family:monospace; font-size:12px;">' + esc(String(tut.soruId)) + '</td>'
                + '<td>' + fmtT(tut.tarih) + '</td>'
                + '<td>' + dg(tut.dogruMu) + '</td>'
                + '<td style="text-align:right;">' + esc(tut.sure) + '</td>'
                + '<td style="font-family:monospace; font-size:11px; color:#888;">' + esc(String(tut._id)) + '</td>'
                + '<td></td>'
                + '</tr>';
            // Silinen satiri
            satirlar += '<tr style="background:#fff5f5;">'
                + '<td></td>'
                + '<td style="color:#c62828; font-weight:600;">' + (uygula ? 'SILINDI' : 'SILINECEK') + '</td>'
                + '<td>' + esc(sil.kullaniciAdi) + '</td>'
                + '<td style="font-family:monospace; font-size:12px;">' + esc(String(sil.soruId)) + '</td>'
                + '<td>' + fmtT(sil.tarih) + '</td>'
                + '<td>' + dg(sil.dogruMu) + '</td>'
                + '<td style="text-align:right;">' + esc(sil.sure) + '</td>'
                + '<td style="font-family:monospace; font-size:11px; color:#888;">' + esc(String(sil._id)) + '</td>'
                + '<td style="text-align:right; color:#c62828;">' + fark + '</td>'
                + '</tr>';
        }
        const tabloNot = ciftler.length > LIMIT
            ? ('<p style="color:#c62828;">Not: ' + ciftler.length + ' mukerrerin ilk ' + LIMIT + ' tanesi listelendi.</p>')
            : '';

        const ozet = '<h2 style="margin:0 0 8px;">Mukerrer (cift-POST) cevap temizleme</h2>'
            + '<p style="line-height:1.6;"><b>Mod:</b> ' + (uygula ? 'UYGULA (silindi)' : 'KURU CALISMA (rapor, silme YOK)') + '<br>'
            + '<b>Toplam kayit:</b> ' + tum.length + '<br>'
            + '<b>Mukerrer (silinecek) cift:</b> ' + silinecek.length
            + (uygula ? ('<br><b>SILINEN:</b> ' + silindi) : '') + '</p>'
            + (uygula
                ? '<p style="color:#137333;">Tamamlandi. puan/dersPuanlari gece cron\'unda CevapKaydi\'ndan yeniden kurulur.</p>'
                : (silinecek.length
                    ? '<p><a href="/admin/mukerrer-temizle?uygula=1" style="background:#c62828; color:#fff; padding:8px 16px; border-radius:6px; text-decoration:none; font-weight:600;">Bu kayitlari SIL (?uygula=1)</a></p>'
                    : '<p style="color:#137333;">Mukerrer kayit yok.</p>'));

        const tablo = ciftler.length
            ? ('<table cellspacing="0" cellpadding="6" style="border-collapse:collapse; font:13px sans-serif; border:1px solid #ccc;">'
                + '<thead><tr style="background:#f0f0f0;">'
                + '<th>#</th><th>Tip</th><th>Kullanici</th><th>SoruId</th><th>Tarih</th><th>Sonuc</th><th>Sure</th><th>_id</th><th>Fark</th>'
                + '</tr></thead><tbody>' + satirlar + '</tbody></table>')
            : '';

        res.send('<div style="padding:16px; font:14px sans-serif;">' + ozet + tabloNot + tablo + '</div>');
    } catch (e) {
        res.status(500).send('Hata: ' + e.message);
    }
});

router.get('/admin/analiz-etiket-onar', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const kullaniciAdi = (req.query.kullanici || '').trim();
    const uygula = req.query.uygula === '1';
    if (!kullaniciAdi) return res.status(400).send('kullanici parametresi gerekli. Ornek: /admin/analiz-etiket-onar?kullanici=zaynephafsa');
    try {
        const k = await Kullanici.findOne({ kullaniciAdi }).lean();
        if (!k) return res.status(404).send('Kullanici bulunamadi: ' + kullaniciAdi);

        const yayindaSorular = await Soru.find({ durum: 'yayinda', sinif: String(k.sinif) }, 'ders unite konu').lean();
        let kapaliSet = new Set();
        try {
            const kapali = await KonuIzin.find({ sinif: String(k.sinif), acik: false }, 'ders unite konu').lean();
            kapaliSet = new Set(kapali.map(x => (x.ders||'')+'|'+(x.unite||'')+'|'+(x.konu||'')));
        } catch (e) {}
        const konuToplam = {};
        yayindaSorular.forEach(s => {
            const tk = (s.ders||'')+'|'+(s.unite||'')+'|'+(s.konu||'');
            if (kapaliSet.has(tk)) return;
            konuToplam[tk] = (konuToplam[tk] || 0) + 1;
        });

        const cevaplar = await CevapKaydi.find({ kullaniciAdi }).sort({ tarih: 1, _id: 1 }).lean();
        const soruIdSet = [...new Set(cevaplar.map(c => String(c.soruId)))];
        const soruDocs = soruIdSet.length ? await Soru.find({ _id: { $in: soruIdSet } }, 'ders unite konu').lean() : [];
        const idTopic = {};
        soruDocs.forEach(s => { idTopic[String(s._id)] = (s.ders||'')+'|'+(s.unite||'')+'|'+(s.konu||''); });

        function analizEksikMi(konuCevap) {
            for (const tk of Object.keys(konuToplam)) {
                if ((konuCevap[tk] || 0) < Math.min(2, konuToplam[tk])) return true;
            }
            return false;
        }

        const konuCevap = {};
        const seen = new Set();
        const analizIds = [];
        for (const c of cevaplar) {
            if (analizEksikMi(konuCevap)) analizIds.push(c._id);
            const sid = String(c.soruId);
            if (!seen.has(sid)) {
                seen.add(sid);
                const tk = idTopic[sid];
                if (tk && konuToplam[tk] !== undefined) konuCevap[tk] = (konuCevap[tk] || 0) + 1;
            }
        }

        const zatenEtiketli = cevaplar.filter(c => c.analiz === true).length;
        let rapor = 'Kullanici: ' + kullaniciAdi + ' (sinif ' + k.sinif + ')\n'
            + 'Toplam cevap: ' + cevaplar.length + '\n'
            + 'Acik konu sayisi: ' + Object.keys(konuToplam).length + '\n'
            + 'Analiz olarak isaretlenecek cevap: ' + analizIds.length + '\n'
            + 'Hali hazirda analiz=true: ' + zatenEtiketli + '\n';
        if (uygula) {
            if (analizIds.length) await CevapKaydi.updateMany({ _id: { $in: analizIds } }, { $set: { analiz: true } });
            rapor += '\nUYGULANDI: ' + analizIds.length + ' cevap analiz=true yapildi. Hedef yeniden hesaplanacaktir.';
        } else {
            rapor += '\nKURU CALISMA (degisiklik yok). Uygulamak icin URL sonuna &uygula=1 ekle.';
        }
        res.type('text/plain; charset=utf-8').send(rapor);
    } catch (e) {
        console.error('[analiz-etiket-onar]', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

router.post('/kullanici-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Kullanici.findOneAndDelete({ kullaniciAdi: req.body.kullaniciAdi });
        await CevapKaydi.deleteMany({ kullaniciAdi: req.body.kullaniciAdi });
        const params = new URLSearchParams({ mod: 'kullanicilar', il: req.body.il || '', ilce: req.body.ilce || '', okul: req.body.okul || '' }).toString();
        res.redirect('/admin?' + params);
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// ── Veri sıfırla ─────────────────────────────────────────────────────────────
router.post('/sifirla', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Kullanici.updateMany({}, { $set: { soruIndex: 0, puan: 0, toplamSure: 0, dersPuanlari: [] } });
        await Soru.updateMany({}, { $set: { cozulmeSayisi: 0, dogruSayisi: 0, ortalamaSure: 0, hamPuan: null, zorlukKatsayisi: 3, cozumSureleriTum: [], dogruCevapSureleri: [] } });
        await CevapKaydi.deleteMany({});
        res.send('<script>alert("Tüm veriler sıfırlandı!"); window.location.href="/admin?mod=soruListesi";</script>');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// ── Okul CRUD ────────────────────────────────────────────────────────────────
router.get('/api/okullar', async (req, res) => {
    try {
        const { il, ilce } = req.query;
        const filtre = {};
        if (il) filtre.il = { $regex: new RegExp('^' + il.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') };
        if (ilce) filtre.ilce = { $regex: new RegExp('^' + ilce.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') };
        const okullar = await Okul.find(filtre, 'ad').sort({ ad: 1 });
        res.json(okullar.map(o => o.ad));
    } catch (err) { res.status(500).json([]); }
});

router.post('/okul-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const varMi = await Okul.findOne({ il: req.body.il, ilce: req.body.ilce, ad: req.body.ad });
        if (!varMi) await new Okul({ il: req.body.il, ilce: req.body.ilce, ad: req.body.ad }).save();
        res.redirect('/admin?mod=okullar');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

router.post('/okul-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Okul.findByIdAndDelete(req.body.id);
        res.redirect('/admin?mod=okullar');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

router.post('/okul-guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Okul.findByIdAndUpdate(req.body.id, { il: req.body.il, ilce: req.body.ilce, ad: req.body.ad });
        res.redirect('/admin?mod=okullar');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

router.post('/okul-kaydet', async (req, res) => {
    try {
        const { il, ilce, ad } = req.body;
        if (!il || !ilce || !ad) return res.status(400).json({ ok: false });
        const varMi = await Okul.findOne({ il, ilce, ad });
        if (!varMi) await new Okul({ il, ilce, ad }).save();
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ ok: false }); }
});

// ── Excel'den Okul Yükleme ───────────────────────────────────────────────────
router.post('/okul-excel-yukle', uploadOkulExcel.single('okulExcelDosyasi'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file) return res.status(400).json({ hata: 'Excel dosyası seçilmedi.' });
        const XLSX = require('xlsx');
        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const satirlar = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
        const okullar = [];
        for (let i = 1; i < satirlar.length; i++) {
            const s = satirlar[i];
            if (!s || s.every(h => !h)) continue;
            const il  = s[0] ? String(s[0]).trim() : '';
            const ilce = s[1] ? String(s[1]).trim() : '';
            const ad  = s[2] ? String(s[2]).trim() : '';
            if (il && ilce && ad) okullar.push({ il, ilce, ad });
        }
        res.json({ ok: true, onizleme: okullar, toplam: okullar.length });
    } catch (err) {
        console.error('[Okul Excel Hatası]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

router.post('/okul-excel-kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { okullar, mod } = req.body;
        if (!Array.isArray(okullar) || okullar.length === 0)
            return res.status(400).json({ hata: 'Kaydedilecek okul yok.' });
        if (mod === 'sifirla') {
            await Okul.deleteMany({});
            await Okul.insertMany(okullar.map(o => ({ il: o.il, ilce: o.ilce, ad: o.ad })));
            res.json({ ok: true, eklenen: okullar.length, atlanan: 0 });
        } else {
            // Mevcut okulları çek, set olarak karşılaştır
            const mevcutlar = await Okul.find({}, 'il ilce ad');
            const mevcutSet = new Set(mevcutlar.map(o => o.il+'||'+o.ilce+'||'+o.ad));
            const yeniler = okullar.filter(o => !mevcutSet.has(o.il+'||'+o.ilce+'||'+o.ad));
            if (yeniler.length > 0) await Okul.insertMany(yeniler.map(o => ({ il: o.il, ilce: o.ilce, ad: o.ad })));
            res.json({ ok: true, eklenen: yeniler.length, atlanan: okullar.length - yeniler.length });
        }
    } catch (err) {
        console.error('[Okul Kayıt Hatası]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

// ── Excel'den Ünite/Konu Yükleme ─────────────────────────────────────────────

// v4.3.26: Ünite/Konu Excel şablonu indir.
// Tüm kayıtlı üniteler ve konuları, yükleme formatında bir Excel dosyasına
// yazılır. Boş başlık satırı + her konu ayrı satır.
// Sütunlar: Sınıf | Ders | Ünite No | Ünite Adı | Konu
router.get('/unite-sablon-indir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const XLSX = require('xlsx');
        const uniteler = await Unite.find().sort({ sinif: 1, ders: 1, uniteNo: 1 }).lean();
        const satirlar = [['Sınıf', 'Ders', 'Ünite No', 'Ünite Adı', 'Konu', 'Öğrenme Çıktıları', 'Süreç Bileşenleri']];
        if (uniteler.length === 0) {
            // Kayıt yoksa örnek bir satır koy ki şablon boş olmasın
            satirlar.push(['8', 'Matematik', '1', 'Çarpanlar ve Katlar', 'Asal Çarpanlar', '', '']);
        } else {
            uniteler.forEach(u => {
                // v4.16.14: konuDetay'dan çıktı/süreç sütunları da yazılır (round-trip)
                const kd = {};
                (u.konuDetay || []).forEach(d => { kd[d.konu] = d.ciktilar || []; });
                const konular = (u.konular && u.konular.length > 0) ? u.konular : [''];
                let ilk = true;
                konular.forEach(konu => {
                    const ciktilar = kd[konu] || [];
                    const uniteHuc = () => ilk ? [u.sinif || '', u.ders || '', u.uniteNo || '', u.uniteAdi || ''] : ['', '', '', ''];
                    if (ciktilar.length === 0) {
                        satirlar.push([...uniteHuc(), konu || '', '', '']); ilk = false;
                    } else {
                        ciktilar.forEach((c, ci) => {
                            const surecMetni = (c.surecler || []).map(p => (p.harf ? p.harf + ' ' : '') + (p.metin || '')).join('\n');
                            satirlar.push([...uniteHuc(), ci === 0 ? (konu || '') : '', c.metin || '', surecMetni]);
                            ilk = false;
                        });
                    }
                });
            });
        }
        const ws = XLSX.utils.aoa_to_sheet(satirlar);
        ws['!cols'] = [{ wch: 8 }, { wch: 20 }, { wch: 10 }, { wch: 32 }, { wch: 36 }, { wch: 40 }, { wch: 50 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Üniteler');
        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Disposition', 'attachment; filename="unite-konu-sablon.xlsx"');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buf);
    } catch (err) {
        console.error('[Ünite Şablon İndir Hatası]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});

router.post('/unite-excel-yukle', uploadExcel.single('excelDosyasi'), async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        if (!req.file) return res.status(400).json({ hata: 'Excel dosyası seçilmedi.' });
        const XLSX = require('xlsx');
        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const satirlar = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
        // v4.16.14: Süreç Bileşenleri hücresini a/b/c... maddelerine ayırır.
        const surecAyir = (t) => {
            if (!t) return [];
            return String(t).split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(satir => {
                const m = satir.match(/^([\wçğıöşüÇĞİÖŞÜ]{1,3}[\).])\s*(.*)$/);
                return m ? { harf: m[1], metin: m[2].trim() } : { harf: '', metin: satir };
            });
        };
        // v4.16.14: Öğrenme Çıktısı metninden kod (MAT.6.1.1 gibi) çeker.
        const ciktiKodu = (t) => {
            const m = String(t || '').match(/^\s*([A-ZÇĞİÖŞÜ]{2,4}\.[\d.]+)/);
            return m ? m[1] : '';
        };
        let sonSinif = '', sonDers = '', sonUnite = '', sonUniteAdi = '', sonKonu = '';
        const uniteMap = {};
        for (let i = 1; i < satirlar.length; i++) {
            const s = satirlar[i];
            if (!s || s.every(h => !h)) continue;
            const sinif    = s[0] != null ? String(s[0]).trim() : sonSinif;
            const ders     = s[1] != null ? String(s[1]).trim() : sonDers;
            const uniteStr = s[2] != null ? String(s[2]).trim() : sonUnite;
            const uniteAdi = s[3] != null ? String(s[3]).trim() : sonUniteAdi;
            const konu     = s[4] != null ? String(s[4]).trim() : '';
            // v4.16.14: 6.-7. sütun — Öğrenme Çıktıları + Süreç Bileşenleri
            const ciktiMetni = s[5] != null ? String(s[5]).trim() : '';
            const surecMetni = s[6] != null ? String(s[6]).trim() : '';
            if (!ders && !uniteStr && !uniteAdi) continue;
            const uniteNoEslesen = uniteStr.match(/^(\d+)/);
            const uniteNo = uniteNoEslesen ? parseInt(uniteNoEslesen[1]) : 0;
            const anahtar = `${sinif}||${ders}||${uniteNo}||${uniteAdi || uniteStr}`;
            if (!uniteMap[anahtar]) {
                uniteMap[anahtar] = { sinif, ders, uniteNo, uniteAdi: uniteAdi || uniteStr, konular: [], konuDetay: [], _kdMap: {} };
            }
            const U = uniteMap[anahtar];
            // Konu hücresi boşsa önceki konuyu sürdür (aynı konunun çoklu çıktı satırları)
            const aktifKonu = konu || sonKonu;
            // konular: yalnız benzersiz konu adları (eski çıktı birebir korunur)
            if (konu && U.konular.indexOf(konu) === -1) U.konular.push(konu);
            // konuDetay: çıktı veya süreç dolu satırları ilgili konuya bağlar
            if (aktifKonu && (ciktiMetni || surecMetni)) {
                if (!U._kdMap[aktifKonu]) {
                    U._kdMap[aktifKonu] = { konu: aktifKonu, ciktilar: [] };
                    U.konuDetay.push(U._kdMap[aktifKonu]);
                }
                U._kdMap[aktifKonu].ciktilar.push({ kod: ciktiKodu(ciktiMetni), metin: ciktiMetni, surecler: surecAyir(surecMetni) });
            }
            sonSinif = sinif; sonDers = ders; sonUnite = uniteStr; sonUniteAdi = uniteAdi;
            if (konu) sonKonu = konu;
        }
        // _kdMap yardımcı alanını çıktıdan ayıkla
        const onizleme = Object.values(uniteMap).map(u => { const { _kdMap, ...rest } = u; return rest; });
        res.json({ ok: true, onizleme, toplamUnite: onizleme.length, toplamKonu: onizleme.reduce((t, u) => t + u.konular.length, 0) });
    } catch (err) {
        console.error('[Excel Yükleme Hatası]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

router.post('/unite-kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { uniteler, mod } = req.body;
        if (!Array.isArray(uniteler) || uniteler.length === 0)
            return res.status(400).json({ hata: 'Kaydedilecek ünite yok.' });
        if (mod === 'sifirla') await Unite.deleteMany({});
        // v4.3.27: 'sinif' alanı eklendi — Excel'den okunan sınıf bilgisi
        // önceki sürümde kaydedilmiyordu (map içinde atlanmıştı).
        const kayitlar = uniteler.map(u => ({
            sinif: (u.sinif != null ? String(u.sinif).trim() : ''),
            ders: u.ders || 'Belirtilmedi',
            uniteNo: parseInt(u.uniteNo) || 0,
            uniteAdi: u.uniteAdi,
            konular: u.konular || [],
            konuDetay: Array.isArray(u.konuDetay) ? u.konuDetay : []
        }));
        await Unite.insertMany(kayitlar);
        res.json({ ok: true, kaydedilen: kayitlar.length });
    } catch (err) {
        console.error('[Ünite Kayıt Hatası]', err.message);
        res.status(500).json({ hata: err.message });
    }
});

// v4.8.17: Manuel unite ekleme — Excel akisina dokunmadan tek unite kaydeder.
// Konular tek metin alaninda satir satir veya virgulle ayrilmis gelir
// (unite-guncelle ile ayni bicim).
router.post('/unite-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { sinif, ders, uniteNo, uniteAdi, konularMetin, konuYapisi } = req.body;
        if (!uniteAdi || !String(uniteAdi).trim())
            return res.send("<script>alert('Ünite adı zorunlu.'); window.history.back();</script>");
        let konular = [], konuDetay = [];
        let _yapi = null;
        if (konuYapisi) { try { _yapi = JSON.parse(konuYapisi); } catch (e) { _yapi = null; } }
        if (Array.isArray(_yapi) && _yapi.length) {
            _yapi.forEach(k => {
                const ad = String((k && k.ad) || '').trim();
                if (!ad) return;
                if (konular.indexOf(ad) === -1) konular.push(ad);
                const ciktilar = ((k && k.ciktilar) || []).map(c => {
                    const metin = String((c && c.metin) || '').trim();
                    const kodEs = metin.match(/^\s*([A-ZÇĞİÖŞÜ]{2,4}\.[\d.]+)/);
                    return { kod: kodEs ? kodEs[1] : '', metin: metin, surecler: ((c && c.surecler) || []).map(p => ({ harf: String((p && p.harf) || '').trim(), metin: String((p && p.metin) || '').trim() })).filter(p => p.harf || p.metin) };
                }).filter(c => c.metin);
                if (ciktilar.length) konuDetay.push({ konu: ad, ciktilar });
            });
        } else {
            konular = (konularMetin || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
        }
        await new Unite({
            sinif:    (sinif || '').trim(),
            ders:     (ders || '').trim() || 'Belirtilmedi',
            uniteNo:  parseInt(uniteNo) || 0,
            uniteAdi: String(uniteAdi).trim(),
            konular:  konular,
            konuDetay: konuDetay
        }).save();
        res.redirect('/admin?mod=uniteler');
    } catch (err) {
        console.error('[Ünite Ekle Hatası]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});

router.post('/unite-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Unite.findByIdAndDelete(req.body.id);
        res.redirect('/admin?mod=uniteler');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.26: Ünite düzenle — sınıf, ders, ünite no, ünite adı ve konular güncellenir.
// Konular tek bir metin alanında satır satır veya virgülle ayrılmış gelir.
router.post('/unite-guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { id, sinif, ders, uniteNo, uniteAdi, konularMetin, konuYapisi } = req.body;
        if (!id) return res.status(400).send('Ünite id eksik.');
        let konular = [], konuDetay = [];
        let _yapi = null;
        if (konuYapisi) { try { _yapi = JSON.parse(konuYapisi); } catch (e) { _yapi = null; } }
        if (Array.isArray(_yapi) && _yapi.length) {
            _yapi.forEach(k => {
                const ad = String((k && k.ad) || '').trim();
                if (!ad) return;
                if (konular.indexOf(ad) === -1) konular.push(ad);
                const ciktilar = ((k && k.ciktilar) || []).map(c => {
                    const metin = String((c && c.metin) || '').trim();
                    const kodEs = metin.match(/^\s*([A-ZÇĞİÖŞÜ]{2,4}\.[\d.]+)/);
                    return { kod: kodEs ? kodEs[1] : '', metin: metin, surecler: ((c && c.surecler) || []).map(p => ({ harf: String((p && p.harf) || '').trim(), metin: String((p && p.metin) || '').trim() })).filter(p => p.harf || p.metin) };
                }).filter(c => c.metin);
                if (ciktilar.length) konuDetay.push({ konu: ad, ciktilar });
            });
        } else {
            konular = (konularMetin || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
            const _mevcut = await Unite.findById(id).lean();
            konuDetay = ((_mevcut && _mevcut.konuDetay) || []).filter(d => konular.indexOf(d.konu) !== -1);
        }
        await Unite.findByIdAndUpdate(id, {
            sinif:    (sinif || '').trim(),
            ders:     (ders || '').trim() || 'Belirtilmedi',
            uniteNo:  parseInt(uniteNo) || 0,
            uniteAdi: (uniteAdi || '').trim(),
            konular:  konular,
            konuDetay: konuDetay
        });
        res.redirect('/admin?mod=uniteler');
    } catch (err) {
        console.error('[Ünite Güncelle Hatası]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});
router.post('/unite-sirala', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { id, yon } = req.body;
        const u = await Unite.findById(id).lean();
        if (!u) return res.redirect('/admin?mod=uniteler');
        const grup = await Unite.find({ sinif: u.sinif, ders: u.ders }).sort({ sira: 1, uniteNo: 1 }).lean();
        const idx = grup.findIndex(x => String(x._id) === String(id));
        const hedef = idx + (yon === 'yukari' ? -1 : 1);
        if (hedef < 0 || hedef >= grup.length) return res.redirect('/admin?mod=uniteler');
        const t = grup[idx]; grup[idx] = grup[hedef]; grup[hedef] = t;
        await Promise.all(grup.map((x, i) => Unite.findByIdAndUpdate(x._id, { sira: i })));
        res.redirect('/admin?mod=uniteler');
    } catch (err) {
        console.error('[Ünite Sırala Hatası]', err.message);
        res.status(500).send('Hata: ' + err.message);
    }
});


// ── Sınıfa göre ünite/konu verisi ────────────────────────────────────────────
// v4.8.7: Konu Izinleri — agac verisi (Unite'den beslenir, durum KonuIzin'den).
router.get('/admin/konu-izinleri-veri', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const uniteler = await Unite.find().sort({ sinif: 1, ders: 1, uniteNo: 1 }).lean();
        const izinler  = await KonuIzin.find().lean();
        const kapaliSet = new Set();
        izinler.forEach(z => {
            if (z.acik === false) kapaliSet.add((z.sinif||'')+'|'+(z.ders||'')+'|'+(z.unite||'')+'|'+(z.konu||''));
        });
        const agac = uniteler.map(u => ({
            sinif: String(u.sinif||''), ders: u.ders||'', unite: u.uniteAdi||'', uniteNo: u.uniteNo||0,
            konular: (u.konular||[]).map(kn => ({
                konu: kn,
                acik: !kapaliSet.has((String(u.sinif||''))+'|'+(u.ders||'')+'|'+(u.uniteAdi||'')+'|'+kn)
            }))
        }));
        res.json({ ok: true, agac });
    } catch (e) {
        console.error('[konu-izinleri-veri] HATA:', e.message);
        res.status(500).json({ ok: false, hata: e.message });
    }
});

// v4.8.7: Konu Izinleri — kaydet. Body: { kapalilar: [{sinif,ders,unite,konu}] }.
router.post('/admin/konu-izinleri-kaydet', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const kapalilar = Array.isArray(req.body.kapalilar) ? req.body.kapalilar : [];
        await KonuIzin.deleteMany({});
        if (kapalilar.length) {
            const docs = kapalilar.map(x => ({
                sinif: String(x.sinif||''), ders: String(x.ders||''),
                unite: String(x.unite||''), konu: String(x.konu||''), acik: false
            }));
            await KonuIzin.insertMany(docs);
        }
        res.json({ ok: true, kapaliSayisi: kapalilar.length });
    } catch (e) {
        console.error('[konu-izinleri-kaydet] HATA:', e.message);
        res.status(500).json({ ok: false, hata: e.message });
    }
});

// v4.8.13: Soru Dagilim raporu — (sinif,ders,unite,konu) basina soru sayisi.
router.get('/admin/soru-dagilim-veri', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const grup = await Soru.aggregate([
            { $group: {
                _id: { sinif: '$sinif', ders: '$ders', unite: '$unite', konu: '$konu' },
                toplam: { $sum: 1 },
                yayinda: { $sum: { $cond: [{ $eq: ['$durum', 'yayinda'] }, 1, 0] } }
            } }
        ]);
        const sayiMap = {};
        let toplamDB = 0, yayindaDB = 0;
        grup.forEach(g => {
            const id = g._id || {};
            const key = (id.sinif||'')+'|'+(id.ders||'')+'|'+(id.unite||'')+'|'+(id.konu||'');
            sayiMap[key] = { toplam: g.toplam, yayinda: g.yayinda };
            toplamDB += g.toplam; yayindaDB += g.yayinda;
        });
        const uniteler = await Unite.find().sort({ sinif: 1, ders: 1, uniteNo: 1 }).lean();
        const satirlar = [];
        let raporToplam = 0;
        uniteler.forEach(u => {
            (u.konular || []).forEach(kn => {
                const key = (String(u.sinif||''))+'|'+(u.ders||'')+'|'+(u.uniteAdi||'')+'|'+kn;
                const s = sayiMap[key] || { toplam: 0, yayinda: 0 };
                raporToplam += s.toplam;
                satirlar.push({
                    sinif: String(u.sinif||''), ders: u.ders||'', unite: u.uniteAdi||'',
                    uniteNo: u.uniteNo||0, konu: kn, toplam: s.toplam, yayinda: s.yayinda
                });
            });
        });
        res.json({ ok: true, satirlar, toplamDB, yayindaDB, eslesmeyen: Math.max(0, toplamDB - raporToplam) });
    } catch (e) {
        console.error('[soru-dagilim-veri] HATA:', e.message);
        res.status(500).json({ ok: false, hata: e.message });
    }
});

// v4.16.34: Hangi sorular tanimli unite/konuya ESLESMIYOR — duzelt linkleriyle liste.
router.get('/admin/eslesmeyen-sorular', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const uniteler = await Unite.find().lean();
        const gecerli = new Set();
        uniteler.forEach(u => {
            (u.konular || []).forEach(kn => {
                gecerli.add((String(u.sinif||''))+'|'+(u.ders||'')+'|'+(u.uniteAdi||'')+'|'+kn);
            });
        });
        const sorular = await Soru.find({}, 'soruNo sinif ders unite konu durum').lean();
        const eslesmeyenler = sorular.filter(so => {
            const key = (so.sinif||'')+'|'+(so.ders||'')+'|'+(so.unite||'')+'|'+(so.konu||'');
            return !gecerli.has(key);
        }).map(so => ({ _id: so._id, soruNo: so.soruNo, sinif: so.sinif||'', ders: so.ders||'', unite: so.unite||'', konu: so.konu||'', durum: so.durum||'' }));
        eslesmeyenler.sort((a,b) => (a.sinif+'|'+a.ders+'|'+a.unite+'|'+a.konu).localeCompare(b.sinif+'|'+b.ders+'|'+b.unite+'|'+b.konu,'tr') || ((a.soruNo||0)-(b.soruNo||0)));
        res.json({ ok: true, eslesmeyenler });
    } catch (e) {
        console.error('[eslesmeyen-sorular] HATA:', e.message);
        res.status(500).json({ ok: false, hata: e.message });
    }
});

router.get('/api/unite-bilgi', async (req, res) => {
    try {
        const { sinif } = req.query;
        // v4.3.29: Tüm ünitelerden sınıf listesi (sınıf/ders dropdownları için)
        const tumU = await Unite.find({}, 'sinif ders').lean();
        const siniflar = [...new Set(tumU.map(u => u.sinif).filter(Boolean).map(String))].sort();
        let uniteler;
        if (sinif) {
            uniteler = await Unite.find({
                $or: [{ sinif: String(sinif) }, { sinif: Number(sinif) }, { sinif: '' }, { sinif: null }]
            }).sort({ ders:1, uniteNo:1 });
        } else {
            uniteler = await Unite.find().sort({ ders:1, uniteNo:1 });
        }
        const dersler = [...new Set(uniteler.map(u => u.ders).filter(Boolean))];
        res.json({ ok: true, siniflar, dersler, uniteler });
    } catch (err) {
        res.status(500).json({ ok: false, hata: err.message });
    }
});

router.get('/api/soru/:id', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const s = await Soru.findById(req.params.id);
        if (!s) return res.status(404).json({ hata: 'Soru bulunamadı' });
        res.json(s);
    } catch (err) { res.status(500).json({ hata: err.message }); }
});

// TEK SEFERLİK MIGRATION v4 — çalıştır sonra sil
// v4.17.4: REFERANS KODU YAZDIRMA — kesip dagitilabilir kartlar.
//   /admin/referans-yazdir?tip=veli&adet=120
//   Kullanilmamis kod sayisi yetersizse EKSIK KADAR otomatik uretir.
//   A4'e 12 kart (3x4) sigar; yazdirma CSS'i ile kesme cizgileri gorunur.
router.get('/admin/referans-yazdir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const gecerliTipler = ['ogrenci', 'ogretmen', 'kurumsal', 'veli', 'demo', 'aile']; // v4.17.21-1: aile
        const tip = gecerliTipler.includes(req.query.tip) ? req.query.tip : 'veli';
        let adet = parseInt(req.query.adet, 10);
        if (!Number.isFinite(adet) || adet < 1) adet = 20;
        if (adet > 500) adet = 500;

        // v4.17.20: HER CIKTI YENI KODLARLA. Eskiden mevcut "kullanilmamis" kodlar
        //   (kim uretmis olursa olsun) karta basiliyordu; velilerin cocuklari icin
        //   urettigi davet kodlari da kartlara dusup alakasiz kisilere dagitildi.
        //   Artik bu parti icin SIFIRDAN 'admin' kodu uretilir ve hemen 'yazdirildi'
        //   isaretlenir: kod baska hicbir listede gosterilmez, ikinci kez basilamaz,
        //   hicbir veli/ogretmen/kurum koduyla karisamaz. (?tekrar=1 kaldirildi.)
        const yeniKodlar = await referansKoduUret('admin', adet, tip);
        if (yeniKodlar.length) {
            await ReferansKodu.updateMany(
                { kod: { $in: yeniKodlar }, olusturan: 'admin' },
                { $set: { yazdirildi: true, yazdirilmaTarih: new Date() } }
            );
        }
        const kodlar = await ReferansKodu.find({ kod: { $in: yeniKodlar }, olusturan: 'admin' })
            .sort({ olusturmaTarih: 1 }).lean();

        const base = (process.env.SITE_URL || ('https://' + req.get('host'))).replace(/\/+$/, '');
        const esc = (x) => String(x == null ? '' : x)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const tipAd = { veli: 'Veli', ogrenci: 'Öğrenci', ogretmen: 'Öğretmen', kurumsal: 'Kurumsal', demo: 'Demo', aile: 'Aile' }[tip] || tip;

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">';
        h += '<meta name="viewport" content="width=device-width, initial-scale=1">';
        h += '<title>' + esc(tipAd) + ' Davet Kodları — Yazdır</title>';
        h += '<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>';
        h += '<style>';
        h += '*{box-sizing:border-box}body{margin:0;background:#eef1f5;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1a2236}';
        h += '.ust{background:#fff;padding:16px 20px;border-bottom:1px solid #dde3ea;position:sticky;top:0;z-index:5}';
        h += '.ust h1{font-size:17px;margin:0 0 6px}.ust p{margin:4px 0;font-size:13px;color:#5b6673}';
        h += '.btn{display:inline-block;background:#1a73e8;color:#fff;border:none;border-radius:8px;padding:9px 20px;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none;margin-top:8px}';
        h += '.sayfa{max-width:820px;margin:18px auto;padding:0 12px}';
        h += '.izgara{display:grid;grid-template-columns:repeat(3,1fr);gap:0}';
        h += '.kart{border:1px dashed #9aa4b2;padding:12px 10px;text-align:center;background:#fff;min-height:190px;display:flex;flex-direction:column;align-items:center;justify-content:space-between}';
        h += '.marka{font-size:11px;font-weight:700;color:#1a73e8;letter-spacing:.4px}';
        h += '.rol{font-size:10px;color:#6b7280;margin-top:2px}';
        h += '.qr{margin:8px 0}.qr img,.qr canvas{display:block;margin:0 auto}';
        h += '.kod{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:16px;font-weight:700;letter-spacing:1px;background:#f1f5f9;border-radius:6px;padding:4px 10px;margin:2px 0}';
        h += '.link{font-size:9px;color:#6b7280;word-break:break-all;line-height:1.35;margin-top:4px}';
        h += '@media print{body{background:#fff}.ust{display:none}.sayfa{margin:0;max-width:none;padding:0}';
        h += '.izgara{grid-template-columns:repeat(3,1fr)}.kart{break-inside:avoid;page-break-inside:avoid;min-height:88mm}}';
        h += '@page{size:A4;margin:8mm}';
        h += '</style></head><body>';

        h += '<div class="ust">';
        h += '<h1>🖨️ ' + esc(tipAd) + ' Davet Kodları — ' + kodlar.length + ' adet</h1>';
        h += '<p>Yazdırıp kesikli çizgilerden keserek dağıtabilirsin. Her kartta bir kod, bağlantı ve QR vardır.</p>';
        h += '<p style="color:#166534;">Bu kartlardaki kodlar <b>bu çıktı için yeni üretildi</b>. Başka hiçbir listede görünmez, ' +
            'hiçbir veli/öğretmen koduyla karışmaz ve <b>ikinci kez basılamaz</b>. Her kod tek kullanımlıktır.</p>';
        h += '<p style="color:#b45309;">Sayfayı yenilersen yeni bir parti üretilir. Yazdırmadan önce kapatırsan bu kodlar kullanılmamış olarak kalır; ' +
            'yeni çıktı için formdan tekrar iste.</p>';
        h += '<button class="btn" onclick="window.print()">Yazdır</button> ';
        h += '<a class="btn" style="background:#6b7280;" href="/admin?mod=referans">Geri</a>';
        h += '</div>';

        h += '<div class="sayfa"><div class="izgara">';
        kodlar.forEach((k, i) => {
            const link = base + '/kayit?ref=' + encodeURIComponent(k.kod);
            h += '<div class="kart">';
            h += '<div><div class="marka">LGS HAZIRLIK</div><div class="rol">' + esc(tipAd) + ' Davet Kodu</div>' +
                (tip === 'aile' ? '<div class="rol" style="font-weight:600;color:#1b5e20">Tek kodla veli + öğrenci hesabı</div>' : '') + '</div>';
            h += '<div class="qr" id="qr' + i + '" data-link="' + esc(link) + '"></div>';
            h += '<div><div class="kod">' + esc(k.kod) + '</div>';
            h += '<div class="link">' + esc(link) + '</div></div>';
            h += '</div>';
        });
        h += '</div></div>';

        h += '<script>(function(){';
        h += 'if(typeof QRCode==="undefined")return;';
        h += 'document.querySelectorAll(".qr").forEach(function(el){';
        h += 'try{ new QRCode(el,{text:el.getAttribute("data-link"),width:96,height:96,correctLevel:QRCode.CorrectLevel.M}); }catch(e){}';
        h += '});})();</script>';
        h += '</body></html>';
        res.send(h);
    } catch (e) {
        console.error('[referans-yazdir] HATA:', e.message);
        res.status(500).send('Yazdirma hatasi: ' + e.message);
    }
});

// ===================================================================
// v4.17.20: VELI TAKIP TARAMASI
//   Velilerin yalniz kendi cocuklarini gordugunu denetler. Supheli takipleri
//   listeler; secilenler (veya tum "kesin" olanlar) tek tusla takipten ayrilir.
//   Ayrilan veliye panelinde sistem bildirimi gider (istege bagli).
// ===================================================================
router.get('/admin/veli-tarama', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { veliTaramasi } = require('../services/veliTarama');
        const esik = parseInt(req.query.esik, 10) || 4;
        const filtreK = ['kesin', 'yuksek', 'orta', 'dusuk'].includes(req.query.k) ? req.query.k : 'supheli';
        const r = await veliTaramasi({ cocukEsik: esik });
        const gosterilen = r.satirlar.filter(x => filtreK === 'supheli' ? x.kategori !== 'dusuk' : x.kategori === filtreK);
        const esc = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const KAT = { kesin: ['Kesin', '#b71c1c', '#ffebee'], yuksek: ['Yüksek', '#e65100', '#fff3e0'], orta: ['Orta', '#8d6e00', '#fff8e1'], dusuk: ['Düşük', '#2e7d32', '#e8f5e9'] };
        const tarihF = d => d ? new Date(d).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '-';

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
        h += '<title>Veli Takip Taraması — Admin</title><style>';
        h += '*{box-sizing:border-box}body{margin:0;background:#f0f2f5;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1d2433;font-size:14px}';
        h += '.ust{background:#1a73e8;color:#fff;padding:14px 22px;display:flex;align-items:center;gap:16px}.ust a{color:#fff;text-decoration:none;opacity:.85;font-size:13px}.ust h1{font-size:18px;margin:0}';
        h += '.sayfa{max-width:1280px;margin:18px auto;padding:0 16px;display:flex;flex-direction:column;gap:14px}';
        h += '.kart{background:#fff;border:1px solid #e3e8ef;border-radius:12px;padding:16px 18px}';
        h += '.ozet{display:flex;gap:10px;flex-wrap:wrap}.oz{border-radius:10px;padding:10px 16px;text-decoration:none;font-weight:700;border:2px solid transparent}.oz small{display:block;font-weight:500;font-size:12px;opacity:.8}.oz.on{border-color:currentColor}';
        h += '.btn{border:none;border-radius:8px;padding:9px 16px;font-weight:600;font-size:13px;cursor:pointer}.btn-k{background:#c62828;color:#fff}.btn-g{background:#1a73e8;color:#fff}.btn-a{background:#f1f3f6;color:#1d2433;border:1px solid #d6dce5}';
        h += 'table{width:100%;border-collapse:collapse;font-size:13px}th{background:#f8f9fb;text-align:left;padding:9px 10px;font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:#5b6680;position:sticky;top:0}td{padding:9px 10px;border-top:1px solid #eef1f5;vertical-align:top}';
        h += '.kt{display:inline-block;border-radius:999px;padding:3px 10px;font-weight:700;font-size:11.5px}.is{display:inline-block;border-radius:6px;padding:3px 8px;margin:2px 4px 2px 0;font-size:11.5px;background:#f1f3f6}.is.p{background:#ffebee;color:#b71c1c}.is.n{background:#e8f5e9;color:#2e7d32}';
        h += '.muted{color:#6b7380;font-size:12px}.uyari{background:#fff8e1;border:1px solid #ffe082;color:#6d4c00;border-radius:10px;padding:12px 14px}.tamam{background:#e8f5e9;border:1px solid #a5d6a7;color:#1b5e20;border-radius:10px;padding:12px 14px}';
        h += '.tablo{overflow-x:auto;max-height:70vh;overflow-y:auto;border:1px solid #eef1f5;border-radius:10px}';
        h += '</style></head><body>';
        h += '<div class="ust"><a href="/admin?mod=referans">&#8592; Admin</a><h1>🛡️ Veli Takip Taraması</h1></div><div class="sayfa">';

        if (req.query.ayrildi !== undefined) h += '<div class="tamam">✅ <b>' + (parseInt(req.query.ayrildi, 10) || 0) + '</b> takip ilişkisi ayrıldı' + (req.query.bildirim === '1' ? ', velilere bildirim gönderildi' : '') + '.</div>';
        if (req.query.kodCevrildi !== undefined) h += '<div class="tamam">✅ Basılı kartlardaki <b>' + (parseInt(req.query.kodCevrildi, 10) || 0) + '</b> kullanıcı kodu yönetici koduna çevrildi.</div>';

        h += '<div class="kart"><p style="margin:0 0 10px;line-height:1.6;">Her veli–öğrenci takip ilişkisine şüphe puanı verilir. <b>Kesin</b>: öğrenci, velinin kendi kodu basılı karta düştükten sonra o kartla kaydolmuş. ';
        h += '<b>Yüksek/Orta</b>: çok sayıda çocuk, farklı il/ilçe gibi işaretler. Öğrenci "evet, velim" dediyse veya isteği kendisi kabul ettiyse puan düşer.</p>';
        h += '<div class="ozet">';
        const ozLink = (k, ad, n, renk, zemin) => '<a class="oz' + (filtreK === k ? ' on' : '') + '" style="color:' + renk + ';background:' + zemin + '" href="/admin/veli-tarama?k=' + k + '&esik=' + esik + '">' + n + '<small>' + ad + '</small></a>';
        h += ozLink('supheli', 'Şüpheli (kesin+yüksek+orta)', r.ozet.kesin + r.ozet.yuksek + r.ozet.orta, '#1a56b8', '#e8f0fe');
        ['kesin', 'yuksek', 'orta', 'dusuk'].forEach(k => { h += ozLink(k, KAT[k][0], r.ozet[k], KAT[k][1], KAT[k][2]); });
        h += '</div>';
        h += '<form method="GET" action="/admin/veli-tarama" style="margin-top:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap" class="muted">';
        h += '<input type="hidden" name="k" value="' + esc(filtreK) + '">Bir veli <input type="number" name="esik" value="' + esik + '" min="1" max="50" style="width:64px;padding:5px 8px;border:1px solid #d6dce5;border-radius:6px"> çocuktan fazlasını takip ediyorsa işaretle ';
        h += '<button class="btn btn-a">Yeniden tara</button></form></div>';

        if (r.basiliSahipliKod > 0) {
            h += '<div class="uyari">🖨️ Dağıtılmış kartlarda <b>' + r.basiliSahipliKod + '</b> adet veli/öğretmen kodu hâlâ kullanılmamış. ';
            h += 'Kayıt koruması sayesinde bu kodlarla artık otomatik takip <b>kurulmaz</b>. Kartlar geçerli kalsın ama veli panellerinden kalksın istersen yönetici koduna çevir.';
            h += '<form method="POST" action="/admin/veli-tarama/kod-temizle" style="margin-top:8px" onsubmit="return confirm(\'Basılı kartlardaki ' + r.basiliSahipliKod + ' kullanıcı kodu yönetici koduna çevrilsin mi?\')">';
            h += '<button class="btn btn-a">Kartlardaki kodları yönetici koduna çevir</button></form></div>';
        }

        h += '<div class="kart"><form method="POST" action="/admin/veli-tarama/ayir" id="ayirForm">';
        h += '<input type="hidden" name="esik" value="' + esik + '"><input type="hidden" name="k" value="' + esc(filtreK) + '">';
        h += '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">';
        h += '<label class="muted"><input type="checkbox" onclick="document.querySelectorAll(\'.sec\').forEach(c=>c.checked=this.checked)"> Tümünü seç</label>';
        h += '<label class="muted"><input type="checkbox" name="bildirim" value="1" checked> Ayrılan veliye bildirim gönder</label>';
        h += '<button class="btn btn-g" name="mod" value="secili" onclick="var n=document.querySelectorAll(\'.sec:checked\').length;if(!n){alert(\'Önce satır seç.\');return false;}return confirm(n+\' takip ilişkisi ayrılsın mı?\')">Seçilenleri takipten ayır</button>';
        h += '<button class="btn btn-k" name="mod" value="kesin" onclick="return confirm(\'Kesin şüpheli ' + r.ozet.kesin + ' ilişkinin tümü ayrılsın mı?\')"' + (r.ozet.kesin ? '' : ' disabled') + '>Kesin şüphelilerin tümünü ayır (' + r.ozet.kesin + ')</button>';
        h += '<span class="muted">Gösterilen: ' + gosterilen.length + '</span></div>';
        if (!gosterilen.length) {
            h += '<p class="muted" style="margin:6px 0">Bu filtrede kayıt yok.</p>';
        } else {
            h += '<div class="tablo"><table><thead><tr><th></th><th>Şüphe</th><th>Takip eden</th><th>Öğrenci</th><th>Durum / Kod</th><th>İşaretler</th></tr></thead><tbody>';
            gosterilen.forEach(x => {
                const kt = KAT[x.kategori];
                h += '<tr><td><input type="checkbox" class="sec" name="id" value="' + esc(x.id) + '"' + (x.kategori === 'kesin' ? ' checked' : '') + '></td>';
                h += '<td><span class="kt" style="color:' + kt[1] + ';background:' + kt[2] + '">' + kt[0] + '</span><div class="muted">puan ' + x.puan + '</div></td>';
                h += '<td><b>' + (x.takipciRol === 'veli' ? '👪 ' : '👩‍🏫 ') + esc(x.takipci) + '</b><div class="muted">' + esc(x.takipciIl || '-') + ' / ' + esc(x.takipciIlce || '-') + '</div></td>';
                h += '<td><b>👨‍🎓 ' + esc(x.ogrenci) + '</b><div class="muted">' + esc(x.ogrSinif) + ' · ' + esc(x.ogrOkul || '-') + '<br>' + esc(x.ogrIl || '-') + ' / ' + esc(x.ogrIlce || '-') + '</div></td>';
                h += '<td>' + (x.durum === 'kabul' ? 'Takipte' : 'Beklemede') + '<div class="muted">' + tarihF(x.istekTarih) + (x.kod ? '<br>kod ' + esc(x.kod) + (x.kodYazdirildi ? ' 🖨️' : '') : '') + '</div></td>';
                h += '<td>' + (x.isaretler.length ? x.isaretler.map(i => '<span class="is ' + (i.puan > 0 ? 'p' : 'n') + '">' + esc(i.metin) + '</span>').join('') : '<span class="muted">işaret yok</span>') + '</td></tr>';
            });
            h += '</tbody></table></div>';
        }
        h += '</form></div></div></body></html>';
        res.send(h);
    } catch (e) {
        console.error('[veli-tarama] HATA:', e.message);
        res.status(500).send('Tarama hatasi: ' + e.message);
    }
});

router.post('/admin/veli-tarama/ayir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const TakipIliski = require('../models/TakipIliski');
        const { veliTaramasi } = require('../services/veliTarama');
        const { sistemBildirimiGonder } = require('../services/sistemBildirim');
        const esik = parseInt(req.body.esik, 10) || 4;
        let ids = req.body.id || [];
        if (!Array.isArray(ids)) ids = [ids];
        if (req.body.mod === 'kesin') {
            const r = await veliTaramasi({ cocukEsik: esik });
            ids = r.satirlar.filter(x => x.kategori === 'kesin').map(x => x.id);
        }
        ids = ids.map(String).filter(x => /^[a-f0-9]{24}$/i.test(x));
        const bildir = req.body.bildirim === '1';
        let n = 0;
        for (const id of ids) {
            const i = await TakipIliski.findOne({ _id: id, durum: { $in: ['kabul', 'beklemede'] } });
            if (!i) continue;
            i.durum = 'red';
            i.yanitTarih = new Date();
            i.ayrilmaSebebi = 'admin-tarama';
            i.ayrilmaTarih = new Date();
            await i.save();
            n++;
            if (bildir) {
                const t = await Kullanici.findOne({ kullaniciAdi: i.ogretmenAdi }, 'rol').lean();
                if (t && t.rol === 'veli') {
                    await sistemBildirimiGonder(i.ogretmenAdi,
                        '"' + i.ogrenciAdi + '" adlı öğrenciyle takip bağlantınız güvenlik kontrolü sonucunda kaldırıldı. ' +
                        'Bu öğrenci sizin çocuğunuzsa Veli Paneli\'nden yeniden takip isteği gönderebilirsiniz; çocuğunuz onayladığında bağlantı yeniden kurulur.',
                        'Takip bildirimi');
                }
            }
        }
        console.log('[veli-tarama] ayrilan iliski:', n, '(mod=' + (req.body.mod || 'secili') + ')');
        res.redirect('/admin/veli-tarama?ayrildi=' + n + '&bildirim=' + (bildir ? '1' : '0') + '&esik=' + esik + '&k=' + encodeURIComponent(req.body.k || 'supheli'));
    } catch (e) {
        console.error('[veli-tarama ayir] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

// Basili karta dusmus, kullanilmamis KULLANICI kodlarini yonetici koduna cevirir.
//   Kart gecerli kalir (sahibi yokmus gibi kayit acar), veli/ogretmen panelinden kalkar.
router.post('/admin/veli-tarama/kod-temizle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const kodlar = await ReferansKodu.find({ kullanildi: false, yazdirildi: true, olusturan: { $ne: 'admin' } }, 'olusturan').lean();
        let n = 0;
        for (const k of kodlar) {
            const r = await ReferansKodu.updateOne({ _id: k._id, kullanildi: false },
                { $set: { oncekiOlusturan: k.olusturan, olusturan: 'admin' } });
            if (r.modifiedCount || r.nModified) n++;
        }
        console.log('[veli-tarama] basili kullanici kodu yonetici koduna cevrildi:', n);
        res.redirect('/admin/veli-tarama?kodCevrildi=' + n);
    } catch (e) {
        console.error('[veli-tarama kod-temizle] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

router.post('/referans-uret', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const adet = Math.min(parseInt(req.body.adet) || 1, 500);
        // v4.3.2: 'kurumsal' tipi de eklendi. v4.3.25: 'veli' tipi de eklendi.
        const gecerliTipler = ['ogrenci', 'ogretmen', 'kurumsal', 'veli', 'demo', 'aile']; // v4.17.21-1: aile
        const tip = gecerliTipler.includes(req.body.tip) ? req.body.tip : 'ogrenci';
        await referansKoduUret('admin', adet, tip);
        res.redirect('/admin?mod=referans');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// ── Haberler & Duyurular CRUD ──
router.post('/haber-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const baslik = (req.body.baslik || '').trim();
        const icerik = (req.body.icerik || '').trim();
        if (!baslik || !icerik) {
            return res.send("<script>alert('Başlık ve içerik boş olamaz.'); window.history.back();</script>");
        }
        await new Haber({ baslik, icerik, olusturan: 'admin' }).save();
        res.redirect('/admin?mod=haberler');
    } catch (err) {
        console.error('[haber-ekle] hata:', err.message);
        res.status(500).send("Hata: " + err.message);
    }
});

router.post('/haber-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Haber.deleteOne({ _id: req.body.id });
        res.redirect('/admin?mod=haberler');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

router.post('/haber-guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const baslik = (req.body.baslik || '').trim();
        const icerik = (req.body.icerik || '').trim();
        if (!baslik || !icerik) {
            return res.send("<script>alert('Başlık ve içerik boş olamaz.'); window.history.back();</script>");
        }
        await Haber.updateOne({ _id: req.body.id }, { baslik, icerik });
        res.redirect('/admin?mod=haberler');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// Genel kullanıcılar için haberleri JSON döner (panel sekmesinde gösterilir)
router.get('/api/haberler', async (req, res) => {
    try {
        const liste = await Haber.find().sort({ yayinTarih: -1 }).limit(50).lean();
        res.json({ ok: true, haberler: liste });
    } catch (err) {
        res.json({ ok: false, hata: err.message });
    }
});

// ── Mesajlar (İletişim Formu) ──
// Public POST: ziyaretçi formdan mesaj gönderir
router.post('/iletisim-gonder', async (req, res) => {
    try {
        let adSoyad = (req.body.adSoyad || '').trim();
        let email   = (req.body.email   || '').trim();
        const telefon = (req.body.telefon || '').trim();
        const konu    = (req.body.konu    || '').trim();
        const mesaj   = (req.body.mesaj   || '').trim();
        // v4.17.32: Giris yapmis kullanici bu formdan yazarsa mesaj HESABINA baglanir; yonetici cevabi
        //   kullanicinin panelindeki "Mesajlarim" bolumune gider (girissiz mesajlarda cevap yalniz yoneticide kalir).
        let oturumK = null;
        if (req.session && req.session.kullaniciAdi) {
            try { oturumK = await Kullanici.findOne({ kullaniciAdi: req.session.kullaniciAdi }, 'kullaniciAdi email').lean(); } catch (e) { oturumK = null; }
        }
        if (oturumK) {
            if (!adSoyad) adSoyad = oturumK.kullaniciAdi;
            if (!email) email = oturumK.email || '';
        }

        // Zorunlu: adSoyad + email + mesaj
        if (!adSoyad) return res.status(400).send("<script>alert('Ad-Soyad alanı zorunludur.'); window.history.back();</script>");
        if (!email && !oturumK) return res.status(400).send("<script>alert('E-posta alanı zorunludur.'); window.history.back();</script>");
        if (!mesaj)   return res.status(400).send("<script>alert('Mesaj alanı zorunludur.'); window.history.back();</script>");

        // Hatalı soru bildirimi ise, kullanıcının "------- Açıklamam -------" altına bir şey yazmış olması zorunlu
        if (req.body.hataBildirimi === '1') {
            const ayrac = '------- Açıklamam -------';
            const idx = mesaj.indexOf(ayrac);
            if (idx === -1) {
                return res.status(400).send("<script>alert('Mesaj şablonu bozulmuş, lütfen formu yeniden açın.'); window.history.back();</script>");
            }
            const aciklama = mesaj.substring(idx + ayrac.length).trim();
            if (!aciklama || aciklama.length < 3) {
                return res.status(400).send("<script>alert('Lütfen \"Açıklamam\" satırından sonra hatayı detaylı açıklayın. Boş gönderim yapılamaz.'); window.history.back();</script>");
            }
        }

        // Basit e-posta formatı
        if ((email || !oturumK) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).send("<script>alert('Geçerli bir e-posta adresi girin.'); window.history.back();</script>");
        }
        // Aşırı uzun girişlere karşı limit
        if (adSoyad.length > 100 || email.length > 200 || telefon.length > 30 || konu.length > 200 || mesaj.length > 5000) {
            return res.status(400).send("<script>alert('Bir veya birden fazla alan çok uzun.'); window.history.back();</script>");
        }

        const yeniMesaj = { adSoyad, email: email || '-', telefon, konu, mesaj };
        const hataMi = req.body.hataBildirimi === '1';
        if (hataMi) {
            // v4.17.32: Hatali soru bildirimi formdan gelse de soru bilgisi ayri alana yazilir (panel bildirimiyle ayni)
            const hb = ad => String(req.body[ad] || '').trim().slice(0, 60);
            yeniMesaj.kaynak = 'hatali-soru';
            yeniMesaj.soruBilgi = [hb('hataDers'), hb('hataKonu'), hb('hataSoruNo') ? 'No ' + hb('hataSoruNo') : ''].filter(Boolean).join(' / ').slice(0, 200);
            const no = parseInt(req.body.hataSoruNo, 10);
            if (Number.isInteger(no)) {
                try { const sb = await Soru.findOne({ soruNo: no }, '_id').lean(); if (sb) yeniMesaj.soruId = sb._id; } catch (e) { /* yoksay */ }
            }
        }
        if (oturumK) yeniMesaj.kullaniciAdi = oturumK.kullaniciAdi;
        await new Mesaj(yeniMesaj).save();
        const gonderildiMetni = oturumK
            ? "Mesajınız hesabınıza bağlı olarak iletildi. Cevabımızı panelinizdeki <b>✉️ Mesajlar</b> bölümünden okuyabilirsiniz."
            : "İletişim formundan gönderdiğiniz mesaj başarıyla iletildi. En kısa sürede dönüş yapılacaktır.";
        const ilkDugme = oturumK
            ? "<a href='/panel/" + encodeURIComponent(oturumK.kullaniciAdi).replace(/'/g, '%27') + "?mod=mesajlar' style='padding:10px 22px; background:#1a73e8; color:white; border-radius:8px; text-decoration:none; font-weight:500;'>✉️ Mesajlarıma Git</a>"
            : "<a href='/' style='padding:10px 22px; background:#1a73e8; color:white; border-radius:8px; text-decoration:none; font-weight:500;'>Ana Sayfaya Dön</a>";
        res.send("<!DOCTYPE html><html lang='tr'><head><meta charset='UTF-8'><title>Mesaj gönderildi</title><link rel='stylesheet' href='/style.css'></head><body style='font-family:sans-serif; padding:60px 20px; text-align:center;'><div style='max-width:480px; margin:0 auto; background:white; border-radius:14px; padding:40px 28px; box-shadow:0 4px 20px rgba(0,0,0,0.08);'><div style='font-size:48px; margin-bottom:14px;'>✉️</div><h2 style='color:#2e7d32; margin:0 0 10px;'>Mesajınız gönderildi</h2><p style='color:#666; line-height:1.6;'>" + gonderildiMetni + "</p><div style='margin-top:24px; display:flex; gap:10px; justify-content:center; flex-wrap:wrap;'>" + ilkDugme + "<a href='/iletisim' style='padding:10px 22px; background:#f0f0f0; color:#333; border-radius:8px; text-decoration:none; font-weight:500;'>Yeni Mesaj Gönder</a></div></div></body></html>");
    } catch (err) {
        console.error('[iletisim-gonder] hata:', err.message);
        res.status(500).send("Hata: " + err.message);
    }
});

// Admin: mesajı okundu işaretle (POST)
router.post('/mesaj-okundu', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Mesaj.updateOne({ _id: req.body.id }, { okundu: true });
        res.redirect('/admin?mod=mesajlar');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// v4.17.15: Admin bir kullaniciya YENI yazisma baslatir. Mesaj kullanicinin
//   panelinde 'Mesajlarim' kartinda gorunur; kirmizi rozetle haber verilir.
router.post('/mesaj-baslat', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const hedef = String(req.body.kullaniciAdi || '').trim();
        const metin = String(req.body.metin || '').trim();
        if (!hedef || !metin) return res.redirect('/admin?mod=mesajlar');
        const alici = await Kullanici.findOne({ kullaniciAdi: hedef }, 'kullaniciAdi email').lean();
        if (!alici) return res.send("<script>alert('Boyle bir kullanici yok.'); history.back();</script>");
        await new Mesaj({
            adSoyad: hedef,
            email: alici.email || '-',
            konu: 'Yonetici mesaji',
            mesaj: metin.slice(0, 4000),
            kullaniciAdi: hedef,
            kaynak: 'admin',
            okundu: true,
            ogrenciOkudu: false
        }).save();
        res.redirect('/admin?mod=mesajlar&gonderildi=1');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.17.13: Admin mesaja cevap yazar (ic not). Cevap kullaniciya GONDERILMEZ;
//   sadece admin panelinde, mesajin altinda gorunur. adminKontrol zorunlu.
router.post('/mesaj-yanitla', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const metin = String(req.body.metin || '').trim();
        if (!metin) return res.redirect('/admin?mod=mesajlar');
        await Mesaj.updateOne(
            { _id: req.body.id },
            { $push: { yanitlar: { metin: metin.slice(0, 4000), yazan: 'admin', tarih: new Date() } },
              $set: { okundu: true, ogrenciOkudu: false } }
        );
        res.redirect('/admin?mod=mesajlar');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// Admin: mesajı sil
router.post('/mesaj-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await Mesaj.deleteOne({ _id: req.body.id });
        res.redirect('/admin?mod=mesajlar');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

router.post('/referans-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        await ReferansKodu.deleteOne({ _id: req.body.id, kullanildi: false });
        res.redirect('/admin?mod=referans');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

router.post('/referans-toplu-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        // v4.17.20: Yalniz YONETICI kodlari silinir; veli/ogretmen/kurum kullanicilarinin
        //   kendi davet linkleri onlarin panelinde kalir.
        await ReferansKodu.deleteMany({ kullanildi: false, olusturan: 'admin' });
        res.redirect('/admin?mod=referans');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// Admin: referans linki kopyalandı bildirimi (kalıcı işaretle)
router.post('/admin-referans-kopyalandi', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    console.log('[admin-referans-kopyalandi] istek:', { kod: req.body && req.body.kod });
    try {
        const kod = (req.body.kod || '').trim();
        if (!kod) return res.status(400).json({ ok: false, hata: 'kod_bos' });
        const ref = await ReferansKodu.findOne({ kod });
        if (!ref) {
            console.warn('[admin-referans-kopyalandi] kod bulunamadı:', kod);
            return res.status(404).json({ ok: false, hata: 'kod_bulunamadi' });
        }
        if (!ref.kopyalandi) {
            ref.kopyalandi = true;
            ref.kopyalanmaTarih = new Date();
            await ref.save();
            console.log('[admin-referans-kopyalandi] kalıcı işaretlendi:', kod);
        } else {
            // Zaten işaretliyse de tarihi güncelle (admin'in son kopyalama zamanı)
            ref.kopyalanmaTarih = new Date();
            await ref.save();
            console.log('[admin-referans-kopyalandi] tarih güncellendi:', kod);
        }
        res.json({ ok: true });
    } catch (err) {
        console.error('[admin-referans-kopyalandi] hata:', err && err.stack || err);
        res.status(500).json({ ok: false, hata: err.message });
    }
});

// Numarasız soruları onar — _id sırasıyla soruNo atar
router.post('/soru-no-onar', async (req, res) => {    if (!adminKontrol(req, res)) return;
    try {
        const numarasiz = await Soru.find({ $or: [{ soruNo: { $exists: false } }, { soruNo: null }] }).sort({ _id: 1 }).select('_id soruNo durum sinif ders');
        console.log('[soru-no-onar] numarasız bulunan:', numarasiz.length);
        if (numarasiz.length === 0) {
            return res.send('<script>alert("Numarasız soru yok, hepsi düzgün."); window.location.href="/admin?mod=soruListesi";</script>');
        }
        const maxSoru = await Soru.findOne({ soruNo: { $exists: true, $ne: null } }).sort({ soruNo: -1 }).select('soruNo').lean();
        let baslangic = (maxSoru && maxSoru.soruNo) ? maxSoru.soruNo + 1 : 1;
        console.log('[soru-no-onar] başlangıç numarası:', baslangic, '| mevcut max:', maxSoru ? maxSoru.soruNo : 'yok');
        let basariliSayi = 0, hataliSayi = 0;
        for (const s of numarasiz) {
            try {
                const sonuc = await Soru.collection.updateOne({ _id: s._id }, { $set: { soruNo: baslangic } });
                console.log('  →', s._id.toString(), '| #'+baslangic, '| matched:', sonuc.matchedCount, '| modified:', sonuc.modifiedCount, '|', s.sinif, s.ders, s.durum);
                if (sonuc.modifiedCount > 0) basariliSayi++;
                else hataliSayi++;
                baslangic++;
            } catch (e) {
                console.error('  ❌', s._id.toString(), '| hata:', e.message);
                hataliSayi++;
            }
        }
        console.log('[soru-no-onar] tamamlandı | başarılı:', basariliSayi, '| başarısız:', hataliSayi);
        const mesaj = basariliSayi + ' soruya numara atandı.' + (hataliSayi > 0 ? ' (' + hataliSayi + ' başarısız - log\\u0027a bak)' : '');
        res.send('<script>alert("' + mesaj + '"); window.location.href="/admin?mod=soruListesi";</script>');
    } catch (err) {
        console.error('[soru-no-onar] hata:', err && err.stack || err);
        res.status(500).send("Hata: " + err.message);
    }
});

// LaTeX backslash onarımı: $rac{ → $\frac{, $qrt{ → $\sqrt{ vb.
// PDF yükleme sırasında JSON parse'ın yutmuş olduğu \f \b \v karakterlerini geri getirir
router.post('/soru-latex-onar', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const sorular = await Soru.find({});
        const onarKomut = function(metin) {
            if (!metin || typeof metin !== 'string') return { metin: metin, degisti: false };
            let yeni = metin;
            // $ ... $ blokları içinde kayıp backslash'ları geri ekle
            // \frac yutulmuş: rac{...}{...}  →  \frac{...}{...}
            yeni = yeni.replace(/\$([^$]*)\$/g, function(blok, ic) {
                let d = ic
                    .replace(/\\rac\{/g, '\\frac{')
                    .replace(/\\qrt\{/g, '\\sqrt{')
                    .replace(/\\qrt\[/g, '\\sqrt[')
                    .replace(/\\inom\{/g, '\\binom{')
                    .replace(/\\oxed\{/g, '\\boxed{')
                    .replace(/\\orall\b/g, '\\forall')
                    .replace(/(^|[^a-zA-Z\\])rac\{/g, '$1\\frac{')
                    .replace(/(^|[^a-zA-Z\\])qrt\{/g, '$1\\sqrt{')
                    .replace(/(^|[^a-zA-Z\\])qrt\[/g, '$1\\sqrt[')
                    .replace(/(^|[^a-zA-Z\\])inom\{/g, '$1\\binom{')
                    .replace(/(^|[^a-zA-Z\\])oxed\{/g, '$1\\boxed{')
                    .replace(/(^|[^a-zA-Z\\])eta\b/g, '$1\\beta')
                    .replace(/(^|[^a-zA-Z\\])orall\b/g, '$1\\forall');
                return '$' + d + '$';
            });
            return { metin: yeni, degisti: yeni !== metin };
        };
        let degisen = 0, taranan = 0;
        for (const s of sorular) {
            taranan++;
            let degistiBu = false;
            ['soruMetni','soruOnculu1','soruOnculu2','soruOnculu3'].forEach(function(alan) {
                const r = onarKomut(s[alan]);
                if (r.degisti) { s[alan] = r.metin; degistiBu = true; }
            });
            if (Array.isArray(s.secenekler)) {
                s.secenekler.forEach(function(sik) {
                    const r = onarKomut(sik.metin);
                    if (r.degisti) { sik.metin = r.metin; degistiBu = true; }
                });
                if (degistiBu) s.markModified('secenekler');
            }
            if (degistiBu) { await s.save(); degisen++; }
        }
        console.log('[soru-latex-onar] taranan: %d | onarılan: %d', taranan, degisen);
        res.send('<script>alert("' + degisen + ' soruda LaTeX onarıldı (toplam ' + taranan + ' tarandı)."); window.location.href="/admin?mod=soruListesi";</script>');
    } catch (err) {
        console.error('[soru-latex-onar] hata:', err && err.stack || err);
        res.status(500).send("Hata: " + err.message);
    }
});

router.post('/kullanici-rol', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { kullaniciAdi, il, ilce, okul, yeniRol: yeniRolForm } = req.body;
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send('Kullanıcı bulunamadı');
        // Form'dan gelen geçerli bir rol varsa onu kullan; yoksa eski toggle davranışı
        const gecerliRoller = ['ogrenci', 'ogretmen', 'moderator', 'kurumsal'];
        let yeniRol;
        if (gecerliRoller.indexOf(yeniRolForm) !== -1) {
            yeniRol = yeniRolForm;
        } else {
            // Geriye dönük: form'da yeniRol yoksa moderator toggle (eski Mod Al/Ver davranışı)
            yeniRol = (k.rol === 'moderator') ? 'ogrenci' : 'moderator';
        }
        await Kullanici.updateOne({ kullaniciAdi }, { rol: yeniRol });
        const params = new URLSearchParams({ mod: 'kullanicilar' });
        if (il) params.set('il', il);
        if (ilce) params.set('ilce', ilce);
        if (okul) params.set('okul', okul);
        res.redirect('/admin?' + params.toString());
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

router.get('/kullanici-detay', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const k = await Kullanici.findOne({ kullaniciAdi: req.query.kullaniciAdi });
        if (!k) return res.status(404).send('Kullanıcı bulunamadı');
        const CevapKaydi = require('../models/CevapKaydi');
        const Soru = require('../models/Soru');
        const tumCevaplar = await CevapKaydi.find({ kullaniciAdi: k.kullaniciAdi }).sort({ tarih: -1 }).lean();
        // v4.3.57: Sayfalama - 30 cevap/sayfa, ?sayfa=N parametresi
        const SAYFA_BOYUTU = 30;
        const toplamSayfa = Math.max(1, Math.ceil(tumCevaplar.length / SAYFA_BOYUTU));
        let sayfa = parseInt(req.query.sayfa) || 1;
        if (sayfa < 1) sayfa = 1;
        if (sayfa > toplamSayfa) sayfa = toplamSayfa;
        // Sadece görünür sorular için Soru sorgusu yap (performans)
        const sayfaBasi = (sayfa - 1) * SAYFA_BOYUTU;
        const sayfaSonu = sayfaBasi + SAYFA_BOYUTU;
        const sayfaCevaplar = tumCevaplar.slice(sayfaBasi, sayfaSonu);
        const soruIdleri = [...new Set(sayfaCevaplar.map(c => String(c.soruId)))];
        // v4.17.25: "Soruyu Gör" penceresi icin soru icerigi de cekilir (takip-ogrenci-detay ile ayni alanlar)
        const sorular = soruIdleri.length > 0 ? await Soru.find({ _id: { $in: soruIdleri } }, 'ders unite konu sinif soruNo soruMetni soruOnculu1 soruOnculu1Resmi soruOnculu2 soruOnculu2Resmi soruOnculu3 soruOnculu3Resmi soruResmi secenekler dogruCevapIndex tabloBaslik sikDizilimi tip bosluklar eslestirmeSol eslestirmeSag dogruYanlis _id').lean() : [];
        const soruMap = {};
        sorular.forEach(s => { soruMap[String(s._id)] = s; });
        const tumOkullar = await Okul.find().sort({ il: 1, ilce: 1, ad: 1 });
        const iller = [...new Set(tumOkullar.map(o => o.il).filter(Boolean))].sort();
        res.render('admin-kullanici-detay', {
            k, tumCevaplar, sayfaCevaplar, soruMap, tumOkullar, iller,
            sayfa, toplamSayfa, sayfaBoyutu: SAYFA_BOYUTU, toplamCevap: tumCevaplar.length,
            adminToken: '' // v4.17.21: sifre sayfaya gomulmez
        });
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

router.post('/kullanici-guncelle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { kullaniciAdi, il, ilce, okul, sinif, sube } = req.body;
        // v4.16.49: uyelikTipi — yalnizca gecerli iki degerden biri kabul edilir.
        const uyelikTipi = (req.body.uyelikTipi === 'premium') ? 'premium' : 'standart';
        await Kullanici.updateOne({ kullaniciAdi }, { il, ilce, okul, sinif: parseInt(sinif)||8, sube: sube||'', uyelikTipi });
        res.redirect('/kullanici-detay?kullaniciAdi=' + encodeURIComponent(kullaniciAdi));
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// Kullanıcının rolünü değiştir (ogrenci ↔ ogretmen)
// v4.17.21-1: Yonetici kullanici adini degistirir (tum koleksiyonlarla birlikte).
router.post('/admin/kullanici-adi-degistir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { kullaniciAdiDegistir } = require('../services/kullaniciAdiDegistir');
        const eski = String(req.body.eski || '').trim();
        const yeni = String(req.body.yeni || '').trim();
        const r = await kullaniciAdiDegistir(eski, yeni);
        const js = s => JSON.stringify(String(s)).replace(/</g, '\\u003c');
        if (!r.ok) {
            return res.send('<script>alert(' + js('Değiştirilemedi: ' + r.hata) + '); window.history.back();</script>');
        }
        const adet = Object.entries(r.ozet).filter(([k, v]) => typeof v === 'number' && v > 0)
            .map(([k, v]) => k + ': ' + v).join(', ');
        const msg = '"' + r.eski + '" → "' + r.yeni + '" olarak değiştirildi.' + (adet ? ' Güncellenen kayıtlar: ' + adet + '.' : '') +
            ' Kullanıcı eski adıyla ve kendi şifresiyle giriş yaparsa sisteme alınır ve yeni adı gösterilir.';
        res.send('<script>alert(' + js(msg) + '); window.location.href=' + js('/kullanici-detay?kullaniciAdi=' + encodeURIComponent(r.yeni)) + ';</script>');
    } catch (e) {
        console.error('[kullanici-adi-degistir] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

// v4.17.23: Yonetici kullaniciya YENI SIFRE belirler (iki kez girilip onaylanir).
//   Sifre bcrypt ile saklanir; hicbir yere (log, sayfa, yanit) yazilmaz.
//   Kullanicinin acik oturumlari kapatilir ve bekleyen sifre sifirlama baglantilari gecersizlesir.
router.post('/admin/kullanici-sifre-belirle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const js = s => JSON.stringify(String(s)).replace(/</g, '\\u003c');
    const geri = msg => res.send('<script>alert(' + js(msg) + '); window.history.back();</script>');
    try {
        const kullaniciAdi = String(req.body.kullaniciAdi || '').trim();
        const sifre = String(req.body.yeniSifre || '');
        const tekrar = String(req.body.yeniSifreTekrar || '');
        if (!kullaniciAdi) return geri('Kullanıcı belirtilmedi.');
        if (sifre.length < 6) return geri('Şifre en az 6 karakter olmalı.');
        if (sifre.length > 72) return geri('Şifre en fazla 72 karakter olabilir.');
        if (sifre !== tekrar) return geri('Şifreler aynı değil. İki alana da aynı şifreyi yazın.');
        const k = await Kullanici.findOne({ kullaniciAdi }, '_id kullaniciAdi');
        if (!k) return geri('"' + kullaniciAdi + '" adlı kullanıcı bulunamadı.');

        const bcrypt = require('bcrypt');
        const hash = await bcrypt.hash(sifre, 10);
        // Aile kartindaki "ilk giriste kendi sifreni belirle" zorunlulugu da kalkar (diger sifre akislariyla ayni)
        await Kullanici.updateOne({ _id: k._id }, { $set: { sifre: hash, sifreDegistirmeli: false } });

        let oturum = 0, baglanti = 0;
        try {
            const rx = '"kullaniciAdi":"' + k.kullaniciAdi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"';
            const r = await require('mongoose').connection.db.collection('sessions').deleteMany({ session: { $regex: rx } });
            oturum = r.deletedCount || 0;
        } catch (e) { console.error('[kullanici-sifre-belirle] oturum kapatma:', e.message); }
        try {
            const PasswordReset = require('../models/PasswordReset');
            const r = await PasswordReset.deleteMany({ kullaniciAdi: k.kullaniciAdi });
            baglanti = r.deletedCount || 0;
        } catch (e) { /* model yoksa gec */ }

        console.log('[kullanici-sifre-belirle] ' + k.kullaniciAdi + ' icin yonetici yeni sifre belirledi (kapatilan oturum: ' + oturum + ', iptal edilen sifirlama baglantisi: ' + baglanti + ')');
        const msg = '"' + k.kullaniciAdi + '" kullanıcısının yeni şifresi kaydedildi.' +
            (oturum ? ' Açık ' + oturum + ' oturumu kapatıldı.' : '') +
            ' Kullanıcı artık yeni şifreyle giriş yapabilir.';
        res.send('<script>alert(' + js(msg) + '); window.location.href=' + js('/kullanici-detay?kullaniciAdi=' + encodeURIComponent(k.kullaniciAdi)) + ';</script>');
    } catch (e) {
        console.error('[kullanici-sifre-belirle] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

// v4.17.24-1: Yonetici MANUEL KULLANICI EKLER (Kullanicilar sekmesi).
//   Ilk sifre SISTEM tarafindan uretilen rastgele 6 haneli rakamdir; yalniz bu yanitta BIR KEZ
//   gosterilir (no-store). Hesap "sifreDegistirmeli" acilir: kullanici ilk giriste kendi
//   sifresini belirlemeden baska sayfa acamaz. Sifre log/URL/veritabaninda acik yazilmaz.
router.post('/admin/kullanici-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    const js = s => JSON.stringify(String(s)).replace(/</g, '\\u003c');
    try {
        const { kullaniciOlustur } = require('../services/manuelKullanici');
        const b = req.body || {};
        const r = await kullaniciOlustur({
            kullaniciAdi: b.kullaniciAdi, rol: b.rol, email: b.email,
            sinif: b.sinif, sube: b.sube, il: b.il, ilce: b.ilce, okul: b.okul
        });
        if (!r.ok) {
            return res.send('<script>alert(' + js('Kullanıcı eklenemedi: ' + r.hata) + '); window.history.back();</script>');
        }
        console.log('[kullanici-ekle] ' + r.kullanici.kullaniciAdi + ' (' + r.kullanici.rol + ') yonetici tarafindan olusturuldu; ilk sifre yoneticiye bir kez gosterildi.');
        res.render('admin-kullanici-eklendi', { k: r.kullanici, sifre: r.sifre });
    } catch (e) {
        console.error('[kullanici-ekle] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

router.post('/kullanici-rol-degistir', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { kullaniciAdi, yeniRol } = req.body;
        const gecerliRoller = ['ogrenci', 'ogretmen', 'moderator', 'kurumsal'];
        if (!gecerliRoller.includes(yeniRol)) return res.status(400).send('Geçersiz rol.');
        const sonuc = await Kullanici.updateOne({ kullaniciAdi }, { rol: yeniRol });
        if (sonuc.matchedCount === 0) return res.status(404).send('Kullanıcı bulunamadı.');
        const geri = req.body.geri || '/admin?mod=kullanicilar';
        res.redirect(geri);
    } catch (err) {
        console.error('[kullanici-rol-degistir] hata:', err.message);
        res.status(500).send("Hata: " + err.message);
    }
});

router.post('/yasakli-ekle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!YasakliKelime) return res.redirect('/admin?mod=kullanicilar');
    try {
        const kelime = (req.body.kelime || '').trim().toLowerCase();
        if (kelime) await YasakliKelime.updateOne({ kelime }, { kelime }, { upsert: true });
        res.redirect('/admin?mod=kullanicilar');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

router.post('/yasakli-sil', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    if (!YasakliKelime) return res.redirect('/admin?mod=kullanicilar');
    try {
        await YasakliKelime.deleteOne({ _id: req.body.id });
        res.redirect('/admin?mod=kullanicilar');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// ── v4.3.45: Puanlama simülasyonu ─────────────────────────────────────────
// v4.3.42'deki puan formülünü (Z = cron Z) gerçek cevap geçmişine uygular
// ve eski/yeni puanları karşılaştırır. HİÇBİR ŞEY YAZMAZ — sadece okur.
// Deploy etmeden önce sonuçları görmek için araç.
function stdSapmaSim(dizi) {
    if (!dizi || dizi.length < 2) return 0;
    const ort = dizi.reduce((a, b) => a + b, 0) / dizi.length;
    const varyans = dizi.reduce((a, b) => a + Math.pow(b - ort, 2), 0) / dizi.length;
    return Math.sqrt(varyans);
}

router.get('/admin/puan-simulasyon', async (req, res) => {
    try {
        // v4.3.46: Yetki kontrolü diğer admin route'larıyla aynı — adminKontrol.
        if (!adminKontrol(req, res)) return;
        // v4.3.47: Sıralama gerçek sistemle aynı mantıkta hesaplanıyor:
        //   - Sadece nitelikli (>=10 doğru cevap) öğrenciler sıralanır
        //   - Sıralama kriteri "ortToplam" — her dersin (toplamPuan/soruSayisi)
        //     ortalamasının toplamı. Bu, gerçek Türkiye sıralamasıyla eşleşir.
        const MIN_SORU = 10;

        const tumOgrenciler = await Kullanici.find({ rol: 'ogrenci' }, 'kullaniciAdi puan il dersPuanlari').lean();

        const tumSorular = await Soru.find({}, 'ders ortalamaSure zorlukKatsayisi cozumSureleriTum').lean();
        const soruMap = {};
        tumSorular.forEach(s => { soruMap[String(s._id)] = s; });

        const sonuclar = [];
        for (const k of tumOgrenciler) {
            const kayitlar = await CevapKaydi.find(
                { kullaniciAdi: k.kullaniciAdi, dogruMu: true },
                'soruId sure'
            ).lean();

            // YENİ: ders bazlı toplam puan + soru sayısı
            const yeniDersMap = {};
            let yeniToplamPuan = 0;
            for (const kayit of kayitlar) {
                const s = soruMap[String(kayit.soruId)];
                if (!s) continue;
                const T_ref = s.ortalamaSure || 60;
                const T_ogr = kayit.sure || T_ref;
                const T_min = 10;
                // v4.5.4: Alt sınır clamp (gerçek puanla aynı olsun).
                const T_ogr_eff = Math.max(T_ogr, T_min);
                const logHiz = Math.log2(1 + (T_ref / T_ogr_eff));
                const logMax = Math.log2(1 + (T_ref / T_min)) || 1;
                const hizBileseni = logMax * Math.tanh(logHiz / logMax);
                const Z = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
                const sigmaSure = stdSapmaSim(s.cozumSureleriTum || []);
                const GE = 0.02 + 0.08 * Math.min(sigmaSure / (T_ref || 1), 1);
                const puan = Math.max(Math.round(Z * T_ref * hizBileseni * GE), 1);
                yeniToplamPuan += puan;

                const ders = s.ders || 'Diğer';
                if (!yeniDersMap[ders]) yeniDersMap[ders] = { toplamPuan: 0, soruSayisi: 0 };
                yeniDersMap[ders].toplamPuan += puan;
                yeniDersMap[ders].soruSayisi += 1;
            }

            // ortToplam — gerçek sistemle aynı: ders ortalamalarının toplamı
            const eskiOrtToplam = (k.dersPuanlari || []).reduce(
                (acc, d) => acc + (d.soruSayisi > 0 ? d.toplamPuan / d.soruSayisi : 0), 0);
            const yeniOrtToplam = Object.values(yeniDersMap).reduce(
                (acc, d) => acc + (d.soruSayisi > 0 ? d.toplamPuan / d.soruSayisi : 0), 0);
            const dogruSayisi = kayitlar.length;
            const nitelikli = dogruSayisi >= MIN_SORU;

            sonuclar.push({
                kullaniciAdi: k.kullaniciAdi,
                il: k.il || '-',
                eskiPuan: k.puan || 0,
                yeniPuan: yeniToplamPuan,
                eskiOrtToplam,
                yeniOrtToplam,
                dogruCevapSayisi: dogruSayisi,
                nitelikli
            });
        }

        // Sıralama: sadece NİTELİKLİ olanlar (gerçek sistem mantığı)
        const eskiSiralama = sonuclar.filter(s => s.nitelikli).sort((a, b) => b.eskiOrtToplam - a.eskiOrtToplam);
        const yeniSiralama = sonuclar.filter(s => s.nitelikli).sort((a, b) => b.yeniOrtToplam - a.yeniOrtToplam);
        const eskiSiraMap = {};
        const yeniSiraMap = {};
        eskiSiralama.forEach((s, i) => { eskiSiraMap[s.kullaniciAdi] = i + 1; });
        yeniSiralama.forEach((s, i) => { yeniSiraMap[s.kullaniciAdi] = i + 1; });

        const filtreStr = (req.query.kullanici || '').trim();
        let goster = sonuclar;
        if (filtreStr) {
            const filtre = filtreStr.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
            goster = sonuclar.filter(s => filtre.includes(s.kullaniciAdi.toLowerCase()));
        }

        const tablo = goster
            .map(s => ({
                ...s,
                eskiSira: s.nitelikli ? eskiSiraMap[s.kullaniciAdi] : null,
                yeniSira: s.nitelikli ? yeniSiraMap[s.kullaniciAdi] : null
            }))
            .sort((a, b) => {
                if (a.nitelikli && b.nitelikli) return a.yeniSira - b.yeniSira;
                if (a.nitelikli) return -1;
                if (b.nitelikli) return 1;
                return b.yeniPuan - a.yeniPuan;
            });

        res.render('admin-puan-simulasyon', {
            tablo,
            filtreStr,
            toplamOgrenci: sonuclar.length,
            nitelikliSayisi: eskiSiralama.length,
            anaSiralamaTepeEskiYeni: { eski: eskiSiralama.slice(0,5), yeni: yeniSiralama.slice(0,5) }
        });
    } catch (err) {
        console.error('[puan-simulasyon] hata:', err);
        res.status(500).send('Hata: ' + err.message);
    }
});

// ── v4.3.48: Soru puan detayı ─────────────────────────────────────────────
// En az 1 kez çözülmüş tüm soruların:
//   - Cron Z'si (formülde kullanılan değer)
//   - Ham puan (doğru cevap ortalama puanı)
//   - Puan formülü adım adım (T_ref, hizBileseni faktörü, sigmaSure, GE)
//   - Çözüm sayısı, doğru sayısı, doğru oranı
// gösterilir. SALT-OKUNUR.
router.get('/admin/soru-puan-detay', async (req, res) => {
    try {
        if (!adminKontrol(req, res)) return;

        const sorular = await Soru.find({ cozulmeSayisi: { $gt: 0 } },
            'soruMetni ders unite konu sinif zorlukKatsayisi hamPuan ortalamaSure cozulmeSayisi dogruSayisi cozumSureleriTum'
        ).lean();

        // Sıralama: zorluğa göre azalan, sonra ham puana göre azalan
        sorular.sort((a, b) => {
            const za = a.zorlukKatsayisi || 0, zb = b.zorlukKatsayisi || 0;
            if (zb !== za) return zb - za;
            return (b.hamPuan || 0) - (a.hamPuan || 0);
        });

        // Her soru için puan formülü kırılımı hesapla
        // ÖRNEK öğrenci süresi = T_ref (ortalama hızda)
        const tablo = sorular.map(s => {
            const T_ref = s.ortalamaSure || 60;
            const T_ogr = T_ref; // örnek: ortalama hızdaki bir öğrenci
            const T_min = 10;
            // v4.5.4: Alt sınır clamp (formül tüm kod tabanında tek-tip kalsın
            // diye eklendi; burada T_ogr=T_ref≥60 olduğundan davranış değişmez).
            const T_ogr_eff = Math.max(T_ogr, T_min);
            const logHiz = Math.log2(1 + (T_ref / T_ogr_eff));
            const logMax = Math.log2(1 + (T_ref / T_min)) || 1;
            const hizBileseni = logMax * Math.tanh(logHiz / logMax);
            const Z = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
            const sigmaSure = stdSapmaSim(s.cozumSureleriTum || []);
            const GE = 0.02 + 0.08 * Math.min(sigmaSure / (T_ref || 1), 1);
            const ornekPuan = Math.max(Math.round(Z * T_ref * hizBileseni * GE), 1);

            const dogruOrani = s.cozulmeSayisi > 0
                ? Math.round((s.dogruSayisi || 0) / s.cozulmeSayisi * 100)
                : 0;

            // Etiket
            let etiket = '-';
            if (Z < 1.5) etiket = 'Çok Kolay';
            else if (Z < 2.5) etiket = 'Kolay';
            else if (Z < 3.5) etiket = 'Orta';
            else if (Z < 4.5) etiket = 'Zor';
            else etiket = 'Çok Zor';

            return {
                id: String(s._id),
                ders: s.ders || '-',
                sinif: s.sinif || '-',
                unite: s.unite || '-',
                konu: s.konu || '-',
                soruOzet: (s.soruMetni || '').replace(/<[^>]+>/g, '').trim().slice(0, 60),
                Z: Number(Z.toFixed(2)),
                etiket,
                hamPuan: s.hamPuan != null ? Math.round(s.hamPuan * 10) / 10 : null,
                cozulme: s.cozulmeSayisi || 0,
                dogru: s.dogruSayisi || 0,
                dogruOrani,
                T_ref: Math.round(T_ref),
                sigmaSure: Math.round(sigmaSure * 10) / 10,
                hizBileseni: Math.round(hizBileseni * 1000) / 1000,
                GE: Math.round(GE * 1000) / 1000,
                ornekPuan, // ortalama hızdaki öğrenci için hesaplanan örnek puan
                // 50'den az çözüm varsa Z 3'e doğru çekildi (yapışkanlık)
                // v4.3.49: MINIMUM_COZUM=5'e indirildi — yapışkanlık eşiği de 5
                yapiskanlik: s.cozulmeSayisi < 5
            };
        });

        // Filtreler — ders, sınıf, zorluk aralığı (URL ile)
        const fDers = (req.query.ders || '').trim();
        const fSinif = (req.query.sinif || '').trim();
        const fZorlukMin = parseFloat(req.query.zMin) || 0;
        const fZorlukMax = parseFloat(req.query.zMax) || 5;
        let goster = tablo;
        if (fDers) goster = goster.filter(s => s.ders === fDers);
        if (fSinif) goster = goster.filter(s => String(s.sinif) === fSinif);
        goster = goster.filter(s => s.Z >= fZorlukMin && s.Z <= fZorlukMax);

        // Filtre seçenekleri için ders/sınıf listeleri
        const dersListesi = [...new Set(tablo.map(s => s.ders))].sort();
        const sinifListesi = [...new Set(tablo.map(s => String(s.sinif)))].sort();

        res.render('admin-soru-puan-detay', {
            tablo: goster,
            toplamSoru: tablo.length,
            gosterilenSoru: goster.length,
            dersListesi, sinifListesi,
            fDers, fSinif, fZorlukMin, fZorlukMax
        });
    } catch (err) {
        console.error('[soru-puan-detay] hata:', err);
        res.status(500).send('Hata: ' + err.message);
    }
});

// v4.3.68: Duplicate soru tespiti (SADECE OKUMA, sil/birleştir yok)
router.get('/admin/duplicate-sorular', async (req, res) => {
    try {
        if (!adminKontrol(req, res)) return;
        const { duplicateBul } = require('../services/duplicateTespit');

        // Filtre opsiyonları (URL parametresi)
        const filDers = req.query.ders || '';
        const benzerlikEsigi = Math.max(0.5, Math.min(1, parseFloat(req.query.esik) || 0.85));

        const sorular = await Soru.find({},
            'soruMetni secenekler ders unite konu sinif soruNo tip bosluklar eslestirmeSol eslestirmeSag dogruYanlis'
        ).lean();

        const filtreliSorular = filDers
            ? sorular.filter(s => s.ders === filDers)
            : sorular;

        const ciftler = duplicateBul(filtreliSorular, { benzerlikEsigi });

        // Her çift için: kaç kullanıcı a'yı, kaç b'yi, kaçı ikisini de çözmüş
        const tumSoruIdleri = [];
        ciftler.forEach(c => {
            tumSoruIdleri.push(String(c.a._id));
            tumSoruIdleri.push(String(c.b._id));
        });
        const benzersizIdler = [...new Set(tumSoruIdleri)];

        // O sorulardaki tüm cevap kayıtlarını çek
        const cevaplar = benzersizIdler.length > 0
            ? await CevapKaydi.find({ soruId: { $in: benzersizIdler } }, 'soruId kullaniciAdi dogruMu').lean()
            : [];

        // Soru ID → kullaniciAdi set
        const soruKullaniciMap = {};
        cevaplar.forEach(cv => {
            const sid = String(cv.soruId);
            if (!soruKullaniciMap[sid]) soruKullaniciMap[sid] = new Set();
            soruKullaniciMap[sid].add(cv.kullaniciAdi);
        });

        // Her çift için cevap istatistiği
        const ciftlerZenginlestirilmis = ciftler.map(c => {
            const idA = String(c.a._id);
            const idB = String(c.b._id);
            const usersA = soruKullaniciMap[idA] || new Set();
            const usersB = soruKullaniciMap[idB] || new Set();
            let cakisan = 0;
            usersA.forEach(u => { if (usersB.has(u)) cakisan++; });
            return {
                ...c,
                aKullaniciSayisi: usersA.size,
                bKullaniciSayisi: usersB.size,
                cakisanSayi: cakisan,
                // Senaryo tespiti
                senaryo: cakisan > 0 ? 'cakisma'
                       : (usersA.size === 0 && usersB.size === 0) ? 'ikisi_de_bos'
                       : (usersA.size === 0 || usersB.size === 0) ? 'biri_bos'
                       : 'ayri_kullanicilar'
            };
        });

        // Ders listesi filtre için
        const tumDersler = [...new Set(sorular.map(s => s.ders).filter(Boolean))].sort();

        res.render('admin-duplicate-sorular', {
            ciftler: ciftlerZenginlestirilmis,
            toplamSoru: sorular.length,
            tumDersler,
            filDers,
            benzerlikEsigi,
            kullaniciAdi: req.session && req.session.kullaniciAdi || 'admin'
        });
    } catch (err) {
        console.error('[duplicate-sorular] hata:', err);
        res.status(500).send('Hata: ' + err.message);
    }
});

// v4.17.8: TEKRAR EDEN SORU TELAFISI — BENZERLIK tabanli + TEK TEK ONAY.
//   Onceki surum yalnizca metin+sik BIREBIR ayni olanlari buluyordu; kucuk
//   farklar (sik sirasi, gizli bosluk, farkli tire) yuzunden gercek tekrarlar
//   kaciyordu. Artik duplicateBul ile benzerlik esigine gore aday CIFTLER
//   listelenir ve her cift icin admin tek tek karar verir:
//     - "Telafi uygula" -> fazla cozumler silinir, puan geri alinir, kopya arsivlenir
//     - "Farkli sorular" -> cift DuplicateYoksay'a yazilir, bir daha gosterilmez
//   Yalnizca YAYINDA sorular taranir; arsivlenen kopya dogal olarak listeden duser.
router.get('/admin/duplicate-telafi', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const { duplicateBul } = require('../services/duplicateTespit');
        const DuplicateYoksay = require('../models/DuplicateYoksay');

        let esik = parseFloat(String(req.query.esik || '').replace(',', '.'));
        if (!isFinite(esik) || esik < 0.5 || esik > 1) esik = 0.85;
        const esc = (x) => String(x == null ? '' : x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const kis = (x, n) => { const t = String(x == null ? '' : x).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

        const sorular = await Soru.find({ durum: 'yayinda' },
            'soruNo sinif ders unite konu soruMetni secenekler soruOnculu1Resmi tip bosluklar eslestirmeSol eslestirmeSag dogruYanlis durum').lean();

        let ciftler = duplicateBul(sorular, { benzerlikEsigi: esik, sadeceAyniDers: true });

        // Daha once "farkli" denen ciftleri ele
        const yoksayKayitlar = await DuplicateYoksay.find({}, 'anahtar').lean();
        const yoksay = new Set(yoksayKayitlar.map(y => y.anahtar));
        const anahtarUret = (a, b) => { const x = String(a), y = String(b); return x < y ? x + '_' + y : y + '_' + x; };
        const toplamBulunan = ciftler.length;
        ciftler = ciftler.filter(c => !yoksay.has(anahtarUret(c.a._id, c.b._id)));

        // Her cift icin cevap sayilari (karar vermeyi kolaylastirir)
        const tumIdler = [];
        ciftler.forEach(c => { tumIdler.push(c.a._id, c.b._id); });
        const cevapSayim = {};
        if (tumIdler.length) {
            const agg = await CevapKaydi.aggregate([
                { $match: { soruId: { $in: tumIdler } } },
                { $group: { _id: '$soruId', n: { $sum: 1 } } }
            ]);
            agg.forEach(x => { cevapSayim[String(x._id)] = x.n; });
        }

        // v5.0.3.1: Her sorunun KIMLER tarafindan, NE ZAMAN, dogru/yanlis cozuldugu (karar vermeyi kolaylastirir).
        //   Telafi, iki soruyu da cozen ogrencide SONRAKI cozumu siler; bu ogrenciler ayrica isaretlenir.
        const cozenler = {};   // soruId -> [{ k, d, t }]
        if (tumIdler.length) {
            const kayitlar = await CevapKaydi.find({ soruId: { $in: tumIdler } }, 'soruId kullaniciAdi dogruMu tarih')
                .sort({ tarih: 1 }).lean();
            kayitlar.forEach(k => { (cozenler[String(k.soruId)] = cozenler[String(k.soruId)] || []).push({ k: k.kullaniciAdi, d: k.dogruMu, t: k.tarih }); });
        }
        const tarihFmt = (t) => {
            if (!t) return '-';
            return new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        };
        const durumAdi = { yayinda: '🟢 Yayında', taslak: '🟡 Taslak', duraklat: '⏸️ Duraklatıldı', arsiv: '🗄️ Arşivde' };

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">';
        h += '<meta name="viewport" content="width=device-width, initial-scale=1">';
        h += '<title>Tekrar Eden Soru Telafisi</title><style>';
        h += 'body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;max-width:1040px;margin:0 auto;padding:22px 16px 70px;color:#1a2236;background:#f4f6f9}';
        h += 'h2{margin:0 0 6px}.ust{background:#fff;border:1px solid #e3e8ef;border-radius:12px;padding:16px 18px;margin-bottom:16px}';
        h += '.ozet{background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:12px 14px;margin:12px 0;font-size:13px;line-height:1.6}';
        h += '.cift{background:#fff;border:1px solid #e3e8ef;border-radius:12px;padding:14px 16px;margin-bottom:14px}';
        h += '.bas{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px}';
        h += '.rozet{font-size:12px;font-weight:700;padding:3px 10px;border-radius:10px}';
        h += '.r-tam{background:#ffebee;color:#c62828}.r-yuksek{background:#fff3e0;color:#e65100}.r-orta{background:#e3f2fd;color:#1565c0}';
        h += '.kutular{display:grid;grid-template-columns:1fr 1fr;gap:12px}';
        h += '.kutu{border:1px solid #eceff3;border-radius:8px;padding:10px 12px;background:#fafbfc;font-size:13px}';
        h += '.kutu b{font-size:13px}.meta{color:#6b7280;font-size:12px;margin:2px 0 6px}';
        h += '.sik{color:#374151;font-size:12px;margin-top:4px}';
        h += '.islem{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}';
        h += 'button,.btn{border:none;border-radius:8px;padding:8px 16px;font-size:13px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}';
        h += '.b-telafi{background:#c62828;color:#fff}.b-farkli{background:#eceff1;color:#37474f}.b-ac{background:#1a73e8;color:#fff}';
        h += '.bos{background:#e8f5e9;border:1px solid #a5d6a7;color:#2e7d32;border-radius:10px;padding:16px;text-align:center}';
        h += '@media(max-width:700px){.kutular{grid-template-columns:1fr}}';
        // v5.0.3.1: cozen listesi
        h += '.durum{display:inline-block;font-size:11px;font-weight:700;padding:1px 8px;border-radius:8px;background:#e8f5e9;color:#2e7d32;margin-left:6px}';
        h += 'details.coz{margin-top:8px;font-size:12px}details.coz summary{cursor:pointer;color:#1a73e8;font-weight:600}';
        h += 'table.coz{border-collapse:collapse;width:100%;margin-top:6px}table.coz td,table.coz th{padding:3px 6px;border-bottom:1px solid #eceff3;text-align:left;font-size:12px}';
        h += 'table.coz th{color:#6b7280;font-weight:600}tr.ikisi td{background:#fff3e0}';
        h += '.ortak{background:#fff3e0;border:1px solid #ffcc80;color:#8d4b00;border-radius:8px;padding:8px 12px;font-size:12px;margin-top:10px;line-height:1.5}';
        h += '</style></head><body>';

        h += '<div class="ust"><h2>🧮 Tekrar Eden Soru Telafisi</h2>';
        h += '<p style="font-size:13px;color:#5b6673;margin:6px 0 0;">Aday çiftler benzerlik oranına göre listelenir. <b>Hiçbir işlem otomatik yapılmaz</b> — her çift için sen karar verirsin.</p>';
        h += '<form method="GET" action="/admin/duplicate-telafi" style="margin-top:12px;font-size:13px;">';
        h += 'Benzerlik eşiği: <select name="esik" onchange="this.form.submit()" style="padding:6px 10px;margin-left:6px;">';
        [['1','%100 — birebir aynı'],['0.95','%95 ve üzeri'],['0.9','%90 ve üzeri'],['0.85','%85 ve üzeri (varsayılan)'],['0.75','%75 ve üzeri (geniş)']].forEach(o => {
            const sec = (parseFloat(o[0]) === esik) ? ' selected' : '';
            h += '<option value="' + o[0] + '"' + sec + '>' + o[1] + '</option>';
        });
        h += '</select></form></div>';

        h += '<div class="ozet"><b>Özet:</b> ' + toplamBulunan + ' aday çift bulundu';
        if (yoksay.size) h += ', bunlardan <b>' + (toplamBulunan - ciftler.length) + '</b> tanesi daha önce "farklı" işaretlendiği için gizlendi';
        h += '. Gösterilen: <b>' + ciftler.length + '</b>.<br>';
        h += '<b>Not:</b> Tamamen görselden oluşan (metni boş) sorular bu taramaya girmez — benzerlik metin üzerinden hesaplanır.</div>';

        if (!ciftler.length) {
            h += '<div class="bos">Bu eşikte gösterilecek aday çift yok. Eşiği düşürerek (ör. %75) daha geniş arayabilirsin.</div>';
        } else {
            ciftler.forEach(c => {
                const aId = String(c.a._id), bId = String(c.b._id);
                const rozetSinif = c.benzerlik >= 100 ? 'r-tam' : (c.benzerlik >= 90 ? 'r-yuksek' : 'r-orta');
                h += '<div class="cift">';
                h += '<div class="bas"><span class="rozet ' + rozetSinif + '">%' + c.benzerlik + ' benzer</span>';
                h += '<span style="font-size:12px;color:#6b7280;">' + esc(c.a.ders || '') + ' · ' + esc(c.a.sinif || '') + '. sınıf · eşleşme: ' + esc(c.tip) + '</span></div>';
                h += '<div class="kutular">';
                // v5.0.3.1: iki soruyu da cozen ogrenciler
                const kA = new Set((cozenler[aId] || []).map(x => x.k)), kB = new Set((cozenler[bId] || []).map(x => x.k));
                const ortak = [...kA].filter(k => kB.has(k));
                [c.a, c.b].forEach(s => {
                    const sid = String(s._id);
                    h += '<div class="kutu"><b>Soru #' + esc(s.soruNo) + '</b><span class="durum">' + esc(durumAdi[s.durum] || s.durum || '-') + '</span>';
                    h += '<div class="meta">' + esc(s.unite || '-') + ' · ' + esc(s.konu || '-') + ' · <b>' + (cevapSayim[sid] || 0) + '</b> cevap</div>';
                    h += '<div>' + esc(kis(s.soruMetni, 220)) + '</div>';
                    const sk = (s.secenekler || []).map((x, i) => String.fromCharCode(65 + i) + ') ' + kis(x.metin, 40)).join(' · ');
                    if (sk.trim()) h += '<div class="sik">' + esc(sk) + '</div>';
                    h += '<div style="margin-top:8px;"><a class="btn b-ac" href="/admin?duzenle=' + sid + '&mod=soruEkle" target="_blank">Aç</a></div>';
                    const liste = cozenler[sid] || [];
                    if (liste.length) {
                        const ilk = liste[0].t, son = liste[liste.length - 1].t;
                        h += '<details class="coz"><summary>👥 Kimler çözdü (' + liste.length + ') · ' + esc(tarihFmt(ilk).split(' ')[0]) + (liste.length > 1 ? ' – ' + esc(tarihFmt(son).split(' ')[0]) : '') + '</summary>';
                        h += '<table class="coz"><tr><th>Kullanıcı</th><th>Sonuç</th><th>Tarih</th></tr>';
                        liste.slice(0, 300).forEach(x => {
                            h += '<tr' + (ortak.indexOf(x.k) !== -1 ? ' class="ikisi" title="İki soruyu da çözdü"' : '') + '><td>' + esc(x.k) + '</td><td>' + (x.d ? '✅ Doğru' : '❌ Yanlış') + '</td><td>' + esc(tarihFmt(x.t)) + '</td></tr>';
                        });
                        if (liste.length > 300) h += '<tr><td colspan="3">… ' + (liste.length - 300) + ' kayıt daha</td></tr>';
                        h += '</table></details>';
                    } else {
                        h += '<div style="margin-top:8px;font-size:12px;color:#9aa3af;">Henüz kimse çözmedi.</div>';
                    }
                    h += '</div>';
                });
                h += '</div>';
                if (ortak.length) {
                    h += '<div class="ortak">⚠️ <b>' + ortak.length + ' öğrenci iki soruyu da çözdü</b> (listede turuncu): ' + ortak.map(esc).join(', ') +
                         '. "Aynı soru — telafi uygula" bu öğrencilerin <b>sonraki</b> çözümünü siler ve puanını geri alır.</div>';
                }
                h += '<div class="islem">';
                h += '<form method="POST" action="/admin/duplicate-cift" style="display:inline;" onsubmit="return confirm(\'Kopya arşivlenecek, fazla çözümler silinip puanlar geri alınacak. Devam?\');">';
                h += '<input type="hidden" name="aId" value="' + aId + '"><input type="hidden" name="bId" value="' + bId + '">';
                h += '<input type="hidden" name="islem" value="telafi"><input type="hidden" name="esik" value="' + esik + '">';
                h += '<button class="b-telafi" type="submit">Aynı soru — telafi uygula</button></form>';
                h += '<form method="POST" action="/admin/duplicate-cift" style="display:inline;">';
                h += '<input type="hidden" name="aId" value="' + aId + '"><input type="hidden" name="bId" value="' + bId + '">';
                h += '<input type="hidden" name="islem" value="farkli"><input type="hidden" name="esik" value="' + esik + '">';
                h += '<button class="b-farkli" type="submit">Farklı sorular — bir daha gösterme</button></form>';
                h += '</div></div>';
            });
        }
        h += '</body></html>';
        res.send(h);
    } catch (e) {
        console.error('[duplicate-telafi] HATA:', e.message);
        res.status(500).send('Telafi hatasi: ' + e.message);
    }
});

// v4.17.8: Tek bir cift icin karar uygula.
router.post('/admin/duplicate-cift', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const DuplicateYoksay = require('../models/DuplicateYoksay');
        const aId = String(req.body.aId || '').trim();
        const bId = String(req.body.bId || '').trim();
        const islem = req.body.islem === 'telafi' ? 'telafi' : 'farkli';
        const esik = String(req.body.esik || '0.85');
        if (!aId || !bId) return res.redirect('/admin/duplicate-telafi?esik=' + encodeURIComponent(esik));

        const anahtar = (aId < bId) ? (aId + '_' + bId) : (bId + '_' + aId);

        if (islem === 'farkli') {
            await DuplicateYoksay.updateOne(
                { anahtar },
                { $set: { anahtar, aId, bId, isaretleyen: 'admin', tarih: new Date() } },
                { upsert: true }
            );
            return res.redirect('/admin/duplicate-telafi?esik=' + encodeURIComponent(esik) + '&islendi=farkli');
        }

        // TELAFI: kucuk soruNo'lu ASIL kalir, digeri arsivlenir
        const ikisi = await Soru.find({ _id: { $in: [aId, bId] } }, 'soruNo').lean();
        if (ikisi.length < 2) return res.redirect('/admin/duplicate-telafi?esik=' + encodeURIComponent(esik));
        ikisi.sort((x, y) => (x.soruNo || 0) - (y.soruNo || 0));
        const asil = ikisi[0], kopya = ikisi[1];

        // Her iki soruyu da cozmus kullanicilarda SONRAKI cozumu sil, puani geri al
        const cevaplar = await CevapKaydi.find(
            { soruId: { $in: [asil._id, kopya._id] } },
            'soruId kullaniciAdi dogruMu kazanilanPuan tarih'
        ).lean();
        const perUser = {};
        cevaplar.forEach(c => { (perUser[c.kullaniciAdi] = perUser[c.kullaniciAdi] || []).push(c); });

        const silIdler = []; const delta = {};
        Object.keys(perUser).forEach(ku => {
            const list = perUser[ku].sort((x, y) => new Date(x.tarih) - new Date(y.tarih));
            if (list.length <= 1) return;
            for (let i = 1; i < list.length; i++) {
                silIdler.push(list[i]._id);
                const p = Number(list[i].kazanilanPuan || 0);
                if (!delta[ku]) delta[ku] = { puan: 0, soruIndex: 0 };
                delta[ku].puan -= p; delta[ku].soruIndex -= 1;
            }
        });
        if (silIdler.length) await CevapKaydi.deleteMany({ _id: { $in: silIdler } });
        for (const ku of Object.keys(delta)) {
            await Kullanici.updateOne({ kullaniciAdi: ku }, { $inc: { puan: delta[ku].puan, soruIndex: delta[ku].soruIndex } });
        }
        await Soru.updateOne({ _id: kopya._id }, { $set: { durum: 'arsiv' } });

        res.redirect('/admin/duplicate-telafi?esik=' + encodeURIComponent(esik)
            + '&islendi=telafi&no=' + encodeURIComponent(kopya.soruNo || '')
            + '&silinen=' + silIdler.length);
    } catch (e) {
        console.error('[duplicate-cift] HATA:', e.message);
        res.status(500).send('Islem hatasi: ' + e.message);
    }
});

// v4.16.52: OYUN DUNYA TEMIZLIGI — sahibi artik o sinifta olmayan hucre/oyuncu
//   kayitlarini bulur ve siler. (Sinif atlatma oncesi surumlerde bu temizlik
//   yapilmadigi icin eski dunyalarda "hayalet topraklar" kalmisti.)
//   Varsayilan kuru calisma; ?uygula=1 ile siler.
router.get('/admin/oyun-temizle', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const uygula = req.query.uygula === '1';
        const esc = (x) => String(x == null ? '' : x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

        const kullanicilar = await Kullanici.find({}, 'kullaniciAdi sinif').lean();
        const guncelSinif = new Map(kullanicilar.map(u => [u.kullaniciAdi, String(u.sinif)]));

        const hucreler = await OyunHucre.find({}, 'sinif sahip').lean();
        const oyuncular = await OyunOyuncu.find({}, 'sinif kullaniciAdi').lean();

        // sinif|sahip -> { sinif, sahip, hucre, sebep }
        const hatali = {};
        const ekle = (sinif, ad, tip) => {
            const gs = guncelSinif.get(ad);
            const sebep = (gs === undefined) ? 'kullanici yok' : 'simdi ' + (gs === '13' ? 'Mezun' : gs + '. sinif');
            if (gs !== undefined && gs === String(sinif)) return; // dogru dunyada, dokunma
            const key = String(sinif) + '|' + ad;
            if (!hatali[key]) hatali[key] = { sinif: String(sinif), sahip: ad, hucre: 0, oyuncuKaydi: false, sebep };
            if (tip === 'hucre') hatali[key].hucre++;
            else hatali[key].oyuncuKaydi = true;
        };
        hucreler.forEach(h => ekle(h.sinif, h.sahip, 'hucre'));
        oyuncular.forEach(o => ekle(o.sinif, o.kullaniciAdi, 'oyuncu'));

        const liste = Object.values(hatali).sort((a, b) =>
            (a.sinif.localeCompare(b.sinif)) || b.hucre - a.hucre);
        const toplamHucre = liste.reduce((t, r) => t + r.hucre, 0);
        const toplamOyuncu = liste.filter(r => r.oyuncuKaydi).length;

        if (uygula) {
            for (const r of liste) {
                if (r.hucre > 0) await OyunHucre.deleteMany({ sinif: r.sinif, sahip: r.sahip });
                if (r.oyuncuKaydi) await OyunOyuncu.deleteMany({ sinif: r.sinif, kullaniciAdi: r.sahip });
            }
        }

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Oyun Temizligi</title>';
        h += '<style>body{font-family:system-ui,Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#222;}';
        h += 'table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;}th,td{padding:7px 9px;border-bottom:1px solid #eee;text-align:left;}';
        h += 'th{background:#f5f5f5;}.ozet{background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:14px 16px;margin:14px 0;}';
        h += '.btn{display:inline-block;padding:9px 18px;border-radius:6px;text-decoration:none;font-weight:600;margin-right:8px;}';
        h += '.uygula{background:#c62828;color:#fff;}.geri{background:#eee;color:#333;}';
        h += '.ok{background:#2e7d32;color:#fff;padding:10px 14px;border-radius:8px;}</style></head><body>';
        h += '<h2>\U0001f9f9 Oyun D\u00fcnya Temizli\u011fi</h2>';

        if (uygula) {
            h += '<p class="ok">UYGULANDI. ' + toplamHucre + ' h\u00fccre ve ' + toplamOyuncu + ' oyuncu kayd\u0131 temizlendi.</p>';
        } else {
            h += '<p style="color:#666;">Bu bir <b>KURU \u00c7ALI\u015eMA</b> (\u00f6nizleme). Hi\u00e7bir \u015fey de\u011fi\u015fmedi.</p>';
        }

        h += '<div class="ozet"><b>Ne yap\u0131yor:</b> Bir \u00f6\u011frencinin art\u0131k bulunmad\u0131\u011f\u0131 s\u0131n\u0131f d\u00fcnyas\u0131ndaki fethedilmi\u015f h\u00fccreleri ve oyuncu kayd\u0131n\u0131 siler. \u00d6rnek: 6. s\u0131n\u0131ftan 7\'ye ge\u00e7en \u00f6\u011frencinin 6. s\u0131n\u0131f haritas\u0131ndaki topraklar\u0131 bo\u015fa \u00e7\u0131kar\u0131l\u0131r. \u00d6\u011frencinin <b>kendi g\u00fcncel s\u0131n\u0131f\u0131ndaki</b> ilerlemesine dokunulmaz.<br>';
        h += '<b>\u00d6zet:</b> ' + liste.length + ' kay\u0131t grubu &middot; ' + toplamHucre + ' h\u00fccre &middot; ' + toplamOyuncu + ' oyuncu kayd\u0131.</div>';

        if (!liste.length) {
            h += '<p style="color:#2e7d32;">Temizlenecek bir \u015fey yok. Oyun d\u00fcnyalar\u0131 tutarl\u0131.</p>';
        } else {
            h += '<table><thead><tr><th>D\u00fcnya (s\u0131n\u0131f)</th><th>Oyuncu</th><th>H\u00fccre</th><th>Oyuncu kayd\u0131</th><th>Sebep</th></tr></thead><tbody>';
            liste.forEach(r => {
                h += '<tr><td>' + esc(r.sinif === '13' ? 'Mezun' : r.sinif + '. s\u0131n\u0131f') + '</td><td>' + esc(r.sahip) + '</td><td>' + esc(r.hucre) + '</td><td>' + (r.oyuncuKaydi ? 'var' : '-') + '</td><td style="color:#888;">' + esc(r.sebep) + '</td></tr>';
            });
            h += '</tbody></table>';
            if (!uygula) {
                h += '<p style="margin-top:20px;"><a class="btn uygula" href="/admin/oyun-temizle?uygula=1" onclick="return confirm(\'' + toplamHucre + ' hucre ve ' + toplamOyuncu + ' oyuncu kaydi silinecek. Devam?\');">\U0001f9f9 TEM\u0130ZL\u0130\u011e\u0130 UYGULA</a> <a class="btn geri" href="/admin?mod=duello">Geri</a></p>';
            }
        }
        h += '</body></html>';
        res.send(h);
    } catch (e) {
        console.error('[oyun-temizle] HATA:', e.message);
        res.status(500).send('Oyun temizligi hatasi: ' + e.message);
    }
});

router.get('/admin/sinif-kurtar', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const uygula = req.query.uygula === '1';
        const esc = (x) => String(x == null ? '' : x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const HARIC_ROLLER = ['ogretmen', 'kurumsal', 'veli', 'moderator'];

        const sorular = await Soru.find({}, 'sinif').lean();
        const soruSinif = new Map(sorular.map(s => [String(s._id), Number(s.sinif)]));

        const kullanicilar = await Kullanici.find({ rol: { $nin: HARIC_ROLLER } }, 'kullaniciAdi sinif').lean();
        const satirlar = [];

        for (const u of kullanicilar) {
            const kayitlar = await CevapKaydi.find({ kullaniciAdi: u.kullaniciAdi }, 'soruId').lean();
            const sayac = {};
            kayitlar.forEach(c => {
                const sn = soruSinif.get(String(c.soruId));
                if (Number.isFinite(sn) && sn >= 1 && sn <= 12) sayac[sn] = (sayac[sn] || 0) + 1;
            });
            const adaylar = Object.keys(sayac).map(k => ({ sinif: Number(k), adet: sayac[k] }))
                                   .sort((a, b) => b.adet - a.adet);
            if (!adaylar.length) {
                satirlar.push({ ad: u.kullaniciAdi, simdiki: Number(u.sinif), tahmin: null, yeni: null, kanit: 0, not: 'cevap kaydi yok - dokunulmaz' });
                continue;
            }
            const eski = adaylar[0].sinif;
            const yeni = (eski >= 12) ? 13 : (eski + 1);
            satirlar.push({
                ad: u.kullaniciAdi, simdiki: Number(u.sinif), tahmin: eski, yeni,
                kanit: adaylar[0].adet,
                not: (Number(u.sinif) === yeni) ? 'zaten dogru' : 'duzeltilecek'
            });
        }

        const duzeltilecek = satirlar.filter(r => r.not === 'duzeltilecek');
        const dokunulmaz  = satirlar.filter(r => r.not !== 'duzeltilecek');

        if (uygula) {
            for (const r of duzeltilecek) {
                await Kullanici.updateOne({ kullaniciAdi: r.ad }, { $set: { sinif: r.yeni } });
            }
        }

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Sinif Kurtarma</title>';
        h += '<style>body{font-family:system-ui,Arial,sans-serif;max-width:980px;margin:24px auto;padding:0 16px;color:#222;}';
        h += 'table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;}th,td{padding:7px 9px;border-bottom:1px solid #eee;text-align:left;}';
        h += 'th{background:#f5f5f5;}.ozet{background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:14px 16px;margin:14px 0;}';
        h += '.btn{display:inline-block;padding:9px 18px;border-radius:6px;text-decoration:none;font-weight:600;margin-right:8px;}';
        h += '.uygula{background:#c62828;color:#fff;}.geri{background:#eee;color:#333;}';
        h += '.ok{background:#2e7d32;color:#fff;padding:10px 14px;border-radius:8px;}</style></head><body>';
        h += '<h2>\u267b\ufe0f S\u0131n\u0131f Kurtarma (cevap ge\u00e7mi\u015finden)</h2>';

        if (uygula) {
            h += '<p class="ok">UYGULANDI. ' + duzeltilecek.length + ' \u00f6\u011frencinin s\u0131n\u0131f\u0131 d\u00fczeltildi.</p>';
        } else {
            h += '<p style="color:#666;">Bu bir <b>KURU \u00c7ALI\u015eMA</b> (\u00f6nizleme). Hi\u00e7bir \u015fey de\u011fi\u015fmedi.</p>';
        }
        h += '<div class="ozet"><b>Nas\u0131l \u00e7al\u0131\u015f\u0131r:</b> Her \u00f6\u011frencinin ge\u00e7mi\u015f cevap kay\u0131tlar\u0131ndaki sorular\u0131n s\u0131n\u0131f seviyesine bak\u0131l\u0131r; en \u00e7ok \u00e7\u00f6zd\u00fc\u011f\u00fc seviye eski s\u0131n\u0131f\u0131 kabul edilir, \u00fczerine +1 eklenerek atlat\u0131lm\u0131\u015f hali yaz\u0131l\u0131r. Hi\u00e7 cevap kayd\u0131 olmayanlara <b>dokunulmaz</b> (elle d\u00fczeltilmeli).<br>';
        h += '<b>\u00d6zet:</b> ' + duzeltilecek.length + ' d\u00fczeltilecek &middot; ' + dokunulmaz.length + ' dokunulmayacak.</div>';

        h += '<table><thead><tr><th>Kullan\u0131c\u0131</th><th>\u015eu anki</th><th>Tahmini eski</th><th>Olmas\u0131 gereken</th><th>Kan\u0131t (cevap)</th><th>Durum</th></tr></thead><tbody>';
        satirlar.sort((a, b) => (a.not === 'duzeltilecek' ? -1 : 1) - (b.not === 'duzeltilecek' ? -1 : 1) || String(a.ad).localeCompare(String(b.ad), 'tr'));
        satirlar.forEach(r => {
            const renk = r.not === 'duzeltilecek' ? '#c62828' : '#999';
            h += '<tr><td>' + esc(r.ad) + '</td><td>' + esc(r.simdiki === 13 ? 'Mezun' : r.simdiki) + '</td><td>' + esc(r.tahmin == null ? '-' : r.tahmin) + '</td><td><b>' + esc(r.yeni == null ? '-' : (r.yeni === 13 ? 'Mezun' : r.yeni)) + '</b></td><td>' + esc(r.kanit) + '</td><td style="color:' + renk + ';">' + esc(r.not) + '</td></tr>';
        });
        h += '</tbody></table>';

        if (!uygula && duzeltilecek.length) {
            h += '<p style="margin-top:20px;"><a class="btn uygula" href="/admin/sinif-kurtar?uygula=1" onclick="return confirm(\'' + duzeltilecek.length + ' ogrencinin sinifi duzeltilecek. Devam?\');">\u267b\ufe0f KURTARMAYI UYGULA</a> <a class="btn geri" href="/admin?mod=yedek">Geri</a></p>';
        }
        h += '<p style="font-size:12px;color:#888;margin-top:14px;">Not: Puan ve ders istatistikleri s\u0131n\u0131f atlatmada zaten s\u0131f\u0131rlan\u0131yordu (beklenen davran\u0131\u015f). Bu ara\u00e7 yaln\u0131zca S\u0131n\u0131f alan\u0131n\u0131 onar\u0131r.</p>';
        h += '</body></html>';
        res.send(h);
    } catch (e) {
        console.error('[sinif-kurtar] HATA:', e.message);
        res.status(500).send('Kurtarma hatasi: ' + e.message);
    }
});

router.get('/admin/sinif-atlat', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const uygula = req.query.uygula === '1';
        const esc = (x) => String(x == null ? '' : x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const HARIC_ROLLER = ['ogretmen', 'kurumsal', 'veli', 'moderator'];

        const kullanicilar = await Kullanici.find({ rol: { $nin: HARIC_ROLLER } }, 'kullaniciAdi sinif rol').lean();

        const gruplar = {}; // eskiSinif -> { eskiSinif, yeniSinif, sayi }
        let mezunSayisi = 0, gecersizSayisi = 0;
        // v4.16.45: Okul geçiş noktaları — 5 (ilkokul->ortaokul), 9 (ortaokul->lise),
        //   13/Mezun (lise->mezuniyet). Bu seviyelere geçenlerin okul/şube bağı kesilir;
        //   kendileri yeni okullarını "Konum bilgileri" kartından seçer (mevcut akış).
        const OKUL_GECIS_SEVIYELERI = [5, 9, 13];
        kullanicilar.forEach(u => {
            const s = Number(u.sinif);
            if (!Number.isFinite(s) || s < 1 || s > 13) { gecersizSayisi++; return; }
            if (s === 13) { mezunSayisi++; return; }
            const yeni = (s >= 12) ? 13 : (s + 1);
            const key = String(s);
            if (!gruplar[key]) gruplar[key] = { eskiSinif: s, yeniSinif: yeni, sayi: 0, adlar: [], okulKesilecek: OKUL_GECIS_SEVIYELERI.includes(yeni) };
            gruplar[key].sayi++;
            if (u.kullaniciAdi) gruplar[key].adlar.push(u.kullaniciAdi);
        });
        const grupListe = Object.values(gruplar).sort((a, b) => a.eskiSinif - b.eskiSinif);
        const toplamAtlayacak = grupListe.reduce((t, g) => t + g.sayi, 0);
        const mezunOlacak = gruplar['12'] ? gruplar['12'].sayi : 0;
        const okulKesilecekSayi = grupListe.filter(g => g.okulKesilecek).reduce((t, g) => t + g.sayi, 0);

        if (uygula) {
            const simdi = new Date();
            const resetAlan = {
                puan: 0, soruIndex: 0, dersPuanlari: [], gecilenSorular: [],
                sonSinifAtlamaTarihi: simdi, siralamaCache: null, siralamaCacheTarih: null
            };
            // v4.16.48 KRİTİK DÜZELTME: sınıfları BÜYÜKTEN KÜÇÜĞE işle.
            //   Küçükten büyüğe gidilirse 5->6 yapıldıktan sonra 6->7 adımı, az önce
            //   6'ya taşınanları da yakalar ve herkes zincirleme en üst sınıfa itilir.
            //   Azalan sırada bu çakışma imkansızdır (hedef sınıf henüz işlenmiştir).
            const azalanGruplar = [...grupListe].sort((a, b) => b.eskiSinif - a.eskiSinif);
            for (const g of azalanGruplar) {
                const set = Object.assign({ sinif: g.yeniSinif }, resetAlan);
                if (g.okulKesilecek) { set.okul = ''; set.sube = ''; }
                await Kullanici.updateMany(
                    { rol: { $nin: HARIC_ROLLER }, sinif: g.eskiSinif },
                    { $set: set }
                );
                // v4.16.52: OYUN SIFIRLAMA — eski sinif dunyasindaki hucreler ve
                //   oyuncu kaydi silinir. Aksi halde ogrenci yeni dunyada sifirdan
                //   baslasa da ESKI dunyada topraklari uzerinde kalmaya devam ediyordu.
                if (g.adlar && g.adlar.length) {
                    try {
                        await OyunHucre.deleteMany({ sahip: { $in: g.adlar } });
                        await OyunOyuncu.deleteMany({ kullaniciAdi: { $in: g.adlar } });
                    } catch (oe) { console.error('[sinif-atlat oyun temizlik]', oe.message); }
                }
            }
        }

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Sınıf Atlatma</title>';
        h += '<style>body{font-family:system-ui,Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#222;}';
        h += 'table{width:100%;border-collapse:collapse;font-size:14px;margin-top:12px;}th,td{padding:8px 10px;border-bottom:1px solid #eee;text-align:left;}';
        h += 'th{background:#f5f5f5;}.ozet{background:#e3f2fd;border:1px solid #90caf9;border-radius:8px;padding:14px 16px;margin:14px 0;}';
        h += '.btn{display:inline-block;padding:9px 18px;border-radius:6px;text-decoration:none;font-weight:600;margin-right:8px;}';
        h += '.uygula{background:#c62828;color:#fff;}.geri{background:#eee;color:#333;}';
        h += '.ok{background:#2e7d32;color:#fff;padding:10px 14px;border-radius:8px;}</style></head><body>';
        h += '<h2>🎓 Sınıf Atlatma</h2>';

        if (uygula) {
            h += '<p class="ok">UYGULANDI. ' + toplamAtlayacak + ' öğrenci bir üst sınıfa geçirildi (bunlardan ' + mezunOlacak + ' kişi Mezun oldu). Kişisel puan/ders istatistikleri ve geçilen sorular sıfırlandı; geçmiş cevap kayıtları korunuyor (soru istatistiklerini beslemeye devam eder). ' + okulKesilecekSayi + ' öğrencinin okul bağı kesildi (5./9./Mezun geçişi) — kendi okullarını profillerinden seçecekler.</p>';
        } else {
            h += '<p style="color:#666;">Bu bir <b>KURU ÇALIŞMA</b> (önizleme). Hiçbir şey henüz değişmedi.</p>';
        }

        h += '<div class="ozet"><b>Özet:</b> ' + toplamAtlayacak + ' öğrenci bir üst sınıfa geçecek (bunlardan <b>' + mezunOlacak + '</b> kişi Mezun olacak) &middot; ' + mezunSayisi + ' kişi zaten Mezun (atlanmayacak)' + (gecersizSayisi ? ' &middot; ' + gecersizSayisi + ' kişide sınıf bilgisi geçersiz/eksik (atlanmadı)' : '') + ' &middot; <b>' + okulKesilecekSayi + '</b> öğrencinin okul bağı kesilecek (5./9./Mezun geçişi).</div>';

        h += '<div class="ozet" style="background:#fff8e1; border-color:#ffe082;"><b>Sınıf atlatınca ne olur:</b><br>';
        h += '&bull; Sınıf bir üst seviyeye geçer (12 &rarr; Mezun).<br>';
        h += '&bull; Kişisel puan, ders/konu istatistikleri ve geçilen sorular sıfırlanır — <b>sıfırdan başlar</b>.<br>';
        h += '&bull; Oyun otomatik sıfırdan başlar (yeni sınıfta oyuncu kaydı yoktur).<br>';
        h += '&bull; Geçmiş cevap kayıtları SİLİNMEZ — sorunun kendi istatistikleri (zorluk, ortalama süre, doğru oranı) geçmiş+yeni veriyle güncellenmeye devam eder.<br>';
        h += '&bull; Mezun (13) olanlar yalnız Türkiye sıralamasına (kendi aralarında) girer; il/ilçe/okul/sınıf sıralamalarında görünmezler.<br>';
        h += '&bull; 5., 9. sınıfa veya Mezun\'a geçenlerin <b>okul/şube bağı kesilir</b> (il/ilçe kalır) — kendi yeni okullarını profillerindeki "Konum bilgileri" kartından seçerler.</div>';

        if (!grupListe.length) {
            h += '<p style="color:#2e7d32;">Atlatılacak öğrenci yok.</p>';
        } else {
            h += '<table><thead><tr><th>Şu anki sınıf</th><th>Yeni sınıf</th><th>Öğrenci sayısı</th><th>Okul bağı</th></tr></thead><tbody>';
            grupListe.forEach(g => {
                const yeniEtiket = (g.yeniSinif === 13) ? 'Mezun' : (g.yeniSinif + '. Sınıf');
                const okulNotu = g.okulKesilecek ? '<span style="color:#c62828; font-weight:600;">Kesilecek</span>' : '<span style="color:#999;">Korunur</span>';
                h += '<tr><td>' + esc(g.eskiSinif) + '. Sınıf</td><td><b>' + yeniEtiket + '</b></td><td>' + esc(g.sayi) + '</td><td>' + okulNotu + '</td></tr>';
            });
            h += '</tbody></table>';
            if (!uygula) {
                h += '<p style="margin-top:20px;"><a class="btn uygula" href="/admin/sinif-atlat?uygula=1" onclick="return confirm(\'' + toplamAtlayacak + ' öğrenci bir üst sınıfa geçirilecek, kişisel istatistikleri ve oyun ilerlemesi sıfırlanacak, ' + okulKesilecekSayi + ' öğrencinin okul bağı kesilecek. Bu işlem geri alınamaz. Devam edilsin mi?\');">🎓 SINIF ATLATMAYI UYGULA</a> <a class="btn geri" href="/admin?mod=ayarlar">Geri</a></p>';
            } else {
                h += '<p style="margin-top:20px;"><a class="btn geri" href="/admin?mod=kullanicilar">Kullanıcılar ekranına dön</a></p>';
            }
        }
        h += '</body></html>';
        res.send(h);
    } catch (e) {
        console.error('[sinif-atlat] HATA:', e.message);
        res.status(500).send('Sınıf atlatma hatası: ' + e.message);
    }
});

// v4.17.11: KESME TARIHI (sinif atlatma) goruntule/ayarla.
//   Sinif/ders istatistikleri bu tarihten SONRAKI cevaplardan hesaplanir.
//   Tarihi bos olan ogrencilerde ESKI SINIF cevaplari da sayilir ve basari
//   duser. Bu ekrandan toplu veya tekil olarak tarih atanabilir.
router.get('/admin/kesme-tarihi', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const esc = (x) => String(x == null ? '' : x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const HARIC = ['ogretmen', 'kurumsal', 'veli', 'moderator'];
        const kullanicilar = await Kullanici.find({ rol: { $nin: HARIC } },
            'kullaniciAdi sinif sonSinifAtlamaTarihi').sort({ sinif: 1, kullaniciAdi: 1 }).lean();
        const bosOlan = kullanicilar.filter(u => !u.sonSinifAtlamaTarihi).length;
        const dt = (d) => { if (!d) return '—'; try { return new Date(d).toLocaleDateString('tr-TR'); } catch (e) { return '—'; } };

        let h = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">';
        h += '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Kesme Tarihi</title><style>';
        h += 'body{font-family:system-ui,Arial,sans-serif;max-width:900px;margin:0 auto;padding:22px 16px 60px;color:#1a2236;background:#f4f6f9}';
        h += '.k{background:#fff;border:1px solid #e3e8ef;border-radius:12px;padding:16px 18px;margin-bottom:16px}';
        h += 'table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:7px 9px;border-bottom:1px solid #eee;text-align:left}';
        h += 'th{background:#f5f7fa;color:#5b6673}.uy{background:#fff8e1;border:1px solid #ffe082;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.6;margin:10px 0}';
        h += 'button{background:#c62828;color:#fff;border:none;border-radius:8px;padding:9px 18px;font-weight:600;cursor:pointer;font-size:13px}';
        h += 'input[type=date]{padding:7px 10px;border:1px solid #d7dde5;border-radius:8px;font-size:14px}';
        h += '.bos{color:#c62828;font-weight:600}</style></head><body>';

        h += '<div class="k"><h2 style="margin:0 0 6px;">📅 Kesme Tarihi (sınıf atlatma)</h2>';
        h += '<p style="font-size:13px;color:#5b6673;margin:6px 0;">Ders/konu ve sınıf başarı istatistikleri <b>bu tarihten sonraki</b> cevaplardan hesaplanır. Tarihi boş olan öğrencilerde geçen yılın cevapları da sayılır ve başarı düşük görünür.</p>';
        h += '<div class="uy"><b>Durum:</b> ' + kullanicilar.length + ' öğrenciden <b class="bos">' + bosOlan + '</b> tanesinde kesme tarihi yok.</div>';
        h += '<form method="POST" action="/admin/kesme-tarihi-uygula" onsubmit="return confirm(\'Seçilen tarih uygulanacak. Bu tarihten önceki cevaplar istatistiklerde sayılmayacak. Devam?\');">';
        h += '<label style="font-size:13px;">Kesme tarihi: <input type="date" name="tarih" required></label> ';
        h += '<label style="font-size:13px;margin-left:12px;"><input type="radio" name="kapsam" value="bos" checked> Sadece tarihi boş olanlara</label> ';
        h += '<label style="font-size:13px;margin-left:10px;"><input type="radio" name="kapsam" value="hepsi"> Tüm öğrencilere</label><br>';
        h += '<button type="submit" style="margin-top:12px;">Uygula</button></form>';
        h += '<p style="font-size:12px;color:#888;margin-top:10px;">Öneri: bu öğretim yılının başlangıcı (ör. 01.09.2026). Cevap kayıtları SİLİNMEZ — yalnız istatistik hesabı bu tarihten başlar; soru istatistikleri etkilenmez.</p></div>';

        h += '<div class="k"><table><thead><tr><th>Öğrenci</th><th>Sınıf</th><th>Kesme tarihi</th></tr></thead><tbody>';
        kullanicilar.forEach(u => {
            h += '<tr><td>' + esc(u.kullaniciAdi) + '</td><td>' + (Number(u.sinif) === 13 ? 'Mezun' : esc(u.sinif)) + '</td>';
            h += '<td' + (u.sonSinifAtlamaTarihi ? '' : ' class="bos"') + '>' + esc(dt(u.sonSinifAtlamaTarihi)) + '</td></tr>';
        });
        h += '</tbody></table></div></body></html>';
        res.send(h);
    } catch (e) {
        console.error('[kesme-tarihi] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

router.post('/admin/kesme-tarihi-uygula', async (req, res) => {
    if (!adminKontrol(req, res)) return;
    try {
        const HARIC = ['ogretmen', 'kurumsal', 'veli', 'moderator'];
        const t = new Date(String(req.body.tarih || ''));
        if (isNaN(t.getTime())) return res.send("<script>alert('Gecersiz tarih.'); history.back();</script>");
        const filtre = (req.body.kapsam === 'hepsi')
            ? { rol: { $nin: HARIC } }
            : { rol: { $nin: HARIC }, $or: [{ sonSinifAtlamaTarihi: null }, { sonSinifAtlamaTarihi: { $exists: false } }] };
        const sonuc = await Kullanici.updateMany(filtre, { $set: { sonSinifAtlamaTarihi: t } });
        res.send("<script>alert('" + (sonuc.modifiedCount || 0) + " ogrencide kesme tarihi guncellendi. Siralamalar icin Hesapla calistirabilirsiniz.'); location.href='/admin/kesme-tarihi';</script>");
    } catch (e) {
        console.error('[kesme-tarihi-uygula] HATA:', e.message);
        res.status(500).send('Hata: ' + e.message);
    }
});

// v4.5.3: Bir sorunun çözüm detayları — kim, ne zaman, kaç saniyede çözmüş.
// Zorluk Raporu ve Soru Puan Detayı sayfalarındaki "açılır iç tablo"
// için JSON döner. Sadece DOĞRU cevaplar listelenir.
router.get('/admin/soru-cozumler/:soruId', async (req, res) => {
    try {
        if (!adminKontrol(req, res)) return;
        const soruId = req.params.soruId;
        if (!soruId) return res.status(400).json({ ok: false, hata: 'soruId gerekli' });

        const soru = await Soru.findById(soruId, 'soruMetni ders unite konu soruNo ortalamaSure zorlukKatsayisi').lean();
        if (!soru) return res.status(404).json({ ok: false, hata: 'Soru bulunamadi' });

        // Doğru cevaplar — kullanıcı bilgileriyle birlikte
        const cevaplar = await CevapKaydi.find(
            { soruId, dogruMu: true },
            'kullaniciAdi sure tarih kazanilanPuan ikinciKezMi'
        ).sort({ sure: 1 }).lean(); // hızlıdan yavaşa

        // Kullanıcıların sınıf/okul bilgisi
        const adlar = [...new Set(cevaplar.map(c => c.kullaniciAdi))];
        const kullanicilar = await Kullanici.find(
            { kullaniciAdi: { $in: adlar } },
            'kullaniciAdi sinif sube okul il ilce'
        ).lean();
        const kMap = {};
        kullanicilar.forEach(k => { kMap[k.kullaniciAdi] = k; });

        const liste = cevaplar.map(c => {
            const k = kMap[c.kullaniciAdi] || {};
            return {
                kullaniciAdi: c.kullaniciAdi,
                sinif: k.sinif || '?',
                sube: k.sube || '',
                okul: k.okul || '',
                il: k.il || '',
                ilce: k.ilce || '',
                sure: c.sure || 0,
                tarih: c.tarih,
                kazanilanPuan: c.kazanilanPuan || 0,
                ikinciKezMi: !!c.ikinciKezMi
            };
        });

        res.json({
            ok: true,
            soru: {
                _id: soru._id,
                soruNo: soru.soruNo,
                ders: soru.ders,
                konu: soru.konu,
                ortalamaSure: soru.ortalamaSure || 0,
                zorlukKatsayisi: soru.zorlukKatsayisi || 0
            },
            cozumSayisi: liste.length,
            cozumler: liste
        });
    } catch (err) {
        console.error('[soru-cozumler] hata:', err.message);
        res.status(500).json({ ok: false, hata: err.message });
    }
});

module.exports = router;
