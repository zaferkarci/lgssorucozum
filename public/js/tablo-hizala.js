// v5.0.0.2: Tablolu siklarda baslik satirini (or. Rakam | Basamak | Bolük) siklarin sutunlariyla hizalar.
//   Baslik, siklarin DISINDA sabit 48px + 90px'lik hucrelerle ciziliyordu; siklar ise kutu icinde
//   (kenarlik, ic bosluk, harf rozeti) oldugu icin sutunlar kayiyordu. Bu dosya basligin bosluk hucresini
//   (td.tb-bosluk) ve sutun genisliklerini ilk sikkin tablosundaki gercek hucre konumlarina gore ayarlar.
//   Ogrenci cozum ekrani, "Soruyu Gor" pencereleri ve admin onizlemesinde calisir; sayfa degisikliklerini
//   (pencere acilmasi, gorsel yuklenmesi, ekran boyutu) kendiliginden izler.
(function () {
  function sikTablosu(baslikKap) {
    // Basligin ardindan gelen ilk sik tablosu (baslik tablosunun kendisi haric)
    var el = baslikKap.nextElementSibling;
    for (var adim = 0; el && adim < 6; adim++, el = el.nextElementSibling) {
      var t = el.tagName === 'TABLE' ? el : el.querySelector('table');
      if (t) return t;
    }
    return null;
  }

  function hizala(bosluk) {
    var baslikTablo = bosluk.closest('table');
    if (!baslikTablo) return;
    var satir = bosluk.parentNode;
    var bHucreler = [].slice.call(satir.children).filter(function (h) { return h !== bosluk; });
    var n = bHucreler.length;
    if (!n) return;
    var kap = baslikTablo.parentNode;
    var sik = sikTablosu(kap);
    if (!sik || !sik.rows || !sik.rows[0]) return;
    var sHucreler = [].slice.call(sik.rows[0].cells);
    if (sHucreler.length < n) return;
    var degerler = sHucreler.slice(sHucreler.length - n);   // ilk hucre harf (A) ise atlanir
    var ilk = degerler[0].getBoundingClientRect();
    if (!ilk.width) return;                                  // gizli (pencere kapali) — sonra tekrar denenir
    // Genislikleri esitle, sonra bosluk hucresini kaydirarak sol kenarlari ust uste getir
    baslikTablo.style.tableLayout = 'fixed';
    baslikTablo.style.width = 'auto';
    degerler.forEach(function (d, j) { bHucreler[j].style.width = d.getBoundingClientRect().width + 'px'; bHucreler[j].style.boxSizing = 'border-box'; });
    bosluk.style.width = '0px'; bosluk.style.padding = '0';
    var fark = ilk.left - bHucreler[0].getBoundingClientRect().left;
    bosluk.style.width = Math.max(0, Math.round(fark)) + 'px';
    if (fark < 0) baslikTablo.style.marginLeft = Math.round(fark) + 'px';
    else baslikTablo.style.marginLeft = '';
  }

  var bekliyor = false;
  function hepsi() {
    bekliyor = false;
    document.querySelectorAll('td.tb-bosluk').forEach(function (b) { try { hizala(b); } catch (e) {} });
  }
  function planla() { if (!bekliyor) { bekliyor = true; requestAnimationFrame(hepsi); } }
  window.tabloBaslikHizala = planla;

  document.addEventListener('DOMContentLoaded', function () {
    planla();
    setTimeout(planla, 600); setTimeout(planla, 1500);       // gorseller / MathJax yerlesince
    if (window.MutationObserver) {
      new MutationObserver(function (kayitlar) {
        // Kendi yaptigimiz (baslik tablosu icindeki) degisiklikler donguye sokmasin
        for (var i = 0; i < kayitlar.length; i++) {
          var h = kayitlar[i].target, t = h && h.nodeType === 1 && h.closest ? h.closest('table') : null;
          if (!(t && t.querySelector('td.tb-bosluk'))) { planla(); return; }
        }
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    }
  });
  window.addEventListener('resize', planla);
  window.addEventListener('load', planla);
  document.addEventListener('load', function (e) { if (e.target && e.target.tagName === 'IMG') planla(); }, true);
})();
