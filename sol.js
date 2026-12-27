// Posición del sol con las fórmulas de la NOAA. Sin red ni dependencias.
// Alturas geométricas del centro del disco, sin refracción.
const RAD = Math.PI / 180;
const MIN = 60_000;
const DIA = 86_400_000;

// Declinación (radianes) y ecuación del tiempo (minutos) en un instante.
function astro(ms) {
  const T = (ms / DIA + 2440587.5 - 2451545) / 36525; // siglos julianos desde J2000
  const L = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360; // longitud media
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T); // anomalía media
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T); // excentricidad
  const centro =
    Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * RAD) * 0.000289;
  const nodo = 125.04 - 1934.136 * T;
  const lambda = L + centro - 0.00569 - 0.00478 * Math.sin(nodo * RAD);
  const oblicuidad =
    23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 +
    0.00256 * Math.cos(nodo * RAD);
  const y = Math.tan((oblicuidad * RAD) / 2) ** 2;
  return {
    dec: Math.asin(Math.sin(oblicuidad * RAD) * Math.sin(lambda * RAD)),
    ecuacion:
      (4 / RAD) *
      (y * Math.sin(2 * L * RAD) -
        2 * e * Math.sin(M * RAD) +
        4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L * RAD) -
        0.5 * y * y * Math.sin(4 * L * RAD) -
        1.25 * e * e * Math.sin(2 * M * RAD)),
  };
}

// Fecha AAAA-MM-DD de un instante en una zona horaria.
export function fechaEn(ms, zona) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

function mediodia(base, lon) {
  let ms = base + (720 - 4 * lon) * MIN;
  for (let i = 0; i < 3; i++) ms = base + (720 - 4 * lon - astro(ms).ecuacion) * MIN;
  return ms;
}

// Mediodía solar (ms) y altura máxima (grados) de una fecha civil del lugar.
export function diaSolar(fecha, lat, lon, zona) {
  const base = Date.parse(`${fecha}T00:00Z`);
  let ms = mediodia(base, lon);
  // Junto a la línea de cambio de fecha, el mediodía UTC puede caer en otro día civil.
  const real = fechaEn(ms, zona);
  if (real !== fecha) ms = mediodia(base + (real > fecha ? -DIA : DIA), lon);
  const { dec } = astro(ms);
  return { mediodia: ms, alturaMax: 90 - Math.abs(lat - dec / RAD), dec };
}

// Instantes en que el sol cruza una altura, o null si ese día no la cruza.
export function cruces(dia, lat, altura) {
  const c =
    (Math.sin(altura * RAD) - Math.sin(lat * RAD) * Math.sin(dia.dec)) /
    (Math.cos(lat * RAD) * Math.cos(dia.dec));
  if (Math.abs(c) > 1) return null;
  const medio = (Math.acos(c) / RAD) * 4 * MIN;
  return [dia.mediodia - medio, dia.mediodia + medio];
}

// Altura del sol (grados) en un instante; negativa de noche.
export function alturaEn(ms, lat, lon) {
  const { dec, ecuacion } = astro(ms);
  const minutosUTC = (ms % DIA) / MIN;
  const H = ((minutosUTC + ecuacion + 4 * lon) / 4 - 180) * RAD;
  return Math.asin(
    Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(H)) / RAD;
}
