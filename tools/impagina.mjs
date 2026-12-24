#!/usr/bin/env node
/**
 * Impaginazione de Il Cardine.
 *
 * Lavora SOLO sulle copie in dist/, dopo tools/build-static.mjs. Le sorgenti HTML
 * restano come sono: chi scrive un articolo continua a usare i modelli di sempre
 * (card nella home e nella sezione, .article-layout oppure .seo-guide) e la grafica
 * viene applicata qui, uguale per tutte le pagine.
 *
 * Che cosa fa:
 *  - testata, menu e piè di pagina comuni;
 *  - prima pagina e sezioni ricomposte dalle card presenti nelle sorgenti, in ordine
 *    di data e con ogni articolo una volta sola: l'apertura è sempre l'ultimo uscito
 *    nel campo della testata;
 *  - articoli: indice, testo e colonna, con lo stesso guscio per i due modelli;
 *  - caratteri ospitati nel sito e versione nell'indirizzo di CSS e JS.
 *
 * Che cosa non fa mai: cambiare il testo degli articoli. Alla fine ogni corpo viene
 * confrontato con la sorgente e, se è diverso, la build si ferma. L'unica aggiunta
 * ammessa è l'attributo id="par-N" sugli h2 che non ne hanno uno, per far funzionare
 * l'indice.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const leggi = (p) => readFileSync(p, "utf8");
const impronta = (p) => createHash("sha256").update(readFileSync(p)).digest("hex").slice(0, 12);

const V_CSS = impronta(join(DIST, "css/style.css"));
const V_JS = impronta(join(DIST, "js/cardine.js"));
const ATTACCO = leggi(join(ROOT, "assets/disegno/attacco-finestra.svg")).trim();
// Copertine con il titolo scritto dentro: negli elenchi l'articolo esce senza foto.
const COPERTINE_CON_TITOLO = new Set(JSON.parse(leggi(join(ROOT, "tools/copertine-con-titolo.json"))).articoli);

/* ---------- Sezioni, nell'ordine del menu: prima il campo della testata ---------- */
const SEZIONI = [
  { url: "/efficienza-energetica/", nome: "Efficienza Energetica", menu: 'Efficienza<span class="sr-only"> Energetica</span>', id: "s-efficienza" },
  { url: "/serramenti-infissi/", nome: "Serramenti e Infissi", menu: 'Serramenti<span class="sr-only"> e Infissi</span>', id: "s-serramenti" },
  { url: "/materiali-costruzione/", nome: "Materiali da Costruzione", menu: 'Materiali<span class="sr-only"> da Costruzione</span>', id: "s-materiali" },
  { url: "/ristrutturazioni/", nome: "Ristrutturazioni", menu: "Ristrutturazioni", id: "s-ristrutturazioni" },
  { url: "/normative/", nome: "Normative", menu: "Normative", id: "s-normative" },
  { url: "/incentivi-bonus/", nome: "Incentivi e Bonus", menu: 'Incentivi<span class="sr-only"> e Bonus</span>', id: "s-incentivi" },
  { url: "/impianti/", nome: "Impianti", menu: "Impianti", id: "s-impianti" },
  { url: "/tecnologie-innovazione/", nome: "Tecnologie e Innovazione", menu: 'Tecnologie<span class="sr-only"> e Innovazione</span>', id: "s-tecnologie" },
];
const sezioneDi = (url) => SEZIONI.find((s) => url.startsWith(s.url));
// Il campo della testata: da qui si sceglie l'apertura della prima pagina.
const CAMPO = ["/efficienza-energetica/", "/serramenti-infissi/", "/materiali-costruzione/"];

// Gruppi della sezione principale in prima pagina, per parte dell'edificio.
const GRUPPI = [
  { nome: "Cappotto, facciata e finestre", prova: /cappotto|facciat|finestr|cassonetto|persian|zoccol|balcon|soglia|insufflaggio|intercapedine|pluvial|parete/ },
  { nome: "Tetto, solai e diagnosi", prova: /tetto|sottotetto|solaio|falde|copertura|pavimento|termografia|blower|condono|isolamento|\bape\b/ },
  { nome: "Impianti ed energia", prova: /./ },
];

