// v5.0.0.0: SORU TIPLERI — tek kaynak (cozum ekrani, /cevap, admin formu, imza, Soruyu Gor).
//   coktan     : 4 sikli coktan secmeli (eski davranis; hicbir sey degismedi).
//   bosluk     : bosluk doldurma. Soru metninde [[1]], [[2]] … yer tutucular bulunur; her boslugun
//                kabul edilen cevaplari bosluklar[i].cevaplar. Ogrenci klavyeyle EN COK 2 KELIME yazar.
//                Karsilastirmada buyuk/kucuk harf (I/ı/İ/i dahil), bas/son ve fazla bosluklar,
//                sondaki noktalama yok sayilir.
//   eslestirme : eslestirmeSol[i] ogesinin dogru eslesi eslestirmeSag[i]. eslestirmeSag'in sol
//                sayisini asan ogeleri CELDIRICIDIR. Sag ogeler ogrenciye ozel karisik sirada
//                gosterilir; formda yalniz ekrandaki SIRA gonderilir (dogru eslesme sayfada gorunmez).
//   dogruyanlis: (v5.0.0.3) dogruYanlis[i] = { metin, dogru }. Ogrenci her ifade icin D / Y isaretler.
//   PUAN: Tum bosluklar / tum eslesmeler dogruysa soru DOGRU, degilse YANLIS. Puan formulu ve gece
//   hesabi degismez (ikisi de yalniz CevapKaydi.dogruMu'ya bakar). Kismi puan yoktur.
const crypto = require('crypto');

const TIPLER = ['coktan', 'bosluk', 'eslestirme', 'dogruyanlis'];
const TIP_ADI = { coktan: 'Çoktan Seçmeli', bosluk: 'Boşluk Doldurma', eslestirme: 'Eşleştirme', dogruyanlis: 'Doğru / Yanlış' };
const SINIR = {
    KELIME: 2,          // bosluk cevabi en cok kac kelime
    KARAKTER: 40,       // bosluk cevabi en cok kac karakter
    BOSLUK: 10,         // bir soruda en cok kac bosluk
    SOL_EN_AZ: 2, SOL_EN_COK: 8,
    SAG_EN_COK: 10,
    DY: 10              // dogru/yanlis: en cok kac ifade
};

function tipAl(s) { return (s && TIPLER.indexOf(s.tip) !== -1) ? s.tip : 'coktan'; }

