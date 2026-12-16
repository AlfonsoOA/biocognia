/* BIOCOGNIA · comun/banco.js
   Carga y filtrado del banco de preguntas de QUAESTIA. Lo usan la app del alumnado
   (quaestia/index.html) y la página de exportación del profesorado (quaestia/preguntas.html),
   para que el filtrado sea exactamente el mismo en las dos.
   Autoría: Alfonso Olaya Abril (Universidad de Córdoba).
*/
const BC_TEMAS = [1, 2, 3, 4, 5, 6, 7];
const BC_BLOOM = ["B1", "B2", "B3", "B4", "B5", "B6"];
const BC_BLOOM_ES = { B1: "Recordar", B2: "Comprender", B3: "Aplicar", B4: "Analizar", B5: "Evaluar", B6: "Crear" };
const BC_BLOOM_EN = { B1: "Remember", B2: "Understand", B3: "Apply", B4: "Analyze", B5: "Evaluate", B6: "Create" };

// Descarga los JSON de los temas. «base» es la ruta hasta la carpeta data/ (por defecto, la de la página).
async function bcCargarBanco(base = "") {
  const datos = await Promise.all(BC_TEMAS.map((t) => fetch(`${base}data/tema0${t}.json`)
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })));
  const banco = [], meta = {};
  for (const d of datos) {
    meta[d.tema] = { titulo: d.titulo, secciones: d.secciones || {}, conceptos: d.conceptos_clave || {} };
    for (const q of d.preguntas) banco.push(q);
  }
  return { banco, meta };
}

// Baraja y recorta. Sin n, devuelve la lista entera barajada.
function bcMuestra(arr, n) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return n == null ? a : a.slice(0, n);
}

// Filtra por tipo, temas, secciones y niveles de Bloom. Una lista vacía no filtra por ese criterio.
function bcFiltrar(banco, { tipos, temas, secciones, blooms } = {}) {
  let pool = banco;
  if (tipos && tipos.length) pool = pool.filter((q) => tipos.includes(q.tipo));
  if (temas && temas.length) pool = pool.filter((q) => temas.includes(q.tema));
  if (secciones && secciones.length) pool = pool.filter((q) => secciones.includes(q.seccion));
  if (blooms && blooms.length) pool = pool.filter((q) => blooms.includes(q.bloom));
  return pool;
}