/* ---------- Attrezzi per l'HTML ---------- */
/** Primo elemento che comincia con `apre` (RegExp sul tag di apertura): { da, a, html, dentro }. */
function trova(html, apre, inizio = 0) {
  const re = new RegExp(apre.source, apre.flags.includes("g") ? apre.flags : apre.flags + "g");
  re.lastIndex = inizio;
  const m = re.exec(html);
  if (!m) return null;
  const tag = /^<([a-z0-9]+)/i.exec(m[0])[1];
  const fineApertura = html.indexOf(">", m.index) + 1;
  const passo = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  passo.lastIndex = fineApertura;
  let liv = 1;
  let x;
  while ((x = passo.exec(html))) {
    liv += x[1] ? -1 : 1;
    if (!liv) return { da: m.index, a: passo.lastIndex, html: html.slice(m.index, passo.lastIndex), dentro: html.slice(fineApertura, x.index), apertura: html.slice(m.index, fineApertura) };
  }
  throw new Error(`Elemento <${tag}> non chiuso`);
}
const trovaTutti = (html, apre) => {
  const out = [];
  let i = 0;
  let e;
  while ((e = trova(html, apre, i))) {
    out.push(e);
    i = e.a;
  }
  return out;
};
const testo = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const attr = (tag, nome) => (new RegExp(`\\b${nome}="([^"]*)"`).exec(tag) || [])[1] || "";
const senza = (html, e) => (e ? html.slice(0, e.da) + html.slice(e.a) : html);

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const dataItaliana = (iso) => {
  const [a, m, g] = iso.slice(0, 10).split("-").map(Number);
  return `${g === 1 ? "1°" : g} ${MESI[m - 1]} ${a}`;
};

/* ---------- Pagine ---------- */
function pagine(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return pagine(p);
    return n.endsWith(".html") ? [p] : [];
  });
}
const SITO = new Map();
for (const file of pagine(DIST)) {
  const url = "/" + relative(DIST, file).replace(/index\.html$/, "").replaceAll("\\", "/");
  SITO.set(url, { file, url, prima: leggi(file) });
}

/* ---------- Articoli: dati dalle pagine, titoli ed estratti dalle card già pubblicate ---------- */
const ARTICOLI = new Map();
for (const { url, prima } of SITO.values()) {
  if (!sezioneDi(url) || SEZIONI.some((s) => s.url === url)) continue;
  const main = trova(prima, /<main\b/).dentro;
  const data = (/"datePublished"\s*:\s*"([^"]+)"/.exec(prima) || [])[1] || (/<time datetime="([^"]+)"/.exec(main) || [])[1];
  if (!data) throw new Error(`Data di pubblicazione non trovata in ${url}`);
  const fig = trova(main, /<figure\b/);
  const img = (fig && /<img\b[^>]*>/.exec(fig.html)) || /<img\b[^>]*src="\/(?:editorial-assets|assets\/img)\/[^>]*>/.exec(main);
  const occhiello = trova(main, /<(?:p|span)\b[^>]*class="kicker"[^>]*>/);
  ARTICOLI.set(url, {
    url,
    data,
    sezione: sezioneDi(url),
    titolo: trova(main, /<h1\b/).dentro.trim(),
    estratto: "",
    minuti: (/(\d+)\s*min/.exec(testo(main.slice(0, 9000))) || [])[1] || "",
    img: img ? { src: attr(img[0], "src"), alt: attr(img[0], "alt"), w: attr(img[0], "width") || "1200", h: attr(img[0], "height") || "675" } : null,
    sponsorizzato: /sponsorizzat/i.test(occhiello ? testo(occhiello.html) : ""),
  });
}
/** Le card di una pagina sorgente: titolo ed estratto con cui l'articolo è già presentato ai lettori. */
function cardDi(html) {
  const card = new Map();
  for (const c of trovaTutti(html, /<article\b/)) {
    const h = trova(c.html, /<h[23]\b/);
    const url = h && attr(h.dentro, "href");
    if (!ARTICOLI.has(url) || card.has(url)) continue;
    const est = trova(c.html, /<p\b[^>]*class="(?:card-excerpt|standfirst)"[^>]*>/);
    // Nelle card aziendali l'estratto comincia con «Contenuto sponsorizzato»: la scritta passa sopra il titolo, in evidenza.
    card.set(url, { titolo: trova(h.dentro, /<a\b/).dentro.trim(), ...(est ? { estratto: est.dentro.trim().replace(/^Contenuto sponsorizzato\s*·\s*/, "") } : {}) });
  }
  return card;
}
for (const url of ["/", ...SEZIONI.map((s) => s.url)]) {
  for (const [u, c] of cardDi(trova(SITO.get(url).prima, /<main\b/).dentro)) {
    const a = ARTICOLI.get(u);
    if (!a.daCard) Object.assign(a, c, { daCard: true });
  }
}
for (const a of ARTICOLI.values()) {
  if (!a.estratto) a.estratto = (/<meta\b[^>]*name="description"[^>]*>/.exec(SITO.get(a.url).prima) || [""])[0].replace(/^.*content="([^"]*)".*$/, "$1");
}
const PER_DATA = [...ARTICOLI.values()].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : a.url < b.url ? -1 : 1));

/* ---------- Un articolo negli elenchi ---------- */
const conFoto = (a) => a.img && !COPERTINE_CON_TITOLO.has(a.url);
const segnalazione = (a) => (a.sponsorizzato ? '<span class="sponsor">Contenuto sponsorizzato</span>' : "");
/**
 * forma: "grande" (foto e titolo grandi), "foto" (foto sopra), "riga" (miniatura a lato), "testo".
 */