// Karsilastirma icin metni sadelestir. ICU'ya baglanmadan Turkce harfleri ele alir.
function normalize(x) {
    let t = String(x == null ? '' : x).normalize('NFC');
    t = t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
    t = t.replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"');
    t = t.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/̇/g, '');
    t = t.replace(/ı/g, 'i');                       // I/ı/İ/i ayni sayilir
    t = t.replace(/\s+/g, ' ').trim();
    t = t.replace(/^["'(\[]+/, '').replace(/["')\].,;:!?]+$/, '').trim();
    return t;
}
function kelimeSayisi(x) { const t = normalize(x); return t ? t.split(' ').length : 0; }

function htmlKacis(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function duzMetin(x, uzunluk) {
    let t = String(x == null ? '' : x).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    if (uzunluk && t.length > uzunluk) t = t.slice(0, uzunluk - 1) + '…';
    return t;
}

// Soru metnindeki [[n]] yer tutucularinin numaralari (sirali, tekrarsiz)
function yerTutucular(metin) {
    const set = new Set();
    String(metin || '').replace(/\[\[(\d{1,2})\]\]/g, function (_, n) { set.add(parseInt(n, 10)); return _; });
    return Array.from(set).sort(function (a, b) { return a - b; });
}

// Soru metnini ekrana hazirla: bosluk tipinde [[n]] → "(n) ______" kutusu.
//   cevapli=true (moderator / ogretmen ornegi): kutuda ilk kabul edilen cevap yazar.
function metinGoster(s, cevapli) {
    const metin = (s && s.soruMetni) || '';
    if (tipAl(s) !== 'bosluk') return metin;
    const bl = (s.bosluklar || []);
    return metin.replace(/\[\[(\d{1,2})\]\]/g, function (_, n) {
        const i = parseInt(n, 10) - 1;
        if (cevapli && bl[i] && bl[i].cevaplar && bl[i].cevaplar.length) {
            return '<span class="bosluk-yer bosluk-cevapli">(' + n + ') ' + htmlKacis(bl[i].cevaplar[0]) + '</span>';
        }
        return '<span class="bosluk-yer">(' + n + ') ________</span>';
    });
}

// Ogrenciye ozel, tekrarlanabilir karisik sira: dizi[ekranSirasi] = asil index.
function karisikSira(n, tohum) {
    const gizli = process.env.SESSION_SECRET || 'lgs-soru-tipi';
    let blok = crypto.createHmac('sha256', gizli).update(String(tohum)).digest();
    let p = 0;
    function sayi() {
        if (p + 4 > blok.length) { blok = crypto.createHmac('sha256', gizli).update(blok).digest(); p = 0; }
        const v = blok.readUInt32BE(p); p += 4; return v;
    }
    const a = []; for (let i = 0; i < n; i++) a.push(i);
    for (let i = n - 1; i > 0; i--) { const j = sayi() % (i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
    // Hic karismamis cikarsa (dogru eslesmeler sirayla gorunmesin) bir kaydir
    if (n >= 2 && a.every(function (v, i) { return v === i; })) a.push(a.shift());
    return a;
}
function eslesTohum(s, kullaniciAdi) { return String(s && s._id) + ':' + String(kullaniciAdi || ''); }

// Cozum ekrani icin eslestirme verisi: sol ogeler + sag ogeler karisik sirada.
function eslestirmeEkran(s, kullaniciAdi) {
    const sol = (s.eslestirmeSol || []).slice();
    const sagAsil = (s.eslestirmeSag || []);
    const sira = karisikSira(sagAsil.length, eslesTohum(s, kullaniciAdi));
    const sag = sira.map(function (asil, poz) {
        return { poz: poz, harf: String.fromCharCode(97 + poz), metin: sagAsil[asil], kisa: duzMetin(sagAsil[asil], 40) };
    });
    return { sol: sol, sag: sag };
}

// /cevap: ogrencinin cevabini degerlendir.
//   Dondurur: { tip, dogruMu, secilenIndex (yalniz coktan), verilenCevap (yeni tipler), dogruParca, toplamParca }
function cevapDegerlendir(s, body, kullaniciAdi) {
    body = body || {};
    const tip = tipAl(s);
    if (tip === 'bosluk') {
        const bl = s.bosluklar || [];
        const verilen = []; let dogru = 0;
        bl.forEach(function (b, i) {
            const ham = String(body['bosluk' + i] == null ? '' : body['bosluk' + i]).replace(/\s+/g, ' ').trim().slice(0, SINIR.KARAKTER);
            verilen.push(ham);
            const v = normalize(ham);
            const kabul = (b.cevaplar || []).map(normalize).filter(Boolean);
            if (v && kelimeSayisi(ham) <= SINIR.KELIME && kabul.indexOf(v) !== -1) dogru++;
        });
        return { tip: tip, dogruMu: bl.length > 0 && dogru === bl.length, secilenIndex: null,
                 verilenCevap: verilen, dogruParca: dogru, toplamParca: bl.length };
    }
    if (tip === 'eslestirme') {
        const nSol = (s.eslestirmeSol || []).length;
        const nSag = (s.eslestirmeSag || []).length;
        const sira = karisikSira(nSag, eslesTohum(s, kullaniciAdi));
        const verilen = []; let dogru = 0;
        for (let i = 0; i < nSol; i++) {
            const poz = parseInt(body['esles' + i], 10);
            const asil = (Number.isInteger(poz) && poz >= 0 && poz < nSag) ? sira[poz] : -1;
            verilen.push(String(asil));
            if (asil === i) dogru++;
        }
        return { tip: tip, dogruMu: nSol > 0 && dogru === nSol, secilenIndex: null,
                 verilenCevap: verilen, dogruParca: dogru, toplamParca: nSol };
    }
    if (tip === 'dogruyanlis') {
        const ifadeler = s.dogruYanlis || [];
        const verilen = []; let dogru = 0;
        ifadeler.forEach(function (x, i) {
            const v = String(body['dy' + i] || '').toUpperCase();
            const c = (v === 'D' || v === 'Y') ? v : '';
            verilen.push(c);
            if (c && (c === 'D') === !!x.dogru) dogru++;
        });
        return { tip: tip, dogruMu: ifadeler.length > 0 && dogru === ifadeler.length, secilenIndex: null,
                 verilenCevap: verilen, dogruParca: dogru, toplamParca: ifadeler.length };
    }
    const secim = parseInt(body.secilenIndex, 10);
    const gecerli = Number.isInteger(secim) && secim >= 0 && secim < ((s.secenekler || []).length || 4);
    return { tip: 'coktan', dogruMu: secim === s.dogruCevapIndex, secilenIndex: gecerli ? secim : null,
             verilenCevap: undefined, dogruParca: null, toplamParca: null };
}

// Soruyu Gor: her boslugun / eslesmenin dogru olup olmadigi (verilenCevap'tan yeniden hesaplanir)
function parcaSonuclari(s, verilen) {
    const tip = tipAl(s);
    verilen = Array.isArray(verilen) ? verilen : [];
    if (tip === 'bosluk') {
        return (s.bosluklar || []).map(function (b, i) {
            const ham = verilen[i] || ''; const v = normalize(ham);
            return !!v && kelimeSayisi(ham) <= SINIR.KELIME && (b.cevaplar || []).map(normalize).indexOf(v) !== -1;
        });
    }
    if (tip === 'eslestirme') return (s.eslestirmeSol || []).map(function (_, i) { return String(verilen[i]) === String(i); });
    if (tip === 'dogruyanlis') return (s.dogruYanlis || []).map(function (x, i) { return (verilen[i] === 'D' || verilen[i] === 'Y') && (verilen[i] === 'D') === !!x.dogru; });
    return [];
}
// Soruyu Gor dugmesine gecen veri: coktan secmelide null; yeni tiplerde { v: verilen, d: [dogru mu] }
function gosterVerisi(s, verilen) {
    if (!s || tipAl(s) === 'coktan' || !Array.isArray(verilen)) return null;
    return { v: verilen, d: parcaSonuclari(s, verilen) };
}

// ── Admin formu ────────────────────────────────────────────────────────────
function satirlar(x) {
    return String(x == null ? '' : x).replace(/\r/g, '').split('\n').map(function (l) { return l.trim(); });
}
// Formdan tipe ozel alanlari oku
function formdanAl(body) {
    body = body || {};
    const tip = TIPLER.indexOf(body.tip) !== -1 ? body.tip : 'coktan';
    const sonuc = { tip: tip, bosluklar: [], eslestirmeSol: [], eslestirmeSag: [], dogruYanlis: [] };
    if (tip === 'bosluk') {
        const l = satirlar(body.boslukCevaplari);
        while (l.length && !l[l.length - 1]) l.pop();
        sonuc.bosluklar = l.map(function (satir) {
            return { cevaplar: satir.split('|').map(function (c) { return c.replace(/\s+/g, ' ').trim(); }).filter(Boolean) };
        });
    } else if (tip === 'eslestirme') {
        sonuc.eslestirmeSol = satirlar(body.eslesSol).filter(Boolean);
        sonuc.eslestirmeSag = satirlar(body.eslesSag).filter(Boolean);
    } else if (tip === 'dogruyanlis') {
        // Her satir: "D: ifade" ya da "Y: ifade" (D/Y'den sonra : ) - . | ya da bosluk)
        sonuc.dogruYanlis = satirlar(body.dyIfadeler).filter(Boolean).map(function (l) {
            const m = l.match(/^([DdYy])\s*[:)\-.|]?\s+(.+)$/) || l.match(/^([DdYy])\s*[:)\-.|]\s*(.+)$/);
            return m ? { metin: m[2].trim(), dogru: m[1].toUpperCase() === 'D' } : { metin: l, dogru: null };
        });
    }
    return sonuc;
}
// Duzenleme formunda textarea icerikleri
function formMetni(s) {
    return {
        boslukCevaplari: (s && s.bosluklar || []).map(function (b) { return (b.cevaplar || []).join(' | '); }).join('\n'),
        eslesSol: (s && s.eslestirmeSol || []).join('\n'),
        eslesSag: (s && s.eslestirmeSag || []).join('\n'),
        dyIfadeler: (s && s.dogruYanlis || []).map(function (x) { return (x.dogru ? 'D' : 'Y') + ': ' + x.metin; }).join('\n')
    };
}
// Tipe ozel dogrulama. Hata metni ya da null. (coktan icin eski soruDogrula gecerli)
function formDogrula(body) {
    const f = formdanAl(body);
    if (f.tip === 'bosluk') {
        const n = f.bosluklar.length;
        if (n === 0) return 'Boşluk cevapları boş olamaz. Her satıra bir boşluğun cevabını yazın.';
        if (n > SINIR.BOSLUK) return 'En çok ' + SINIR.BOSLUK + ' boşluk olabilir.';
        for (let i = 0; i < n; i++) {
            const c = f.bosluklar[i].cevaplar;
            if (!c.length) return (i + 1) + '. boşluğun cevabı boş.';
            for (const x of c) {
                if (kelimeSayisi(x) > SINIR.KELIME) return (i + 1) + '. boşlukta "' + duzMetin(x, 30) + '" en çok ' + SINIR.KELIME + ' kelime olmalı.';
                if (x.length > SINIR.KARAKTER) return (i + 1) + '. boşlukta cevap en çok ' + SINIR.KARAKTER + ' karakter olmalı.';
            }
        }
        const yt = yerTutucular(body.soruMetni);
        if (yt.length) {
            const beklenen = []; for (let i = 1; i <= n; i++) beklenen.push(i);
            if (yt.join(',') !== beklenen.join(',')) {
                return 'Soru metnindeki yer tutucular [[1]]…[[' + n + ']] olmalı (' + n + ' cevap satırı var; metinde: ' + yt.map(function (x) { return '[[' + x + ']]'; }).join(' ') + ').';
            }
        } else if (n > 1) {
            return n + ' boşluk var ama soru metninde yer tutucu yok. Boşlukların yerine [[1]], [[2]] … yazın.';
        }
        return null;
    }
    if (f.tip === 'eslestirme') {
        const a = f.eslestirmeSol.length, b = f.eslestirmeSag.length;
        if (a < SINIR.SOL_EN_AZ || a > SINIR.SOL_EN_COK) return 'Sol sütunda ' + SINIR.SOL_EN_AZ + '–' + SINIR.SOL_EN_COK + ' öğe olmalı (şu an ' + a + ').';
        if (b < a) return 'Sağ sütunda en az sol sütun kadar öğe olmalı (sol ' + a + ', sağ ' + b + ').';
        if (b > SINIR.SAG_EN_COK) return 'Sağ sütunda en çok ' + SINIR.SAG_EN_COK + ' öğe olabilir.';
        const gor = {};
        for (const x of f.eslestirmeSag) {
            const k = normalize(x);
            if (gor[k]) return 'Sağ sütunda aynı öğe iki kez var: "' + duzMetin(x, 30) + '"';
            gor[k] = 1;
        }
        return null;
    }
    if (f.tip === 'dogruyanlis') {
        const n = f.dogruYanlis.length;
        if (n === 0) return 'İfadeler boş olamaz. Her satıra "D: ifade" ya da "Y: ifade" yazın.';
        if (n > SINIR.DY) return 'En çok ' + SINIR.DY + ' ifade olabilir.';
        for (let i = 0; i < n; i++) {
            if (f.dogruYanlis[i].dogru === null) return (i + 1) + '. satır D: ya da Y: ile başlamalı ("' + duzMetin(f.dogruYanlis[i].metin, 30) + '").';
        }
        return null;
    }
    return null;
}

// Tekrar eden soru imzasi icin tipe ozel ek (coktan: null → eski imza aynen)
function imzaEki(s) {
    const tip = tipAl(s);
    if (tip === 'bosluk') return 'B:' + (s.bosluklar || []).map(function (b) { return (b.cevaplar || []).map(normalize).join('/'); }).join('|');
    if (tip === 'dogruyanlis') return 'DY:' + (s.dogruYanlis || []).map(function (x) { return (x.dogru ? 'D' : 'Y') + normalize(x.metin); }).join('|');
    if (tip === 'eslestirme') return 'E:' + (s.eslestirmeSol || []).map(normalize).join('|') + '=>' + (s.eslestirmeSag || []).map(normalize).join('|');
    return null;
}

module.exports = {
    TIPLER, TIP_ADI, SINIR, tipAl, normalize, kelimeSayisi, yerTutucular, metinGoster,
    karisikSira, eslestirmeEkran, cevapDegerlendir, parcaSonuclari, gosterVerisi, formdanAl, formMetni, formDogrula, imzaEki, duzMetin
};
