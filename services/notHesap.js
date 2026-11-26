// v5.0.0.4: Not Defteri — e-Okul donem puani hesabi (tek kaynak; sunucu, Excel ciktisi ve sayfa ayni kurali kullanir)
//   Ortaokul (e-Okul): Proje puanlarinin ortalamasi ile ders etkinliklerine katilim (DEK) puanlarinin ortalamasi
//   ayri ayri alinip toplanir, ikiye bolunur (proje yoksa yalniz DEK ortalamasi). Bulunan sonuc sinav puanlariyla
//   toplanip (sinav sayisi + 1)'e bolunur.
//   Zafer'in karari: BOS sinav / DEK notu 0 sayilir (ortalamaya dahil). Proje yalniz girildiyse hesaba katilir
//   (e-Okul'da "varsa proje").
//   v5.0.1.1: Sinifta HIC KIMSENIN notu girilmemis sinav (henuz yapilmamis sinav) hesaba katilmaz: 0 sayilmaz,
//   boleni de buyutmez. Sutuna tek not girilince o sinav herkes icin hesaba girer (bos kalanlar 0).
const ALANLAR = ['s1', 's2', 'p1', 'p2', 'd1', 'd2', 'd3'];
const BASLIK = { s1: '1.Sınav', s2: '2.Sınav', p1: '1.Proje', p2: '2.Proje', d1: '1.Ders Et.Kat.', d2: '2.Ders Et.Kat.', d3: '3.Ders Et.Kat.' };

function sayiMi(x) { return typeof x === 'number' && isFinite(x); }
function yuvarla(x) { return x == null ? null : Math.round((x + 1e-9) * 100) / 100; }

// Hangi alanlar bu defterde kullaniliyor
function kullanilanAlanlar(ayar) {
    const a = ayar || {}, l = [];
    for (let i = 1; i <= (a.sinavSayisi || 2); i++) l.push('s' + i);
    for (let i = 1; i <= (a.projeSayisi == null ? 2 : a.projeSayisi); i++) l.push('p' + i);
    for (let i = 1; i <= (a.dekSayisi || 3); i++) l.push('d' + i);
    return l;
}

// Sinif genelinde hangi sinav sutunlarina en az bir not girilmis
function sinifDurumu(ogrenciler, ayar) {
    const sS = Math.max(1, Math.min(2, (ayar || {}).sinavSayisi || 2)), sinavVar = {};
    for (let i = 1; i <= sS; i++) {
        sinavVar['s' + i] = (ogrenciler || []).some(function (o) { return o && o.n && sayiMi(o.n['s' + i]); });
    }
    return { sinavVar: sinavVar };
}

// durum (istege bagli): sinifDurumu(...) sonucu. Verilmezse tum sinavlar sayilir.
function hesapla(n, ayar, durum) {
    n = n || {}; const a = ayar || {};
    const sS = Math.max(1, Math.min(2, a.sinavSayisi || 2));
    const dS = Math.max(1, Math.min(3, a.dekSayisi || 3));
    const pS = Math.max(0, Math.min(2, a.projeSayisi == null ? 2 : a.projeSayisi));
    let sinavTop = 0, sinavAdet = 0;
    for (let i = 1; i <= sS; i++) {
        if (durum && durum.sinavVar && !durum.sinavVar['s' + i]) continue;      // sinifta hic girilmemis sinav: hesap disi
        sinavAdet++;
        sinavTop += sayiMi(n['s' + i]) ? n['s' + i] : 0;                         // bos = 0
    }
    let dekTop = 0;
    for (let i = 1; i <= dS; i++) dekTop += sayiMi(n['d' + i]) ? n['d' + i] : 0;      // bos = 0
    const dekOrt = dekTop / dS;
    const projeler = [];
    for (let i = 1; i <= pS; i++) if (sayiMi(n['p' + i])) projeler.push(n['p' + i]);   // yalniz girilen proje
    const projeOrt = projeler.length ? projeler.reduce(function (x, y) { return x + y; }, 0) / projeler.length : null;
    const ara = projeOrt == null ? dekOrt : (projeOrt + dekOrt) / 2;
    const puan = (sinavTop + ara) / (sinavAdet + 1);
    return { dekOrt: yuvarla(dekOrt), projeOrt: yuvarla(projeOrt), ara: yuvarla(ara), puan: yuvarla(puan) };
}

// Hucre degeri: "" / null → null; 0–100 tam ya da ondalik sayi; aksi halde hata
function degerAl(x) {
    if (x === null || x === undefined) return { deger: null };
    const t = String(x).trim().replace(',', '.');
    if (t === '') return { deger: null };
    const v = Number(t);
    if (!isFinite(v) || v < 0 || v > 100) return { hata: 'Not 0–100 arasında olmalı.' };
    return { deger: Math.round(v * 100) / 100 };
}

module.exports = { ALANLAR, BASLIK, kullanilanAlanlar, sinifDurumu, hesapla, degerAl, yuvarla };