function pezzo(a, { forma = "foto", h = "h3", estratto = true, sezione = false, subito = false } = {}) {
  const foto = forma !== "testo" && conFoto(a);
  const f = foto || forma === "grande" ? forma : "testo";
  const figura = foto
    ? `<a class="pz-foto" href="${a.url}" tabindex="-1" aria-hidden="true"><img src="${a.img.src}" alt="${a.img.alt}" width="${a.img.w}" height="${a.img.h}" ${subito ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></a>`
    : "";
  const dove = sezione ? `<a href="${a.sezione.url}">${a.sezione.nome}</a>, ` : "";
  return (
    `<article class="pz pz--${f}">${figura}<div class="pz-testo">${segnalazione(a)}<${h} class="pz-titolo"><a href="${a.url}">${a.titolo}</a></${h}>` +
    (estratto && a.estratto ? `<p class="pz-estratto">${a.estratto}</p>` : "") +
    `<p class="pz-data">${dove}<time datetime="${a.data.slice(0, 10)}">${dataItaliana(a.data)}</time></p></div></article>`
  );
}

/* ---------- Parti comuni ---------- */
const LENTE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l5 5" stroke="currentColor" stroke-width="1.8"/></svg>';

function testata(url) {
  const corrente = (u) => (url === u ? ' aria-current="page"' : url.startsWith(u) && u !== "/" ? ' aria-current="true"' : "");
  const voci = SEZIONI.map((s) => `<li><a href="${s.url}"${corrente(s.url)}>${s.menu}</a></li>`).join("\n");
  const cerca =
    url === "/cerca/"
      ? ""
      : `<form class="cerca" role="search" action="/cerca/" method="get"><label class="sr-only" for="cerca-testata">Cerca nel sito</label><input type="search" id="cerca-testata" name="q" placeholder="Cerca nel sito" autocomplete="off"><button type="submit" aria-label="Cerca">${LENTE}</button></form>
<a class="cerca-tel" href="/cerca/" aria-label="Cerca nel sito">${LENTE}</a>`;
  return `<header class="testata">
<div class="container testata-griglia">
<span class="parete" aria-hidden="true"></span>
<div class="servizio">
<span class="tb-date" data-tb-date></span>
<nav class="tb-links" aria-label="Link utili">
<a href="/chi-siamo/">Chi siamo</a>
<a href="/redazione/">Redazione</a>
<a href="/diventa-autore/">Diventa autore</a>
<a href="/contatti/">Contatti</a>
<a href="/pubblicita/">Pubblicità</a>
<a href="/feed.xml">RSS</a>
<a href="/#newsletter">Newsletter</a>
</nav>
</div>
<div class="nome-blocco">
<a class="nome" href="/" aria-label="Il Cardine — Home">Il Cardine</a>
<p class="mh-tagline">Involucro e riqualificazione energetica: cappotto, isolamento, APE, case green.</p>
</div>
${cerca}
<nav class="mainnav" aria-label="Navigazione principale">
<ul id="nav-list">
${voci}
<li><a href="/calcolatore-fotovoltaico/"${corrente("/calcolatore-fotovoltaico/")}>Calcolatore FV</a></li>
</ul>
</nav>
</div>
</header>`;
}

/** I collegamenti che stavano nella striscia «In evidenza» sotto il menu. */
function inEvidenza(links) {
  if (!links.length) return "";
  return `<section class="evidenza" aria-label="In evidenza"><div class="container"><p class="evidenza-titolo">In evidenza</p><ul>${links.map((l) => `<li>${l}</li>`).join("")}</ul></div></section>`;
}

/** Il piè di pagina resta quello delle sorgenti (voci, testi, dati dell'editore), con il disegno sopra. */
function piede(footer) {
  const f = footer
    .replace(/(<a\b[^>]*class="f-logo"[^>]*>)[\s\S]*?(<\/a>)/, "$1Il Cardine$2")
    .replace(/<a\b[^>]*class="btn"[^>]*href="\/#newsletter"[^>]*>([\s\S]*?)<\/a>/, '<a class="f-iscriviti" href="/#newsletter">$1</a>');
  return f.replace(/(<footer\b[^>]*>)/, `$1\n<div class="pianta"><span class="pianta-parete"></span>${ATTACCO}<span class="pianta-vetro"></span></div>`);
}

