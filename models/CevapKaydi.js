const mongoose = require('mongoose');

const CevapKaydiSchema = new mongoose.Schema({
    soruId: { type: mongoose.Schema.Types.ObjectId, ref: 'Soru', index: true },
    kullaniciAdi: { type: String, index: true },
    dogruMu: Boolean,
    sure: Number,
    kazanilanPuan: { type: Number, default: 0 },
    tarih: { type: Date, default: Date.now },
    // v4.4.0: Soru daha önce "Geç" ile atlanmıştı, şimdi tekrar geliyor.
    //   true ise: kazanılanPuan zaten 1/5'e indirilmiştir, ama daha önemlisi
    //   bu cevap sorunun istatistiklerine (ortSure, dogruOrani, σ_sure, Z)
    //   ETKİ ETMEZ. Cron bu flag'li kayıtları soru istatistiği hesabı
    //   sırasında dışlar. Öğrencinin puan/dersOrt hesabına ise normal katılır.
    //   Soru 3+. kez geliyorsa kazanılanPuan = 0 olur (yine de kayıt açılır
    //   ki "geçmişten gelen 0 puan" görünsün).
    ikinciKezMi: { type: Boolean, default: false },
    // v4.8.19: Cevap, zorunlu seviye ANALIZI sirasinda verildi. Yalnizca gunluk
    //   hedef hesabi (bugun cozulen + ortalama) bu kayitlari DISLAR; puan, soru
    //   istatistikleri, basari yuzdeleri ve analiz ilerlemesi NORMAL isler.
    analiz: { type: Boolean, default: false },
    // v4.17.24: Ogrencinin SECTIGI sik (0=A, 1=B, 2=C, 3=D). Ogretmenin "Soruyu Gor" penceresinde
    //   yanlis cevapta secilen sik KIRMIZI gosterilir (dogru sik yesil kalir). Bu alan eklenmeden
    //   once cozulen kayitlarda yoktur (null/tanimsiz) — secim sonradan ogrenilemez.
    secilenIndex: { type: Number, default: null },
    // v5.0.0.0: Yeni soru tiplerinde ogrencinin verdigi cevap. bosluk: her boslugun yazilan metni;
    //   eslestirme: her sol oge icin secilen sag ogenin ASIL indexi ("-1" = bos);
    //   dogruyanlis (v5.0.0.3): her ifade icin "D" / "Y" ("" = bos). Coktan secmelide yoktur.
    verilenCevap: { type: [String], default: undefined }
});

// Compound index — ham puan hesabı için (soruId + dogruMu)
CevapKaydiSchema.index({ soruId: 1, dogruMu: 1 });
// v4.16.38: cron Adım 2 — kullanıcı bazlı sıralı okuma (find+sort tarih) hızlansın
CevapKaydiSchema.index({ kullaniciAdi: 1, tarih: 1 });

module.exports = mongoose.model('CevapKaydi', CevapKaydiSchema);
