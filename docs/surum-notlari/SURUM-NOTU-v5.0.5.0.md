# Sürüm Notu — v5.0.5.0 (16 Aralık 2026)

## Düello: düşük doğru oranında saldırı kapalı

**Sebep:** Hızlı işaretleme kuralı (son 50 cevapta doğru < %40 **ve** cevapların ≥ %25'i 5 sn'den kısa) yalnız çok hızlı
işaretleyeni yakalıyordu. Biraz yavaşlayıp hâlâ rastgele işaretleyen oyuncu (ör. masalminakebinc: 120 cevapta %25,8
doğru — 4 şıklı soruda rastgele işaretleme düzeyi; son 50 cevapta 5 sn altı %12) saldırmaya devam ediyordu.

**Yeni kural** (`services/duelloKural.js`, ESIK.SEVIYE_ISABET = 0.40, ESIK.SEVIYE_EN_AZ = 10):
saldıranın **bu sınıf seviyesindeki** (son sınıf atlamadan sonraki; puan hesabıyla aynı ölçüt) tüm cevaplarında doğru
oranı **%40'ın altındaysa** saldırı kapalı — süreye bakılmaz. En az 10 cevap yoksa değerlendirilmez.
Oran %40'a çıkınca saldırı kendiliğinden açılır. Savunma, puan ve hızlı işaretleme kuralı değişmedi.

Öğrencinin gördüğü mesaj: "Düello saldırısı şu an kapalı: bu sınıfta cevapladığın N sorunun yalnız %X'ini doğru
çözdün. Saldırı için doğru oranının en az %40 olması gerekir. Soruları dikkatle çözdükçe saldırı hakkın kendiliğinden
açılır. Topraklarını savunmaya devam edebilirsin."

Kurulumdan önceki ölçüme göre kapanacak 5 oyuncu (15 Aralık): kumsalurganci %10,0 (10 cevap), mertyalvac %25,0 (40),
masalminakebinc %25,8 (120), Marina %29,2 (96), Emine4 %39,0 (77). Sınırda açık kalanlar: %40,0 ve üstü.

Admin › Düello Analizi ve `scripts/duello-analiz.js`: "Saldırı" sütununda yeni durum
"⛔ Kapalı — düşük doğru oranı (bu sınıfta %X, N cevap)"; açıklamaya kural eklendi.

## Değişen dosyalar
- services/duelloKural.js
- routes/oyun.js
- views/admin.ejs
- scripts/duello-analiz.js
- package.json (5.0.5)
- docs/surum-notlari/SURUM-NOTU-v5.0.5.0.md (yeni)