const GUIDE_TITOLO = "Guide di riferimento";
/** Riquadro «I più letti» della sorgente: nome vero, e senza gli articoli che la pagina mostra già altrove. */
function rinominaGuide(h, esclusi = []) {
  const w = trova(h, /<section class="widget" aria-labelledby="piu-letti"/);
  if (!w) return h;
  const voci = trovaTutti(w.html, /<li\b/).filter((li) => !esclusi.includes(attr(li.html, "href")));
  const nuovo = voci.length
    ? `<section class="widget" aria-labelledby="piu-letti"><h3 class="w-title" id="piu-letti">${GUIDE_TITOLO}</h3><ol class="rank-list">${voci.map((v) => v.html).join("\n")}</ol></section>`
    : "";
  return h.slice(0, w.da) + nuovo + h.slice(w.a);
}
/** Le guide della colonna: stessi collegamenti di prima, con il nome giusto (non sono classifiche di lettura). */
function guide(esclusi = [], id = "piu-letti") {
  const vecchia = trova(SITO.get("/").prima, /<ol class="rank-list"/).html;
  const voci = trovaTutti(vecchia, /<li\b/).filter((li) => !esclusi.includes(attr(li.html, "href")));
  return `<section class="widget" aria-labelledby="${id}"><h3 class="w-title" id="${id}">${GUIDE_TITOLO}</h3><ol class="rank-list">${voci.map((v) => v.html).join("\n")}</ol></section>`;
}

function slot(html, nome) {
  const e = trova(html, new RegExp(`<div\\b[^>]*data-ad-slot="${nome}"[^>]*>`));
  return e ? e.html : "";
}

/* ---------- Prima pagina ---------- */
// La pubblicità di mezzo va dentro la colonna, non in fondo: lì toccherebbe la striscia del piè di pagina.
function dopoIlSecondo(colonna, pubblicita) {
  const fine = "</article>";
  const i = colonna.indexOf(fine, colonna.indexOf(fine) + 1);
  return i < 0 ? colonna + pubblicita : colonna.slice(0, i + fine.length) + pubblicita + colonna.slice(i + fine.length);
}

