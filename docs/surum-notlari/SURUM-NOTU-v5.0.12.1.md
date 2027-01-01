# v5.0.12.1 — LaTeX onarımı: hangi sorular onarıldı kaydı (29 Aralık 2026)

- "LaTeX onar" butonu artık onarılan soruların **Soru No** listesini uyarıda gösteriyor ve log'a yazıyor.
- Açılıştaki otomatik onarım da log'a Soru No listesini yazıyor: `[latex-onarim] ... | soruNo: ...`
- Her onarım `latexonarimkayitlari` koleksiyonuna **önce/sonra** metniyle kaydediliyor. Ne değiştiği görülebilir, gerekirse geri alınabilir.

Değişen dosyalar: services/latexOnarim.js, routes/admin.js, server.js
