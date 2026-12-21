# Sürüm Notu — v5.0.9.4 (22 Aralık 2026)

(v5.0.9.3 yüklenmedi; içeriği bu sürüme dahildir.)

## Egzersiz: tam öğrenme sırası, sınıf atlatmada baştan başlama, altın

### Sıra (`services/egzersizIlerleme.js`)
- **Sınıf sırasıyla:** 1. sınıf → 2. sınıf → … Öğrencinin kendi sınıfına bakılmaz.
- **Sınıf içinde konular admin'in eklediği sırayla:** bir konunun yeri, o konuya eklenen İLK maddenin zamanıdır
  (sınıfa ilk eklenen konu, sınıfın ilk konusu).
- **Konu içinde** maddeler kolaydan zora (hesaplanan zorluk, yoksa başlangıç kademesi), sonra eklenme sırası.
  Hepsi denendikten sonra tam doğru yapılamayanlar (en uzun süredir denenmeyen önce) tekrar gelir.
- **Konu geçme:** o konudaki **son 20 cevapta tam doğru ≥ %85** (en az 20 cevap). Konuda 20'den az madde varsa
  bütün maddeleri tam doğru yapmak da konuyu geçirir. Bir sınıfın bütün konuları bitince bir üst sınıfa geçilir.
- **Her istekte yeniden hesaplanır** (ayrı ilerleme kaydı yok):
  - Alt sınıfa yeni konu eklenirse (ör. 7. sınıf seviyesindeki öğrenci için 1. sınıf konusu) öğrencinin ilk göreceği o olur.
  - Geçilmiş bir konuya, öğrencinin o konudaki son cevabından sonra yeni madde eklenirse önce o madde gelir;
    cevabı son 20'yi %85'in altına düşürürse konu yeniden açılır.
- Öğrenci sınıf/konu adını görmez; kartın üstünde yalnız **"Bu bölüm: 12/20 cevap · başarı %…"** ya da
  **"son 20 cevapta %… (geçmek için %85)"** ilerleme çubuğu.

### Sınıf atlatma
Egzersizde yalnız `Kullanici.sonSinifAtlamaTarihi`'nden sonraki cevaplar sayılır → Admin › Sınıf Atlatma yapılınca
öğrenci **1. sınıfın ilk konusundan yeniden başlar**, daha önce çözdüğü maddeler yeniden gelir. Eski cevaplar silinmez
(zorluk hesabı onları kullanmaya devam eder). Günlük egzersiz hakkı ortalaması değişmez (tüm zamanlar).

### Altın (oyun)
- Bir maddeyi **son sınıf atlamadan beri ilk kez tam doğru** yapan öğrenci **+1 altın** kazanır ("✅ Hepsi doğru! +1 altın 🪙").
  Aynı maddeyi tekrar doğru yapmak altın vermez; sınıf atlatmadan sonra yeniden kazanılır.
- `EgzersizKaydi.altin = true` ile işaretlenir. Oyundaki bakiye: **puan + egzersiz altını − harcanan**
  (`routes/oyun.js` altinBakiye). **Puan, sıralama ve puan formülü değişmedi.**
- Oyun şu an 5–8. sınıflara açık; diğer sınıflar altın kazanır ama oyuna giremez.

### Egzersiz duyurusu (Bilgi Gezegenleri duyurusu gibi)
Panelde açılır pencere: "🏋️ Egzersiz açıldı! Egzersizde her maddeyi doğru yaptığında 1 altın 🪙 kazanırsın. Altınlarını
Bilgi Gezegenleri'nde harcayabilirsin. Ne kadar çok egzersiz yaparsan günlük egzersiz hakkın o kadar artar."
Düğmeler: "🏋️ Egzersize Başla", "Bir daha gösterme" kutusu, "Kapat".
- Egzersizi görebilenlere çıkar: demo her zaman; öğrenci, Egzersizler sayfasında **"Öğrencilere açık" işaretliyken**.
- **"Bir daha gösterme" işaretlenip kapatılırsa** bir daha çıkmaz (`Kullanici.egzersizDuyuruGoruldu`).
  İşaretlenmeden kapatılırsa **panele her girişte yeniden çıkar.**
- Oyun duyurusu aynı anda çıkacaksa önce o gösterilir; egzersiz duyurusu sonraki girişte gelir.

## Değişen / yeni dosyalar
- services/egzersizIlerleme.js (yeni)
- routes/egzersiz.js (ayrıca /egzersiz-duyuru-goruldu)
- routes/oyun.js (altinBakiye: egzersiz altını)
- models/EgzersizKaydi.js (altin alanı)
- views/egzersiz.ejs (bölüm ilerlemesi, +1 altın)
- views/panel.ejs (egzersiz duyurusu)
- models/Kullanici.js (egzersizDuyuruGoruldu)
- docs/surum-notlari/SURUM-NOTU-v5.0.9.4.md (yeni)