function primaPagina(p) {
  const main = trova(p.prima, /<main\b/);
  const h1 = trova(main.dentro, /<h1\b/).html;
  const usati = new Set();
  const prendi = (lista, n, prova = () => true) => {
    const out = [];
    for (const a of lista) {
      if (out.length === n) break;
      if (usati.has(a.url) || !prova(a)) continue;
      usati.add(a.url);
      out.push(a);
    }
    return out;
  };
  const guideUrl = trovaTutti(trova(main.dentro, /<ol class="rank-list"/).html, /<li\b/).map((l) => attr(l.html, "href"));

  const [apertura] = prendi(PER_DATA, 1, (a) => CAMPO.includes(a.sezione.url) && conFoto(a) && !a.sponsorizzato);
  guideUrl.forEach((u) => usati.add(u));
  const ultimi = prendi(PER_DATA, 10);
  const nl = trova(main.dentro, /<section\b[^>]*id="newsletter"/).html;
  const leader = slot(p.prima, "leaderboard-top") + slot(p.prima, "mobile-top");

  // Tre pezzi grandi con la foto; gli altri in fila, sempre per data.
  const conF = ultimi.filter(conFoto);
  const [secondo, ...resto1] = conF;
  const seconda = resto1.slice(0, 2);
  const terza = resto1.slice(2, 5);
  const mostrati = new Set([secondo, ...seconda, ...terza]);
  const fila = ultimi.filter((a) => !mostrati.has(a));

  const testaSezione = (s, breve = false) =>
    `<div class="sez-testa"><h2 id="${s.id}">${s.nome}</h2><a class="more" href="${s.url}">${breve ? 'Tutti<span class="sr-only"> gli articoli' : 'Tutti gli articoli<span class="sr-only">'} di ${s.nome}</span></a></div>`;
  const diSezione = (u) => prendi(PER_DATA, 99, (a) => a.sezione.url === u);
  const sez = Object.fromEntries(SEZIONI.map((s) => [s.url, s]));

  // Efficienza Energetica: tre gruppi per parte dell'edificio.
  const eff = diSezione("/efficienza-energetica/");
  const gruppi = GRUPPI.map((g) => ({ ...g, art: [] }));
  for (const a of eff) gruppi.find((g) => g.prova.test(a.url.split("/")[2])).art.push(a);
  const colonne = gruppi
    .filter((g) => g.art.length)
    .map((g) => {
      const primo = g.art.find((a) => conFoto(a) && !a.sponsorizzato);
      const altri = g.art.filter((a) => a !== primo);
      return `<div class="gruppo${altri.length > 6 ? " gruppo-doppio" : ""}"><h3 class="gruppo-nome">${g.nome}</h3><div class="gruppo-voci">${primo ? pezzo(primo, { forma: "foto", h: "h4" }) : ""}${altri.map((a) => pezzo(a, { forma: "riga", h: "h4", estratto: false })).join("")}${altri.length > 6 ? slot(p.prima, "sidebar-rect") : ""}</div></div>`;
    })
    .join("\n");

  // Una sezione con il pezzo con foto da un lato e gli altri accanto.
  const aDueLati = (u, verso) => {
    const lista = diSezione(u);
    const primo = lista.find((a) => conFoto(a) && !a.sponsorizzato) || lista[0];
    // Sotto la foto grande scendono gli ultimi pezzi, quanto basta perché i due lati finiscano insieme.
    const altri = lista.filter((a) => a !== primo);
    const sotto = altri.splice(altri.length - Math.floor(altri.length / 4));
    return `<section class="sezione" aria-labelledby="${sez[u].id}"><div class="container">${testaSezione(sez[u])}<div class="due-lati ${verso}"><div class="lato-grande">${pezzo(primo, { forma: "grande" })}${sotto.map((a) => pezzo(a, { forma: "riga" })).join("")}</div><div class="accanto">${altri.map((a) => pezzo(a, { forma: "riga" })).join("")}</div></div></div></section>`;
  };
  const colonna = (u, forma) => {
    const lista = diSezione(u);
    return `<section class="colonna-sez" aria-labelledby="${sez[u].id}">${testaSezione(sez[u], true)}${lista.map((a, i) => pezzo(a, { forma: i === 0 ? forma : "riga", estratto: i === 0 || forma === "testo" })).join("")}</section>`;
  };

  const corpo = `
${h1}
<section class="apertura" aria-label="In apertura">
<div class="ap-griglia">
<div class="ap-testo"><h2 class="ap-titolo"><a href="${apertura.url}">${apertura.titolo}</a></h2>
<p class="standfirst">${apertura.estratto}</p>
<p class="pz-data"><a href="${apertura.sezione.url}">${apertura.sezione.nome}</a>, <time datetime="${apertura.data.slice(0, 10)}">${dataItaliana(apertura.data)}</time>${apertura.minuti ? `, ${apertura.minuti} minuti` : ""}</p></div>
<figure class="ap-foto"><a href="${apertura.url}" tabindex="-1" aria-hidden="true"><img src="${apertura.img.src}" alt="${apertura.img.alt}" width="${apertura.img.w}" height="${apertura.img.h}" fetchpriority="high" decoding="async"></a><figcaption aria-hidden="true">${apertura.img.alt}</figcaption></figure>
</div>
</section>
<div class="striscia">${leader}</div>
<section class="sezione prima-sez" aria-labelledby="ultimi">
<div class="container">
<div class="sez-testa"><h2 id="ultimi">Ultimi articoli</h2><a class="more" href="/sitemap/">Tutti gli articoli</a></div>
<div class="con-colonna">
<div class="ultimi">
<div class="ult-alto">${pezzo(secondo, { forma: "grande" })}<div class="accanto">${seconda.map((a) => pezzo(a, { forma: "foto", estratto: false })).join("")}</div></div>
<div class="ult-terza">${terza.map((a) => pezzo(a, { forma: "foto" })).join("")}</div>
<div class="ult-fila">${fila.map((a) => pezzo(a, { forma: "riga", sezione: a.sezione.url !== "/efficienza-energetica/" })).join("")}</div>
</div>
<aside class="sidebar">
${guide([], "guide-riferimento")}
${nl}
${slot(p.prima, "sidebar-halfpage")}
</aside>
</div>
</div>
</section>
<section class="sezione sez-campo" aria-labelledby="s-efficienza">
<div class="strati" aria-hidden="true"></div>
<div class="container">
${testaSezione(sez["/efficienza-energetica/"])}
<div class="gruppi">
${colonne}
</div>
</div>
</section>
${aDueLati("/serramenti-infissi/", "foto-sinistra")}
${aDueLati("/ristrutturazioni/", "foto-destra")}
<section class="sezione sez-campite" aria-label="Materiali, impianti e tecnologie">
<div class="container tre-colonne">
${colonna("/materiali-costruzione/", "foto")}
${colonna("/impianti/", "foto")}
<div class="colonna-doppia">${colonna("/tecnologie-innovazione/", "foto")}${slot(p.prima, "infeed-1")}</div>
</div>
</section>
<section class="sezione" aria-label="Regole e incentivi">
<div class="container due-colonne">
<div class="colonna-doppia">${dopoIlSecondo(colonna("/normative/", "testo"), slot(p.prima, "infeed-2"))}</div>
${colonna("/incentivi-bonus/", "foto")}
</div>
</section>
`;
  // Controllo: ogni articolo pubblicato è in prima pagina, una volta sola.
  for (const a of ARTICOLI.values()) {
    const n = corpo.split(`<a href="${a.url}">`).length - 1;
    if (n !== 1) throw new Error(`Prima pagina: ${a.url} compare ${n} volte`);
  }
  return { main: main.apertura + corpo + "</main>", slotUsati: true };
}

