const express = require('express');
const router = express.Router();

// v4.9.9: Bu router kisisel/dinamik veri sunar; tarayici/proxy
//   onbellegi bayat liste gostermesin diye no-store. (Doru/yanlis listesinin
//   bugunku cevaplari gec gostermesi onbellekten kaynaklaniyordu.)
router.use(function (req, res, next) {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    next();
});

const Kullanici = require('../models/Kullanici');
const Soru = require('../models/Soru');
const CevapKaydi = require('../models/CevapKaydi');
const Ayar = require('../models/Ayar');
const Duyuru = require('../models/Duyuru');
const ReferansKodu = require('../models/ReferansKodu');
const Unite = require('../models/Unite');
const KonuIzin = require('../models/KonuIzin');
const { analizModundaMi } = require('../services/analizDurumu');
const soruTipi = require('../services/soruTipi'); // v5.0.0.0: coktan / bosluk / eslestirme
const Kurum = require('../models/Kurum');
const KurumUyelikIstek = require('../models/KurumUyelikIstek');
const KurumSinif = require('../models/KurumSinif');
const { lgsAgirlikliOrtalama } = require('../services/lgsOrtalama');
const TakipIliski = require('../models/TakipIliski');

function stdSapma(dizi) {
    if (!dizi || dizi.length < 2) return 0;
    const ort = dizi.reduce((a, b) => a + b, 0) / dizi.length;
    return Math.sqrt(dizi.reduce((a, b) => a + Math.pow(b - ort, 2), 0) / dizi.length);
}

function dogruOraniKademesi(oran) {
    if (oran <= 0.20) return 5;
    if (oran <= 0.40) return 4;
    if (oran <= 0.60) return 3;
    if (oran <= 0.80) return 2;
    return 1;
}

function sureKademesi(sure) {
    if (sure <= 30)  return 1;
    if (sure <= 60)  return 2;
    if (sure <= 90)  return 3;
    if (sure <= 120) return 4;
    return 5;
}

async function zorlukGuncelle(soruId) {
    const MINIMUM_COZUM = 5;
    const tumSorular = await Soru.find();
    for (const s of tumSorular) {
        let Z_final = 3;
        if (s.cozulmeSayisi > 0) {
            const dogruOrani = s.dogruSayisi / s.cozulmeSayisi;
            const D = dogruOraniKademesi(dogruOrani);
            const dogruSureleri = s.dogruCevapSureleri || [];
            const S = dogruSureleri.length > 0
                ? dogruSureleri.reduce((acc, sure) => acc + sureKademesi(sure), 0) / dogruSureleri.length
                : 3;
            const sigma = stdSapma(dogruSureleri);
            const sigma_n = Math.min(sigma / 60, 1);
            const Z_base = (D * 0.6) + (S * 0.4);
            const Z_ham = Z_base + sigma_n * 0.5;
            const agirlik = Math.min(s.cozulmeSayisi / MINIMUM_COZUM, 1);
            Z_final = (agirlik * Z_ham) + ((1 - agirlik) * 3);
        }
        s.zorlukKatsayisi = Math.min(Math.max(Math.round(Z_final * 10) / 10, 1), 5);
        await s.save();
    }
}

// v4.3.65: LGS ağırlıklı ortalama hesabı services/lgsOrtalama.js'e taşındı.
// Bu fonksiyon geriye dönük uyumluluk için duruyor — kod içinde çok yerde
// 'ortToplamHesapla(k)' diye çağrılıyor.
function ortToplamHesapla(kullanici) {
    return lgsAgirlikliOrtalama(kullanici.dersPuanlari || []);
}

// Oturum kontrol: session'daki kullanıcı URL'dekiyle eşleşmeli.
// İstisna: Admin yetkisi varsa (session veya Basic Auth), başka bir kullanıcının
// profilini incelemesine izin ver.
function oturumKontrol(req, res, next) {
    const sessionKullanici = req.session && req.session.kullaniciAdi;
    const urlKullanici = req.params.kullaniciAdi;

    // Normal akış: session sahibi kendi sayfasını görüyorsa direk geçir
    if (sessionKullanici && urlKullanici && sessionKullanici === urlKullanici) {
        return next();
    }

    // v4.1.35: Admin bypass — session-based admin kontrolü.
    // Sticky session sayesinde admin bir kez giriş yaptıysa req.session.adminGirisli=true.
    // Bu durumda admin başka bir kullanıcının profilini görüntüleyebilir (sayfa
    // navigation'larında Authorization header gelmediği için bu kontrol gerekli).
    if (req.session && req.session.adminGirisli === true) {
        req.adminGorunum = true;
        return next();
    }

    // Admin bypass: AJAX vb. isteklerde Basic Auth header'ı doğrudan gelirse de geçir
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Basic ')) {
        try {
            // v4.17.21: varsayilan sifre yok (services/adminYetki)
            if (require('../services/adminYetki').adminBasicDogruMu(authHeader)) {
                req.adminGorunum = true;
                if (req.session) req.session.adminGirisli = true; // tutarlılık için işaretle
                return next();
            }
        } catch (e) { /* yoksay */ }
    }

    if (!sessionKullanici) {
        return res.redirect('/');
    }
    if (urlKullanici && sessionKullanici !== urlKullanici) {
        return res.status(403).send('Bu sayfaya erişim yetkiniz yok.');
    }
    if (req.body.kullaniciAdi && sessionKullanici !== req.body.kullaniciAdi) {
        return res.status(403).send('Bu işlem için yetkiniz yok.');
    }
    next();
}

// v4.3.23: Bir sınıfın ders + konu bazlı ortalama başarısını hesaplayan yardımcı.
// Hem "Atandığım Sınıflar" hem kurum yöneticisinin sınıf detay sayfası kullanır.
// Dönüş: { dersIstat:{ders:{dogru,yanlis,toplam,oran,konular:[]}}, genelOran, genelToplamCevap }
async function sinifOrtalamaHesapla(ogrenciAdlari) {
    const sonuc = { dersIstat: {}, genelOran: 0, genelToplamCevap: 0 };
    try {
        if (!ogrenciAdlari || ogrenciAdlari.length === 0) return sonuc;
        // v4.17.9: Sinif atlatma sonrasi ESKI SINIF cevaplari sayilmaz.
        //   Ogrencinin sonSinifAtlamaTarihi'nden ONCEKI cevaplari, su an bulundugu
        //   sinifin basari istatistigini haksiz yere asagi cekiyordu.
        const _ogrKayit = await Kullanici.find(
            { kullaniciAdi: { $in: ogrenciAdlari } }, 'kullaniciAdi sonSinifAtlamaTarihi'
        ).lean();
        const _kesme = new Map(_ogrKayit.map(u => [u.kullaniciAdi, u.sonSinifAtlamaTarihi || null]));
        const _hamCevaplar = await CevapKaydi.find(
            { kullaniciAdi: { $in: ogrenciAdlari } }, 'soruId dogruMu kullaniciAdi tarih'
        ).lean();
        const cevaplar = _hamCevaplar.filter(c => {
            const t = _kesme.get(c.kullaniciAdi);
            return !t || (c.tarih && new Date(c.tarih) >= new Date(t));
        });
        if (cevaplar.length === 0) return sonuc;
        const soruIdler = [...new Set(cevaplar.map(c => String(c.soruId)))];
        const sorular = await Soru.find({ _id: { $in: soruIdler } }, 'ders konu').lean();
        const soruDersMap = {}, soruKonuMap = {};
        sorular.forEach(sr => {
            soruDersMap[String(sr._id)] = sr.ders || 'Diğer';
            soruKonuMap[String(sr._id)] = sr.konu || sr.unite || 'Genel';
        });
        let genelDogru = 0, genelToplam = 0;
        const konuSayac = {};
        cevaplar.forEach(c => {
            const ders = soruDersMap[String(c.soruId)] || 'Diğer';
            const konu = soruKonuMap[String(c.soruId)] || 'Genel';
            if (!sonuc.dersIstat[ders]) {
                sonuc.dersIstat[ders] = { dogru: 0, yanlis: 0, toplam: 0, oran: 0, konular: [] };
            }
            if (!konuSayac[ders]) konuSayac[ders] = {};
            if (!konuSayac[ders][konu]) konuSayac[ders][konu] = { dogru: 0, yanlis: 0 };
            sonuc.dersIstat[ders].toplam++;
            genelToplam++;
            if (c.dogruMu) {
                sonuc.dersIstat[ders].dogru++;
                genelDogru++;
                konuSayac[ders][konu].dogru++;
            } else {
                sonuc.dersIstat[ders].yanlis++;
                konuSayac[ders][konu].yanlis++;
            }
        });
        Object.keys(sonuc.dersIstat).forEach(ders => {
            const d = sonuc.dersIstat[ders];
            d.oran = d.toplam > 0 ? Math.round((d.dogru / d.toplam) * 100) : 0;
            const konular = [];
            Object.keys(konuSayac[ders] || {}).forEach(konu => {
                const ks = konuSayac[ders][konu];
                const kt = ks.dogru + ks.yanlis;
                konular.push({
                    konu: konu, dogru: ks.dogru, yanlis: ks.yanlis, toplam: kt,
                    oran: kt > 0 ? Math.round((ks.dogru / kt) * 100) : 0
                });
            });
            konular.sort((a, b) => a.oran - b.oran); // zayıftan güçlüye
            d.konular = konular;
        });
        sonuc.genelToplamCevap = genelToplam;
        sonuc.genelOran = genelToplam > 0 ? Math.round((genelDogru / genelToplam) * 100) : 0;
    } catch (e) {
        console.error('[sinifOrtalamaHesapla] hata:', e.message);
    }
    return sonuc;
}

