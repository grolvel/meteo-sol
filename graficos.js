// Gráficos en SVG, como texto. Los colores van por clase en styles.css. Sin DOM.
import { alturaEn } from './sol.js';

const ANCHO = 320;
const n = (v) => v.toFixed(1);

// El sol, con sus rayos. De noche va hueco.
function dibujoSol(cx, cy, deDia) {
  const rayos = Array.from({ length: 8 }, (_, i) => {
    const [c, s] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
    return `M${n(cx + 11 * c)} ${n(cy + 11 * s)}L${n(cx + 15 * c)} ${n(cy + 15 * s)}`;
  }).join('');
  return `<g class="arco-sol${deDia ? '' : ' noche'}"><path d="${rayos}"/><circle cx="${n(cx)}" cy="${n(cy)}" r="8"/></g>`;
}

// Arco del sol entre la salida y la puesta. Vacío si hoy no asoma.
// `sol` son los dos cruces del horizonte, o null si no se pone en todo el día.
export function arcoSolar({ dia, sol, lat, lon, ahora, hora, angulo }) {
  if (dia.alturaMax <= 0) return '';
  const MEDIO_DIA = 12 * 3_600_000;
  const [ini, fin] = sol ?? [dia.mediodia - MEDIO_DIA, dia.mediodia + MEDIO_DIA];
  const margen = 24, base = 126, alto = 84;
  const x = (ms) => margen + ((ms - ini) / (fin - ini)) * (ANCHO - 2 * margen);
  const y = (ms) => base - (Math.max(0, alturaEn(ms, lat, lon)) / dia.alturaMax) * alto;
  const curva = (hasta) => Array.from({ length: 61 }, (_, i) => {
    const ms = ini + ((hasta - ini) * i) / 60;
    return `${i ? 'L' : 'M'}${n(x(ms))} ${n(y(ms))}`;
  }).join('');
  const deDia = ahora >= ini && ahora <= fin;
  // De noche el sol vuelve por debajo del horizonte, de la puesta (derecha) a la salida (izquierda).
  const DIA = 24 * 3_600_000;
  const noche = ((((ahora - fin) % DIA) + DIA) % DIA) / (DIA - (fin - ini));
  const xs = deDia ? x(ahora) : ANCHO - margen - Math.min(1, noche) * (ANCHO - 2 * margen);
  const ys = deDia ? y(ahora) : base + 42;
  const xm = x(dia.mediodia);
  return `<svg viewBox="0 0 ${ANCHO} ${deDia ? 154 : 186}" role="img" aria-label="Arco del sol: ${sol ? `sale a las ${hora(ini)}, ` : ''}máximo de ${angulo} a las ${hora(dia.mediodia)}${sol ? `, se pone a las ${hora(fin)}` : ''}. A las ${hora(ahora)} está ${deDia ? 'sobre' : 'bajo'} el horizonte">
<path class="arco-area" d="${curva(fin)}L${n(x(fin))} ${base}L${n(x(ini))} ${base}Z"/>
<path class="arco-dia" d="${curva(fin)}"/>
<path class="arco-eje" d="M${n(xm)} ${base - alto}V${base}"/>
${deDia ? `<path class="arco-hecho" d="${curva(ahora)}"/>` : ''}
<path class="arco-horizonte" d="M4 ${base}H${ANCHO - 4}"/>
${dibujoSol(xs, ys, deDia)}
<text class="fuerte" x="${n(xm)}" y="${base - alto - 21}" text-anchor="middle">${angulo}</text>
${sol ? `<text x="4" y="${base + 18}">Sale ${hora(ini)}</text>
<text x="${ANCHO - 4}" y="${base + 18}" text-anchor="end">Se pone ${hora(fin)}</text>` : ''}
</svg>`;
}

// Probabilidad de lluvia hora a hora. Cada barra cubre la hora que empieza en su `ms`.
export function barrasLluvia(horas, hora) {
  const izq = 42, base = 92, alto = 76;
  const paso = (ANCHO - izq) / horas.length;
  const y = (prob) => base - (prob / 100) * alto;
  const maxima = Math.max(...horas.map((h) => h.prob));
  return `<svg viewBox="0 0 ${ANCHO} 112" role="img" aria-label="Probabilidad de lluvia por horas, con un máximo del ${maxima} %">
${[50, 100].map((p) => `<path class="guia" d="M${izq} ${y(p)}H${ANCHO}"/><text x="${izq - 5}" y="${y(p) + 4}" text-anchor="end">${p} %</text>`).join('')}
${horas.map((h, i) => `<rect class="lluvia" x="${n(izq + i * paso + 1)}" y="${n(y(h.prob))}" width="${n(paso - 2)}" height="${n(base - y(h.prob))}" rx="2"/>`).join('')}
<path class="eje" d="M${izq} ${base}H${ANCHO}"/>
${horas.map((h, i) => (i % 6 ? '' : `<text x="${n(izq + i * paso)}" y="${base + 16}">${hora(h.ms)}</text>`)).join('')}
</svg>`;
}

// Una hora es de lluvia si es más probable que no y cae algo más que cuatro gotas.
const PROB_MIN = 50;
const MM_MIN = 0.2;

// Frase para leer de un vistazo, o null si ninguna hora llega al mínimo (queda el gráfico).
// Una sola hora floja entre dos de lluvia no parte el tramo.
export function fraseLluvia(horas, hora) {
  const tramos = [];
  horas.forEach((h, i) => {
    if (h.prob < PROB_MIN || h.mm < MM_MIN) return;
    const ultimo = tramos.at(-1);
    if (ultimo && i - ultimo.fin <= 1) ultimo.fin = i + 1;
    else tramos.push({ ini: i, fin: i + 1 }); // fin: primera hora ya sin lluvia
  });
  if (!tramos.length) return null;
  const [{ ini, fin }, otro] = tramos;
  const acaba = fin < horas.length;
  const cuando = ini === 0
    ? acaba ? `hasta las ${hora(horas[fin].ms)}` : 'las próximas 24 horas'
    : acaba ? `de ${hora(horas[ini].ms)} a ${hora(horas[fin].ms)}` : `desde las ${hora(horas[ini].ms)}`;
  return `Lluvia probable ${cuando}${otro ? ` y otra vez desde las ${hora(horas[otro.ini].ms)}` : ''}`;
}
