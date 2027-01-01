# v5.0.13.2 — Egzersiz numarası ve dağılımı, Sorular menüsüyle birebir aynı (1 Ocak 2027)

v5.0.13.1'in yerine geçer. v5.0.13.1 yüklenmemişse doğrudan bu yüklenir; dosyaların hepsi bu pakette var.

## Numara (Sorular'daki Soru No ile aynı kural)
- Numara madde eklenirken verilir: **en küçük boş numara**. Silinen bir maddenin numarası, sonraki eklemede tekrar kullanılır. Kod `bosSoruNo` ile aynı.
- Listede "No" sütununda `#12` biçiminde görünür (soru kartlarındaki gibi).
- Bu sürümden önce eklenmiş numarasız maddeler, sunucu açılışında `_id` sırasıyla numaralanır. Bu sıra, "Numarasız soruları onar" ile aynı.

## Egzersiz Dağılımı (Soru Dağılımı ile aynı görünüm)
Liste sekmesinin üstünde:
- Sınıf / Ders / Konu seçimleri, Temizle düğmesi ve "X konu · Y egzersiz (Z yayında)" özeti.
- Tablo: Sınıf | Ders | Konu | Toplam | Yayında, altta toplam satırı.
- Egzersizlerde ünite olmadığı için Ünite sütunu yok.

v5.0.13.1'deki No arama kutusu, konuya tıklayıp süzme ve taslak sütunu kaldırıldı.

## Değişen dosyalar
- models/Egzersiz.js
- services/egzersizNo.js
- routes/egzersiz.js
- server.js
- views/admin-egzersiz.ejs