router.get('/panel/:kullaniciAdi', oturumKontrol, async (req, res) => {
    const k = await Kullanici.findOne({ kullaniciAdi: req.params.kullaniciAdi });
    if (!k) return res.send("Kullanıcı bulunamadı.");

    // v4.3.5: rolListesi / aktifRol lazy fix — eski kullanıcıların bu alanları boş gelebilir.
    // Kurumsal kullanıcılar için her zaman ['kurumsal','ogretmen'] doldurulur, diğerleri tek rol.
    let dbDegisiklik = false;
    if (!Array.isArray(k.rolListesi) || k.rolListesi.length === 0) {
        if (k.rol === 'kurumsal') {
            k.rolListesi = ['kurumsal', 'ogretmen'];
        } else {
            k.rolListesi = [k.rol];
        }
        dbDegisiklik = true;
    }
    if (!k.aktifRol) {
        k.aktifRol = k.rol;
        dbDegisiklik = true;
    }
    if (dbDegisiklik) {
        try { await k.save(); } catch (e) { /* sessiz */ }
    }

    // v4.3.6: Eski kurumsal kullanıcılarda Kurum belgesi olmayabilir. Lazy oluştur.
    if (k.rol === 'kurumsal' && !k.yonettigiKurumId) {
        try {
            const yeniKurum = await new Kurum({
                ad: k.okul || ('Kurum-' + k.kullaniciAdi),
                tip: 'okul',
                il: k.il || '',
                ilce: k.ilce || '',
                olusturanKullaniciAdi: k.kullaniciAdi
            }).save();
            k.yonettigiKurumId = yeniKurum._id;
            await k.save();
        } catch (e) {
            console.error('[panel] Kurum lazy olusturma hatasi:', e.message);
        }
    }

    // v4.3.5: Session'da geçici mod tercihi varsa onu kullan (sayfa yenileme arası kalıcı)
    // Sadece kullanıcının rolListesi'nde olan rolleri kabul et — güvenlik için.
    if (req.session && req.session.aktifModlar && req.session.aktifModlar[k.kullaniciAdi]) {
        const istenenMod = req.session.aktifModlar[k.kullaniciAdi];
        if (k.rolListesi.includes(istenenMod)) {
            k.aktifRol = istenenMod;
        }
    }

    // Görünüm için: k.rol'ü aktifRol'e bağla. Tüm mevcut view kontrolleri (k.rol === 'ogretmen' vb.)
    // otomatik olarak aktif görünüm rolüne göre çalışır. DB'deki gerçek rol değişmez.
    const gercekRol = k.rol;
    k.rol = k.aktifRol;

    let mod = req.query.mod || 'soru';
    // v4.17.17: Veli kullanıcı — veliPanel, profil ve mesajlar sekmelerine erişebilir.
    if (k.rol === 'veli' && mod !== 'profil' && mod !== 'mesajlar') {
        mod = 'veliPanel';
    }
    // Kullanıcının çözdüğü soru ID'lerini CevapKaydi'ndan topla
    const cozulenKayitlar = await CevapKaydi.find({ kullaniciAdi: k.kullaniciAdi }, 'soruId dogruMu').lean();
    const cozulenIds = new Set(cozulenKayitlar.map(c => String(c.soruId)));
    // v4.3.4: ogretmen flag, hem öğretmen hem kurumsal kullanıcıları kapsar
    // (her ikisi de soru çözmez, sıralamaya girmez, tüm soruları görebilir).
    // Etiket/rozet için view'da k.rol özelliği ayrıca kontrol edilir.
    const ogretmen = (k.rol === 'ogretmen' || k.rol === 'kurumsal');
    // Sadece yayında olan, öğrencinin sınıf seviyesindeki sorular
    // Öğretmen için: tüm yayında sorular (sınıf filtresi yok)
    const yayindaSorular = ogretmen
        ? await Soru.find({ durum: 'yayinda' }).lean()
        : await Soru.find({ durum: 'yayinda', sinif: String(k.sinif) }).lean();

    // v4.1.40: Eğer öğrencinin sınıfı için soru yoksa, diğer sınıflarda kaç soru
    // olduğunu say — "yapım aşamasında, 8. sınıf için X soru var" mesajı için.
    // Sadece öğrenci ve yayında sorusu hiç yoksa çağrılır (gereksiz aggregate yok).
    let digerSinifSoruSayilari = null;
    if (!ogretmen && yayindaSorular.length === 0) {
        try {
            const dagilim = await Soru.aggregate([
                { $match: { durum: 'yayinda' } },
                { $group: { _id: '$sinif', sayi: { $sum: 1 } } }
            ]);
            digerSinifSoruSayilari = {};
            dagilim.forEach(d => {
                if (d._id) digerSinifSoruSayilari[String(d._id)] = d.sayi;
            });
        } catch (e) { digerSinifSoruSayilari = null; }
    }

    // Moderatör tüm soruları görür, öğrenci sadece çözülmemişleri
    // v4.3.33: Demo hesabı da moderatör gibi TÜM soruları görür ve ileri-geri
    // geçer (çözülmüş/çözülmemiş ayrımı yok — demo hiçbir şey kaydetmez).
    const moderator = k.rol === 'moderator';
    const demo = k.rol === 'demo';
    // v4.3.34: Demo hesabı için sınıf seçici listesi — Unite koleksiyonundaki
    // sınıflar (soru/ünite tanımlı sınıflar). Demo ekran üstünden sınıf değiştirir.
    let demoSiniflar = [];
    if (demo) {
        try {
            const uList = await Unite.find({}, 'sinif').lean();
            demoSiniflar = [...new Set(uList.map(u => u.sinif).filter(Boolean).map(String))]
                .sort((a, b) => Number(a) - Number(b));
        } catch (e) { demoSiniflar = []; }
    }
    let cozulmemisSorular = (moderator || demo || ogretmen)
        ? yayindaSorular
        : yayindaSorular.filter(s => !cozulenIds.has(String(s._id)));

    // v4.1.41: Yeni sıralama mantığı — admin'de tanımlı sıraya göre
    //   1) ders filtresi (?ders=Matematik) varsa o derse indirgenir
    //   2) "eksik konu" filtresi (?eksik=ders|konu) varsa sadece o konuya indirgenir
    //   3) Sıralama: ders → ünite (uniteNo artan) → konu (admin array sırası)
    //                → zorluk (artan) → soruID (artan)
    //   4) Unite tablosunda olmayan ünite/konu sona düşer (güvenlik ağı)
    const dersFiltre = (req.query.ders || '').trim();
    const eksikFiltre = (req.query.eksik || '').trim(); // "ders|konu" formatı
    // v4.17.0: Tam Ogrenme modu — ?tamOgrenme=<ders>
    const tamOgrenmeDers = (req.query.tamOgrenme || '').trim();
    const uniteFiltre = (req.query.unite || '').trim(); // v4.15.0: manuel unite secimi
    const konuFiltre  = (req.query.konu  || '').trim(); // v4.15.0: manuel konu secimi
    let tamOgrenmeHedef = null;   // v4.17.0
    let tamOgrenmeBitti = false;  // v4.17.0
    const gercekOgrenci = (!ogretmen && !moderator && !demo);

    // v4.8.7: Konu izinleri — admin'in kapattigi konular ogrenciye gelmez (varsayilan acik).
    let kapaliSet = new Set();
    if (gercekOgrenci) {
        try {
            const kapaliKayitlar = await KonuIzin.find({ sinif: String(k.sinif), acik: false }, 'ders unite konu').lean();
            kapaliSet = new Set(kapaliKayitlar.map(x => (x.ders||'')+'|'+(x.unite||'')+'|'+(x.konu||'')));
            if (kapaliSet.size) {
                cozulmemisSorular = cozulmemisSorular.filter(s =>
                    !kapaliSet.has((s.ders||'')+'|'+(s.unite||'')+'|'+(s.konu||''))
                );
            }
        } catch (e) { kapaliSet = new Set(); }
    }

    // v4.8.10: ZORUNLU ANALIZ — v4.8.8 %66 gecis kapisinin yerini alir.
    //   Her acik (KonuIzin) (ders,unite,konu)'dan en az min(2, o konudaki yayinda
    //   soru) FARKLI soru CEVAPLANANA kadar ogrenci analiz modundadir; ders/eksik
    //   secimi yok sayilir, havuz yalniz eksik konularin cozulmemis sorularina
    //   kisilir (siralama her konuda 2'ser ilerletir). Analiz bitince serbest
    //   pratik + oneriler. Yeni konu eklenince (0 cevapli) analiz tekrar zorunlu.
    //   2 cevap dogru/yanlis fark etmez. Yalnizca gercek ogrenciye uygulanir.
    let analizTamamlandi = true;
    let analizEksikSayisi = 0;
    if (gercekOgrenci) {
        try {
            const konuToplam = {}; // acik (ders|unite|konu) -> yayinda soru sayisi
            yayindaSorular.forEach(s => {
                const tk = (s.ders || '') + '|' + (s.unite || '') + '|' + (s.konu || '');
                if (kapaliSet.has(tk)) return;
                konuToplam[tk] = (konuToplam[tk] || 0) + 1;
            });
            const cIds = [...new Set(cozulenKayitlar.map(c => String(c.soruId)))];
            const cTopics = cIds.length
                ? await Soru.find({ _id: { $in: cIds } }, 'ders unite konu').lean()
                : [];
            const idTopic = {};
            cTopics.forEach(s => { idTopic[String(s._id)] = (s.ders || '') + '|' + (s.unite || '') + '|' + (s.konu || ''); });
            const konuCevap = {}; // acik konu -> cevaplanan FARKLI soru sayisi
            cIds.forEach(id => {
                const tk = idTopic[id];
                if (tk && konuToplam[tk] !== undefined) konuCevap[tk] = (konuCevap[tk] || 0) + 1;
            });
            const eksikKonuSet = new Set();
            Object.keys(konuToplam).forEach(tk => {
                if ((konuCevap[tk] || 0) < Math.min(2, konuToplam[tk])) eksikKonuSet.add(tk);
            });
            analizEksikSayisi = eksikKonuSet.size;
            analizTamamlandi = (eksikKonuSet.size === 0);
            if (!analizTamamlandi) {
                cozulmemisSorular = cozulmemisSorular.filter(s =>
                    eksikKonuSet.has((s.ders || '') + '|' + (s.unite || '') + '|' + (s.konu || ''))
                );
            }
        } catch (e) { analizTamamlandi = true; analizEksikSayisi = 0; }
    }

    // v4.15.0: Manuel secim agaci (Ders -> Unite -> Konu) — Unite tablosu sirasiyla,
    //   yalniz cozulmemis sorusu olan dugumler. Filtreler UYGULANMADAN once, tam
    //   cozulmemis havuzdan sayilir. Istemci (panel.ejs) kademeli acilir menude kullanir.
    let dersUniteKonuAgaci = [];
    if (gercekOgrenci && analizTamamlandi) {
        try {
            const _sayac = {}; // 'ders|unite|konu' -> adet
            cozulmemisSorular.forEach(s => {
                const key = (s.ders||'') + '|' + (s.unite||'') + '|' + (s.konu||'');
                _sayac[key] = (_sayac[key] || 0) + 1;
            });
            const _agacUnite = await Unite.find({ sinif: String(k.sinif) }).sort({ uniteNo: 1 }).lean();
            const _dersGrup = {}; // ders -> [{ uniteAdi, sayi, konular:[{konu,sayi}] }]
            _agacUnite.forEach(u => {
                const _konular = (u.konular||[]).map(ko => ({
                    konu: ko,
                    sayi: _sayac[(u.ders||'') + '|' + (u.uniteAdi||'') + '|' + ko] || 0
                })).filter(x => x.sayi > 0);
                const _uSayi = _konular.reduce((tp, x) => tp + x.sayi, 0);
                if (_uSayi > 0) {
                    if (!_dersGrup[u.ders]) _dersGrup[u.ders] = [];
                    _dersGrup[u.ders].push({ uniteAdi: u.uniteAdi, sayi: _uSayi, konular: _konular });
                }
            });
            dersUniteKonuAgaci = Object.keys(_dersGrup)
                .sort((a, b) => a.localeCompare(b, 'tr'))
                .map(d => ({ ders: d, uniteler: _dersGrup[d] }));
        } catch (e) { dersUniteKonuAgaci = []; }
    }

    // ders/eksik filtreleri yalniz analiz TAMAMLANINCA (serbest pratik) uygulanir
    if (analizTamamlandi && gercekOgrenci) {
        if (dersFiltre) {
            cozulmemisSorular = cozulmemisSorular.filter(s => (s.ders || '') === dersFiltre);
        }
        if (uniteFiltre) {
            cozulmemisSorular = cozulmemisSorular.filter(s => (s.unite || '') === uniteFiltre);
        }
        if (konuFiltre) {
            cozulmemisSorular = cozulmemisSorular.filter(s => (s.konu || '') === konuFiltre);
        }
        if (eksikFiltre) {
            const _ep = eksikFiltre.split('|');
            const eDers = _ep[0] || '';
            const eUnite = (_ep.length >= 3) ? (_ep[1] || '') : null; // ders|unite|konu (yeni) veya ders|konu (eski)
            const eKonu = (_ep.length >= 3) ? (_ep[2] || '') : (_ep[1] || '');
            cozulmemisSorular = cozulmemisSorular.filter(s =>
                (s.ders || '') === eDers &&
                (eUnite === null || (s.unite || '') === eUnite) &&
                (s.konu || '') === eKonu
            );
        }

        // v4.17.0: TAM OGRENME — sirasi gelen konudan (veya tekrar turundan) soru ver.
        if (tamOgrenmeDers) {
            try {
                const { sonrakiKonu } = require('../services/tamOgrenme');
                const hedefKonu = await sonrakiKonu(k, tamOgrenmeDers);
                if (hedefKonu) {
                    cozulmemisSorular = cozulmemisSorular.filter(s =>
                        (s.ders || '') === tamOgrenmeDers &&
                        (s.unite || '') === hedefKonu.unite &&
                        (s.konu || '') === hedefKonu.konu
                    );
                    tamOgrenmeHedef = hedefKonu;
                } else {
                    cozulmemisSorular = [];
                    tamOgrenmeBitti = true;
                }
            } catch (e) { console.error('[tam ogrenme soru]', e.message); }
        }
    }

    // Admin'de tanımlı ünite/konu sırasını çek (öğrencinin sınıfı için)
    let uniteSiraMap = {}; // anahtar: "ders|unite", değer: { uniteSira, konuSiraMap }
    if (!ogretmen) {
        try {
            const uniteler = await Unite.find({ sinif: String(k.sinif) }).lean();
            uniteler.forEach(u => {
                const anahtar = (u.ders || '') + '|' + (u.uniteAdi || '');
                const konuSiraMap = {};
                (u.konular || []).forEach((kn, idx) => { konuSiraMap[kn] = idx; });
                uniteSiraMap[anahtar] = {
                    uniteSira: u.uniteNo || 9999,
                    konuSiraMap: konuSiraMap
                };
            });
        } catch (e) { /* tablo boşsa fallback alfabetik kalır */ }
    }

    // v4.4.0: Geçilen soruları sıralamada en sona itmek için harita oluştur
    // Anahtar: String(soruId), değer: gecisSayisi (1 ise 2. kez, 2+ ise 3+. kez)
    const gecilenSoruMap = {};
    if (!ogretmen && !moderator && !demo && k.gecilenSorular) {
        k.gecilenSorular.forEach(g => {
            if (g && g.soruId) gecilenSoruMap[String(g.soruId)] = g.gecisSayisi || 1;
        });
    }

    cozulmemisSorular.sort((a, b) => {
        // 1) Ders alfabetik (ders filtreli mod'da bu hiç tetiklenmez)
        const dersA = a.ders || '';
        const dersB = b.ders || '';
        const dersCmp = dersA.localeCompare(dersB, 'tr');
        if (dersCmp !== 0) return dersCmp;

        // 2) Ünite — admin'deki uniteNo'ya göre
        const uniteAnhA = (a.ders || '') + '|' + (a.unite || '');
        const uniteAnhB = (b.ders || '') + '|' + (b.unite || '');
        const uA = uniteSiraMap[uniteAnhA];
        const uB = uniteSiraMap[uniteAnhB];
        const uniteSiraA = uA ? uA.uniteSira : 9999;
        const uniteSiraB = uB ? uB.uniteSira : 9999;
        if (uniteSiraA !== uniteSiraB) return uniteSiraA - uniteSiraB;

        // 3) Konu — admin'deki konular array sırası
        const konuSiraA = uA && uA.konuSiraMap[a.konu] !== undefined ? uA.konuSiraMap[a.konu] : 9999;
        const konuSiraB = uB && uB.konuSiraMap[b.konu] !== undefined ? uB.konuSiraMap[b.konu] : 9999;
        if (konuSiraA !== konuSiraB) return konuSiraA - konuSiraB;

        // v4.4.0: Geçilen sorular ders/ünite/konu içinde EN SONA itilir.
        //   gecisSayisi=0 (geçilmemiş): normal akışta zorluğa göre artan
        //   gecisSayisi>=1: o konunun son zor sorusundan sonra, gecisSayisi'na göre
        const gecA = gecilenSoruMap[String(a._id)] || 0;
        const gecB = gecilenSoruMap[String(b._id)] || 0;
        if (gecA !== gecB) return gecA - gecB; // 0 → 1 → 2... azalan öncelikte

        // 4) Zorluk artan (geçilmemişler için)
        const za = a.zorlukKatsayisi != null ? a.zorlukKatsayisi : 3;
        const zb = b.zorlukKatsayisi != null ? b.zorlukKatsayisi : 3;
        if (za !== zb) return za - zb;

        // 5) Eşitlik durumunda soruID artan
        return String(a._id).localeCompare(String(b._id));
    });

    // v4.15.0: Manuel ders/unite/konu secimi aktifse, secili kapsamda sorular
    //   COK KOLAYDAN COK ZORA (saf zorluk-artan) gelir. Gecilen sorular yine en sona.
    //   Ogrenciye sorular[0] gosterildiginden bu sira dogrudan kolaydan-zora ilerlemeyi verir.
    if (analizTamamlandi && gercekOgrenci && (dersFiltre || uniteFiltre || konuFiltre)) {
        cozulmemisSorular.sort((a, b) => {
            const gecA = gecilenSoruMap[String(a._id)] || 0;
            const gecB = gecilenSoruMap[String(b._id)] || 0;
            if (gecA !== gecB) return gecA - gecB;
            const za = a.zorlukKatsayisi != null ? a.zorlukKatsayisi : 3;
            const zb = b.zorlukKatsayisi != null ? b.zorlukKatsayisi : 3;
            if (za !== zb) return za - zb;
            return String(a._id).localeCompare(String(b._id));
        });
    }

    // Moderatör/demo için navigasyon indexi (ileri-geri tek tek geçiş)
    const modIdx = (moderator || demo) ? Math.max(0, Math.min(parseInt(req.query.idx) || 0, cozulmemisSorular.length - 1)) : 0;
    let sorular;
    if (moderator || demo) {
        // Tek soru göster — demo cevap verebilir, moderatör sadece inceler
        sorular = cozulmemisSorular.slice(modIdx, modIdx + 1);
    } else if (ogretmen) {
        // Öğretmene rastgele 1 örnek soru göster (moderator modunda — cevap butonu yok, doğru cevap işaretli)
        if (cozulmemisSorular.length > 0) {
            const rastgele = Math.floor(Math.random() * cozulmemisSorular.length);
            sorular = [cozulmemisSorular[rastgele]];
        } else {
            sorular = [];
        }
    } else {
        sorular = cozulmemisSorular;
    }

    // v4.1.41: Filtre ile gelmiş (ders veya eksik) ama o filtrede çözülmemiş soru
    // kalmamışsa, kullanıcıyı ders seçim ekranına geri yönlendir (mod=soru, basla yok).
    // Soru çözme akışında yarıda kalmasın, ders seçim ekranını görsün.
    if (!moderator && !ogretmen && req.query.basla === 'true' && sorular.length === 0 && (dersFiltre || eksikFiltre || uniteFiltre || konuFiltre)) {
        return res.redirect('/panel/' + encodeURIComponent(k.kullaniciAdi) + '?bitti=' + (dersFiltre || eksikFiltre.split('|').join('-')));
    }

    const zorlukBilgisi = (soru) => {
        const z = soru.zorlukKatsayisi || 3;
        if (z < 1.5) return { etiket: "Çok Kolay", renk: "#27ae60" };
        if (z < 2.5) return { etiket: "Kolay",     renk: "#2ecc71" };
        if (z < 3.5) return { etiket: "Orta",      renk: "#f39c12" };
        if (z < 4.5) return { etiket: "Zor",       renk: "#e67e22" };
        return { etiket: "Çok Zor", renk: "#c0392b" };
    };

    // Profil için sıralama — önce cache'den dene, yoksa veya kullanıcının son aktivitesi cache'ten yeniyse canlı hesapla
    let siralamaVerisi = { turkiye: 0, il: 0, ilce: 0, okul: 0, sinif: 0, toplamKullanici: 0, ilKullanici: 0, ilceKullanici: 0, okulKullanici: 0, sinifKullanici: 0, dersSiralamalari: {}, nitelikli: false, kullaniciSoruSayisi: 0, minSoru: 10 };
    if (mod === 'profil') {
        // Kullanıcının cache'ten sonra yeni cevap verip vermediğini kontrol et
        const cacheTarih = k.siralamaCacheTarih ? new Date(k.siralamaCacheTarih) : null;
        let cacheGuncelMi = false;
        // Cache 'nitelikli' alanı içermiyorsa eski formattır (v4.0.23 öncesi) — yok say
        const cacheYeniFormat = k.siralamaCache && k.siralamaCache.nitelikli !== undefined;
        if (cacheYeniFormat && k.siralamaCache.turkiye !== undefined && cacheTarih) {
            const sonCevap = await CevapKaydi.findOne({ kullaniciAdi: k.kullaniciAdi }).sort({ tarih: -1 }).lean();
            if (!sonCevap || new Date(sonCevap.tarih) <= cacheTarih) {
                cacheGuncelMi = true;
            }
        }
        if (cacheGuncelMi) {
            // Cache'den oku (hızlı)
            siralamaVerisi = k.siralamaCache;
        } else {
            // Fallback: canlı hesapla (cron henüz çalışmadıysa veya kullanıcı yeni cevap verdiyse)
            const tumKullanicilar = await Kullanici.find({}).lean();
            const kOrtTop = ortToplamHesapla(k);
            const MIN_SORU = 10;

            // v4.16.43: Canlı fallback'e de 30 günlük ortalama eşiğini uygula
            //   (cron'daki siralamaCacheHesapla ile AYNI mantık — admin/profil tutarlılığı).
            let esik30 = -1;
            try {
                const _a = await Ayar.findOne({ anahtar: 'siralama_min_ort30' }).lean();
                if (_a && typeof _a.deger === 'number') esik30 = _a.deger;
            } catch (e) { esik30 = -1; }
            let _son30Map = new Map();
            if (esik30 >= 0) {
                const _d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
                const _agg = await CevapKaydi.aggregate([
                    { $match: { tarih: { $gte: _d30 } } }, // v4.16.57: analiz de sayilir (cron ile ayni)
                    { $group: { _id: '$kullaniciAdi', n: { $sum: 1 } } }
                ]);
                _son30Map = new Map(_agg.map(x => [x._id, x.n]));
            }
            const son30YeterliFn = (u) => {
                if (esik30 < 0) return true;
                const n = _son30Map.get(u.kullaniciAdi) || 0;
                let bolen = 30;
                try {
                    if (u._id && typeof u._id.getTimestamp === 'function') {
                        const gun = Math.ceil((Date.now() - u._id.getTimestamp().getTime()) / (24 * 60 * 60 * 1000));
                        bolen = Math.min(30, Math.max(1, gun));
                    }
                } catch (e) {}
                return (n / bolen) > esik30;
            };

            // Toplam soru sayısı = tüm derslerdeki soruSayisi'nın toplamı
            const toplamSoruFn = (u) => (u.dersPuanlari||[]).reduce((t,d) => t + (d.soruSayisi||0), 0);
            const kToplamSoru = toplamSoruFn(k);
            const kNitelikli = kToplamSoru >= MIN_SORU;
            // v4.16.44: Mezun (sınıf 13) — yalnız Türkiye sıralamasına (kendi arasında,
            //   sınıf bazlı gruplama zaten bunu sağlıyor) tabi; il/ilçe/okul/sınıf'ta GÖSTERİLMEZ.
            const kMezun = Number(k.sinif) === 13;

            // Genel sıralama listeleri — sadece en az MIN_SORU çözmüş olanlar
            const nitelikliFiltre = (u) => toplamSoruFn(u) >= MIN_SORU && son30YeterliFn(u);
            // v4.3.16: Sınıf filtresi okul ve şube dolu olmalı (boş okul/şube farklı kişileri eşleyemez)
            const sinifFiltre = (u) => u.okul && k.okul && u.okul === k.okul && Number(u.sinif) === Number(k.sinif) && (k.sube ? (u.sube && u.sube === k.sube) : true);

            const turkiyeListesi = tumKullanicilar.filter(u => nitelikliFiltre(u) && Number(u.sinif) === Number(k.sinif)).map(u => ortToplamHesapla(u)).sort((a, b) => b - a);
            const ilListesi      = tumKullanicilar.filter(u => nitelikliFiltre(u) && u.il === k.il && Number(u.sinif) === Number(k.sinif)).map(u => ortToplamHesapla(u)).sort((a, b) => b - a);
            const ilceListesi    = tumKullanicilar.filter(u => nitelikliFiltre(u) && u.ilce === k.ilce && Number(u.sinif) === Number(k.sinif)).map(u => ortToplamHesapla(u)).sort((a, b) => b - a);
            // v4.3.16: Okul ve sınıf sıralamaları sadece okul/şubesi dolu kullanıcılar arasında
            const okulListesi    = tumKullanicilar.filter(u => nitelikliFiltre(u) && u.okul && k.okul && u.okul === k.okul && Number(u.sinif) === Number(k.sinif)).map(u => ortToplamHesapla(u)).sort((a, b) => b - a);
            const sinifListesi   = tumKullanicilar.filter(u => nitelikliFiltre(u) && sinifFiltre(u)).map(u => ortToplamHesapla(u)).sort((a, b) => b - a);

            // v4.3.16: Kullanıcının kendi okul/şubesi boşsa o sıralamalarda 0 (görünmez) döndür
            const okulGecerli  = !!k.okul;
            const sinifGecerli = !!k.okul && !!k.sube;

            // v4.17.22: PAYDA = kapsamdaki (ayni sinif seviyesi) TUM KAYITLI OGRENCILER — 10 soru
            //   barajini gecmeyenler de sayilir (cron siralamaCacheHesapla ile ayni mantik).
            const ayniSeviye = (u) => Number(u.sinif) === Number(k.sinif);
            const paydaSay = (dahil) => ({
                tr:   tumKullanicilar.filter(u => dahil(u) && ayniSeviye(u)).length,
                il:   tumKullanicilar.filter(u => dahil(u) && u.il === k.il && ayniSeviye(u)).length,
                ilce: tumKullanicilar.filter(u => dahil(u) && u.ilce === k.ilce && ayniSeviye(u)).length,
                okul: tumKullanicilar.filter(u => dahil(u) && u.okul && k.okul && u.okul === k.okul && ayniSeviye(u)).length,
                sinif: tumKullanicilar.filter(u => dahil(u) && sinifFiltre(u)).length
            });
            const genelPayda = paydaSay(u => u.rol === 'ogrenci' || nitelikliFiltre(u));

            siralamaVerisi = {
                turkiye:         kNitelikli ? turkiyeListesi.findIndex(p => p <= kOrtTop) + 1 : 0,
                il:              (kNitelikli && !kMezun) ? ilListesi.findIndex(p => p <= kOrtTop) + 1 : 0,
                ilce:            (kNitelikli && !kMezun) ? ilceListesi.findIndex(p => p <= kOrtTop) + 1 : 0,
                okul:            (kNitelikli && !kMezun && okulGecerli)  ? okulListesi.findIndex(p => p <= kOrtTop) + 1 : 0,
                sinif:           (kNitelikli && !kMezun && sinifGecerli) ? sinifListesi.findIndex(p => p <= kOrtTop) + 1 : 0,
                toplamKullanici: genelPayda.tr,
                ilKullanici:     genelPayda.il,
                ilceKullanici:   genelPayda.ilce,
                okulKullanici:   okulGecerli  ? genelPayda.okul  : 0,
                sinifKullanici:  sinifGecerli ? genelPayda.sinif : 0,
                nitelikli:       kNitelikli,
                kullaniciSoruSayisi: kToplamSoru,
                minSoru:         MIN_SORU,
                okulGecerli,     // v4.3.16: view tarafı sıralama satırını gizlemek için
                sinifGecerli     // v4.3.16: aynısı
            };

            const dersSiralamalari = {};
            const tumDersler = [...new Set(tumKullanicilar.flatMap(u => (u.dersPuanlari||[]).map(d => d.ders)))];
            for (const dersAdi of tumDersler) {
                const dersOrtFn = (u) => {
                    const d = (u.dersPuanlari||[]).find(x => x.ders === dersAdi);
                    return d && d.soruSayisi > 0 ? d.toplamPuan / d.soruSayisi : 0;
                };
                const dersSoruSayisiFn = (u) => {
                    const d = (u.dersPuanlari||[]).find(x => x.ders === dersAdi);
                    return d ? (d.soruSayisi||0) : 0;
                };
                const kDersOrt = dersOrtFn(k);
                const kDersSoruSayisi = dersSoruSayisiFn(k);
                const kDersNitelikli = kDersSoruSayisi >= MIN_SORU;

                const dersNitelikliFiltre = (u) => dersSoruSayisiFn(u) >= MIN_SORU && son30YeterliFn(u);
                const tList  = tumKullanicilar.filter(u => dersNitelikliFiltre(u) && Number(u.sinif) === Number(k.sinif)).map(dersOrtFn).sort((a,b) => b-a);
                const iList  = tumKullanicilar.filter(u => dersNitelikliFiltre(u) && u.il === k.il && Number(u.sinif) === Number(k.sinif)).map(dersOrtFn).sort((a,b) => b-a);
                const ilList = tumKullanicilar.filter(u => dersNitelikliFiltre(u) && u.ilce === k.ilce && Number(u.sinif) === Number(k.sinif)).map(dersOrtFn).sort((a,b) => b-a);
                // v4.3.16: Ders okul/sınıf sıralaması — sadece okul/şubesi dolu kullanıcılar
                const oList  = tumKullanicilar.filter(u => dersNitelikliFiltre(u) && u.okul && k.okul && u.okul === k.okul && Number(u.sinif) === Number(k.sinif)).map(dersOrtFn).sort((a,b) => b-a);
                const sList  = tumKullanicilar.filter(u => dersNitelikliFiltre(u) && sinifFiltre(u)).map(dersOrtFn).sort((a,b) => b-a);
                const dersPayda = paydaSay(u => u.rol === 'ogrenci' || dersNitelikliFiltre(u)); // v4.17.22
                dersSiralamalari[dersAdi] = {
                    turkiye:        kDersNitelikli ? tList.findIndex(p => p <= kDersOrt) + 1 : 0,
                    il:             (kDersNitelikli && !kMezun) ? iList.findIndex(p => p <= kDersOrt) + 1 : 0,
                    ilce:           (kDersNitelikli && !kMezun) ? ilList.findIndex(p => p <= kDersOrt) + 1 : 0,
                    okul:           (kDersNitelikli && !kMezun && okulGecerli)  ? oList.findIndex(p => p <= kDersOrt) + 1 : 0,
                    sinif:          (kDersNitelikli && !kMezun && sinifGecerli) ? sList.findIndex(p => p <= kDersOrt) + 1 : 0,
                    toplamKullanici: dersPayda.tr,
                    ilKullanici:    dersPayda.il,
                    ilceKullanici:  dersPayda.ilce,
                    okulKullanici:  okulGecerli  ? dersPayda.okul : 0,
                    sinifKullanici: sinifGecerli ? dersPayda.sinif : 0,
                    nitelikli:      kDersNitelikli,
                    kullaniciSoruSayisi: kDersSoruSayisi
                };
            }
            siralamaVerisi.dersSiralamalari = dersSiralamalari;
        }
    }

    // v4.5.2: Ders bazlı günlük hedef — öğrenci/demo için her modda hesaplanır
    //   (v4.5.0'da yalnızca mod === 'profil' iken hesaplanıyordu, ama kart
    //   panele girer girmez görünmeli, profil sekmesine geçmeye gerek yok).
    let gunlukHedefData = null;
    if (k.rol === 'ogrenci' || k.rol === 'demo') {
        try {
            const { gunlukHedefHesap } = require('../services/gunlukHedef');
            // v4.16.56: analiz durumu YUKARIDA zaten hesaplandi (analizTamamlandi);
            //   servise gecirerek ayni agir hesabin tekrarlanmasini onluyoruz.
            gunlukHedefData = await gunlukHedefHesap(k.kullaniciAdi, { analizde: !analizTamamlandi });
        } catch (e) {
            console.warn('[panel] gunlukHedef hesaplanamadi:', e.message);
        }
    }

    // v4.10.1: Hedef karti TUM ogrencilerde gosterilir (analiz surse bile).
    //   Onceden (v4.8.19) analiz tamamlanana kadar gizlenirdi; kullanici talebi
    //   uzerine kart artik herkeste gorunur. Kutlama scripti (panel.ejs:
    //   analizSerbest) ve sert "hedef doldu" durdurma (asagida analizTamamlandi
    //   sartli) analiz sirasinda ZATEN devre disi oldugundan, kartin gorunur
    //   olmasi bu akislari etkilemez.
    //   Not: analiz cevaplari hedefe sayilmadigi icin (analiz:true), analiz
    //   surerken sayac bugun icin 0/N gosterebilir; analiz bitince normal isler.

    // v4.8.12 -> v4.8.19: Gunluk hedef dolunca once "+1 soru" teklifi (tek seferlik),
    //   sonra "bugunluk bu kadar" karti. Analiz cevaplari hedefe sayilmadigindan
    //   analizin bittigi gun ogrenci temiz 0/N hedefle serbest pratige gecebilir.
    //   - (analiz disi) bugun cozulen >= hedef+1 veya ?bitir=1 -> kart (durdur)
    //   - tam hedefte: ?ekstra=1 ile +1 soruya izin; degilse teklif ekrani
    let gunlukHedefDolduMu = false;
    let gunlukHedefEkstraSoru = false;
    // v4.16.7: Durdurma kosulu TUM dersler tamamlansin (toplamTamamlandi) yerine
    //   TOPLAM sayiya bagli: bugun (analiz disi) cozulen >= toplam hedef. Boylece
    //   tek derse odaklanan (ders/unite/konu kartiyla) ogrenci de hedef+1'de durur;
    //   onerilen ile ders karti AYNI kurala tabi olur. (Yorumdaki tasarim buydu;
    //   eski kod yanlislikla 'tum dersler bitsin' istiyordu.)
    // v4.16.54: STANDART LIMIT, analiz durumundan BAGIMSIZ calisir.
    //   Onceki surumde blok 'analizTamamlandi' sartina bagliydi; analiz her acik
    //   konudan 2 soru istedigi icin bu sart uzun sure saglanmiyor ve limit pratikte
    //   hic devreye girmiyordu. Analiz cevaplari zaten 'analiz' bayragiyla gunluk
    //   sayima katilmadigindan (toplamBugun), analizdeki ogrenci dogal olarak muaftir.
    if (gercekOgrenci && mod === 'soru' && gunlukHedefData && gunlukHedefData.standartMod
        && (gunlukHedefData.toplamHedef || 0) > 0
        && (gunlukHedefData.toplamBugun || 0) >= gunlukHedefData.toplamHedef) {
        sorular = [];
        gunlukHedefDolduMu = true;
    } else if (gercekOgrenci && mod === 'soru' && analizTamamlandi
        && gunlukHedefData && (gunlukHedefData.toplamHedef || 0) > 0
        && (gunlukHedefData.toplamBugun || 0) >= gunlukHedefData.toplamHedef) {
        // v4.17.9: "+1 soru" teklifi TAMAMEN KALDIRILDI. Hedef dolunca (standart ya da
        //   premium fark etmeksizin) dogrudan "bugunluk bu kadar" ekrani gosterilir.
        //   ?ekstra=1 parametresi de artik yok sayilir.
        sorular = [];
        gunlukHedefDolduMu = true;
    }

    // v4.6.8: Öğretmen için otomatik günlük davet kodu üretimi tamamen kaldırıldı.
    //         (Önceki "kopyalanmamış taze kod 2'nin altındaysa 2'ye tamamla + günlük
    //         tavan 2" mantığı çıkarıldı.) Öğretmenler artık otomatik link almaz;
    //         mevcut kodları aşağıda yalnızca gösterilir.

    // v4.3.51: Davet linkleri sıralama — son oluşturulanlar en üstte,
    // kopyalananlar (kullanılmamış ama kopyalanmış) en altta.
    // Kopyalanmamış taze linkler üstte, içinde yeniden eskiye doğru dizilir.
    const kullanicininKodlari = await ReferansKodu.find({ olusturan: k.kullaniciAdi }).sort({ kopyalandi: 1, olusturmaTarih: -1 }).lean();
    const baseUrl = (process.env.SITE_URL || 'https://' + req.get('host')).replace(/\/$/, '');

    // Yeni soru bildirimi
    const yeniSoruSayisi = (k.soruIndex > 0 && cozulmemisSorular.length > 0) ? cozulmemisSorular.length : 0;

    // v4.1.25: Ana ekran (landing) için hızlı istatistikler — ekstra DB sorgusu yok,
    // tumCevaplar zaten aşağıda yükleniyor; bu hesapları onun üstünden yapacağız.
    // Hesaplamalar tumCevaplar yüklendikten SONRA yapılıyor (aşağıda landingStats blokunda).

    // Ders istatistikleri — CevapKaydi'ndan ders/konu bazlı detay
    // v4.1.37: Projection eklendi — sadece kullanılan 5 alan çekiliyor (önceden tüm
    // belge alanları geliyordu). Satır sayısı aynı kalır, payload ~%60 küçülür.
    // Hesaplamalar (toplamCozulen, dogruluk, ders kırılımı, bugün) etkilenmez.
    // v4.16.44: Sınıf atlatma sonrası ders/konu istatistikleri de yalnız o tarihten
    //   SONRAKİ cevaplardan hesaplanır (kişisel ilerleme sıfırlanmış görünür).
    // v4.17.24-5: secilenIndex de cekilir — ogrencinin kendi "Soruyu Gor" penceresinde yanlis sectigi sik kirmizi gosterilir.
    const tumCevaplar = await CevapKaydi.find(
        { kullaniciAdi: k.kullaniciAdi, tarih: { $gte: k.sonSinifAtlamaTarihi || new Date(0) } },
        'soruId dogruMu sure kazanilanPuan tarih secilenIndex'
    ).lean();

    // v4.1.37: Tutarlılık kontrolü — k.puan ile cevaplardan toplanan puan farkı.
    // Aynı /cevap endpoint'inde k.puan += kazanilan VE CevapKaydi.save() çağrılır;
    // ikisi tutarsızsa save'lerden biri bir noktada başarısız olmuştur. Sadece
    // logla, kullanıcıya görsel etki yok.
    try {
        const cevaplardanToplam = tumCevaplar.reduce((s, c) => s + (c.kazanilanPuan || 0), 0);
        const kPuan = Number(k.puan || 0);
        const fark = Math.abs(kPuan - cevaplardanToplam);
        if (fark > 0.5) {
            console.warn('[tutarlılık] ' + k.kullaniciAdi + ' — k.puan=' + kPuan.toFixed(2) +
                ' / cevaplardan=' + cevaplardanToplam.toFixed(2) + ' / fark=' + fark.toFixed(2));
        }
    } catch (e) { /* sessiz */ }

    const soruIdleri = [...new Set(tumCevaplar.map(c => String(c.soruId)))];
    const cevapSorular = soruIdleri.length > 0
        ? await Soru.find({ _id: { $in: soruIdleri } }, 'ders unite konu sinif soruNo soruMetni soruOnculu1 soruOnculu1Resmi soruOnculu2 soruOnculu2Resmi soruOnculu3 soruOnculu3Resmi soruResmi secenekler dogruCevapIndex tabloBaslik sikDizilimi tip bosluklar eslestirmeSol eslestirmeSag dogruYanlis _id').lean()
        : [];
    const soruBilgiMap = {};
    cevapSorular.forEach(s => { soruBilgiMap[String(s._id)] = s; });

    // Ders → Konu → {dogru, yanlis, sure}
    const dersIstatMap = {};
    tumCevaplar.forEach(c => {
        const sb = soruBilgiMap[String(c.soruId)];
        if (!sb) return;
        const ders = sb.ders || 'Diğer';
        const konu = sb.konu || sb.unite || 'Genel';
        if (!dersIstatMap[ders]) dersIstatMap[ders] = { toplamDogru: 0, toplamYanlis: 0, toplamPuan: 0, konular: {} };
        if (!dersIstatMap[ders].konular[konu]) dersIstatMap[ders].konular[konu] = { dogru: 0, yanlis: 0, toplamSure: 0 };
        if (c.dogruMu) { dersIstatMap[ders].toplamDogru++; dersIstatMap[ders].konular[konu].dogru++; }
        else           { dersIstatMap[ders].toplamYanlis++; dersIstatMap[ders].konular[konu].yanlis++; }
        dersIstatMap[ders].konular[konu].toplamSure += c.sure || 0;
        dersIstatMap[ders].toplamPuan += (c.kazanilanPuan || 0);
    });

    // Öğretmen — davet ettiği öğrencilerin listesi (mod=davetEdilenler için)
    let davetEdilenler = [];
    if (ogretmen) {
        try {
            const benimKodlarim = await ReferansKodu.find({ olusturan: k.kullaniciAdi, kullanildi: true }).lean();
            const kullananAdlari = benimKodlarim.map(r => r.kullanan).filter(Boolean);
            if (kullananAdlari.length > 0) {
                davetEdilenler = await Kullanici.find(
                    { kullaniciAdi: { $in: kullananAdlari } },
                    'kullaniciAdi puan soruIndex sinif sube il ilce okul rol'
                ).lean();
            }
        } catch (e) { console.warn('davetEdilenler yüklenemedi:', e.message); }
    }

    // v4.1.25: Landing istatistikleri — tumCevaplar üzerinden hesaplanıyor (ek DB yok)
    const toplamCozulen = tumCevaplar.length;
    const toplamDogru   = tumCevaplar.filter(c => c.dogruMu).length;
    const dogrulukYuzde = toplamCozulen > 0 ? Math.round((toplamDogru / toplamCozulen) * 100) : 0;
    // Bugün çözülen
    const bugunBaslangic = new Date(); bugunBaslangic.setHours(0,0,0,0);
    const bugunCozulen   = tumCevaplar.filter(c => c.tarih && new Date(c.tarih) >= bugunBaslangic).length;
    // Sıralama: cache'ten oku (cron 05:10'da günceller). Cache yoksa null gönder.
    const cacheVar = k.siralamaCache && k.siralamaCache.nitelikli !== undefined && k.siralamaCache.sinif !== undefined;
    const landingStats = {
        toplamPuan:    Math.round(k.puan || 0),
        toplamCozulen,
        toplamDogru,
        dogrulukYuzde,
        bugunCozulen,
        sinifSira:      cacheVar && k.siralamaCache.nitelikli ? k.siralamaCache.sinif : null,
        sinifKullanici: cacheVar ? (k.siralamaCache.sinifKullanici || 0) : 0,
        nitelikli:      cacheVar ? !!k.siralamaCache.nitelikli : false,
        kullaniciSoruSayisi: cacheVar ? (k.siralamaCache.kullaniciSoruSayisi || 0) : 0,
        minSoru:        cacheVar ? (k.siralamaCache.minSoru || 10) : 10
    };

    // v4.1.26: Profil tamamlanma kontrolü — il/ilçe/okul'dan herhangi biri boşsa
    // landing'de ve profilde "Profilini tamamla" uyarısı gösterilir.
    const eksikBilgiVar = !(k.il && k.il.trim()) || !(k.ilce && k.ilce.trim()) || !(k.okul && k.okul.trim());

    // v4.1.41: Ders seçim ekranı için ders bazlı çözülmemiş soru sayısı.
    // Sadece öğrencide ve hiçbir filtre yokken hesaplanır.
    let cozulmemisDersDagilim = null;
    let tumDersler = []; // admin Unite tablosundan tanımlı dersler (sınıf seviyesi için)
    if (!ogretmen && !moderator && !demo) {
        try {
            // Admin'de tanımlı tüm derslerin listesi (öğrencinin sınıfı için)
            const uniteler = await Unite.find({ sinif: String(k.sinif) }, 'ders').lean();
            const dersSet = new Set(uniteler.map(u => u.ders).filter(Boolean));
            tumDersler = Array.from(dersSet).sort((a, b) => a.localeCompare(b, 'tr'));

            // Öğrencinin tüm yayında soruları için ders dağılımı (filtre uygulanmadan)
            // yayindaSorular zaten kullanıcının sınıfına özel
            const dagilim = {};
            tumDersler.forEach(d => { dagilim[d] = 0; });
            yayindaSorular.forEach(s => {
                if (!cozulenIds.has(String(s._id))) {
                    if (s.ders) dagilim[s.ders] = (dagilim[s.ders] || 0) + 1;
                }
            });
            cozulmemisDersDagilim = dagilim;
        } catch (e) { cozulmemisDersDagilim = null; }
    }

    // v4.1.41: "Eksiklerini Kapat" için en zayıf konuyu bul
    // Profildeki "zayıftan güçlüye" mantığı: doğru oranı düşük olan konular önce
    let enZayifKonu = null; // { ders, konu, oran, kalanSoru }
    if (!ogretmen && !moderator && !demo && cozulmemisDersDagilim) {
        try {
            // v4.16.42: Konu boşsa ünite/tema bazında değerlendir (asla 'Genel'e düşme).
            const konuStat = {}; // anahtar → { dogru, toplam, ders, unite, konu, etiket, konuBos }
            const soruIdToDK = {};
            yayindaSorular.forEach(s => {
                soruIdToDK[String(s._id)] = { ders: s.ders || '', unite: s.unite || '', konu: s.konu || '' };
            });
            tumCevaplar.forEach(c => {
                const dk = soruIdToDK[String(c.soruId)];
                if (!dk || !dk.ders) return;
                const etiket = dk.konu || dk.unite; // konu varsa konu, yoksa ünite
                if (!etiket) return;
                const konuBos = !dk.konu;
                const anahtar = dk.ders + '|' + dk.unite + '|' + dk.konu;
                if (!konuStat[anahtar]) konuStat[anahtar] = { dogru: 0, toplam: 0, ders: dk.ders, unite: dk.unite, konu: dk.konu, etiket: etiket, konuBos: konuBos };
                konuStat[anahtar].toplam++;
                if (c.dogruMu) konuStat[anahtar].dogru++;
            });
            const konuListesi = Object.values(konuStat).map(kk => ({
                ders: kk.ders, unite: kk.unite, konu: kk.konu, etiket: kk.etiket, konuBos: kk.konuBos,
                oran: kk.toplam > 0 ? Math.round((kk.dogru / kk.toplam) * 100) : 0,
                toplam: kk.toplam
            }))
            // v4.6.6: Tüm konular adaydır — sorusu kalan en zayıf konu önerilir
            // (%100 olsa bile). Zayıftan güçlüye sıralanır.
            .sort((a, b) => {
                if (a.oran !== b.oran) return a.oran - b.oran;
                return b.toplam - a.toplam;
            });
            // Sırayla (zayıftan güçlüye) geç, çözülmemiş sorusu olan ilk konuyu bul.
            // v4.6.6: Daha zayıf bir konu (sorusu bittiği için) atlandıysa, önerilen
            // konu "gerçekten en zayıf" değildir → kart metni buna göre dürüst yazılır.
            let dahaZayifAtlandi = false;
            for (const kn of konuListesi) {
                const kalanSoru = yayindaSorular.filter(s =>
                    !cozulenIds.has(String(s._id)) &&
                    (s.ders || '') === kn.ders &&
                    (s.unite || '') === kn.unite &&
                    (s.konu || '') === kn.konu
                ).length;
                if (kalanSoru > 0) {
                    enZayifKonu = { ders: kn.ders, konu: kn.etiket, unite: kn.unite, konuGercek: kn.konu, oran: kn.oran, kalanSoru, gercektenEnZayif: !dahaZayifAtlandi };
                    break;
                }
                dahaZayifAtlandi = true;
            }
        } catch (e) { enZayifKonu = null; }
    }

    // v4.3.6: Kurumsal kullanıcı için kurum bilgisi + üye listesi (mod=kurumUyeleri sayfası için)
    let kurum = null;
    let kurumOgretmenler = [];
    let kurumOgrenciler = [];
    let bekleyenIstekler = []; // v4.3.7: kuruma katılma bekleyen öğretmen/öğrenci istekleri
    let kurumSiniflar = []; // v4.3.18: kurumun sınıfları + her birinin öğretmenleri/öğrenci sayıları
    let kurumSinifDetay = null; // v4.3.18: ?mod=kurumSinif sayfası için tek sınıfın detayı
    if (k.aktifRol === 'kurumsal' && k.yonettigiKurumId) {
        try {
            kurum = await Kurum.findById(k.yonettigiKurumId).lean();
            if (kurum) {
                const uyeler = await Kullanici.find(
                    { bagliKurumId: k.yonettigiKurumId },
                    'kullaniciAdi rol sinif sube il ilce okul puan soruIndex'
                ).lean();
                kurumOgretmenler = uyeler.filter(u => u.rol === 'ogretmen');
                kurumOgrenciler = uyeler.filter(u => u.rol === 'ogrenci');
                // Bekleyen istekleri yükle + isteyenin profil bilgilerini ekle
                const istekler = await KurumUyelikIstek.find(
                    { kurumId: k.yonettigiKurumId, durum: 'beklemede' }
                ).lean();
                if (istekler.length > 0) {
                    const isteyenAdlar = istekler.map(i => i.kullaniciAdi);
                    const isteyenProfilller = await Kullanici.find(
                        { kullaniciAdi: { $in: isteyenAdlar } },
                        'kullaniciAdi rol okul il ilce'
                    ).lean();
                    const profilMap = {};
                    isteyenProfilller.forEach(p => { profilMap[p.kullaniciAdi] = p; });
                    bekleyenIstekler = istekler.map(i => Object.assign({}, i, {
                        profil: profilMap[i.kullaniciAdi] || null
                    }));
                }

                // v4.3.18: Sınıf otomatik üretimi (lazy)
                // Öğrencilerin sinif+sube beyanından sınıflar oluşur.
                // Geçerli kombolar (her ikisi de dolu) için KurumSinif kaydı yoksa oluşturulur.
                try {
                    const sinifKombolari = {};
                    kurumOgrenciler.forEach(o => {
                        const sn = Number(o.sinif);
                        const sb = (o.sube || '').trim();
                        if (sn && sb) {
                            const anahtar = sn + '/' + sb;
                            if (!sinifKombolari[anahtar]) {
                                sinifKombolari[anahtar] = { sinif: sn, sube: sb, ogrenciSayisi: 0 };
                            }
                            sinifKombolari[anahtar].ogrenciSayisi++;
                        }
                    });
                    // Mevcut sınıf kayıtlarını yükle
                    const mevcutSiniflar = await KurumSinif.find({ kurumId: k.yonettigiKurumId }).lean();
                    const mevcutAnahtarSet = new Set(mevcutSiniflar.map(s => s.sinif + '/' + s.sube));
                    // Eksik olanları oluştur
                    for (const anahtar of Object.keys(sinifKombolari)) {
                        if (!mevcutAnahtarSet.has(anahtar)) {
                            const c = sinifKombolari[anahtar];
                            try {
                                await new KurumSinif({
                                    kurumId: k.yonettigiKurumId,
                                    sinif:   c.sinif,
                                    sube:    c.sube,
                                    atananOgretmenler: []
                                }).save();
                            } catch (e) {
                                if (e.code !== 11000) {
                                    console.error('[panel] Sınıf olusturma:', e.message);
                                }
                            }
                        }
                    }
                    // Hepsini yeniden çek
                    const tumSiniflar = await KurumSinif.find({ kurumId: k.yonettigiKurumId }).sort({ sinif: 1, sube: 1 }).lean();
                    kurumSiniflar = tumSiniflar.map(s => {
                        const k2 = s.sinif + '/' + s.sube;
                        return {
                            _id: s._id,
                            sinif: s.sinif,
                            sube:  s.sube,
                            atananOgretmenler: s.atananOgretmenler || [],
                            ogrenciSayisi: (sinifKombolari[k2] ? sinifKombolari[k2].ogrenciSayisi : 0)
                        };
                    });
                } catch (e) {
                    console.error('[panel] Sınıf yukleme:', e.message);
                }

                // v4.3.18: Sınıf detay modu (?mod=kurumSinif&sinif=X&sube=Y)
                if (mod === 'kurumSinif' && req.query.sinif && req.query.sube) {
                    const istenenSinif = Number(req.query.sinif);
                    const istenenSube  = String(req.query.sube).trim();
                    const sinifBelge = await KurumSinif.findOne({
                        kurumId: k.yonettigiKurumId,
                        sinif:   istenenSinif,
                        sube:    istenenSube
                    }).lean();
                    if (sinifBelge) {
                        // Bu sınıftaki öğrenciler (kuruma bağlı + sinif+sube eşleşen)
                        const siniftaki = kurumOgrenciler.filter(o =>
                            Number(o.sinif) === istenenSinif && (o.sube || '').trim() === istenenSube
                        );
                        // Atanan öğretmenlerin profilleri
                        let atananProfilller = [];
                        if (sinifBelge.atananOgretmenler && sinifBelge.atananOgretmenler.length > 0) {
                            atananProfilller = await Kullanici.find(
                                { kullaniciAdi: { $in: sinifBelge.atananOgretmenler } },
                                'kullaniciAdi rol email'
                            ).lean();
                        }
                        // v4.3.23: Sınıf ortalama başarısı (ders + konu bazlı)
                        const sinifOrt = await sinifOrtalamaHesapla(siniftaki.map(o => o.kullaniciAdi));
                        kurumSinifDetay = {
                            _id:               sinifBelge._id,
                            sinif:             sinifBelge.sinif,
                            sube:              sinifBelge.sube,
                            ogrenciler:        siniftaki,
                            atananOgretmenler: atananProfilller,
                            dersIstat:         sinifOrt.dersIstat,
                            genelOran:         sinifOrt.genelOran,
                            genelToplamCevap:  sinifOrt.genelToplamCevap,
                            // v4.3.20: Atanabilir öğretmenler — kuruma bağlı öğretmenler +
                            // yöneticinin kendisi. Zaten atanmış olanlar hariç.
                            atanabilirOgretmenler: (function() {
                                const atanmisSet = new Set(sinifBelge.atananOgretmenler || []);
                                const aday = [];
                                kurumOgretmenler.forEach(o => {
                                    if (!atanmisSet.has(o.kullaniciAdi)) {
                                        aday.push({ kullaniciAdi: o.kullaniciAdi, rol: 'ogretmen' });
                                    }
                                });
                                // Yöneticinin kendisi (zaten atanmamışsa)
                                if (!atanmisSet.has(k.kullaniciAdi)) {
                                    aday.push({ kullaniciAdi: k.kullaniciAdi, rol: 'kurumsal' });
                                }
                                return aday;
                            })()
                        };
                    }
                }
            }
        } catch (e) {
            console.error('[panel] Kurum bilgileri yuklenirken hata:', e.message);
        }
    }

    // v4.3.7-3.11: Öğretmen için — beyan ettiği okula bağlı kurumun bilgisi + onun gönderdiği istek durumu.
    // v4.3.11: Lazy fix geri getirildi, ama bir koruma ile:
    //   • Hiç istek yoksa → otomatik oluştur (eski öğretmenler için)
    //   • Önceki istek 'red' veya 'cikarildi' ise → otomatik yenisini açma (kullanıcı manuel istek atmalı)
    //   • 'beklemede' veya 'kabul' ise → mevcut isteği oku
    let oğretmenIcinKurum = null;
    let oğretmenIstekDurum = null;
    if (k.aktifRol === 'ogretmen' && k.rol === 'ogretmen') {
        if (!k.bagliKurumId && k.okul) {
            try {
                oğretmenIcinKurum = await Kurum.findOne({
                    ad: k.okul,
                    il: k.il || '',
                    ilce: k.ilce || ''
                }).lean();
                if (oğretmenIcinKurum) {
                    let istek = await KurumUyelikIstek.findOne({
                        kullaniciAdi: k.kullaniciAdi,
                        kurumId: oğretmenIcinKurum._id
                    });
                    if (!istek) {
                        // Hiç istek yok → otomatik oluştur
                        try {
                            istek = await new KurumUyelikIstek({
                                kullaniciAdi: k.kullaniciAdi,
                                kullaniciRol: 'ogretmen',
                                kurumId: oğretmenIcinKurum._id
                            }).save();
                        } catch (e) {
                            if (e.code !== 11000) {
                                console.error('[panel] Otomatik kurum istegi olusturulamadi:', e.message);
                            }
                        }
                    }
                    // Mevcut istek varsa (red/cikarildi dahil) dokunma — kullanıcı manuel atmalı
                    oğretmenIstekDurum = istek ? istek.durum : null;
                }
            } catch (e) { /* sessiz */ }
        }
    }

    // v4.3.11: Öğrenci için de aynı lazy fix akışı
    let ogrenciIcinKurum = null;
    let ogrenciIstekDurum = null;
    if (k.rol === 'ogrenci') {
        if (!k.bagliKurumId && k.okul) {
            try {
                ogrenciIcinKurum = await Kurum.findOne({
                    ad: k.okul,
                    il: k.il || '',
                    ilce: k.ilce || ''
                }).lean();
                if (ogrenciIcinKurum) {
                    let istek = await KurumUyelikIstek.findOne({
                        kullaniciAdi: k.kullaniciAdi,
                        kurumId: ogrenciIcinKurum._id
                    });
                    if (!istek) {
                        try {
                            istek = await new KurumUyelikIstek({
                                kullaniciAdi: k.kullaniciAdi,
                                kullaniciRol: 'ogrenci',
                                kurumId: ogrenciIcinKurum._id
                            }).save();
                        } catch (e) {
                            if (e.code !== 11000) {
                                console.error('[panel] Otomatik kurum istegi olusturulamadi (ogrenci):', e.message);
                            }
                        }
                    }
                    ogrenciIstekDurum = istek ? istek.durum : null;
                }
            } catch (e) { /* sessiz */ }
        }
    }

    // v4.3.21: Öğretmenin (veya kurumsal yöneticinin) atandığı sınıflar.
    // Profil "Atandığım Sınıflar" sekmesinde gösterilir. Her sınıf için
    // o sınıftaki öğrenci listesi de hazırlanır.
    let atandigimSiniflar = [];
    if (k.rol === 'ogretmen' || k.rol === 'kurumsal') {
        try {
            const siniflar = await KurumSinif.find({
                atananOgretmenler: k.kullaniciAdi
            }).sort({ sinif: 1, sube: 1 }).lean();
            for (const s of siniflar) {
                const kurumBilgi = await Kurum.findById(s.kurumId).lean();
                const ogrenciler = await Kullanici.find({
                    bagliKurumId: s.kurumId,
                    rol: 'ogrenci',
                    sinif: s.sinif,
                    sube: s.sube
                }, 'kullaniciAdi puan soruIndex').sort({ puan: -1 }).lean();

                // v4.3.22-3.23: Sınıfın ders + konu bazlı ortalama başarısı (helper ile)
                const sinifOrt = await sinifOrtalamaHesapla(ogrenciler.map(o => o.kullaniciAdi));

                atandigimSiniflar.push({
                    _id:        s._id,
                    sinif:      s.sinif,
                    sube:       s.sube,
                    kurumAdi:   kurumBilgi ? kurumBilgi.ad : '—',
                    ogrenciler: ogrenciler,
                    dersIstat:  sinifOrt.dersIstat,
                    genelOran:  sinifOrt.genelOran,
                    genelToplamCevap: sinifOrt.genelToplamCevap
                });
            }
        } catch (e) {
            console.error('[panel] atandigimSiniflar:', e.message);
        }
    }

    // v4.3.28: Veli paneli verisi — takip ettiği çocuklar + veli davet kodları.
    let veliCocuklar = [];
    let veliBekleyenler = [];
    let veliDavetKodlari = [];
    let veliAktiviteMap = {}; // v4.6.0: { ogrenciAdi: { cozumSayisi, girisYaptiMi } }
    let veliHedefMap = {};   // v4.6.1: { ogrenciAdi: { toplamBugun, toplamHedef, toplamTamamlandi } }
    if (k.rol === 'veli') {
        try {
            // Tüm veli takip ilişkileri (ogretmenAdi slotunda veli)
            const iliskiler = await TakipIliski.find({
                ogretmenAdi: k.kullaniciAdi,
                isteyenRol: 'veli'
            }).sort({ istekTarih: -1 }).lean();
            const cocukAdlar = iliskiler.map(i => i.ogrenciAdi);
            const cocukDetay = await Kullanici.find(
                { kullaniciAdi: { $in: cocukAdlar } },
                'kullaniciAdi puan soruIndex sinif sube okul sonGiris dersPuanlari'
            ).lean();
            const cocukMap = {};
            cocukDetay.forEach(c => { cocukMap[c.kullaniciAdi] = c; });
            iliskiler.forEach(i => {
                const d = cocukMap[i.ogrenciAdi] || {};
                const kayit = {
                    iliskiId:    i._id,
                    ogrenciAdi:  i.ogrenciAdi,
                    durum:       i.durum,
                    puan:        d.puan || 0,
                    soruIndex:   d.soruIndex || 0,
                    sinif:       d.sinif || '',
                    sube:        d.sube || '',
                    okul:        d.okul || '',
                    dersPuanlari: d.dersPuanlari || []
                };
                if (i.durum === 'kabul')      veliCocuklar.push(kayit);
                else if (i.durum === 'beklemede') veliBekleyenler.push(kayit);
            });
            // Veli davet kodları (kullanılmamış)
            veliDavetKodlari = await ReferansKodu.find({
                olusturan: k.kullaniciAdi,
                tip: 'veli',
                kullanildi: false
            }).sort({ olusturmaTarih: -1 }).lean();
            // v4.6.0: Bugünkü aktivite — her çocuk için kaç soru çözdü, aktif mi?
            // v4.6.1: Günlük hedef ilerlemesi — her çocuk için toplamBugun/toplamHedef
            if (veliCocuklar.length > 0) {
                const { takipEdilenAktivite } = require('../services/aktivite');
                const { gunlukHedefHesap } = require('../services/gunlukHedef');
                const akt = await takipEdilenAktivite(veliCocuklar.map(c => c.ogrenciAdi));
                akt.detayListe.forEach(d => { veliAktiviteMap[d.kullaniciAdi] = d; });
                for (const c of veliCocuklar) {
                    try {
                        const hd = await gunlukHedefHesap(c.ogrenciAdi);
                        veliHedefMap[c.ogrenciAdi] = { toplamBugun: hd.toplamBugun, toplamHedef: hd.toplamHedef, toplamTamamlandi: hd.toplamTamamlandi };
                    } catch (e2) { /* hedef yüklenemezse boş bırak */ }
                }
            }
        } catch (e) {
            console.error('[panel] veli verisi:', e.message);
        }
    }

    // v4.16.46: Aktif duyuru pop-up'i — hedeflemeye gore bu kullaniciya gosterilecek mi?
    let duyuruGoster = null;
    try {
        const _dy = await Duyuru.findOne({ aktif: true }).sort({ yayinTarih: -1 }).lean();
        if (_dy) {
            let uygun = false;
            if (_dy.hedefTip === 'hepsi') uygun = true;
            else if (_dy.hedefTip === 'sinif') uygun = (_dy.hedefSiniflar || []).indexOf(Number(k.sinif)) !== -1;
            else if (_dy.hedefTip === 'kullanicilar') uygun = (_dy.hedefKullanicilar || []).indexOf(k.kullaniciAdi) !== -1;
            if (uygun) duyuruGoster = { metin: _dy.metin || '', gorselUrl: _dy.gorselUrl || '', kilitli: !!_dy.kilitli };
        }
    } catch (e) { console.error('[duyuru goster]', e.message); }

    // v4.17.0: Tam Ogrenme kart verisi — ozellik acikken ve gercek ogrenciyse.
    let tamOgrenmeKart = null;
    try {
        if (gercekOgrenci) {
            const TO = require('../services/tamOgrenme');
            const ayar = await TO.ayarlariOku();
            if (ayar.aktif) {
                // Ogrencinin sinifinda yayinda sorusu olan dersler
                const dersler = await Soru.distinct('ders', { sinif: String(k.sinif), durum: 'yayinda' });
                const secili = (req.query.toDers || '').trim();
                const aktifDers = (secili && dersler.indexOf(secili) !== -1) ? secili : (dersler[0] || '');
                if (aktifDers) {
                    const d = await TO.durumHesapla(k, aktifDers);
                    if (d && d.aktif && !d.konuYok) {
                        tamOgrenmeKart = {
                            ders: aktifDers, dersler,
                            hedef: d.hedef, bitti: d.bitti,
                            tamamlanan: d.tamamlananSayi, toplam: d.toplamKonu,
                            hedefSoru: ayar.hedefSoru, esik: ayar.esik
                        };
                    }
                }
            }
        }
    } catch (e) { console.error('[tam ogrenme kart]', e.message); }

    // v4.17.14: Kullanicinin KENDI mesajlari (admin cevaplariyla birlikte).
    let benimMesajlarim = [];
    try {
        {
            const Mesaj = require('../models/Mesaj');
            benimMesajlarim = await Mesaj.find({ kullaniciAdi: k.kullaniciAdi })
                .sort({ yazilmaTarih: -1 }).limit(30).lean();
            // v4.17.20: Mesajlar sayfasi acildiysa yeni cevaplar/bildirimler OKUNDU sayilir
            //   (bu acilista hala "yeni" gorunur; ust menu rozeti bir sonraki sayfada kalkar).
            //   v4.17.21: Yonetici baska bir kullanicinin panelini goruntuluyorsa isaretlenmez.
            if (mod === 'mesajlar' && !req.adminGorunum && benimMesajlarim.some(m => !m.ogrenciOkudu)) {
                await Mesaj.updateMany({ kullaniciAdi: k.kullaniciAdi, ogrenciOkudu: false }, { $set: { ogrenciOkudu: true } });
            }
        }
    } catch (e) { console.error('[benim mesajlarim]', e.message); }

    // v4.17.20: Ogrenciyi takip eden VELILER (gizlilik). Ogrenci tanimadigi birini
    //   gorurse panelden tek tusla takipten cikarir; "evet, velim" diye de onaylayabilir.
    let veliTakipleri = [];
    if (k.rol === 'ogrenci') {
        try {
            const TakipIliski = require('../models/TakipIliski');
            const _vt = await TakipIliski.find({ ogrenciAdi: k.kullaniciAdi, durum: 'kabul' }).lean();
            if (_vt.length) {
                const _tk = await Kullanici.find({ kullaniciAdi: { $in: _vt.map(x => x.ogretmenAdi) } }, 'kullaniciAdi rol il ilce').lean();
                const _tm = {}; _tk.forEach(x => { _tm[x.kullaniciAdi] = x; });
                veliTakipleri = _vt.filter(x => (_tm[x.ogretmenAdi] && _tm[x.ogretmenAdi].rol === 'veli') || x.isteyenRol === 'veli')
                    .map(x => ({ id: String(x._id), veli: x.ogretmenAdi, il: (_tm[x.ogretmenAdi] || {}).il || '', ilce: (_tm[x.ogretmenAdi] || {}).ilce || '',
                                 tarih: x.yanitTarih || x.istekTarih, onayli: !!x.ogrenciOnayTarih }));
            }
        } catch (e) { console.error('[veli takipleri]', e.message); }
    }

    res.render('panel', {
        k,
        duyuruGoster,
        benimMesajlarim,
        veliTakipleri, // v4.17.20
        tamOgrenmeKart, tamOgrenmeHedef, tamOgrenmeBitti,
        // v4.11.0: Oyun acildi duyurusu acilir penceresi - ogrenci/demo, henuz
        //   "bir daha gosterme" dememisse.
        oyunDuyuruGoster: ((k.rol === 'ogrenci' || k.rol === 'demo') && !k.oyunDuyuruGoruldu),
        mod,
        sorular,
        zorlukBilgisi,
        basla: req.query.basla,
        query: req.query,
        encodeURIComponent,
        siralamaVerisi,
        ortToplamHesapla,
        referansKodlari: kullanicininKodlari,
        baseUrl,
        yeniSoruSayisi,
        dersIstatMap,
        tumCevaplar,
        soruBilgiMap,
        moderator,
        demo,
        demoSiniflar,
        ogretmen,
        davetEdilenler,
        modIdx,
        gunlukHedefData,
        gunlukHedefDolduMu,
        gunlukHedefEkstraSoru,
        analizTamamlandi,
        analizEksikSayisi,
        toplamSoru: cozulmemisSorular.length,
        landingStats,
        digerSinifSoruSayilari,
        cozulmemisDersDagilim,
        tumDersler,
        enZayifKonu,
        dersFiltre,
        eksikFiltre,
        uniteFiltre,
        konuFiltre,
        dersUniteKonuAgaci,
        eksikBilgiVar,
        kurum,
        kurumOgretmenler,
        kurumOgrenciler,
        bekleyenIstekler,
        kurumSiniflar,
        kurumSinifDetay,
        oğretmenIcinKurum,
        oğretmenIstekDurum,
        ogrenciIcinKurum,
        ogrenciIstekDurum,
        atandigimSiniflar,
        veliCocuklar,
        veliBekleyenler,
        veliDavetKodlari,
        veliAktiviteMap,
        veliHedefMap,
        adminGorunum: req.adminGorunum || false
    });
});

