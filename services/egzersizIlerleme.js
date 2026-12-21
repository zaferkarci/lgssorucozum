// services/egzersizIlerleme.js — v5.0.9.3: EGZERSIZ ILERLEMESI (tam ogrenme mantigi)
//   Sira: 1. sinif → 2. sinif → ... (ogrencinin kendi sinifina bakilmaz).
//         Sinif icinde konular ADMIN'IN EKLEDIGI SIRAYLA (konunun ilk maddesinin eklenme zamani = konunun yeri).
//         Konu icinde maddeler kolaydan zora (hesaplanan zorluk, yoksa baslangic kademesi), sonra eklenme sirasi.
//   Konu gecme: o konudaki SON 20 cevapta tam dogru orani >= %85 (en az 20 cevap) — ya da konunun butun maddeleri
//         tam dogru yapilmissa (konuda 20'den az madde olabilir). Hesap her istekte yeniden yapilir (kayit tutulmaz):
//         - Gecilmis bir konuya, ogrencinin o konudaki son cevabindan SONRA yeni madde eklenirse once o yeni madde gelir.
//         - Alt sinifa yeni konu eklenirse (ör. 7. sinif seviyesindeki ogrenci icin 1. sinif konusu) ilk o gelir.
//   Sinif atlatma: yalniz Kullanici.sonSinifAtlamaTarihi'nden SONRAKI cevaplar sayilir → ogrenci 1. sinifin ilk
//         konusundan yeniden baslar, cozdugu maddeler yeniden gelir ve ilk tam dogrularda yeniden altin kazanir.
const Egzersiz = require('../models/Egzersiz');
const EgzersizKaydi = require('../models/EgzersizKaydi');

const SON_N = 20;
const ESIK = 0.85;

function sinifNo(s) { const n = parseInt(s, 10); return Number.isFinite(n) ? n : 99; }
function zaman(t) { return t ? new Date(t).getTime() : 0; }
function etkinZorluk(m) { return (typeof m.zorluk === 'number') ? m.zorluk : (m.baslangicKademe || 1); }
function maddeSira(a, b) { return (etkinZorluk(a) - etkinZorluk(b)) || (zaman(a.olusturma) - zaman(b.olusturma)); }

// Konu sirasi: tumMaddeler (taslak dahil, konunun yerini ilk eklenen maddesi belirler)
function konuSirasi(tumMaddeler) {
    const ilk = {};
    tumMaddeler.forEach(m => {
        const anahtar = String(m.sinif) + '||' + (m.konu || '');
        const t = zaman(m.olusturma);
        if (!(anahtar in ilk) || t < ilk[anahtar].t) ilk[anahtar] = { t, sinif: String(m.sinif), konu: m.konu || '' };
    });
    return Object.keys(ilk).sort((a, b) => (sinifNo(ilk[a].sinif) - sinifNo(ilk[b].sinif)) || (ilk[a].t - ilk[b].t))
        .map(a => ({ anahtar: a, sinif: ilk[a].sinif, konu: ilk[a].konu }));
}

// Saf hesap. yayinda: yayindaki maddeler; tum: butun maddeler (sira icin); kayitlar: baslangictan sonraki cevaplar
// Doner: { madde, konu: {sinif, konu, n, son20, oran, gerekli}, tamamlananKonu, toplamKonu } ; madde null = hepsi bitti
function ilerlemeHesapla(yayinda, tum, kayitlar) {
    const sira = konuSirasi(tum);
    const grup = {};
    yayinda.forEach(m => { const a = String(m.sinif) + '||' + (m.konu || ''); (grup[a] = grup[a] || []).push(m); });
    const kayitMadde = {};
    kayitlar.slice().sort((a, b) => zaman(a.tarih) - zaman(b.tarih)).forEach(k => { (kayitMadde[String(k.egzersizId)] = kayitMadde[String(k.egzersizId)] || []).push(k); });
    let tamamlanan = 0, toplam = 0;
    for (const s of sira) {
        const M = (grup[s.anahtar] || []).slice().sort(maddeSira);
        if (!M.length) continue;
        toplam++;
        const cevaplar = [].concat(...M.map(m => kayitMadde[String(m._id)] || [])).sort((a, b) => zaman(a.tarih) - zaman(b.tarih));
        const tam = new Set(), son = {};
        cevaplar.forEach(c => { const id = String(c.egzersizId); if (c.tamDogru) tam.add(id); son[id] = zaman(c.tarih); });
        const sonN = cevaplar.slice(-SON_N);
        const oran = sonN.length ? sonN.filter(c => c.tamDogru).length / sonN.length : 0;
        const hepsiTam = M.every(m => tam.has(String(m._id)));
        const gecti = (cevaplar.length >= SON_N && oran >= ESIK) || hepsiTam;
        const sonCevap = cevaplar.length ? zaman(cevaplar[cevaplar.length - 1].tarih) : 0;
        const yeni = M.filter(m => !son[String(m._id)] && sonCevap && zaman(m.olusturma) > sonCevap);
        const konuBilgi = { sinif: s.sinif, konu: s.konu, n: cevaplar.length, son20: sonN.length, oran: Math.round(oran * 100), gerekli: Math.round(ESIK * 100), gecti };
        if (gecti && !yeni.length) { tamamlanan++; continue; }
        let madde = yeni[0] || M.find(m => !son[String(m._id)]);
        if (!madde) madde = M.filter(m => !tam.has(String(m._id))).sort((a, b) => (son[String(a._id)] - son[String(b._id)]) || maddeSira(a, b))[0];
        if (!madde) madde = M.slice().sort((a, b) => son[String(a._id)] - son[String(b._id)])[0]; // (guvenlik) en eski
        return { madde, konu: konuBilgi, tamamlananKonu: tamamlanan, toplamKonu: sira.length };
    }
    return { madde: null, konu: null, tamamlananKonu: tamamlanan, toplamKonu: toplam };
}

async function siradaki(k) {
    const baslangic = (k && k.sonSinifAtlamaTarihi) ? new Date(k.sonSinifAtlamaTarihi) : new Date(0);
    const tum = await Egzersiz.find({}, '_id sinif konu olusturma durum zorluk baslangicKademe').lean();
    const yayindaIdler = new Set(tum.filter(m => m.durum !== 'taslak').map(m => String(m._id)));
    if (!yayindaIdler.size) return { madde: null, toplamKonu: 0, tamamlananKonu: 0 };
    const kayitlar = await EgzersizKaydi.find({ kullaniciAdi: k.kullaniciAdi, tarih: { $gte: baslangic } }, 'egzersizId tamDogru tarih').lean();
    const h = ilerlemeHesapla(tum.filter(m => yayindaIdler.has(String(m._id))), tum, kayitlar);
    if (h.madde) h.madde = await Egzersiz.findById(h.madde._id).lean(); // tam belge (parcalar, gorsel...)
    return h;
}

module.exports = { siradaki, ilerlemeHesapla, konuSirasi, SON_N, ESIK };
