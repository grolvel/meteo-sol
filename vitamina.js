// Cuándo y cuánto exponerse al sol para producir vitamina D. Sin red ni DOM: lo usan la app y el servidor.
import { alturaEn, cruces, diaSolar, fechaEn } from './sol.js';

const MIN = 60_000;
const DIA = 86_400_000;

// Regla de Holick: un cuarto de dosis de quemadura en un cuarto de la piel son unas 1.000 UI,
// es decir, 1/16 de la dosis repartido entre la fracción de piel descubierta.
// Con fototipo III (unos 300 J/m²) y 0,025 W/m² por punto de UV, quemarse lleva 200/UV minutos.
const MINUTOS_QUEMADURA = 200;
export const PIEL = { torso: 0.42, manga: 0.11 }; // torso y brazos; solo brazos y manos

export const minutosPara = (uvi, piel) => Math.max(1, Math.round(MINUTOS_QUEMADURA / 16 / piel / uvi));

// UV con cielo despejado según la altura del sol (Madronich, 2007, con 300 DU de ozono).
// Sirve sin conexión y para los días que la previsión no cubre.
export const uviDespejado = (altura) => (altura <= 0 ? 0 : 12.5 * Math.sin((altura * Math.PI) / 180) ** 2.42);

// UV previsto en un instante, o null si la previsión no lo cubre.
function uviPrevisto(uv, ms) {
  const i = uv.findIndex((p) => p.ms > ms);
  if (i < 1) return null;
  const [a, b] = [uv[i - 1], uv[i]];
  return a.uvi + ((b.uvi - a.uvi) * (ms - a.ms)) / (b.ms - a.ms);
}

// ¿Merece la pena tomar el sol en este instante?
//   altura: grados del sol sobre el horizonte
//   uvi: UV previsto, con las nubes descontadas
//   despejado: UV que habría a esa altura sin nubes
// TODO(human): decidir la regla de la ventana útil. Provisional: solo cuenta la altura.
export function esUtil({ altura, uvi, despejado }) {
  return altura >= 45;
}

function instante(ms, { lat, lon }, uv) {
  const altura = alturaEn(ms, lat, lon);
  const despejado = uviDespejado(altura);
  const uvi = uviPrevisto(uv, ms) ?? despejado;
  return { ms, uvi, util: esUtil({ altura, uvi, despejado }) };
}

const tiempos = (uvi) => ({ uvi, torso: minutosPara(uvi, PIEL.torso), manga: minutosPara(uvi, PIEL.manga) });

// Minutos necesarios si se sale en `ms`.
export const exposicionEn = (ms, lugar, uv = []) => tiempos(instante(ms, lugar, uv).uvi);

// Ventana de una fecha: { ini, fin, mejor, uvi, torso, manga }, o null si ese día no hay.
// Si las nubes la parten, es el tramo que contiene el mejor momento.
export function ventana(fecha, lugar, uv = []) {
  const dia = diaSolar(fecha, lugar.lat, lugar.lon, lugar.zona);
  if (dia.alturaMax <= 0) return null;
  const [sale, pone] = cruces(dia, lugar.lat, 0) ?? [dia.mediodia - DIA / 2, dia.mediodia + DIA / 2];
  const puntos = [];
  for (let ms = Math.ceil(sale / MIN) * MIN; ms <= pone; ms += MIN) puntos.push(instante(ms, lugar, uv));
  const mejor = puntos.reduce((m, p, i) => (p.util && (m < 0 || p.uvi > puntos[m].uvi) ? i : m), -1);
  if (mejor < 0 || puntos[mejor].uvi <= 0) return null;
  let a = mejor, b = mejor;
  while (puntos[a - 1]?.util) a--;
  while (puntos[b + 1]?.util) b++;
  return { ini: puntos[a].ms, fin: puntos[b].ms, mejor: puntos[mejor].ms, ...tiempos(puntos[mejor].uvi) };
}

// Primer día con ventana después de hoy, contando con cielo despejado, o null si no lo hay en un año.
export function proximaVentana(ahora, lugar) {
  const hoy = Date.parse(`${fechaEn(ahora, lugar.zona)}T00:00Z`);
  for (let i = 1; i <= 366; i++) {
    const fecha = new Date(hoy + i * DIA).toISOString().slice(0, 10);
    const { mediodia } = diaSolar(fecha, lugar.lat, lugar.lon, lugar.zona);
    if (instante(mediodia, lugar, []).util) return { fecha, ms: mediodia };
  }
  return null;
}