// v4.17.36: HAYALET / CIFT DOKUNMA KORUMASI (sunucu).
//   Veri: ayni ogrenciden 2 sn icinde art arda 2 cevap geliyordu — (a) ayni soruya 0,2 sn arayla cift kayit,
//   (b) cevaptan ~1,5 sn sonra, ogrencinin HENUZ GORMEDIGI sonraki soruya 1 sn'lik cevap (telefonun ikinci
//   dokunusu yeni sayfadaki ayni yere dusuyor -> "kendi kendine isaretlendi").
//   Ayni kullanicinin bir onceki cevap istegi 2,5 sn'den yeniyse bu istek YAZILMAZ; ogrenci soruyu yeniden gorur.
//   Kontrol ilk await'ten ONCE yapildigi icin ayni anda gelen iki istekte de yalniz ilki gecer.
const _sonCevapIstegi = new Map(); // kullaniciAdi -> ms
const HAYALET_ARALIK_MS = 2500;

router.post('/cevap', oturumKontrol, async (req, res) => {
    const _hAd = (req.session && req.session.kullaniciAdi) || (req.body && req.body.kullaniciAdi) || '';
    if (_hAd) {
        const _hSimdi = Date.now();
        const _hOnceki = _sonCevapIstegi.get(_hAd);
        if (_hOnceki && _hSimdi - _hOnceki < HAYALET_ARALIK_MS) {
            console.log('[hayalet-cevap] yok sayildi:', _hAd, (_hSimdi - _hOnceki) + ' ms');
            return res.redirect('/panel/' + encodeURIComponent(_hAd) + '?basla=true');
        }
        _sonCevapIstegi.set(_hAd, _hSimdi);
        if (_sonCevapIstegi.size > 5000) {
            for (const [ad, t] of _sonCevapIstegi) { if (_hSimdi - t > 60000) _sonCevapIstegi.delete(ad); }
        }
    }
    try {
        const { kullaniciAdi, soruId, secilenIndex, gecenSure } = req.body;
        const s = await Soru.findById(soruId);
        const k = await Kullanici.findOne({ kullaniciAdi });
        // Öğretmen rolündeki kullanıcılar soru çözmesin
        if (k && k.rol === 'ogretmen') {
            return res.status(403).send("<script>alert('Öğretmen hesabı soru çözemez.'); window.history.back();</script>");
        }
        // v4.3.33: Demo hesabı — cevap verir, doğru/yanlış bandı görür ama
        // HİÇBİR ŞEY KAYDEDİLMEZ. CevapKaydi yok, puan yok, süre yok, zorluk
        // güncellenmez. Aynı soru tekrar tekrar cevaplanabilir.
        if (k && k.rol === 'demo' && s) {
            // v5.0.0.0: tipe gore degerlendirme (coktan secmelide eskisiyle ayni sonuc)
            const demoDeg = soruTipi.cevapDegerlendir(s, req.body, kullaniciAdi);
            const demoDogru = demoDeg.dogruMu;
            const zD = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
            const demoIdx = req.body.idx != null ? req.body.idx : req.query.idx;
            return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) +
                '?mod=soru&basla=true&sonuc=' + (demoDogru ? 'dogru' : 'yanlis') +
                '&z=' + encodeURIComponent(zD.toFixed(1)) +
                (demoDeg.toplamParca ? '&dp=' + demoDeg.dogruParca + '-' + demoDeg.toplamParca : '') +
                (demoIdx != null ? '&idx=' + encodeURIComponent(demoIdx) : ''));
        }
        // v4.16.6: Cift-POST korumasi (idempotency). Ayni kullanici+soru icin son
        //   5 saniyede zaten bir kayit varsa, bu ikinci gonderimi YAZMA — puan,
        //   gunluk hedef, altin ve "cozulen" sayisi ikinci kez sayilmasin. Gercek
        //   tekrar cozumu (dakikalar/saatler sonra) etkilenmez; yalniz saniyeler
        //   icindeki cift tiklama / cift POST engellenir.
        if (s && k) {
            const sonKayit = await CevapKaydi.findOne({
                kullaniciAdi: k.kullaniciAdi,
                soruId: s._id,
                tarih: { $gte: new Date(Date.now() - 5000) }
            }).sort({ tarih: -1 }).lean();
            if (sonKayit) {
                const zD = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
                return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) +
                    '?basla=true&sonuc=' + (sonKayit.dogruMu ? 'dogru' : 'yanlis') +
                    '&z=' + encodeURIComponent(zD.toFixed(1)));
            }
        }

        // v4.16.53: STANDART UYE GUNLUK LIMIT — sunucu tarafi koruma.
        //   Soru servisi limit dolunca soru vermiyor; ama limit dolmadan once acilmis
        //   sayfadan cevap gonderilmesini de burada durduruyoruz.
        // v4.16.55: Analiz muafiyeti KALDIRILDI — analiz cevaplari da sayaca girdigi
        //   icin limit onlari da kapsar (sayac ile koruma tutarli olsun).
        if (s && k && k.rol === 'ogrenci' && k.uyelikTipi !== 'premium') {
            try {
                const { gunlukHedefHesap } = require('../services/gunlukHedef');
                const ghd = await gunlukHedefHesap(k.kullaniciAdi);
                if (ghd && ghd.standartMod && (ghd.toplamBugun || 0) >= (ghd.toplamHedef || 0)) {
                    return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=soru&bitir=1');
                }
            } catch (e) { console.error('[cevap standart limit]', e.message); }
        }

        if (s && k) {
            const T_ogr = Math.max(parseInt(gecenSure) || 1, 1);
            // v5.0.0.0: dogru/yanlis tipe gore services/soruTipi.js'ten (coktan: secilenIndex === dogruCevapIndex, eskisi gibi).
            //   Yeni tiplerde hepsi dogruysa dogru; puan formulu degismez.
            const degerlendirme = soruTipi.cevapDegerlendir(s, req.body, kullaniciAdi);
            const dogruMu = degerlendirme.dogruMu;
            let kazanilanPuan = 0;

            // v4.4.0: Bu soru daha önce geçilmiş mi? Eğer evetse:
            //   - puanı 1/5'e indir (2. çözüm)
            //   - 3. ve sonraki çözümlerde 0 (gecisSayisi >= 2 olunca)
            //   - kayıtta ikinciKezMi=true bayrağı → cron istatistik dışlar
            let ikinciKezMi = false;
            let gecisSayisi = 0;
            if (k.gecilenSorular && k.gecilenSorular.length > 0) {
                const gecKayit = k.gecilenSorular.find(g => String(g.soruId) === String(s._id));
                if (gecKayit) {
                    ikinciKezMi = true;
                    gecisSayisi = gecKayit.gecisSayisi || 1;
                }
            }

            if (dogruMu) {
                // v4.3.50: Anlık puanda Z artık sorunun mevcut cron Z'sinden
                // gelir (s.zorlukKatsayisi). Dünkü cron'un belirlediği Z bugün
                // anlık puanda da kullanılır. Yarın 05:10'da Z yenilenince
                // bütün doğru cevaplar tekrar hesaplanır (kullaniciPuanHesapla).
                // Böylece ilk-son çözen ayrımı kalkar, tek fark süre.
                const eskiSureleri = [...(s.cozumSureleriTum || [])];
                const T_ref = s.ortalamaSure || 60;
                const T_min = 10;
                // v4.5.4: Alt sınır clamp. T_min bir alt sınırdır: 10 sn ve
                // altında çözen herkes 10 sn'de çözmüş sayılır (tavan puan).
                // Önceden T_min yalnız logMax'i belirliyordu, T_ogr'ye
                // uygulanmıyordu; 2 sn'de basan, 10 sn'de çözenden fazla puan
                // alıyordu. Şimdi efektif süre en az T_min.
                const T_ogr_eff = Math.max(T_ogr, T_min);
                const logHiz = Math.log2(1 + (T_ref / T_ogr_eff));
                const logMax = Math.log2(1 + (T_ref / T_min)) || 1;
                const hizBileseni = logMax * Math.tanh(logHiz / logMax);
                const Z_katsayi = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
                const sigmaSure = stdSapma(eskiSureleri);
                const GE = 0.02 + 0.08 * Math.min(sigmaSure / (T_ref || 1), 1);
                const kazanilanPuanHesap = Math.max(Z_katsayi * T_ref * hizBileseni * GE, 0);
                kazanilanPuan = kazanilanPuanHesap;

                // v4.4.0: ikinciKezMi ise puanı azalt
                // v4.4.1: Sınırsız 1/5^gecisSayisi formülü. Yuvarlama yok,
                //   tam ondalıklı saklanır. (EJS otomatik toString eder.)
                //   2. çözüm  (gecisSayisi=1): puan / 5
                //   3. çözüm  (gecisSayisi=2): puan / 25
                //   4. çözüm  (gecisSayisi=3): puan / 125
                //   n. çözüm  (gecisSayisi=n-1): puan / 5^(n-1)
                if (ikinciKezMi && gecisSayisi >= 1) {
                    // v4.8.8: 3. ve sonraki gecislerde (gecisSayisi>=3) puan 0;
                    //   oncesinde 1/5 (gecisSayisi=1) ve 1/25 (gecisSayisi=2).
                    kazanilanPuan = (gecisSayisi >= 3) ? 0 : (kazanilanPuan / Math.pow(5, gecisSayisi));
                }
                // 4 basamağa yuvarla (saklama optimizasyonu, görüntüde de
                // 4 basamağa kadar olur)
                kazanilanPuan = Math.round(kazanilanPuan * 10000) / 10000;

                k.puan += kazanilanPuan;

                // v4.4.0: ikinciKezMi olan cevap sorunun istatistiklerine
                // (hamPuan, ortSure, dogruOrani) etki etmez. Bu blok atlanır.
                if (!ikinciKezMi) {
                    // Sorunun ham puan ortalamasını güncelle
                    const oncekiHP = s.hamPuan;
                    const oncekiDogru = s.dogruSayisi || 0;
                    if (oncekiHP === null || oncekiHP === undefined || oncekiDogru === 0) {
                        s.hamPuan = kazanilanPuan;
                    } else {
                        s.hamPuan = ((oncekiHP * oncekiDogru) + kazanilanPuan) / (oncekiDogru + 1);
                    }
                }
            }

            // v4.4.0: ikinciKezMi olan cevap sorunun ortalama süre/doğru sayısına
            // da etki etmez — bu blok da atlanır.
            if (!ikinciKezMi) {
                s.cozulmeSayisi = (s.cozulmeSayisi || 0) + 1;
                if (dogruMu) s.dogruSayisi = (s.dogruSayisi || 0) + 1;
                const eskiSureToplami = (s.ortalamaSure || 0) * (s.cozulmeSayisi - 1);
                s.ortalamaSure = (eskiSureToplami + T_ogr) / s.cozulmeSayisi;
                s.cozumSureleriTum = s.cozumSureleriTum || [];
                s.cozumSureleriTum.push(T_ogr);
                if (dogruMu) {
                    s.dogruCevapSureleri = s.dogruCevapSureleri || [];
                    s.dogruCevapSureleri.push(T_ogr);
                }
            }
            await s.save();

            k.toplamSure += T_ogr;
            k.soruIndex += 1;

            // Ders bazlı istatistik güncelle
            if (!k.dersPuanlari) k.dersPuanlari = [];
            const dersAdi = s.ders || 'Diğer';
            let dersKayit = k.dersPuanlari.find(d => d.ders === dersAdi);
            if (!dersKayit) {
                k.dersPuanlari.push({ ders: dersAdi, toplamPuan: 0, soruSayisi: 0, toplamSure: 0 });
                dersKayit = k.dersPuanlari[k.dersPuanlari.length - 1];
            }
            if (dogruMu) dersKayit.toplamPuan += kazanilanPuan;
            dersKayit.soruSayisi += 1;
            dersKayit.toplamSure += T_ogr;
            k.markModified('dersPuanlari');

            await k.save();
            // Zorluk artık anlık güncellenmiyor — günlük cron job (05:10) üzerinden hesaplanacak
            // await zorlukGuncelle(soruId);

            // Cevap kaydını tut (günlük istatistik için)
            // v4.4.0: ikinciKezMi flag'i — cron istatistik dışında tutar
            // v4.8.19: analiz etiketi — cevap zorunlu analiz sirasinda verildiyse
            //   gunluk hedef hesabi onu saymaz (puan/istatistik normal isler).
            let analizCevabiMi = false;
            try { analizCevabiMi = await analizModundaMi(k); } catch (e) { analizCevabiMi = false; }
            // v4.17.24: Ogrencinin sectigi sik kaydedilir (gecerli aralikta degilse null)
            // v5.0.0.0: secim dogrulamasi soruTipi.cevapDegerlendir icinde (yeni tiplerde null)
            const secilenSik = degerlendirme.secilenIndex;
            await new CevapKaydi({
                soruId: soruId,
                kullaniciAdi: kullaniciAdi,
                dogruMu: dogruMu,
                sure: T_ogr,
                kazanilanPuan: kazanilanPuan,
                ikinciKezMi: ikinciKezMi,
                analiz: analizCevabiMi,
                secilenIndex: secilenSik,
                verilenCevap: degerlendirme.verilenCevap
            }).save();

            // v4.4.0: Soru çözüldüyse gecilenSorular listesinden sil
            // (geçti, çözdü, döngü tamamlandı). gecisSayisi=1 ise 2. çözümde silinir,
            // gecisSayisi>=2 ise hâlâ 0 puan alır ama listeden de silinmez —
            // çünkü öğrenci hâlâ "geçilmiş soru" olarak bunu tekrar yapabilir
            // ve cron'da hâlâ ikinciKezMi olarak işaretli kalır.
            // En sade davranış: 2+ çözümde sil. Aşağıdaki kullaniciKayitGuncelle
            // bloğunda yapılır.
            if (ikinciKezMi) {
                k.gecilenSorular = (k.gecilenSorular || []).filter(g => String(g.soruId) !== String(s._id));
                k.markModified('gecilenSorular');
                await k.save();
            }

            // v4.3.32: Cevap sonucunu yeni soru sayfasına taşı (üst bant pop-up için).
            // sonuc=dogru|yanlis, z=sorunun güncel zorluk katsayısı.
            const zDeg = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
            const sonucParam = dogruMu ? 'dogru' : 'yanlis';
            return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) +
                '?basla=true&sonuc=' + sonucParam + '&z=' + encodeURIComponent(zDeg.toFixed(1)) +
                (degerlendirme.toplamParca ? '&dp=' + degerlendirme.dogruParca + '-' + degerlendirme.toplamParca : ''));
        }
        res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?basla=true');
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// v4.4.0: Soru atlama endpoint'i. Hiçbir cevap kaydı oluşturmaz, hiçbir istatistik
// değişmez. Sadece Kullanici.gecilenSorular listesi güncellenir, soru bir
// sonraki sıralamada o ders/ünite/konu'nun en sonuna iter. 2. çözümde puan /5,
// 3+ çözümde 0 puan.
router.post('/gec', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, soruId } = req.body;
        if (!kullaniciAdi || !soruId) {
            return res.status(400).send("<script>alert('Eksik veri'); window.history.back();</script>");
        }
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send("<script>alert('Kullanıcı bulunamadı'); window.history.back();</script>");
        // Öğretmen/moderatör/demo soru geçmez (zaten soru çözmez)
        if (k.rol !== 'ogrenci') {
            return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?basla=true');
        }
        if (!k.gecilenSorular) k.gecilenSorular = [];
        const mevcut = k.gecilenSorular.find(g => String(g.soruId) === String(soruId));
        if (mevcut) {
            mevcut.gecisSayisi = (mevcut.gecisSayisi || 1) + 1;
            mevcut.sonGecisTarihi = new Date();
        } else {
            k.gecilenSorular.push({
                soruId: soruId,
                gecisSayisi: 1,
                sonGecisTarihi: new Date()
            });
        }
        k.markModified('gecilenSorular');
        await k.save();
        return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?basla=true&gec=1');
    } catch (err) {
        console.error('[/gec] hata:', err);
        res.status(500).send("Hata: " + err.message);
    }
});