/* ---------- Sezioni ---------- */
function paginaSezione(p, s) {
  const main = trova(p.prima, /<main\b/);
  const testa = trova(main.dentro, /<div class="container page-head"/).dentro;
  const briciole = trova(testa, /<nav\b[^>]*breadcrumbs/).html;
  const h1 = trova(testa, /<h1\b/).html;
  const intro = trova(testa, /<p class="page-intro"/).html;
  const layout = trova(main.dentro, /<div class="layout-main"/).dentro;
  const aside = trova(layout, /<aside\b/).html;
  const sinistra = layout.slice(0, layout.indexOf(aside));
  // Tutto ciò che nella sezione non è una card resta: percorsi di lettura, domande, guide correlate.
  const widget = trovaTutti(sinistra, /<section\b[^>]*class="widget"/).map((w) => w.html.replace(/ style="[^"]*"/, ""));
  const correlate = widget.filter((w) => w.includes('id="guide-correlate"'));
  const percorsi = widget.filter((w) => !w.includes('id="guide-correlate"'));
  // In coda alle sorgenti ci sono riquadri che annunciano singoli articoli: il testo passa all'articolo nell'elenco.
  const coda = main.dentro.slice(trova(main.dentro, /<div class="container">\s*<div class="layout-main"/).a);
  const testiCoda = new Map();
  for (const c of trovaTutti(coda, /<section\b/)) {
    const url = (/href="([^"]+)"/.exec(c.html) || [])[1];
    // Un riquadro che non annuncia un articolo resta in pagina: non deve fermare la pubblicazione.
    if (!ARTICOLI.has(url)) {
      percorsi.push(c.html.replace(/ style="[^"]*"/g, ""));
      continue;
    }
    const par = trovaTutti(c.dentro, /<p\b/).map((x) => x.dentro).filter((x) => !/<a\b/.test(x)).map((x) => x.trim());
    testiCoda.set(url, par);
  }
  // Ogni sezione tiene i titoli e gli estratti che ha già; dove manca l'estratto si usa quello del riquadro in coda.
  const card = cardDi(main.dentro);
  const lista = PER_DATA.filter((a) => a.sezione === s).map((a) => {
    const sua = card.get(a.url) || {};
    const coda = testiCoda.get(a.url)?.join(" ");
    return { ...a, ...sua, estratto: sua.estratto || coda || a.estratto };
  });
  // Apre sempre il più recente: se la copertina ha il titolo dentro, l'apertura è solo di testo.
  const primo = lista.find((a) => !a.sponsorizzato) || lista[0];
  const altri = lista.filter((a) => a !== primo);
  const lead = slot(p.prima, "leaderboard-top") + slot(p.prima, "mobile-top");
  // Accanto alla colonna stanno i più recenti; il resto continua sotto a tutta larghezza.
  const poche = altri.length <= 4;
  const accanto = altri.length <= 8 ? altri : altri.slice(0, 6);
  const sotto = altri.slice(accanto.length);
  const elenco = (lista, stretto) => (lista.length ? `<div class="elenco${stretto ? " elenco-stretto" : ""}">${lista.map((a) => pezzo(a, { forma: "riga", h: "h2" })).join("")}</div>` : "");
  const corpo = `
<div class="testa-sezione"><div class="container">${briciole}<div class="ts-griglia">${h1}${intro}</div></div><div class="strati" aria-hidden="true"></div></div>
<div class="container">
<div class="con-colonna">
<div>
${pezzo(primo, { forma: "grande", h: "h2", subito: true })}
${elenco(accanto, true)}
${poche ? `<div class="percorsi">${percorsi.join("\n")}</div>` : ""}
${correlate.join("\n")}
</div>
${rinominaGuide(aside, lista.map((a) => a.url))}
</div>
</div>
<div class="striscia">${lead}</div>
${poche ? "" : `<div class="percorsi percorsi-largo"><div class="container${percorsi.length > 1 ? " percorsi-due" : ""}">${percorsi.join("\n")}</div></div>`}
${sotto.length ? `<div class="container">${elenco(sotto, false)}</div>` : ""}
`;
  return { main: main.apertura + corpo + "</main>" };
}

/* ---------- Articoli ---------- */
function indiceDi(corpo) {
  let n = 0;
  const voci = [];
  const nuovo = corpo.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/g, (tutto, a, dentro) => {
    let id = attr(a, "id");
    let html = tutto;
    if (!id) {
      id = `par-${++n}`;
      html = `<h2 id="${id}"${a}>${dentro}</h2>`;
    }
    voci.push(`<li><a href="#${id}">${dentro.replace(/<[^>]+>/g, "").trim()}</a></li>`);
    return html;
  });
  return { corpo: nuovo, nav: voci.length > 2 ? `<nav class="article-toc" aria-label="Indice della guida"><p class="toc-title">In questa guida</p><ol>${voci.join("")}</ol></nav>` : "" };
}
const linkInterni = (html) => new Set([...html.matchAll(/href="(\/[a-z0-9-]+\/[a-z0-9-]+\/)"/g)].map((m) => m[1]));

