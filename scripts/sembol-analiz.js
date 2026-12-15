// scripts/sembol-analiz.js
// v5.0.3.2: YALNIZ OKUR — soru metinlerindeki matematik/sembol kodlarini tarar; ogrencinin "kod" gormesine yol acabilecek
//   VERI sorunlarini bulur. Veritabaninda hicbir sey degismez.
//
//   Sitede matematik $...$ arasindaki LaTeX koduyla yazilir (ör. $\frac{3}{4}$, $\sqrt{2}$) ve tarayicida MathJax ile
//   sembole cevrilir. Asagidaki durumlarda MathJax kodu cevirmez ya da yanlis cevirir:
//     LATEX_DISARIDA : LaTeX komutu $...$ disinda (ör. "\frac{3}{4}" dolarsiz) → her yerde kod gorunur
//     DOLAR_TEK      : metinde tek sayida $ var → eslestirme kayar, sonraki formuller bozulur
//     HTML_FORMULDE  : $...$ icinde HTML etiketi / &nbsp; var (ör. $\frac{<b>3</b>}{4}$) → MathJax cozemez, kod gorunur
//     KACIS_ETIKETI  : &lt;sup&gt; gibi kacislanmis HTML → etiket kod olarak gorunur
//     BASKA_AYRAC    : \( \) ya da \[ \] kullanilmis → sitede tanimli degil, kod gorunur
//     BOS_KOMUT      : $\sqrt{}$, $\frac{}{}$, $\hat{}$ gibi doldurulmamis arac cubugu kodu
//     CIFT_TERS      : $...$ icinde \\ (cift ters bolu) — sayfa duzeltiyor ama yalniz tek parca metinde
//     YEDEK_RISKI    : MathJax gec yuklenirse devreye giren yedek ceviricinin desteklemedigi komut
//                      (\sqrt[3], \hat, \left/\right, ic ice \frac …) → yavas baglantida bozuk gorunur
//
//   Kullanim (proje klasorunde):
//     node scripts/sembol-analiz.js                 -> tum sorular, ozet + her sorun icin 5 ornek
//     node scripts/sembol-analiz.js --yayinda       -> yalniz yayindaki sorular
//     node scripts/sembol-analiz.js --ornek=20      -> her sorun icin 20 ornek
//     node scripts/sembol-analiz.js --soru=642,723  -> yalniz bu sorular, tum alanlariyla

try { require('dotenv').config(); } catch (e) { /* dotenv yoksa env'den okunur */ }
const mongoose = require('mongoose');

const arg = process.argv.slice(2);
const YAYINDA = arg.includes('--yayinda');
const ORNEK = Math.max(1, Number(((arg.find(a => a.startsWith('--ornek=')) || '').split('=')[1]) || 5));
const SORULAR = ((arg.find(a => a.startsWith('--soru=')) || '').split('=')[1] || '').split(',').map(x => parseInt(x, 10)).filter(Number.isFinite);

const ACIKLAMA = {
    LATEX_DISARIDA: 'LaTeX komutu $...$ disinda (her yerde kod gorunur)',
    DOLAR_TEK: 'Tek sayida $ (formul eslesmesi kayar)',
    HTML_FORMULDE: '$...$ icinde HTML etiketi / &nbsp; (MathJax cozemez)',
    KACIS_ETIKETI: 'Kacislanmis HTML (&lt;sup&gt; gibi; etiket kod olarak gorunur)',
    BASKA_AYRAC: '\\( \\) ya da \\[ \\] ayraci (sitede tanimli degil)',
    BOS_KOMUT: 'Doldurulmamis kod ($\\sqrt{}$, $\\frac{}{}$ …)',
    CIFT_TERS: '$...$ icinde cift ters bolu \\\\',
    YEDEK_RISKI: 'Yavas baglantida yedek ceviricinin bozdugu komut'
};

