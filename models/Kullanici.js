const mongoose = require('mongoose');

const KullaniciSchema = new mongoose.Schema({
    kullaniciAdi: { type: String, unique: true, index: true },
    sifre: String,
    email: { type: String, default: '' },
    rol: { type: String, default: 'ogrenci' }, // 'ogrenci' | 'ogretmen' | 'moderator' | 'kurumsal'
    // v4.3.0: Çoklu rol desteği — bir kullanıcı hem kurumsal hem öğretmen olabilir
    // ve roller arası geçiş yapabilir. rolListesi boş kalırsa eski tek-rol mantığı geçerli.
    rolListesi: { type: [String], default: [] },   // ör: ['kurumsal', 'ogretmen']
    aktifRol: { type: String, default: '' },        // şu an hangi rolde panel açtı
    // v4.3.0: Kurum bağlantıları
    yonettigiKurumId: { type: mongoose.Schema.Types.ObjectId, ref: 'Kurum', default: null }, // kurumsal kullanıcı için
    bagliKurumId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Kurum', default: null }, // öğretmen/öğrenci için
    il: String, ilce: String, okul: String,
    sinif: { type: Number, default: 8 },
    // v4.11.0: Oyun giris duyurusu acilir penceresini "bir daha gosterme" ile kapatan
    //   kullanicilarda bir daha gosterilmez.
    oyunDuyuruGoruldu: { type: Boolean, default: false },
    // v5.0.9.4: Egzersiz duyurusu ("her dogruda 1 altin, cok egzersiz → gunluk hak artar") "bir daha gosterme" ile kapatildi mi
    egzersizDuyuruGoruldu: { type: Boolean, default: false },
    sube: { type: String, default: '' },
    // v4.16.49: Üyelik tipi — şimdilik yalnızca GÖSTERİM amaçlı; hiçbir davranışı
    //   (soru limiti, sıralama, erişim) etkilemez. 'standart' | 'premium'
    uyelikTipi: { type: String, default: 'standart' },
    // v4.17.9: Konum (il/ilce/okul) son degisiklik tarihi. Bilgiler EKSIKSE her zaman
    //   doldurulabilir; tamamsa yilda BIR kez degistirilebilir (sik degisimi onlemek icin).
    konumGuncellemeTarih: { type: Date, default: null },
    soruIndex: { type: Number, default: 0 },
    puan: { type: Number, default: 0 },
    toplamSure: { type: Number, default: 0 },
    // Ders bazlı istatistikler
    dersPuanlari: [{
        ders:        String,
        toplamPuan:  { type: Number, default: 0 },
        soruSayisi:  { type: Number, default: 0 },
        toplamSure:  { type: Number, default: 0 }
    }],
    // Sıralama cache (cron job'da 05:10'da güncellenir)
    siralamaCache: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    siralamaCacheTarih: { type: Date, default: null },
    // v4.2.5: Mail değiştirme doğrulama akışı için geçici alanlar
    yeniEmailBekleyen: { type: String, default: '' },      // Kullanıcının değiştirmek istediği yeni mail
    emailDogrulamaKodu: { type: String, default: '' },     // 6 haneli kod (hash'li değil, kısa ömürlü)
    emailDogrulamaSonGecerli: { type: Date, default: null }, // Kod son geçerlilik tarihi (15 dk)
    // v4.3.69: Login zaman damgası — "bugün aktif" tespiti için
    sonGiris: { type: Date, default: null },
    // v4.16.44: Sınıf atlatma — kişisel puan/ders istatistikleri bu tarihten
    //   SONRAKİ CevapKaydı'larından hesaplanır (cron + canlı fallback). Bu tarihten
    //   önceki cevaplar SİLİNMEZ — soru istatistiklerini (zorluk, ortalama süre,
    //   doğru oranı) beslemeye devam eder, yalnızca kişisel ilerleme "sıfırlanmış" görünür.
    sonSinifAtlamaTarihi: { type: Date, default: null },
    // v4.17.21-1: Ilk giriste kendi sifresini belirlemek zorunda mi? (aile kartiyla
    //   acilan veli+ogrenci hesaplari ortak ilk sifreyle baslar)
    sifreDegistirmeli: { type: Boolean, default: false },
    // v4.17.21-1: Aile karti ile birlikte acilan veli/ogrenci ayni kodu tasir
    aileKodu: { type: String, default: '' },
    // v4.17.21-1: Yonetici kullanici adini degistirdiyse onceki adlar (eski adla giris icin)
    eskiAdlar: { type: [String], default: [], index: true },
    // v4.17.9: Konum (il/ilce/okul) degisikligi her SINIF SEVIYESINDE yalnizca BIR kez.
    //   Burada degisikligin yapildigi sinif tutulur; ayni sinifta ikinci degisiklik reddedilir.
    //   Sinif atlayinca deger eskidigi icin hak kendiliginden yenilenir.
    konumDegisiklikSinif:  { type: Number, default: null },
    konumDegisiklikTarih:  { type: Date, default: null },
    // v4.4.0: Geçilen sorular — öğrenci "Geç" butonuna basıp soruyu atladığında
    //   buraya eklenir. Sıralamada bu soru o ders/ünite/konu'nun en sonuna
    //   itilir. Soru 2. kez çözüldüğünde puan = kazanılan/5 olur (3+ ise 0).
    //   CevapKaydı oluşmaz "geç" eyleminde; sadece bu liste güncellenir.
    //   Soru çözüldüğünde bu listeden silinmez — gecisSayisi 1 olarak kalır,
    //   ileride aynı soru tekrar gelse de (cron yeniden hesaplarsa) 2. kez
    //   sayılır.
    gecilenSorular: [{
        soruId:          { type: mongoose.Schema.Types.ObjectId, ref: 'Soru' },
        gecisSayisi:     { type: Number, default: 1 }, // kaç kere geçildi
        sonGecisTarihi:  { type: Date, default: Date.now }
    }]
});

// Compound indexes — sıralama filtreleri için
KullaniciSchema.index({ il: 1, ilce: 1, okul: 1 });
KullaniciSchema.index({ okul: 1, sinif: 1, sube: 1 });

module.exports = mongoose.model('Kullanici', KullaniciSchema);
