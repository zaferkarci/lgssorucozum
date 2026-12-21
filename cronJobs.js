// Günlük cron job — her gün 05:10 (Europe/Istanbul) çalışır
// Sorunun istatistiklerini CevapKaydi'dan yeniden hesaplar, kullanıcı puanlarını yeni zorluklarla günceller

const Soru = require('./models/Soru');
const Kullanici = require('./models/Kullanici');
const CevapKaydi = require('./models/CevapKaydi');
const Ayar = require('./models/Ayar');
const { lgsAgirlikliOrtalama } = require('./services/lgsOrtalama');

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
    if (sure <= 30) return 1;
    if (sure <= 60) return 2;
    if (sure <= 120) return 3;
    if (sure <= 180) return 4;
    return 5;
}

// --- Adım 1: Soru istatistiklerini CevapKaydi'lardan yeniden hesapla ---
async function soruIstatistikHesapla() {
    const tumSorular = await Soru.find({});
    const MINIMUM_COZUM = 5;

    for (const s of tumSorular) {
        // v4.4.0: ikinciKezMi true olan kayıtlar (geçilip sonra çözülmüş)
        // sorunun istatistiklerini bozar (ezber etkisi: daha hızlı, daha doğru).
        // Bu yüzden soru istatistik hesabında dışlanır.
        const kayitlar = await CevapKaydi.find({ soruId: s._id, ikinciKezMi: { $ne: true } }).lean();

        if (kayitlar.length === 0) {
            s.cozulmeSayisi = 0;
            s.dogruSayisi = 0;
            s.ortalamaSure = 0;
            s.cozumSureleriTum = [];
            s.dogruCevapSureleri = [];
            s.zorlukKatsayisi = 3;
            s.hamPuan = null;
            await s.save();
            continue;
        }

        const tumSureler = kayitlar.map(k => k.sure);
        const dogruKayitlar = kayitlar.filter(k => k.dogruMu);
        const dogruSureler = dogruKayitlar.map(k => k.sure);

        s.cozulmeSayisi = kayitlar.length;
        s.dogruSayisi = dogruKayitlar.length;
        s.ortalamaSure = tumSureler.reduce((a,b) => a+b, 0) / tumSureler.length;
        s.cozumSureleriTum = tumSureler;
        s.dogruCevapSureleri = dogruSureler;

        // Zorluk katsayısı hesabı
        let Z_final = 3;
        if (s.cozulmeSayisi > 0) {
            const dogruOrani = s.dogruSayisi / s.cozulmeSayisi;
            const D = dogruOraniKademesi(dogruOrani);
            const S = dogruSureler.length > 0
                ? dogruSureler.reduce((acc, sure) => acc + sureKademesi(sure), 0) / dogruSureler.length
                : 3;
            const sigma = stdSapma(dogruSureler);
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

// v4.17.19-1: Yukaridaki kullaniciPuanHesapla icindeki dogru-cevap formulunun BIREBIR
//   kopyasi (yalniz sinif atlatma oncesi kayitlar icin kullanilir). Formul degisirse
//   burayi, kullaniciPuanHesapla'yi ve routes/panel.js /cevap'i birlikte guncelle.
function _cronPuan(s, sure) {
    const T_ref = s.ortalamaSure || 60;
    const T_ogr = sure || T_ref;
    const T_min = 10;
    const T_ogr_eff = Math.max(T_ogr, T_min);
    const logHiz = Math.log2(1 + (T_ref / T_ogr_eff));
    const logMax = Math.log2(1 + (T_ref / T_min)) || 1;
    const hizBileseni = logMax * Math.tanh(logHiz / logMax);
    const Z_katsayi = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
    const sigmaSure = stdSapma(s.cozumSureleriTum || []);
    const GE = 0.02 + 0.08 * Math.min(sigmaSure / (T_ref || 1), 1);
    const p = Math.max(Z_katsayi * T_ref * hizBileseni * GE, 0);
    return Math.round(p * 10000) / 10000;
}

// --- Adım 2: Her kullanıcının puanını yeni zorluklara göre yeniden hesapla ---
async function kullaniciPuanHesapla() {
    // v4.16.38: Olceklenme — tum sorular TEK sorguda Map'e; her cevapta ayri
    //   Soru.findById YOK. CevapKaydi puan guncellemeleri bulkWrite ile toplu (500'luk).
    const _soruDocs = await Soru.find({}, 'ders ortalamaSure zorlukKatsayisi cozumSureleriTum').lean();
    const soruMap = new Map(_soruDocs.map(sd => [String(sd._id), sd]));
    let _cevapOps = [];
    const _flushCevap = async () => { if (_cevapOps.length) { await CevapKaydi.bulkWrite(_cevapOps, { ordered: false }); _cevapOps = []; } };

    const tumKullanicilar = await Kullanici.find({});

    for (const k of tumKullanicilar) {
        // v4.16.44: Sınıf atlatma sonrası kişisel istatistikler yalnız o tarihten
        //   SONRAKİ cevaplardan hesaplanır. Eski cevaplar silinmez, soru istatistik
        //   hesabını (aşağıdaki soruIstatistikHesapla/hamPuanHesapla) etkilemeye devam eder.
        const _kisiselBaslangic = k.sonSinifAtlamaTarihi || new Date(0);
        const kayitlar = await CevapKaydi.find({ kullaniciAdi: k.kullaniciAdi, tarih: { $gte: _kisiselBaslangic } }).sort({ tarih: 1 }).lean();

        let toplamPuan = 0;
        let toplamSure = 0;
        const dersMap = {};

        for (const kayit of kayitlar) {
            const s = soruMap.get(String(kayit.soruId));
            if (!s) continue;

            toplamSure += kayit.sure || 0;

            const dersAdi = s.ders || 'Diğer';
            if (!dersMap[dersAdi]) {
                dersMap[dersAdi] = { ders: dersAdi, toplamPuan: 0, soruSayisi: 0, toplamSure: 0 };
            }
            dersMap[dersAdi].soruSayisi += 1;
            dersMap[dersAdi].toplamSure += kayit.sure || 0;

            if (kayit.dogruMu) {
                let kazanilanPuan;
                // v4.4.1: ikinciKezMi olan kayıtlar /cevap anında doğru
                // hesaplanmıştır (1/5^gecisSayisi formülüyle). Cron bunları
                // yeniden hesaplamaz, kayıttaki değeri kullanır.
                // Yeniden hesaplasaydı gecisSayisi bilgisi gerekirdi ama o
                // bilgi /gec endpoint'inde anlık tüketilip silindi.
                if (kayit.ikinciKezMi) {
                    kazanilanPuan = kayit.kazanilanPuan || 0;
                } else {
                    // v4.3.50: Puan hesabında Z artık sorunun cron Z'sinden gelir
                    // (s.zorlukKatsayisi). Tüm öğrenciler aynı soruda aynı Z alır,
                    // tek fark süre bileşeni. İlk-son çözen ayrımı kalkar.
                    // Cron her gün Z'yi yeniden hesapladığı için puanlar da o
                    // güncel Z'ye göre yeniden çıkar.
                    const T_ref = s.ortalamaSure || 60;
                    const T_ogr = kayit.sure || T_ref;
                    const T_min = 10;
                    // v4.5.4: Alt sınır clamp (panel.js ile birebir aynı).
                    // 10 sn ve altı = 10 sn (tavan puan). Gündüz-gece tutarlılığı.
                    const T_ogr_eff = Math.max(T_ogr, T_min);
                    const logHiz = Math.log2(1 + (T_ref / T_ogr_eff));
                    const logMax = Math.log2(1 + (T_ref / T_min)) || 1;
                    const hizBileseni = logMax * Math.tanh(logHiz / logMax);
                    const Z_katsayi = (typeof s.zorlukKatsayisi === 'number') ? s.zorlukKatsayisi : 3;
                    const sigmaSure = stdSapma(s.cozumSureleriTum || []);
                    const GE = 0.02 + 0.08 * Math.min(sigmaSure / (T_ref || 1), 1);
                    kazanilanPuan = Math.max(Z_katsayi * T_ref * hizBileseni * GE, 0);
                    // v4.4.1: 4 basamağa yuvarla, yuvarlama yok yerine
                    kazanilanPuan = Math.round(kazanilanPuan * 10000) / 10000;
                }

                toplamPuan += kazanilanPuan;
                dersMap[dersAdi].toplamPuan += kazanilanPuan;

                // CevapKaydi'na yeni puanı yaz (istatistik tablosunun toplamla eşleşmesi için)
                if (kayit.kazanilanPuan !== kazanilanPuan) {
                    _cevapOps.push({ updateOne: { filter: { _id: kayit._id }, update: { $set: { kazanilanPuan: kazanilanPuan } } } });
                    if (_cevapOps.length >= 500) await _flushCevap();
                }
            } else if (kayit.kazanilanPuan && kayit.kazanilanPuan !== 0) {
                // Yanlış cevaplarda puan 0 olmalı (eski hatalı kayıtları temizle)
                _cevapOps.push({ updateOne: { filter: { _id: kayit._id }, update: { $set: { kazanilanPuan: 0 } } } });
                if (_cevapOps.length >= 500) await _flushCevap();
            }
        }

        // v4.17.19-1: Sinif atlatma ONCESI dogru kayitlarin kazanilanPuan'i da guncel Z ile
        //   yenilenir. Bu kayitlar KISISEL puana (toplamPuan/dersMap) EKLENMEZ — yalniz admin
        //   cozum tablolari ve sorunun hamPuan ortalamasi (hamPuanHesapla tum dogru kayitlari
        //   toplar) eski Z'den kalan degerlerle bozulmasin diye. ikinciKezMi kayitlara dokunulmaz.
        if (k.sonSinifAtlamaTarihi) {
            const eskiKayitlar = await CevapKaydi.find(
                { kullaniciAdi: k.kullaniciAdi, tarih: { $lt: k.sonSinifAtlamaTarihi } },
                'soruId dogruMu sure kazanilanPuan ikinciKezMi'
            ).lean();
            for (const kayit of eskiKayitlar) {
                if (!kayit.dogruMu) {
                    if (kayit.kazanilanPuan && kayit.kazanilanPuan !== 0) {
                        _cevapOps.push({ updateOne: { filter: { _id: kayit._id }, update: { $set: { kazanilanPuan: 0 } } } });
                        if (_cevapOps.length >= 500) await _flushCevap();
                    }
                    continue;
                }
                if (kayit.ikinciKezMi) continue;
                const s = soruMap.get(String(kayit.soruId));
                if (!s) continue;
                const yeniPuan = _cronPuan(s, kayit.sure);
                if (kayit.kazanilanPuan !== yeniPuan) {
                    _cevapOps.push({ updateOne: { filter: { _id: kayit._id }, update: { $set: { kazanilanPuan: yeniPuan } } } });
                    if (_cevapOps.length >= 500) await _flushCevap();
                }
            }
        }

        k.puan = toplamPuan;
        k.toplamSure = toplamSure;
        k.soruIndex = kayitlar.length;
        k.dersPuanlari = Object.values(dersMap);
        k.markModified('dersPuanlari');
        await k.save();
    }
    await _flushCevap();
}

// --- Adım 3: Sorunun ham puan ortalamasını yeniden hesapla ---
async function hamPuanHesapla() {
    const tumSorular = await Soru.find({});
    for (const s of tumSorular) {
        // v4.4.0: ikinciKezMi olan kayıtlar sorunun ham puanına etki etmez
        const dogruKayitlar = await CevapKaydi.find({ soruId: s._id, dogruMu: true, ikinciKezMi: { $ne: true } }).lean();
        if (dogruKayitlar.length === 0) {
            s.hamPuan = null;
        } else {
            const toplam = dogruKayitlar.reduce((acc, k) => acc + (k.kazanilanPuan || 0), 0);
            s.hamPuan = toplam / dogruKayitlar.length;
        }
        await s.save();
    }
}

// --- Adım 4: Sıralama cache'ini hesapla ve her kullanıcıya yaz ---
async function siralamaCacheHesapla() {
    const tumKullanicilar = await Kullanici.find({});
    const MIN_SORU = 10;
    // v4.3.65: LGS ağırlıklı ortalama hesabı services/lgsOrtalama.js'e taşındı.
    // Cron, panel.js, takip.js ve EJS şablonları aynı kaynağı kullanır.
    // Ders bazlı 5 soru nitelik şartı modül içinde uygulanır.

    function toplamSoru(u) {
        return (u.dersPuanlari || []).reduce((t,d) => t + (d.soruSayisi||0), 0);
    }

    // v4.16.40: 30 GÜNLÜK ORTALAMA EŞİĞİ — Sistem>Ayarlar'dan. Bu değer ve altında
    //   30 günlük ortalamaya sahip öğrenciler sıralamalarda GÖSTERİLMEZ.
    //   esik < 0  => filtre KAPALI (varsayılan; kimse çıkarılmaz).
    //   30 günlük ortalama = son 30 gün soru sayısı / bölen (bölen=min(30,üyelik günü)),
    //   gunlukHedef.js ile aynı formül. v4.16.57: analiz cevapları DA sayılır
    //   (her çözüm aktiflik sayılır) — kart ile sıralama aynı ortalamayı kullanır.
    //   TEK aggregate — ölçeklenir.
    let esik30 = -1;
    try {
        const _a = await Ayar.findOne({ anahtar: 'siralama_min_ort30' }).lean();
        if (_a && typeof _a.deger === 'number') esik30 = _a.deger;
    } catch (e) { esik30 = -1; }
    const _d30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    let _son30Map = new Map();
    if (esik30 >= 0) {
        const _agg = await CevapKaydi.aggregate([
            { $match: { tarih: { $gte: _d30 } } },
            { $group: { _id: '$kullaniciAdi', n: { $sum: 1 } } }
        ]);
        _son30Map = new Map(_agg.map(x => [x._id, x.n]));
    }
    function son30Ort(u) {
        const n = _son30Map.get(u.kullaniciAdi) || 0;
        let bolen = 30;
        try {
            if (u._id && typeof u._id.getTimestamp === 'function') {
                const gun = Math.ceil((Date.now() - u._id.getTimestamp().getTime()) / (24 * 60 * 60 * 1000));
                bolen = Math.min(30, Math.max(1, gun));
            }
        } catch (e) {}
        return n / bolen;
    }

    // Her kullanıcı için ortalamaları + nitelik bilgisi önden hesapla (O(n))
    const uMap = tumKullanicilar.map(u => ({
        u,
        // ortTop adı geriye dönük uyumluluk için korundu (kod genelinde 'ortTop'
        // diye geçiyor), ama içeriği LGS ağırlıklı ortalama.
        ortTop: lgsAgirlikliOrtalama(u.dersPuanlari || []),
        toplamSoru: toplamSoru(u),
        nitelikli: (toplamSoru(u) >= MIN_SORU) && (esik30 < 0 || son30Ort(u) > esik30),
        son30Yeterli: (esik30 < 0 || son30Ort(u) > esik30),
        dersOrt: {},
        dersSoruSayisi: {}
    }));

    // v4.17.22: SIRALAMA PAYDASI — "x / N" gosteriminde N artik o kapsamdaki (ayni sinif
    //   seviyesindeki) TUM KAYITLI OGRENCILERDIR; 10 soru barajini gecmeyenler de sayilir.
    //   Ornek: 46 kayitli 5. sinif, 3'u barajı gecmis -> 1/46, 2/46, 3/46; digerleri — / 46.
    //   Siralamaya giren ogrenci-disi hesaplar (ogretmen vb. 10+ soru cozduyse) da paydaya
    //   eklenir ki sira hicbir zaman paydayi asmasin.
    uMap.forEach(x => { x.ogrenci = (x.u.rol === 'ogrenci'); });

    // Ders bazlı ortalamaları da önden hesapla
    const tumDersler = [...new Set(tumKullanicilar.flatMap(u => (u.dersPuanlari||[]).map(d => d.ders)))];
    for (const obj of uMap) {
        for (const dersAdi of tumDersler) {
            const d = (obj.u.dersPuanlari||[]).find(x => x.ders === dersAdi);
            obj.dersOrt[dersAdi] = (d && d.soruSayisi > 0) ? d.toplamPuan / d.soruSayisi : 0;
            obj.dersSoruSayisi[dersAdi] = d ? (d.soruSayisi||0) : 0;
        }
    }

    // v4.3.54: Tüm sıralamalar SINIF SEVİYESİNE göre filtreli.
    // 8. sınıf öğrencisi 6. sınıflarla aynı listede sıralanmaz.
    // turkiyeListesi sınıf bazlı — her sınıf için ayrı liste.
    const turkiyeListeleriPerSinif = {}; // { '6': [...], '7': [...], '8': [...] }
    uMap.forEach(x => {
        const s = String(Number(x.u.sinif) || '');
        if (!turkiyeListeleriPerSinif[s]) turkiyeListeleriPerSinif[s] = [];
        if (x.nitelikli) turkiyeListeleriPerSinif[s].push(x);
    });
    Object.keys(turkiyeListeleriPerSinif).forEach(s => {
        turkiyeListeleriPerSinif[s].sort((a, b) => b.ortTop - a.ortTop);
    });
    // v4.17.22: Turkiye paydasi (sinif seviyesi bazli kayitli ogrenci sayisi)
    const turkiyePaydaPerSinif = {};
    uMap.forEach(x => {
        if (!(x.ogrenci || x.nitelikli)) return;
        const s = String(Number(x.u.sinif) || '');
        turkiyePaydaPerSinif[s] = (turkiyePaydaPerSinif[s] || 0) + 1;
    });

    const dersTurkiyeListeleriPerSinif = {}; // { dersAdi: { '6': [...], '7': [...] } }
    const dersTurkiyePaydaPerSinif = {};     // v4.17.22: { dersAdi: { '6': n, ... } }
    for (const dersAdi of tumDersler) {
        dersTurkiyeListeleriPerSinif[dersAdi] = {};
        dersTurkiyePaydaPerSinif[dersAdi] = {};
        uMap.forEach(x => {
            const s = String(Number(x.u.sinif) || '');
            if (!dersTurkiyeListeleriPerSinif[dersAdi][s]) dersTurkiyeListeleriPerSinif[dersAdi][s] = [];
            const dersNit = x.dersSoruSayisi[dersAdi] >= MIN_SORU && x.son30Yeterli;
            if (dersNit) {
                dersTurkiyeListeleriPerSinif[dersAdi][s].push(x);
            }
            if (x.ogrenci || dersNit) dersTurkiyePaydaPerSinif[dersAdi][s] = (dersTurkiyePaydaPerSinif[dersAdi][s] || 0) + 1;
        });
        Object.keys(dersTurkiyeListeleriPerSinif[dersAdi]).forEach(s => {
            dersTurkiyeListeleriPerSinif[dersAdi][s].sort((a, b) => b.dersOrt[dersAdi] - a.dersOrt[dersAdi]);
        });
    }

    // Her kullanıcıya kendi sırasını yaz
    // v4.3.59: Karşılaştırma alanları (il, ilce, okul, sube) ön-normalize edilir
    // (trim + lowercase + tek boşluk) — küçük harf/boşluk farkları artık eşleşmeyi
    // engellemiyor. Veritabanı kaydı değiştirilmez, sadece karşılaştırma anında.
    function normStr(v) {
        if (v === null || v === undefined) return '';
        return String(v).trim().toLowerCase().replace(/\s+/g, ' ');
    }
    for (const obj of uMap) {
        const u = obj.u;
        const uSinif = Number(u.sinif);
        // v4.16.44: Mezun (sınıf 13) — yalnız Türkiye sıralamasına (kendi arasında,
        //   sınıf bazlı gruplama zaten bunu sağlıyor) tabi; il/ilçe/okul/sınıf'ta GÖSTERİLMEZ.
        const uMezun = (uSinif === 13);
        const uIl    = normStr(u.il);
        const uIlce  = normStr(u.ilce);
        const uOkul  = normStr(u.okul);
        const uSube  = normStr(u.sube);
        const ayniIl    = uMap.filter(x => normStr(x.u.il)   === uIl   && Number(x.u.sinif) === uSinif);
        const ayniIlce  = uMap.filter(x => normStr(x.u.ilce) === uIlce && Number(x.u.sinif) === uSinif);
        const ayniOkul  = uMap.filter(x => normStr(x.u.okul) === uOkul && Number(x.u.sinif) === uSinif);
        const ayniSinif = uMap.filter(x => normStr(x.u.okul) === uOkul && Number(x.u.sinif) === uSinif && (uSube ? normStr(x.u.sube) === uSube : true));

        const turkiyeListesiSinif = turkiyeListeleriPerSinif[String(uSinif)] || [];

        // Genel sıralama listeleri (nitelikli filtreli)
        const ilNitelikli    = ayniIl.filter(x => x.nitelikli);
        const ilceNitelikli  = ayniIlce.filter(x => x.nitelikli);
        const okulNitelikli  = ayniOkul.filter(x => x.nitelikli);
        const sinifNitelikli = ayniSinif.filter(x => x.nitelikli);

        const genel = {
            turkiye: obj.nitelikli ? turkiyeListesiSinif.findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
            il:      (obj.nitelikli && !uMezun) ? [...ilNitelikli].sort((a,b) => b.ortTop - a.ortTop).findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
            ilce:    (obj.nitelikli && !uMezun) ? [...ilceNitelikli].sort((a,b) => b.ortTop - a.ortTop).findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
            okul:    (obj.nitelikli && !uMezun) ? [...okulNitelikli].sort((a,b) => b.ortTop - a.ortTop).findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
            sinif:   (obj.nitelikli && !uMezun) ? [...sinifNitelikli].sort((a,b) => b.ortTop - a.ortTop).findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
            // v4.17.22: payda = kapsamdaki tum kayitli ogrenciler (baraji gecmeyenler dahil)
            toplamKullanici: turkiyePaydaPerSinif[String(uSinif)] || 0,
            ilKullanici:     ayniIl.filter(x => x.ogrenci || x.nitelikli).length,
            ilceKullanici:   ayniIlce.filter(x => x.ogrenci || x.nitelikli).length,
            okulKullanici:   ayniOkul.filter(x => x.ogrenci || x.nitelikli).length,
            sinifKullanici:  ayniSinif.filter(x => x.ogrenci || x.nitelikli).length,
            nitelikli:       obj.nitelikli,
            kullaniciSoruSayisi: obj.toplamSoru,
            minSoru:         MIN_SORU
        };

        const dersSiralamalari = {};
        for (const dersAdi of tumDersler) {
            const kDersNitelikli = obj.dersSoruSayisi[dersAdi] >= MIN_SORU && obj.son30Yeterli;
            const dersList     = dersTurkiyeListeleriPerSinif[dersAdi][String(uSinif)] || [];
            const dersIlList    = ayniIl.filter(x => x.dersSoruSayisi[dersAdi] >= MIN_SORU && x.son30Yeterli).sort((a,b) => b.dersOrt[dersAdi] - a.dersOrt[dersAdi]);
            const dersIlceList  = ayniIlce.filter(x => x.dersSoruSayisi[dersAdi] >= MIN_SORU && x.son30Yeterli).sort((a,b) => b.dersOrt[dersAdi] - a.dersOrt[dersAdi]);
            const dersOkulList  = ayniOkul.filter(x => x.dersSoruSayisi[dersAdi] >= MIN_SORU && x.son30Yeterli).sort((a,b) => b.dersOrt[dersAdi] - a.dersOrt[dersAdi]);
            const dersSinifList = ayniSinif.filter(x => x.dersSoruSayisi[dersAdi] >= MIN_SORU && x.son30Yeterli).sort((a,b) => b.dersOrt[dersAdi] - a.dersOrt[dersAdi]);
            // v4.17.22: ders paydasi da kapsamdaki tum kayitli ogrenciler
            const dersPayda = x => x.ogrenci || (x.dersSoruSayisi[dersAdi] >= MIN_SORU && x.son30Yeterli);

            dersSiralamalari[dersAdi] = {
                turkiye: kDersNitelikli ? dersList.findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
                il:      (kDersNitelikli && !uMezun) ? dersIlList.findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
                ilce:    (kDersNitelikli && !uMezun) ? dersIlceList.findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
                okul:    (kDersNitelikli && !uMezun) ? dersOkulList.findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
                sinif:   (kDersNitelikli && !uMezun) ? dersSinifList.findIndex(x => String(x.u._id) === String(u._id)) + 1 : 0,
                toplamKullanici: dersTurkiyePaydaPerSinif[dersAdi][String(uSinif)] || 0,
                ilKullanici:     ayniIl.filter(dersPayda).length,
                ilceKullanici:   ayniIlce.filter(dersPayda).length,
                okulKullanici:   ayniOkul.filter(dersPayda).length,
                sinifKullanici:  ayniSinif.filter(dersPayda).length,
                nitelikli:       kDersNitelikli,
                kullaniciSoruSayisi: obj.dersSoruSayisi[dersAdi]
            };
        }

        u.siralamaCache = { ...genel, dersSiralamalari };
        u.siralamaCacheTarih = new Date();
        u.markModified('siralamaCache');
        await u.save();
    }
}

// --- Ana fonksiyon ---
async function gunlukHesapla() {
    console.log('🔄 Günlük hesaplama başladı:', new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }));
    try {
        await soruIstatistikHesapla();
        console.log('  ✅ Soru istatistikleri güncellendi');
        await kullaniciPuanHesapla();
        console.log('  ✅ Kullanıcı puanları güncellendi');
        await hamPuanHesapla();
        console.log('  ✅ Ham puan ortalamaları güncellendi');
        await siralamaCacheHesapla();
        console.log('  ✅ Sıralama cache güncellendi');
        // v5.0.9.2: egzersiz zorlugu — ayri hesap; hata verirse yukaridakileri etkilemez
        try {
            const ez = await require('./services/egzersizZorluk').egzersizZorlukHesapla();
            console.log('  ✅ Egzersiz zorlukları güncellendi (' + ez.guncellenen + ' madde)');
        } catch (e) { console.error('  ❌ Egzersiz zorluk hesabı:', e.message); }
        console.log('✅ Günlük hesaplama tamamlandı');
    } catch (err) {
        console.error('❌ Günlük hesaplama hatası:', err.message);
    }
}

module.exports = { gunlukHesapla };