// Yedek ceviricinin (panel.ejs latexToHtml, v5.0.4.1) yaklasik gosterebildigi komutlar
const YEDEK_BILINEN = new Set(['sqrt', 'frac', 'dfrac', 'tfrac', 'hat', 'widehat', 'overline', 'bar', 'vec', 'overrightarrow',
    'text', 'mathrm', 'textbf', 'mathbf', 'operatorname', 'left', 'right', 'big', 'Big', 'displaystyle',
    'leq', 'le', 'geq', 'ge', 'neq', 'ne', 'approx', 'infty', 'cdot', 'times', 'div', 'pm', 'mp', 'to', 'rightarrow', 'leftarrow',
    'Rightarrow', 'Leftarrow', 'Leftrightarrow', 'circ', 'degree', 'ldots', 'cdots', 'dots', 'pi', 'alpha', 'beta', 'gamma', 'theta',
    'lambda', 'mu', 'sigma', 'Delta', 'angle', 'measuredangle', 'triangle', 'perp', 'parallel', 'in', 'notin', 'subset', 'subseteq',
    'cup', 'cap', 'emptyset', 'varnothing', 'lt', 'gt', 'quad', 'qquad', 'backslash',
    // v5.0.4.2
    'square', 'Box', 'blacksquare', 'bigtriangleup', 'triangledown', 'bigtriangledown', 'blacktriangle', 'bigcirc', 'circle', 'diamond',
    'Diamond', 'lozenge', 'blacklozenge', 'star', 'bigstar', 'heartsuit', 'clubsuit', 'spadesuit', 'diamondsuit', 'checkmark', 'ast',
    'bullet', 'odot', 'oplus', 'otimes', 'smile', 'frown', 'cong', 'sim', 'simeq', 'equiv', 'propto', 'therefore', 'because', 'mid',
    'll', 'gg', 'leqslant', 'geqslant', 'nless', 'ngtr', 'supset', 'supseteq', 'forall', 'exists', 'neg', 'wedge', 'vee', 'sum', 'prod',
    'partial', 'uparrow', 'downarrow', 'leftrightarrow', 'mapsto', 'longrightarrow', 'implies', 'iff', 'epsilon', 'varepsilon', 'delta',
    'omega', 'Omega', 'phi', 'varphi', 'rho', 'tau', 'Sigma', 'Pi', 'Gamma', 'Lambda', 'Theta', 'prime', 'dagger', 'ell']);

function dolarSay(t) { return (t.replace(/\\\$/g, '').match(/\$/g) || []).length; }
function formuller(t) {
    const l = []; const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g; let m;
    const temiz = t.replace(/\\\$/g, '  ');
    while ((m = re.exec(temiz))) l.push({ ic: m[1] != null ? m[1] : m[2], bas: m.index, son: re.lastIndex });
    return l;
}
function kesit(t, i, n) { const b = Math.max(0, i - (n || 40)), s = Math.min(t.length, i + (n || 40)); return (b > 0 ? '…' : '') + t.slice(b, s).replace(/\s+/g, ' ') + (s < t.length ? '…' : ''); }