// v4.3.5: Çoklu rol — kurumsal kullanıcının "Kurum Modu" ↔ "Öğretmen Modu" geçişi.
// Session'a yazıyoruz (sayfa yenileme arası kalıcı), DB'ye aktifRol da yazılır.
router.post('/profil/mod-degistir', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, yeniMod } = req.body;
        const gecerli = ['ogrenci', 'ogretmen', 'kurumsal'];
        if (!gecerli.includes(yeniMod)) {
            return res.redirect('/panel/' + encodeURIComponent(kullaniciAdi));
        }
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send('Kullanıcı bulunamadı.');
        if (!Array.isArray(k.rolListesi) || !k.rolListesi.includes(yeniMod)) {
            return res.status(403).send('Bu role geçiş yetkin yok.');
        }
        k.aktifRol = yeniMod;
        await k.save();
        if (req.session) {
            if (!req.session.aktifModlar) req.session.aktifModlar = {};
            req.session.aktifModlar[kullaniciAdi] = yeniMod;
        }
        // Hangi sayfaya geri döneceğini referer'dan al, yoksa panele
        const geri = req.body.geri || ('/panel/' + encodeURIComponent(kullaniciAdi));
        res.redirect(geri);
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.10: Kurum arama — il/ilçeye göre o bölgedeki kurumları listeler.
// Profil sayfasındaki kurum arama formundan kullanılır (öğretmen + öğrenci).
router.get('/kurum/arama', oturumKontrol, async (req, res) => {
    try {
        const il   = (req.query.il   || '').trim();
        const ilce = (req.query.ilce || '').trim();
        if (!il || !ilce) return res.json({ ok: true, sonuclar: [] });
        const kurumlar = await Kurum.find({ il, ilce }, 'ad tip il ilce olusturanKullaniciAdi').limit(50).lean();
        res.json({ ok: true, sonuclar: kurumlar });
    } catch (err) { res.status(500).json({ ok: false, hata: err.message }); }
});

