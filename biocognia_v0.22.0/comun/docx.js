/* BIOCOGNIA · comun/docx.js
   Generador mínimo de documentos .docx en el navegador, sin dependencias externas.
   Escribe un ZIP sin compresión (método «store») con lo imprescindible para que Word,
   LibreOffice y Google Docs lo abran y lo dejen editar con normalidad.

   Uso:
     const blob = bcDocx([
       { texto: "Título", tam: 32, negrita: true },
       { texto: "Un párrafo normal." },
       { partes: [{ texto: "Respuesta: " }, { texto: "a, c, e", negrita: true }] },
       {},                                   // párrafo en blanco
     ]);

   Cada párrafo admite: texto o partes[], negrita, cursiva, tam (media-puntos: 24 = 12 pt),
   sangria (en cm), centrado y gris.
   Autoría: Alfonso Olaya Abril (Universidad de Córdoba). Licencia: la de BIOCOGNIA.
*/

/* ---------- CRC-32 ---------- */
const BC_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function bcCrc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = BC_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------- ZIP «store» ---------- */
function bcZip(archivos) {
  const enc = new TextEncoder(), locales = [], central = [];
  let desp = 0;
  const u16 = (n) => [n & 0xff, (n >> 8) & 0xff];
  const u32 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  for (const [nombre, contenido] of archivos) {
    const datos = typeof contenido === "string" ? enc.encode(contenido) : contenido;
    const nom = enc.encode(nombre), crc = bcCrc32(datos);
    // Fecha fija (1980-01-01): el documento no depende de cuándo se genere.
    const cab = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(33),
                 ...u32(crc), ...u32(datos.length), ...u32(datos.length), ...u16(nom.length), ...u16(0)];
    locales.push(new Uint8Array(cab), nom, datos);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0),
      ...u16(0), ...u16(33), ...u32(crc), ...u32(datos.length), ...u32(datos.length),
      ...u16(nom.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(desp)]), nom);
    desp += cab.length + nom.length + datos.length;
  }
  const tamCentral = central.reduce((s, a) => s + a.length, 0);
  const fin = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(archivos.length),
    ...u16(archivos.length), ...u32(tamCentral), ...u32(desp), ...u16(0)]);
  return new Blob([...locales, ...central, fin], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

/* ---------- XML ---------- */
function bcXmlEsc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
// Un «run» de Word. Los saltos de línea se convierten en <w:br/>.
function bcRun(p, heredado = {}) {
  const neg = p.negrita ?? heredado.negrita, cur = p.cursiva ?? heredado.cursiva;
  const tam = p.tam ?? heredado.tam, gris = p.gris ?? heredado.gris;
  const vert = p.sub ? '<w:vertAlign w:val="subscript"/>' : p.sup ? '<w:vertAlign w:val="superscript"/>' : "";
  const pr = `<w:rPr>${neg ? "<w:b/>" : ""}${cur ? "<w:i/>" : ""}${tam ? `<w:sz w:val="${tam}"/><w:szCs w:val="${tam}"/>` : ""}${gris ? '<w:color w:val="666666"/>' : ""}${vert}</w:rPr>`;
  const txt = bcXmlEsc(p.texto).split("\n").map((t) => `<w:t xml:space="preserve">${t}</w:t>`).join("<w:br/>");
  return `<w:r>${pr}${txt}</w:r>`;
}
function bcParrafo(p) {
  const partes = p.partes || (p.texto != null ? [{ texto: p.texto }] : []);
  const sangria = p.sangria ? `<w:ind w:left="${Math.round(p.sangria * 567)}"/>` : "";
  const pPr = `<w:pPr>${p.centrado ? '<w:jc w:val="center"/>' : ""}${sangria}<w:spacing w:after="${p.espacio ?? 120}"/></w:pPr>`;
  return `<w:p>${pPr}${partes.map((x) => bcRun(x, p)).join("")}</w:p>`;
}

/* ---------- Texto del banco (<sub>, <sup>, <i>) → partes ---------- */
// Convierte el marcado mínimo que llevan los enunciados en partes con formato,
// para que en el documento se vean los subíndices y los superíndices.
function bcPartesRicas(s, base = {}) {
  const partes = [];
  const re = /<(\/?)(sub|sup|i)>/g;
  let pos = 0, m, estado = { sub: false, sup: false, cursiva: false };
  const añade = (txt) => { if (txt) partes.push({ texto: txt, ...base, sub: estado.sub || undefined, sup: estado.sup || undefined, cursiva: estado.cursiva || base.cursiva || undefined }); };
  while ((m = re.exec(String(s || ""))) !== null) {
    añade(String(s).slice(pos, m.index));
    const clave = m[2] === "i" ? "cursiva" : m[2];
    estado[clave] = !m[1];
    pos = re.lastIndex;
  }
  añade(String(s || "").slice(pos));
  return partes.length ? partes : [{ texto: "", ...base }];
}

/* ---------- Documento ---------- */
function bcDocx(parrafos) {
  const cuerpo = parrafos.map(bcParrafo).join("");
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  return bcZip([["[Content_Types].xml", tipos], ["_rels/.rels", rels], ["word/document.xml", doc]]);
}

/* ---------- Variante rápida: HTML que Word abre como documento ---------- */
function bcDocHtml(parrafos, titulo) {
  const html = parrafos.map((p) => {
    const partes = p.partes || (p.texto != null ? [{ texto: p.texto }] : []);
    const txt = partes.map((x) => {
      let t = bcXmlEsc(x.texto).replace(/\n/g, "<br>");
      if (x.sub) t = `<sub>${t}</sub>`;
      if (x.sup) t = `<sup>${t}</sup>`;
      if (x.negrita ?? p.negrita) t = `<b>${t}</b>`;
      if (x.cursiva ?? p.cursiva) t = `<i>${t}</i>`;
      return t;
    }).join("") || "&nbsp;";
    const est = [p.tam ? `font-size:${p.tam / 2}pt` : "", p.centrado ? "text-align:center" : "",
                 p.sangria ? `margin-left:${p.sangria}cm` : "", (p.gris ? "color:#666" : "")].filter(Boolean).join(";");
    return `<p${est ? ` style="${est}"` : ""}>${txt}</p>`;
  }).join("\n");
  const doc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${bcXmlEsc(titulo || "")}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt} p{margin:0 0 6pt 0}</style></head>
<body>${html}</body></html>`;
  return new Blob(["﻿" + doc], { type: "application/msword" });
}

/* ---------- Descarga ---------- */
function bcDescargar(blob, nombre) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}
