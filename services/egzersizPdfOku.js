// services/egzersizPdfOku.js — v5.0.8.3: Egzersiz PDF'ini oku (Gorselli PDF Yukle ile ayni yapay zeka: Gemini 2.5 Flash)
//   Doner: [{ yonerge, verilen, cevaplar: [..], gorselVar }]
//   Cevaplar PDF'te cevap anahtari varsa oradan, yoksa yapay zekanin cozumunden gelir; admin sayfasinda
//   services/egzersizAyristir.js ayrica kontrol eder (dizi kurali, islem sonucu) ve uyari verir.
const PROMPT = `Sen bir ilkokul/ortaokul çalışma kağıdı okuma uzmanısın. Bu PDF, öğrencilerin kısa cevap yazdığı
egzersiz sayfaları içeriyor (ör. "Aşağıda verilen sayıları devam ettiriniz", "İşlemleri yapınız"). Taranmış olabilir; OCR ile oku.

Sayfadaki HER cevap satırını/maddesini ayrı bir öğe olarak çıkar:
- yonerge: maddenin bağlı olduğu yönerge cümlesi (bir yönerge birden çok maddeye aitse her maddeye aynısını yaz).
- verilen: maddede öğrenciye VERİLEN kısım, sayfada yazdığı gibi.
    * Sayı dizisi satırlarında verilen sayıları aralarında birer boşlukla yaz: "71 72 73".
    * İşlemlerde işlemi yaz: "36 ÷ 4 =" (× ÷ + − işaretlerini koru).
    * Boş kutu metnin ORTASINDA ya da BAŞINDAYSA yerine ☐ koy: "☐ + 5 = 12". Sondaki boş kutular için ☐ YAZMA.
- cevaplar: her boş kutunun doğru cevabı, soldan sağa sırayla (kutu sayısı kadar). PDF'te cevap anahtarı ya da
  doldurulmuş cevap varsa onu kullan; yoksa maddeyi kendin doğru çöz. Sayıları rakamla yaz. Ondalıkta virgül kullan.
- gorselVar: madde bir resme/şekle/tabloya bakarak çözülüyorsa true, değilse false.

Dikkat: el yazısı tarzı yazı tiplerinde 7 rakamı çizgili olabilir; 1 ile karıştırma. Başlık, "Adı Soyadı" gibi
madde olmayan yerleri alma. Sayfa sırasını ve satır sırasını koru.

YALNIZCA şu biçimde JSON dizi döndür:
[{"yonerge":"...","verilen":"...","cevaplar":["..."],"gorselVar":false}]`;

async function egzersizPdfOku(pdfBuffer) {
    const anahtar = String(process.env.GEMINI_API_KEY || '').trim();
    if (!anahtar) throw new Error('GEMINI_API_KEY tanımlı değil.');
    const gBase = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
    const url = gBase + '/v1beta/models/gemini-2.5-flash:generateContent';
    const body = {
        contents: [{ parts: [{ inline_data: { mime_type: 'application/pdf', data: pdfBuffer.toString('base64') } }, { text: PROMPT }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 65536, responseMimeType: 'application/json' }
    };
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': anahtar }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('Gemini API hatası (HTTP ' + r.status + '): ' + (await r.text()).slice(0, 300));
    const veri = await r.json();
    let metin = (((veri.candidates || [])[0] || {}).content || {}).parts;
    metin = (metin || []).map(p => p.text || '').join('');
    if (!metin) throw new Error('Yapay zeka boş yanıt döndürdü.');
    metin = metin.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const bas = metin.indexOf('['), son = metin.lastIndexOf(']');
    if (bas < 0 || son < bas) throw new Error('Yanıt okunamadı: ' + metin.slice(0, 200));
    const dizi = JSON.parse(metin.slice(bas, son + 1));
    return (Array.isArray(dizi) ? dizi : []).map(o => ({
        yonerge: String((o && o.yonerge) || '').trim(),
        verilen: String((o && o.verilen) || '').trim(),
        cevaplar: (Array.isArray(o && o.cevaplar) ? o.cevaplar : []).map(c => String(c == null ? '' : c).trim()).filter(Boolean),
        gorselVar: !!(o && o.gorselVar)
    })).filter(o => o.verilen || o.cevaplar.length);
}
// Satira cevir: "verilen → c1 c2" (cevapta bosluk varsa ; ile)
function satirYap(o) {
    const c = o.cevaplar || [];
    const ayrac = c.some(x => /\s/.test(x)) ? '; ' : ' ';
    return ((o.verilen ? o.verilen + ' ' : '') + '→ ' + c.join(ayrac)).trim();
}

module.exports = { egzersizPdfOku, satirYap };