/** Articoli vicini per argomento: stessa sezione, parole in comune nell'indirizzo, poi data. */
function vicini(a, esclusi, n) {
  const parole = (u) => new Set(u.split("/")[2].split("-").filter((w) => w.length > 4));
  const mie = parole(a.url);
  return PER_DATA.filter((b) => b.url !== a.url && !esclusi.has(b.url) && !b.sponsorizzato)
    .map((b, i) => ({ b, voto: (b.sezione === a.sezione ? 3 : 0) + [...parole(b.url)].filter((w) => mie.has(w)).length * 2 - i / 100 }))
    .sort((x, y) => y.voto - x.voto)
    .slice(0, n)
    .map((x) => x.b);
}

function articoloLungo(p, a) {
  let main = trova(p.prima, /<main\b/).html;
  const inCoda = trova(main, /<section class="related container"/);
  main = rinominaGuide(main, [a.url, ...(inCoda ? linkInterni(inCoda.html) : [])]);
  // Senza indice nel testo se ne aggiunge uno accanto, con i titoli che ci sono già.
  const corpo = trova(main, /<(?:div|article|section)\b[^>]*class="article-body[^>]*>/);
  if (!/article-toc/.test(corpo.html)) {
    const { corpo: nuovo, nav } = indiceDi(corpo.html);
    main = main.slice(0, corpo.da) + nav + nuovo + main.slice(corpo.a);
  }
  main = main.replace(/class="article-layout(?: container)?"/, 'class="article-layout container"');
  // Correlati: le stesse card di prima, con la forma nuova.
  const cor = trova(main, /<section class="related container"/);
  if (cor) {
    const griglia = trova(cor.html, /<div class="related-grid"/);
    const card = trovaTutti(griglia.dentro, /<article\b/).map((c) => {
      const h = trova(c.html, /<h[23]\b/);
      const art = ARTICOLI.get(attr(h.dentro, "href"));
      if (!art) return c.html;
      const est = trova(c.html, /<p class="card-excerpt"/);
      return pezzo({ ...art, titolo: trova(h.dentro, /<a\b/).dentro.trim(), estratto: est ? est.dentro.trim() : "" }, { forma: "foto" });
    });
    main = main.slice(0, cor.da) + cor.html.replace(griglia.html, `<div class="related-grid">${card.join("")}</div>`) + main.slice(cor.a);
  }
  return { main };
}

function articoloSemplice(p, a) {
  const main = trova(p.prima, /<main\b/);
  const art = trova(main.dentro, /<article class="seo-guide"/);
  let r = art.dentro;
  const togli = (re, serve = true) => {
    const e = trova(r, re);
    if (!e) {
      if (serve) throw new Error(`${p.url}: manca ${re}`);
      return "";
    }
    r = senza(r, e);
    return e.html;
  };
  r = r.replace(/<\/?header\b[^>]*>/g, "");
  const nav = togli(/<nav aria-label="Percorso"/);
  const occhiello = togli(/<p class="kicker"/, false);
  const h1 = togli(/<h1\b/);
  const firma = togli(/<p class="byline"/);
  const gpref = togli(/<div class="gpref-wrap"/, false);
  const figura = togli(/<figure\b/, false).replace(/<figure\b/, '<figure class="article-hero"');
  const indiceVecchio = togli(/<nav aria-label="Indice/, false).replace("<nav ", '<nav class="article-toc" ').replace("<strong>", '<strong class="toc-title">');
  const { corpo, nav: indiceNuovo } = indiceVecchio ? { corpo: r, nav: "" } : indiceDi(r);
  // Rimando scritto dalla redazione sotto l'articolo: resta, in fondo alla colonna di lettura.
  const rimando = trovaTutti(main.dentro.slice(main.dentro.indexOf(art.html) + art.html.length), /<section class="container"/)
    .map((x) => x.html.replace('class="container"', 'class="rimando"')).join("");
  const collegati = linkInterni(r + rimando);
  const sezione = PER_DATA.filter((b) => b.sezione === a.sezione && b.url !== a.url && !b.sponsorizzato && !collegati.has(b.url)).slice(0, 5);
  const altri = vicini(a, new Set([...collegati, ...sezione.map((b) => b.url)]), 4);
  const esclusiGuide = [...sezione, ...altri].map((b) => b.url).concat(a.url);
  return {
    main: `${main.apertura}<article class="articolo">
<header class="article-head container">${nav}${occhiello}${h1}<div class="firma-riga">${firma}${gpref}</div></header>
<div class="article-layout container">
${indiceVecchio || indiceNuovo}
<div class="article-body">${figura}${corpo.trim()}${rimando}</div>
<aside class="sidebar">
<section class="widget" aria-labelledby="stessa-sezione"><h2 class="w-title" id="stessa-sezione">Nella stessa sezione</h2>${sezione.map((b, i) => pezzo(b, { forma: i === 0 ? "foto" : "testo", estratto: false })).join("")}</section>
${guide(esclusiGuide, "guide-riferimento")}
</aside>
</div>
<section class="related container" aria-labelledby="leggi-anche"><h2 id="leggi-anche">Leggi anche</h2><div class="related-grid">${altri.map((b) => pezzo(b, { forma: "foto" })).join("")}</div></section>
</article></main>`,
  };
}

/* ---------- Tutto insieme ---------- */
const STILE_GUIDA = /<style>\s*\.seo-guide\{[\s\S]*?<\/style>\s*/g;
let fatte = 0;
for (const p of SITO.values()) {
  let h = p.prima;
  const a = ARTICOLI.get(p.url);
  const s = SEZIONI.find((x) => x.url === p.url);

  // --- <head>: caratteri ospitati qui, versione nel CSS
  h = h
    .replace(/<link\b[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^"]*"[^>]*>\s*/g, "")
    .replace(STILE_GUIDA, "")
    .replace(/(<meta\b(?=[^>]*name="theme-color")[^>]*content=")[^"]*"/, '$1#f3f2ef"')
    .replace(/<link\b[^>]*href="\/css\/style\.css"[^>]*>/, `<link rel="preload" href="/assets/fonts/spectral-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="/css/style.css?v=${V_CSS}">`);
  if (!h.includes(`style.css?v=${V_CSS}`)) throw new Error(`${p.url}: foglio di stile non trovato`);
  h = h.replace("</body>", `<script defer src="/js/cardine.js?v=${V_JS}"></script>\n</body>`);

  // --- corpo della pagina
  const main = trova(h, /<main\b/);
  let nuovo;
  if (p.url === "/") nuovo = primaPagina(p).main;
  else if (s) nuovo = paginaSezione(p, s).main;
  else if (a && main.html.includes('class="article-layout"')) nuovo = articoloLungo(p, a).main;
  else if (a) nuovo = articoloSemplice(p, a).main;
  else {
    // Nella 404 le stesse guide sono già nel testo: nella colonna sarebbero doppie.
    const doppie = main.html.includes("<h2>Gli articoli più letti</h2>") ? [...linkInterni(main.html)] : [];
    nuovo = rinominaGuide(main.html, doppie).replace("<h2>Gli articoli più letti</h2>", `<h2>${GUIDE_TITOLO}</h2>`);
  }

  // --- testata e piè di pagina al posto dei blocchi comuni
  const inizio = trova(h, /<a class="skip-link"/);
  const salta = inizio ? inizio.html : '<a class="skip-link" href="#contenuto">Salta al contenuto</a>';
  const ticker = trova(h, /<div\b[^>]*class="ticker"/);
  const evidenza = p.url === "/" || !ticker ? [] : trovaTutti(ticker.html, /<a\b/).map((x) => x.html);
  const footer = trova(h, /<footer\b/);
  // La striscia in alto: in prima pagina e nelle sezioni sta sotto l'apertura; negli articoli fra il testo e i collegati.
  let alto = p.url === "/" || s ? "" : slot(p.prima, "leaderboard-top") + slot(p.prima, "mobile-top");
  const collegati = '<section class="related container"';
  if (alto && nuovo.includes(collegati)) {
    nuovo = nuovo.replace(collegati, `<div class="striscia">${alto}</div>\n${collegati}`);
    alto = "";
  }
  const basso = slot(p.prima, "footer-leaderboard");
  const corpoInizio = /<body\b[^>]*>/.exec(h);
  const testaHtml = h.slice(0, corpoInizio.index + corpoInizio[0].length);
  const codaHtml = h.slice(footer.a);
  h =
    testaHtml +
    `\n${salta}\n${testata(p.url)}\n` +
    nuovo +
    (alto ? `\n<div class="striscia">${alto}</div>` : "") +
    `\n${inEvidenza(evidenza)}` +
    (basso ? `\n<div class="striscia striscia-piede">${basso}</div>` : "") +
    `\n${piede(footer.html)}` +
    codaHtml;

  // --- controllo: il testo dell'articolo è identico alla sorgente
  if (a) {
    const blocco = (x) => {
      const e = trova(x, /<div\b[^>]*(?:class="article-body"|data-editorial-body)[^>]*>/);
      const dentro = trova(x, /<div data-editorial-body>/);
      return (dentro || e).dentro.replace(/ id="par-\d+"/g, "").trim();
    };
    if (blocco(p.prima) !== blocco(h)) throw new Error(`${p.url}: il corpo dell'articolo non coincide con la sorgente`);
  }
  // Nessuno spazio pubblicitario perso per strada.
  const slotDi = (x) => [...x.matchAll(/data-ad-slot="([^"]+)"/g)].map((m) => m[1]).sort().join();
  if (slotDi(p.prima) !== slotDi(h)) throw new Error(`${p.url}: spazi pubblicitari diversi\n${slotDi(p.prima)}\n${slotDi(h)}`);
  writeFileSync(p.file, h);
  fatte++;
}
console.log(`Impaginazione: ${fatte} pagine, ${ARTICOLI.size} articoli; apertura ${PER_DATA.find((a) => CAMPO.includes(a.sezione.url) && conFoto(a) && !a.sponsorizzato).url}`);