function incele(t) {
    const bulgu = [];
    if (!t || typeof t !== 'string') return bulgu;
    const f = formuller(t);
    // Formul disi metin
    let disari = ''; let p = 0; f.forEach(x => { disari += t.slice(p, x.bas) + ' '; p = x.son; }); disari += t.slice(p);
    const ld = disari.match(/\\(frac|sqrt|hat|cdot|times|div|pi|le|ge|leq|geq|neq|alpha|beta|theta|overline|left|right|text|circ|angle|triangle|pm|infty|approx|mathrm|dfrac|tfrac)\b/);
    if (ld) bulgu.push(['LATEX_DISARIDA', kesit(disari, ld.index)]);
    if (dolarSay(t) % 2 === 1) { const i = t.lastIndexOf('$'); bulgu.push(['DOLAR_TEK', kesit(t, i)]); }
    if (/&lt;\/?[a-z]+/i.test(t)) bulgu.push(['KACIS_ETIKETI', kesit(t, t.search(/&lt;/i))]);
    if (/\\\(|\\\)|\\\[|\\\]/.test(disari)) bulgu.push(['BASKA_AYRAC', kesit(disari, disari.search(/\\\(|\\\[/))]);
    f.forEach(x => {
        const ic = x.ic;
        if (/<[a-z\/][^>]*>|&nbsp;|&[a-z]+;/i.test(ic)) bulgu.push(['HTML_FORMULDE', '$' + ic.slice(0, 80) + '$']);
        if (/\\(sqrt|hat|bar|vec|overline)\{\s*\}|\\frac\{\s*\}|\\frac\{[^}]*\}\{\s*\}|\\sqrt\[\d*\]\{\s*\}/.test(ic)) bulgu.push(['BOS_KOMUT', '$' + ic.slice(0, 80) + '$']);
        if (/\\\\/.test(ic)) bulgu.push(['CIFT_TERS', '$' + ic.slice(0, 80) + '$']);
        const komutlar = (ic.match(/\\([a-zA-Z]+)/g) || []).map(k => k.slice(1));
        const bilinmeyen = komutlar.filter(k => !YEDEK_BILINEN.has(k));
        const icIce = false;   // v5.0.4.1: yedek cevirici ic ice {} ve \\sqrt[n] destekliyor
        if (bilinmeyen.length || icIce) bulgu.push(['YEDEK_RISKI', '$' + ic.slice(0, 80) + '$' + (bilinmeyen.length ? '  (\\' + [...new Set(bilinmeyen)].join(', \\') + ')' : '  (ic ice / kok derecesi)')]);
    });
    return bulgu;
}

function alanlar(s) {
    const l = [];
    ['soruOnculu1', 'soruOnculu2', 'soruOnculu3', 'soruMetni'].forEach(a => { if (s[a]) l.push([a, s[a]]); });
    (s.secenekler || []).forEach((x, i) => { if (x && x.metin) l.push([String.fromCharCode(65 + i) + ' sikki', x.metin]); });
    (s.tabloBaslik || []).forEach((x, i) => { if (x) l.push(['tablo basligi ' + (i + 1), x]); });
    (s.eslestirmeSol || []).forEach((x, i) => l.push(['eslestirme sol ' + (i + 1), x]));
    (s.eslestirmeSag || []).forEach((x, i) => l.push(['eslestirme sag ' + (i + 1), x]));
    (s.dogruYanlis || []).forEach((x, i) => { if (x && x.metin) l.push(['D/Y ifade ' + (i + 1), x.metin]); });
    return l;
}

async function main() {
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!uri) { console.log('MONGO_URI bulunamadi (.env).'); process.exit(1); }
    await mongoose.connect(uri);
    const Soru = require('../models/Soru');
    const filtre = {};
    if (YAYINDA) filtre.durum = 'yayinda';
    if (SORULAR.length) filtre.soruNo = { $in: SORULAR };
    const sorular = await Soru.find(filtre).sort({ soruNo: 1 }).lean();

    const grup = {}; Object.keys(ACIKLAMA).forEach(k => { grup[k] = []; });
    let formulluSoru = 0, toplamFormul = 0, sorunluSoru = 0;
    for (const s of sorular) {
        let formulVar = false, sorunVar = false;
        for (const [ad, t] of alanlar(s)) {
            const n = formuller(String(t)).length; toplamFormul += n; if (n) formulVar = true;
            for (const [tur, ornek] of incele(String(t))) {
                grup[tur].push({ no: s.soruNo, durum: s.durum, alan: ad, ornek });
                if (tur !== 'YEDEK_RISKI' && tur !== 'CIFT_TERS') sorunVar = true;
            }
        }
        if (formulVar) formulluSoru++;
        if (sorunVar) sorunluSoru++;
    }

    console.log('=== SEMBOL / FORMUL ANALIZI (yalniz okur) ===');
    console.log('Taranan soru: ' + sorular.length + (YAYINDA ? ' (yalniz yayinda)' : '') + ' · formul iceren: ' + formulluSoru + ' · toplam $...$ formul: ' + toplamFormul);
    console.log('Veri sorunu olan soru (her yerde kod gorunur): ' + sorunluSoru);
    console.log('');
    for (const tur of Object.keys(ACIKLAMA)) {
        const l = grup[tur];
        const nolar = [...new Set(l.map(x => x.no))];
        console.log('■ ' + tur + ' — ' + ACIKLAMA[tur] + ': ' + l.length + ' yer, ' + nolar.length + ' soru');
        if (tur === 'YEDEK_RISKI' && l.length) {
            // v5.0.4.2: yedek ceviricinin tanimadigi komutlarin tam listesi (kac yerde gectigiyle)
            const say = {};
            l.forEach(x => { const m = x.ornek.match(/\(([^)]*)\)\s*$/); if (m) m[1].split(',').map(k => k.trim()).filter(k => k.startsWith('\\')).forEach(k => { say[k] = (say[k] || 0) + 1; }); });
            console.log('  Taninmayan komutlar: ' + Object.keys(say).sort((a, b) => say[b] - say[a]).map(k => k + ' (' + say[k] + ')').join(', '));
        }
        if (!l.length) { console.log(''); continue; }
        console.log('  Sorular: ' + nolar.slice(0, 60).join(', ') + (nolar.length > 60 ? ' … (+' + (nolar.length - 60) + ')' : ''));
        (SORULAR.length ? l : l.slice(0, ORNEK)).forEach(x => console.log('   #' + x.no + ' [' + (x.durum || '-') + '] ' + x.alan + ': ' + x.ornek));
        console.log('');
    }
    if (SORULAR.length) {
        console.log('=== HAM METINLER ===');
        for (const s of sorular) {
            console.log('--- #' + s.soruNo + ' [' + s.durum + ']');
            for (const [ad, t] of alanlar(s)) console.log('  ' + ad + ': ' + JSON.stringify(String(t)).slice(0, 400));
        }
    }
    await mongoose.disconnect();
}
main().catch(e => { console.error('HATA:', e.message); process.exit(1); });
