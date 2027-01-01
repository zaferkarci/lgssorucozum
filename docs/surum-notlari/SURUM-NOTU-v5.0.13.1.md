# v5.0.13.1 — Egzersiz sıra numarası ve sınıf/konu özeti (1 Ocak 2027)

## Sıra numarası
- Her egzersiz maddesinin bir sıra numarası var: No. 1, No. 2, No. 3 …
- Yeni eklenen maddeler otomatik numara alır. Bu tek tek ekleme, toplu ekleme, otomatik üretme ve PDF'ten kaydetme için geçerli.
- Mevcut maddeler, sunucu ilk açıldığında (ya da Egzersizler sayfası ilk açıldığında) eklenme sırasına göre numaralanır.
- Silinen maddenin numarası boşta kalır, başka maddeye verilmez.
- Numara şu yerlerde görünür: listede "No" sütunu, Zorluk Raporu, "Madde düzenleniyor (No. X)" başlığı.
- Listede **No** kutusuna numara yazınca o madde bulunur.

## Sınıf ve konu özeti
Liste sekmesinin üstünde her sınıf için konu konu madde sayısı (toplam / yayında / taslak) ve sınıf toplamları görünür.
- Sınıflar küçükten büyüğe sıralanır.
- Konular, sınıf içinde öğrencinin karşısına çıkış sırasıyla (ilk eklenen konu önce) listelenir.
- Bir konu satırına tıklayınca liste o konuya süzülür.

## Değişen dosyalar
- models/Egzersiz.js
- services/egzersizNo.js (yeni)
- routes/egzersiz.js
- server.js
- views/admin-egzersiz.ejs
