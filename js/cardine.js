// Il Cardine: piccole comodità della grafica. Senza questo file le pagine si leggono lo stesso.
(function () {
  "use strict";
  // Sul telefono il menu scorre: la voce della sezione aperta deve essere in vista.
  var voce = document.querySelector(".mainnav [aria-current]");
  var riga = document.querySelector(".mainnav ul");
  if (voce && riga && riga.scrollWidth > riga.clientWidth) {
    riga.scrollLeft = voce.offsetLeft - riga.offsetLeft - (riga.clientWidth - voce.offsetWidth) / 2;
  }

  var indice = document.querySelector(".article-toc");
  if (!indice) return;

  // Sul telefono l'indice sta chiuso dietro il suo titolo, per arrivare subito al testo.
  var titolo = indice.querySelector(".toc-title, h2, strong, p");
  if (titolo) {
    var tasto = document.createElement("button");
    tasto.type = "button";
    tasto.className = "toc-tasto";
    tasto.textContent = titolo.textContent;
    tasto.setAttribute("aria-expanded", "false");
    titolo.parentNode.insertBefore(tasto, titolo);
    indice.classList.add("ha-tasto");
    tasto.addEventListener("click", function () {
      tasto.setAttribute("aria-expanded", String(indice.classList.toggle("aperto")));
    });
  }

  // Al computer l'indice segue la lettura e segna il paragrafo in cui ci si trova.
  var link = Array.prototype.slice.call(indice.querySelectorAll('a[href^="#"]'));
  var punti = link.map(function (a) { return document.getElementById(decodeURIComponent(a.hash.slice(1))); });
  var attesa = false;
  var segna = function () {
    attesa = false;
    var qui = -1;
    for (var i = 0; i < punti.length; i++) {
      if (punti[i] && punti[i].getBoundingClientRect().top < 160) qui = i;
    }
    link.forEach(function (a, i) {
      if (i === qui) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    });
  };
  window.addEventListener("scroll", function () {
    if (!attesa) { attesa = true; window.requestAnimationFrame(segna); }
  }, { passive: true });
  segna();
})();
