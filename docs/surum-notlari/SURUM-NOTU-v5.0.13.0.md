# v5.0.13.0 — Açık oturumla gelen öğrenci de "bugün girdi" sayılır (1 Ocak 2027)

## Sorun
"Bugünün Aktivitesi"nde bazı öğrenciler soru çözdüğü hâlde Giriş sütununda "—" görünüyordu. Üstteki "X öğrenci sisteme girdi" sayısı da listeden az çıkıyordu.

**Sebep:** Giriş yalnızca kullanıcı adı ve şifre yazılınca kaydediliyordu. Oturum 7 gün açık kaldığı için önceki günlerde giriş yapmış öğrenci, şifre yazmadan gelip soru çözebiliyordu.

## Çözüm
Oturumu açık olan kullanıcının o günkü ilk isteğinde "son giriş" zamanı güncelleniyor (server.js). Böylece:
- Giriş ✓ ve "sisteme girdi" sayısı, şifreyle giren ve açık oturumla gelen herkesi kapsıyor.
- Aynı gün içinde veritabanına en fazla 1 kez yazılıyor (oturumdaki günlük işaret sayesinde).
- Gün sınırı, Bugünün Aktivitesi kartındaki gibi İstanbul saatiyle 00:00.

Bu sayım, öğretmen ve veli ekranlarındaki "bugün giriş" bilgisini de aynı şekilde düzeltir.

## Test
Aynı oturumla 3 istek → 1 yazım. Oturumsuz istek → yazım yok. Önceki günün işaretini taşıyan oturum → 1 yazım.

## Değişen dosyalar
- server.js
- package.json (5.0.13)