// v4.3.7-3.11: Öğretmen/öğrenci kuruma katılma isteği atar.
// v4.3.11 değişikliği: kurumId yerine okul/il/ilçe alır (kullanıcı listeden seçer).
// Sunucu tarafında bu üçüyle Kurum belgesi aranır:
//   • Kurum varsa → istek atılır + kullanıcı beyanı güncellenir
//   • Kurum yoksa → sadece kullanıcı beyanı güncellenir (kurum yöneticisi henüz
//     kayıt olmamış demektir; kullanıcı normal şekilde devam eder)
router.post('/kurum/istek-gonder', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, okul, il, ilce } = req.body;
        const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil';
        if (!okul || !il || !ilce) {
            return res.send("<script>alert('Lütfen il, ilçe ve okul seç.'); window.location.href='" + geri + "';</script>");
        }
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send('Kullanıcı bulunamadı.');
        if (k.rol !== 'ogretmen' && k.rol !== 'ogrenci' && k.rol !== 'kurumsal') {
            return res.send("<script>alert('Bu rol istek atamaz.'); window.location.href='" + geri + "';</script>");
        }
        // Beyanı güncelle (her durumda — kayıtlı kurum yoksa bile)
        k.okul = okul;
        k.il   = il;
        k.ilce = ilce;
        await k.save();
        // O ilçede o adlı bir kurum kayıtlı mı?
        const kurum = await Kurum.findOne({ ad: okul, il, ilce });
        if (!kurum) {
            // Kayıtlı kurum yok — sadece beyan güncellendi, istek atılmaz
            return res.send("<script>alert('Okul bilgilerin güncellendi. Bu okul için henüz kurumsal yönetici kayıt olmamış.'); window.location.href='" + geri + "';</script>");
        }
        // Mevcut istek var mı?
        const mevcut = await KurumUyelikIstek.findOne({ kullaniciAdi, kurumId: kurum._id });
        if (mevcut) {
            if (mevcut.durum === 'beklemede') {
                return res.send("<script>alert('Bu kuruma zaten istek atmışsın, kurum yöneticisinin yanıtı bekleniyor.'); window.location.href='" + geri + "';</script>");
            }
            // red/cikarildi/kabul olsa bile yeniden aç (manuel istek)
            mevcut.durum = 'beklemede';
            mevcut.istekTarih = new Date();
            mevcut.yanitTarih = null;
            mevcut.yanitlayan = '';
            await mevcut.save();
        } else {
            await new KurumUyelikIstek({
                kullaniciAdi,
                kullaniciRol: k.rol,
                kurumId: kurum._id
            }).save();
        }
        res.send("<script>alert('İsteğin kurum yöneticisine iletildi. Onay bekleniyor.'); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.7: Kurumsal kullanıcı bir bekleyen isteği yanıtlar (kabul/red)
router.post('/kurum/istek-yanitla', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, istekId, yanit } = req.body;
        const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=kurumUyeleri';
        if (!['kabul', 'red'].includes(yanit)) return res.redirect(geri);
        const yanitlayan = await Kullanici.findOne({ kullaniciAdi });
        if (!yanitlayan || yanitlayan.rol !== 'kurumsal' || !yanitlayan.yonettigiKurumId) {
            return res.status(403).send('Yetki yok.');
        }
        const istek = await KurumUyelikIstek.findById(istekId);
        if (!istek) return res.send("<script>alert('İstek bulunamadı.'); window.location.href='" + geri + "';</script>");
        if (String(istek.kurumId) !== String(yanitlayan.yonettigiKurumId)) {
            return res.status(403).send('Bu istek senin kurumuna ait değil.');
        }
        if (istek.durum !== 'beklemede') {
            return res.send("<script>alert('Bu istek daha önce yanıtlanmış.'); window.location.href='" + geri + "';</script>");
        }
        istek.durum = yanit;
        istek.yanitTarih = new Date();
        istek.yanitlayan = kullaniciAdi;
        await istek.save();
        // v4.3.11-3.12: Red durumunda kullanıcının okul beyanı silinir (çıkarma ile aynı).
        // v4.3.12: Şube de silinir. İl/ilçe kalır.
        // Bu sayede reddedilen kullanıcı kurumun okulu/sınıfı adıyla beyanda kalamaz.
        if (yanit === 'red') {
            try {
                await Kullanici.findOneAndUpdate(
                    { kullaniciAdi: istek.kullaniciAdi },
                    { okul: '', sube: '' }
                );
            } catch (e) {
                console.error('[istek-yanitla] red okul/sube temizleme:', e.message);
            }
        }
        // Kabulse, isteyenin bagliKurumId'sini ayarla
        if (yanit === 'kabul') {
            await Kullanici.findOneAndUpdate(
                { kullaniciAdi: istek.kullaniciAdi },
                { bagliKurumId: istek.kurumId }
            );
            // v4.3.11: Eğer onaylanan kullanıcı öğretmen ise — takip ettiği (kabul'lü)
            // ve aynı okulu beyan eden öğrenciler için otomatik 'beklemede' istek
            // oluşur. Kurumsal yönetici her birini ayrı onaylar. (v4.3.10'da kaldırılmıştı,
            // geri getirildi.)
            if (istek.kullaniciRol === 'ogretmen') {
                try {
                    const kurum = await Kurum.findById(istek.kurumId).lean();
                    if (kurum) {
                        const iliskiler = await TakipIliski.find({
                            ogretmenAdi: istek.kullaniciAdi,
                            durum: 'kabul'
                        }, 'ogrenciAdi').lean();
                        if (iliskiler.length > 0) {
                            const ogrAdlar = iliskiler.map(i => i.ogrenciAdi);
                            // v4.3.12: Aday öğrenciler iki yoldan birinde olabilir:
                            //   a) Hâlâ okul=kurum.ad ile beyan etmiş ve bagliKurumId boş
                            //   b) Daha önce bu kuruma istek atıp red/cikarildi olmuş (okul boş)
                            // Adayları geniş tutuyoruz; her birini elden geçiriyoruz.
                            const adaylar = await Kullanici.find({
                                kullaniciAdi: { $in: ogrAdlar },
                                rol: 'ogrenci',
                                bagliKurumId: null
                            }, 'kullaniciAdi okul il ilce').lean();
                            for (const ogr of adaylar) {
                                try {
                                    // v4.3.12: Öğretmen yeniden kuruma katıldığında takip ettiği
                                    // öğrenciler için otomatik istek üretilir. Eski red/cikarildi
                                    // istekleri yeniden 'beklemede'ye çevrilir — öğretmenin
                                    // tekrar başvurusu öğrenciler için yeni bir tetikleyicidir.
                                    const mevcut = await KurumUyelikIstek.findOne({
                                        kullaniciAdi: ogr.kullaniciAdi,
                                        kurumId: kurum._id
                                    });
                                    // Öğrencinin bu kuruma dahil olabilmesi için:
                                    //   a) Mevcut beyanı kurumun okuluyla eşleşiyor olmalı, VEYA
                                    //   b) Daha önce bu kuruma istek atmış olmalı (red/cikarildi)
                                    var beyanEslesiyor = (ogr.okul === kurum.ad && ogr.il === kurum.il && ogr.ilce === kurum.ilce);
                                    if (!beyanEslesiyor && !mevcut) continue;

                                    if (!mevcut) {
                                        await new KurumUyelikIstek({
                                            kullaniciAdi: ogr.kullaniciAdi,
                                            kullaniciRol: 'ogrenci',
                                            kurumId: kurum._id
                                        }).save();
                                    } else if (mevcut.durum !== 'beklemede' && mevcut.durum !== 'kabul') {
                                        // red veya cikarildi → yeniden beklemede yap
                                        mevcut.durum = 'beklemede';
                                        mevcut.istekTarih = new Date();
                                        mevcut.yanitTarih = null;
                                        mevcut.yanitlayan = '';
                                        await mevcut.save();
                                    }
                                } catch (e) {
                                    if (e.code !== 11000) {
                                        console.error('[istek-yanitla] ogrenci istegi:', e.message);
                                    }
                                }
                            }
                        }
                    }
                } catch (e) {
                    console.error('[istek-yanitla] ogrenci toplama:', e.message);
                }
            }
        }
        const mesaj = yanit === 'kabul' ? istek.kullaniciAdi + ' kuruma eklendi.' : 'İstek reddedildi.';
        res.send("<script>alert('" + mesaj + "'); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.7: Kurumsal kullanıcı bir üyeyi kurumdan çıkarır (bagliKurumId temizler)
// v4.3.7-3.10: Kurumsal kullanıcı bir üyeyi kurumdan çıkarır.
// v4.3.10 değişikliği:
//  • Üyenin okul beyanı da silinir (kurumsal yöneticinin onaylamadığı bir kullanıcı,
//    kurumun okul adıyla beyanda bulunmaya devam edemez).
//  • İlgili istek kaydı silinmek yerine durum='cikarildi' olarak güncellenir,
//    böylece kullanıcı tekrar istek atana kadar profile'da neden çıkarıldığı
//    görünür ve lazy fix tekrar istek üretmez.
router.post('/kurum/uye-cikar', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, uyeKullaniciAdi } = req.body;
        const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=kurumUyeleri';
        const yonetici = await Kullanici.findOne({ kullaniciAdi });
        if (!yonetici || yonetici.rol !== 'kurumsal' || !yonetici.yonettigiKurumId) {
            return res.status(403).send('Yetki yok.');
        }
        const uye = await Kullanici.findOne({ kullaniciAdi: uyeKullaniciAdi });
        if (!uye) return res.send("<script>alert('Üye bulunamadı.'); window.location.href='" + geri + "';</script>");
        if (String(uye.bagliKurumId) !== String(yonetici.yonettigiKurumId)) {
            return res.send("<script>alert('Bu üye senin kurumunda değil.'); window.location.href='" + geri + "';</script>");
        }
        // v4.3.10-3.12: Üyenin bagliKurumId temizlenir + okul beyanı silinir.
        // v4.3.12: Şube de silinir (öğrenci sıralamada şubeye girmesin).
        // il/ilçe kalır.
        uye.bagliKurumId = null;
        uye.okul = '';
        uye.sube = '';
        await uye.save();
        // İstek kaydını sil değil, 'cikarildi' olarak işaretle
        await KurumUyelikIstek.findOneAndUpdate(
            { kullaniciAdi: uyeKullaniciAdi, kurumId: yonetici.yonettigiKurumId },
            { durum: 'cikarildi', yanitTarih: new Date(), yanitlayan: kullaniciAdi },
            { upsert: true }
        );
        res.send("<script>alert(\"" + uyeKullaniciAdi + " kurumdan çıkarıldı.\"); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.13: "Eksik istekleri yeniden tara" — kurumsal kullanıcı kuruma uygun olabilecek
// kullanıcılar için bekleyen istek olmayanları yakalar ve istek oluşturur.
//   • O kurumun okul/il/ilçesini beyan etmiş öğretmen+öğrenciler aranır.
//   • Bunlardan henüz kuruma bağlı değil ve hiç istek atılmamış olanlara
//     'beklemede' istek oluşturulur.
//   • 'red'/'cikarildi' olanlar atlanır (kullanıcı manuel istek atmalı).
//   • Mevcut 'beklemede'/'kabul' olanlara dokunulmaz.
router.post('/kurum/yeniden-tara', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi } = req.body;
        const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=kurumUyeleri';
        const yonetici = await Kullanici.findOne({ kullaniciAdi });
        if (!yonetici || yonetici.rol !== 'kurumsal' || !yonetici.yonettigiKurumId) {
            return res.status(403).send('Yetki yok.');
        }
        const kurum = await Kurum.findById(yonetici.yonettigiKurumId).lean();
        if (!kurum) return res.send("<script>alert('Kurum bulunamadı.'); window.location.href='" + geri + "';</script>");
        // O kuruma uyan kullanıcılar (öğretmen + öğrenci), henüz kuruma bağlı olmayanlar
        const adaylar = await Kullanici.find({
            rol: { $in: ['ogretmen', 'ogrenci'] },
            okul: kurum.ad,
            il:   kurum.il,
            ilce: kurum.ilce,
            bagliKurumId: null
        }, 'kullaniciAdi rol').lean();
        let yeniSayi = 0;
        for (const u of adaylar) {
            try {
                const mevcut = await KurumUyelikIstek.findOne({
                    kullaniciAdi: u.kullaniciAdi,
                    kurumId: kurum._id
                });
                if (mevcut) continue; // Hangi durumda olursa olsun dokunma
                await new KurumUyelikIstek({
                    kullaniciAdi: u.kullaniciAdi,
                    kullaniciRol: u.rol,
                    kurumId: kurum._id
                }).save();
                yeniSayi++;
            } catch (e) {
                if (e.code !== 11000) {
                    console.error('[yeniden-tara] istek olusturma:', e.message);
                }
            }
        }
        const mesaj = yeniSayi > 0
            ? yeniSayi + ' yeni bekleyen istek oluşturuldu.'
            : 'Eksik istek bulunamadı. Tüm uygun kullanıcılar zaten taranmış.';
        res.send("<script>alert(\"" + mesaj + "\"); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.20: Sınıfa öğretmen ata.
// Kurumsal yönetici bir sınıfa öğretmen atar. Atanan öğretmen:
//   • KurumSinif.atananOgretmenler dizisine eklenir
//   • O sınıftaki tüm öğrencileri TakipIliski'ye (durum:'kabul', kaynak:'sinif')
//     otomatik takip eder — öğrenci onayı gerekmez.
// Atanabilir öğretmen: kuruma bağlı (onaylı) öğretmen VEYA kurumsal yöneticinin kendisi.
router.post('/kurum/sinif-ogretmen-ata', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, sinifId, ogretmenAdi } = req.body;
        const yonetici = await Kullanici.findOne({ kullaniciAdi });
        if (!yonetici || yonetici.rol !== 'kurumsal' || !yonetici.yonettigiKurumId) {
            return res.status(403).send('Yetki yok.');
        }
        const sinif = await KurumSinif.findById(sinifId);
        if (!sinif) return res.status(404).send('Sınıf bulunamadı.');
        if (String(sinif.kurumId) !== String(yonetici.yonettigiKurumId)) {
            return res.status(403).send('Bu sınıf senin kurumuna ait değil.');
        }
        const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=kurumSinif&sinif=' + sinif.sinif + '&sube=' + encodeURIComponent(sinif.sube);
        // Atanacak öğretmen: kuruma bağlı öğretmen veya yöneticinin kendisi
        const ogr = await Kullanici.findOne({ kullaniciAdi: ogretmenAdi });
        if (!ogr) return res.send("<script>alert('Öğretmen bulunamadı.'); window.location.href='" + geri + "';</script>");
        const kuruma_bagli_ogretmen = (ogr.rol === 'ogretmen' && String(ogr.bagliKurumId) === String(yonetici.yonettigiKurumId));
        const yoneticinin_kendisi = (ogr.kullaniciAdi === yonetici.kullaniciAdi);
        if (!kuruma_bagli_ogretmen && !yoneticinin_kendisi) {
            return res.send("<script>alert('Sadece kuruma bağlı öğretmenler veya kurum yöneticisi atanabilir.'); window.location.href='" + geri + "';</script>");
        }
        // Zaten atanmışsa
        if (sinif.atananOgretmenler.includes(ogretmenAdi)) {
            return res.send("<script>alert('Bu öğretmen zaten bu sınıfa atanmış.'); window.location.href='" + geri + "';</script>");
        }
        sinif.atananOgretmenler.push(ogretmenAdi);
        await sinif.save();
        // O sınıftaki öğrencileri otomatik takibe al (kaynak:'sinif', durum:'kabul')
        const siniftakiler = await Kullanici.find({
            bagliKurumId: yonetici.yonettigiKurumId,
            rol: 'ogrenci',
            sinif: sinif.sinif,
            sube: sinif.sube
        }, 'kullaniciAdi').lean();
        let takipSayi = 0;
        for (const o of siniftakiler) {
            try {
                const mevcut = await TakipIliski.findOne({ ogretmenAdi, ogrenciAdi: o.kullaniciAdi });
                if (mevcut) {
                    // Bireysel takip varsa dokunma; yoksa kabul'e çek
                    if (mevcut.durum !== 'kabul') {
                        mevcut.durum = 'kabul';
                        mevcut.kaynak = 'sinif';
                        mevcut.yanitTarih = new Date();
                        await mevcut.save();
                        takipSayi++;
                    }
                } else {
                    await new TakipIliski({
                        ogretmenAdi,
                        ogrenciAdi: o.kullaniciAdi,
                        isteyenRol: 'ogretmen',
                        durum: 'kabul',
                        kaynak: 'sinif',
                        yanitTarih: new Date()
                    }).save();
                    takipSayi++;
                }
            } catch (e) {
                if (e.code !== 11000) console.error('[sinif-ogretmen-ata] takip:', e.message);
            }
        }
        res.send("<script>alert('" + ogretmenAdi + " sınıfa atandı. " + takipSayi + " öğrenci takibe alındı.'); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.20: Sınıftan öğretmen çıkar.
// Öğretmen KurumSinif.atananOgretmenler'den çıkarılır + o sınıfın öğrencileriyle
// olan 'sinif' kaynaklı takip ilişkileri silinir. 'bireysel' takipler korunur.
router.post('/kurum/sinif-ogretmen-cikar', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, sinifId, ogretmenAdi } = req.body;
        const yonetici = await Kullanici.findOne({ kullaniciAdi });
        if (!yonetici || yonetici.rol !== 'kurumsal' || !yonetici.yonettigiKurumId) {
            return res.status(403).send('Yetki yok.');
        }
        const sinif = await KurumSinif.findById(sinifId);
        if (!sinif) return res.status(404).send('Sınıf bulunamadı.');
        if (String(sinif.kurumId) !== String(yonetici.yonettigiKurumId)) {
            return res.status(403).send('Bu sınıf senin kurumuna ait değil.');
        }
        const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=kurumSinif&sinif=' + sinif.sinif + '&sube=' + encodeURIComponent(sinif.sube);
        sinif.atananOgretmenler = (sinif.atananOgretmenler || []).filter(a => a !== ogretmenAdi);
        await sinif.save();
        // O sınıftaki öğrencilerle 'sinif' kaynaklı takipleri sil
        const siniftakiler = await Kullanici.find({
            bagliKurumId: yonetici.yonettigiKurumId,
            rol: 'ogrenci',
            sinif: sinif.sinif,
            sube: sinif.sube
        }, 'kullaniciAdi').lean();
        const ogrAdlar = siniftakiler.map(o => o.kullaniciAdi);
        let silinen = 0;
        if (ogrAdlar.length > 0) {
            const sonuc = await TakipIliski.deleteMany({
                ogretmenAdi,
                ogrenciAdi: { $in: ogrAdlar },
                kaynak: 'sinif'
            });
            silinen = sonuc.deletedCount || 0;
        }
        res.send("<script>alert('" + ogretmenAdi + " sınıftan çıkarıldı. " + silinen + " sınıf takibi kaldırıldı.'); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.31: Kurum yöneticisi davet linki üretir. Kendi seçtiği tipte
// (öğrenci / öğretmen / veli) sınırsız davet kodu oluşturabilir.
router.post('/kurum/davet-uret', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, tip } = req.body;
        const yonetici = await Kullanici.findOne({ kullaniciAdi });
        // Kurumsal rolü kontrolü — rolListesi'nde 'kurumsal' olmalı
        const kurumsalMi = yonetici && (
            yonetici.rol === 'kurumsal' ||
            (Array.isArray(yonetici.rolListesi) && yonetici.rolListesi.includes('kurumsal'))
        );
        if (!kurumsalMi) {
            return res.status(403).send('Bu işlem için kurum yöneticisi olmalısınız.');
        }
        const gecerliTipler = ['ogrenci', 'ogretmen', 'veli'];
        const secilenTip = gecerliTipler.includes(tip) ? tip : 'ogrenci';
        const { referansKoduUret } = require('./auth');
        await referansKoduUret(kullaniciAdi, 1, secilenTip);
        res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.3.28: Veli davet linki üret. Veli "Yeni davet linki üret" butonuna basar,
// tip:'veli' bir referans kodu oluşur. Bu kodla kaydolan öğrenci, veliyi onaysız
// takibe alır (kayit-yap içinde işlenir).
router.post('/veli/davet-uret', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi } = req.body;
        const veli = await Kullanici.findOne({ kullaniciAdi });
        if (!veli || veli.rol !== 'veli') {
            return res.status(403).send('Yetki yok.');
        }
        const { referansKoduUret } = require('./auth');
        await referansKoduUret(kullaniciAdi, 1, 'veli');
        res.redirect('/panel/' + encodeURIComponent(kullaniciAdi));
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// Şube güncelleme
// v4.3.34: Demo hesabı sınıf seviyesini değiştirir. Soru çözme ekranının
// üstündeki dropdown'dan gelir. Demo o sınıfın sorularını görmeye başlar,
// soru indexi sıfırlanır (ilk sorudan başlar).
router.post('/demo/sinif-degistir', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, sinif } = req.body;
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k || k.rol !== 'demo') {
            return res.status(403).send('Bu işlem yalnızca demo hesabı içindir.');
        }
        if (req.session.kullaniciAdi !== kullaniciAdi) {
            return res.status(403).send('Yetkisiz işlem.');
        }
        const yeniSinif = String(sinif || '').trim();
        if (yeniSinif) {
            k.sinif = yeniSinif;
            await k.save();
        }
        // Sınıf değişince ilk sorudan başla — idx=0
        res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=soru&basla=true&idx=0');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

router.post('/profil/sube-guncelle', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, sube } = req.body;
        await Kullanici.findOneAndUpdate({ kullaniciAdi }, { sube: sube || '' });
        res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

// v4.1.26: Konum (il/ilçe/okul) güncelleme — kayıt formunda opsiyonel olduğu için
// sonradan profilden tamamlanabilir. Sıralama cron'u 05:10'da yeni değerleri yakalar.
// v4.17.14: Panel ici mesaj gonderme (ogrenci/veli). Hatali soru bildirimi de
//   ayni uctan gelir (kaynak='hatali-soru'). Mesajlar admin panelinde gorunur;
//   admin cevap yazinca kullanici kendi panelinde okur.
router.post('/panel/mesaj-gonder', oturumKontrol, async (req, res) => {
    try {
        const Mesaj = require('../models/Mesaj');
        const kullaniciAdi = req.session.kullaniciAdi;
        const k = await Kullanici.findOne({ kullaniciAdi }, 'kullaniciAdi email').lean();
        if (!k) return res.status(403).json({ ok: false });
        const metin = String(req.body.mesaj || '').trim();
        if (!metin) return res.json({ ok: false, hata: 'Mesaj bos olamaz.' });
        const hataMi = req.body.kaynak === 'hatali-soru';
        await new Mesaj({
            adSoyad: kullaniciAdi,
            email: k.email || '-',
            konu: hataMi ? 'Hatali soru bildirimi' : 'Panel mesaji',
            mesaj: metin.slice(0, 4000),
            kullaniciAdi,
            kaynak: hataMi ? 'hatali-soru' : 'panel',
            soruId: req.body.soruId || null,
            soruBilgi: String(req.body.soruBilgi || '').slice(0, 200)
        }).save();
        res.json({ ok: true });
    } catch (e) {
        console.error('[panel mesaj-gonder]', e.message);
        res.status(500).json({ ok: false, hata: e.message });
    }
});

router.post('/profil/konum-guncelle', oturumKontrol, async (req, res) => {
    try {
        const { kullaniciAdi, il, ilce, okul } = req.body;
        // Sadece oturum sahibi kendi profilini güncelleyebilsin
        if (req.session.kullaniciAdi !== kullaniciAdi) {
            return res.status(403).send('Yetkisiz işlem');
        }
        const mevcut = await Kullanici.findOne({ kullaniciAdi }, 'rol sinif il ilce okul konumDegisiklikSinif').lean();
        if (!mevcut) return res.status(404).send('Kullanici bulunamadi');

        // v4.17.10: Konum degisiklik politikasi — SINIF SEVIYESI basina BIR kez.
        //   - Zorunlu alanlardan biri BOSSA: her zaman doldurulabilir (hak harcanmaz).
        //   - Hepsi doluysa: ayni sinif seviyesinde ikinci degisiklik REDDEDILIR.
        //   - Sinif atlatilinca kayitli seviye eskidigi icin hak kendiliginden yenilenir.
        //   (Veli bir okula bagli olmadigi icin onda okul zorunlu degildir.)
        const okulGerekli = (mevcut.rol !== 'veli');
        const bosAlanVar = !String(mevcut.il || '').trim()
            || !String(mevcut.ilce || '').trim()
            || (okulGerekli && !String(mevcut.okul || '').trim());

        if (!bosAlanVar && mevcut.konumDegisiklikSinif != null
            && Number(mevcut.konumDegisiklikSinif) === Number(mevcut.sinif)) {
            return res.send("<script>alert('Konum bilgilerini her sinif seviyesinde yalnizca BIR kez degistirebilirsin. " +
                "Bu seviyede hakkini kullandin; bir ust sinifa gecince yeniden degistirebilirsin. " +
                "Hatali bir bilgi varsa ogretmenine bildir.'); " +
                "location.href='/panel/" + encodeURIComponent(kullaniciAdi) + "?mod=profil';</script>");
        }

        const guncelleme = {};
        if (typeof il   === 'string') guncelleme.il   = il.trim();
        if (typeof ilce === 'string') guncelleme.ilce = ilce.trim();
        if (typeof okul === 'string') guncelleme.okul = okul.trim();
        // Hak yalnizca bilgiler TAMAMLANDIGINDA harcanir; eksik doldurma hak yakmaz
        const sonrasiTam = String(guncelleme.il || mevcut.il || '').trim()
            && String(guncelleme.ilce || mevcut.ilce || '').trim()
            && (!okulGerekli || String(guncelleme.okul || mevcut.okul || '').trim());
        if (sonrasiTam && !bosAlanVar) {
            guncelleme.konumDegisiklikSinif = Number(mevcut.sinif);
            guncelleme.konumDegisiklikTarih = new Date();
        }

        await Kullanici.findOneAndUpdate({ kullaniciAdi }, guncelleme);
        res.redirect('/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil&konum=1');
    } catch (err) { res.status(500).send('Hata: ' + err.message); }
});

router.post('/profil/sifre-degistir', oturumKontrol, async (req, res) => {
    const { kullaniciAdi, eskiSifre, yeniSifre, yeniSifreTekrar } = req.body;
    const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil';
    try {
        if (yeniSifre !== yeniSifreTekrar)
            return res.send("<script>alert('Yeni şifreler uyuşmuyor!'); window.location.href='" + geri + "';</script>");
        if (!yeniSifre || yeniSifre.length < 4)
            return res.send("<script>alert('Yeni şifre en az 4 karakter olmalı.'); window.location.href='" + geri + "';</script>");
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send("Kullanıcı bulunamadı.");
        const bcrypt = require('bcrypt');
        const eslesti = await bcrypt.compare(eskiSifre, k.sifre);
        if (!eslesti)
            return res.send("<script>alert('Eski şifre yanlış!'); window.location.href='" + geri + "';</script>");
        k.sifre = await bcrypt.hash(yeniSifre, 10);
        k.sifreDegistirmeli = false; // v4.17.21-1
        await k.save();
        if (req.session) delete req.session.sifreDegistirmeli;
        res.send("<script>alert('Şifreniz başarıyla değiştirildi.'); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// v4.2.5: Mail değiştirme — 2 adımlı doğrulama akışı
// Adım 1: Kullanıcı yeni mail girer, sistem o mail'e 6 haneli kod gönderir
router.post('/profil/email-degistir-kod-gonder', oturumKontrol, async (req, res) => {
    const { kullaniciAdi, yeniEmail } = req.body;
    const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil';
    try {
        const mail = (yeniEmail || '').trim().toLowerCase();
        if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
            return res.send("<script>alert('Geçerli bir mail adresi girin.'); window.location.href='" + geri + "';</script>");
        }
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send("Kullanıcı bulunamadı.");
        if (k.email && k.email.toLowerCase() === mail) {
            return res.send("<script>alert('Bu zaten mevcut mail adresiniz.'); window.location.href='" + geri + "';</script>");
        }
        // 6 haneli rastgele kod (100000–999999)
        const kod = String(Math.floor(100000 + Math.random() * 900000));
        k.yeniEmailBekleyen = mail;
        k.emailDogrulamaKodu = kod;
        k.emailDogrulamaSonGecerli = new Date(Date.now() + 15 * 60 * 1000); // 15 dk
        await k.save();
        try {
            const { emailDogrulamaKoduGonder } = require('../mailGonder');
            await emailDogrulamaKoduGonder(mail, k.kullaniciAdi, kod);
        } catch (err) {
            console.error('[email-degistir] mail gonderme hatasi:', err.message);
            return res.send("<script>alert('Mail gönderilirken hata oluştu. Mail servisi yapılandırılmamış olabilir.'); window.location.href='" + geri + "';</script>");
        }
        res.send("<script>alert('Doğrulama kodu " + mail + " adresine gönderildi. 15 dakika içinde girin.'); window.location.href='" + geri + "#email-dogrulama';</script>");
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// Adım 2: Kullanıcı kodu girer, doğruysa email kalıcı değişir
router.post('/profil/email-degistir-kod-dogrula', oturumKontrol, async (req, res) => {
    const { kullaniciAdi, kod } = req.body;
    const geri = '/panel/' + encodeURIComponent(kullaniciAdi) + '?mod=profil';
    try {
        const k = await Kullanici.findOne({ kullaniciAdi });
        if (!k) return res.status(404).send("Kullanıcı bulunamadı.");
        if (!k.yeniEmailBekleyen || !k.emailDogrulamaKodu) {
            return res.send("<script>alert('Bekleyen mail değiştirme isteği yok.'); window.location.href='" + geri + "';</script>");
        }
        if (!k.emailDogrulamaSonGecerli || new Date() > new Date(k.emailDogrulamaSonGecerli)) {
            k.yeniEmailBekleyen = '';
            k.emailDogrulamaKodu = '';
            k.emailDogrulamaSonGecerli = null;
            await k.save();
            return res.send("<script>alert('Kodun süresi dolmuş. Tekrar isteyin.'); window.location.href='" + geri + "';</script>");
        }
        if (String(kod || '').trim() !== String(k.emailDogrulamaKodu)) {
            return res.send("<script>alert('Kod yanlış. Tekrar deneyin.'); window.location.href='" + geri + "#email-dogrulama';</script>");
        }
        // Başarılı — yeni maili kalıcı kaydet, geçici alanları temizle
        k.email = k.yeniEmailBekleyen;
        k.yeniEmailBekleyen = '';
        k.emailDogrulamaKodu = '';
        k.emailDogrulamaSonGecerli = null;
        await k.save();
        res.send("<script>alert('Mail adresiniz başarıyla güncellendi.'); window.location.href='" + geri + "';</script>");
    } catch (err) { res.status(500).send("Hata: " + err.message); }
});

// Davet linki kopyalandı bildirimi (sadece kodun sahibi işaretleyebilir)
router.post('/referans-kopyalandi', async (req, res) => {
    console.log('[referans-kopyalandi] istek geldi:', { kod: req.body && req.body.kod, kullanici: req.session && req.session.kullaniciAdi });
    if (!req.session || !req.session.kullaniciAdi) {
        console.warn('[referans-kopyalandi] oturum yok → 401');
        return res.status(401).json({ ok: false, hata: 'oturum_yok' });
    }
    try {
        const kod = (req.body.kod || '').trim();
        if (!kod) {
            console.warn('[referans-kopyalandi] kod boş → 400');
            return res.status(400).json({ ok: false, hata: 'kod_bos' });
        }
        const ref = await ReferansKodu.findOne({ kod, olusturan: req.session.kullaniciAdi });
        if (!ref) {
            console.warn('[referans-kopyalandi] kod bulunamadı → 404 |', kod, '|', req.session.kullaniciAdi);
            return res.status(404).json({ ok: false, hata: 'kod_bulunamadi' });
        }
        if (!ref.kopyalandi) {
            ref.kopyalandi = true;
            ref.kopyalanmaTarih = new Date();
            await ref.save();
            console.log('[referans-kopyalandi] kalıcı işaretlendi:', kod);
        } else {
            console.log('[referans-kopyalandi] zaten işaretliydi:', kod);
        }
        res.json({ ok: true });
    } catch (err) {
        console.error('[referans-kopyalandi] hata:', err && err.stack || err);
        res.status(500).json({ ok: false, hata: err.message });
    }
});

module.exports = router;