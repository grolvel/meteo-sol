const CAMPOS = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'weather_code',
  'cloud_cover', 'pressure_msl', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
];

async function pide(url, parametros) {
  const q = new URLSearchParams({ timezone: 'auto', timeformat: 'unixtime', ...parametros });
  const r = await fetch(`${url}?${q}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Open-Meteo respondió ${r.status}`);
  return r.json();
}

// Tiempo actual, lluvia de las próximas 24 horas, UV y 7 días. Los instantes, en milisegundos UTC.
export async function tiempo(lat, lon) {
  const j = await pide('https://api.open-meteo.com/v1/forecast', {
    latitude: lat, longitude: lon, current: CAMPOS.join(','),
    hourly: 'precipitation_probability,precipitation,uv_index',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max', forecast_days: 7,
  });
  // La respuesta empieza a medianoche; la lluvia interesa desde la hora en curso.
  const i = j.hourly.time.findLastIndex((t) => t <= j.current.time);
  const lluvia = Object.fromEntries(Object.entries(j.hourly).map(([k, v]) => [k, v.slice(i, i + 25)]));
  return {
    zona: j.timezone, ms: j.current.time * 1000, actual: j.current,
    horas: porHoras(lluvia), dias: porDias(j.daily), uv: porUv(j.hourly),
  };
}

// Open-Meteo fecha la lluvia al final de su hora: el valor de las 14:00 es lo caído de 13 a 14.
// Aquí cada elemento cubre la hora que empieza en `ms`, así que toma el valor siguiente.
export function porHoras(h) {
  return h.time.slice(0, -1).map((t, i) => ({
    ms: t * 1000, prob: h.precipitation_probability[i + 1] ?? 0, mm: h.precipitation[i + 1] ?? 0,
  }));
}

// El UV de cada hora es la media de la hora anterior: se sitúa en su punto medio.
export const porUv = (h) => h.time.flatMap((t, i) => (h.uv_index[i] == null ? [] : [{ ms: (t - 1800) * 1000, uvi: h.uv_index[i] }]));

const porDias = (d) => d.time.map((t, i) => ({
  ms: t * 1000, codigo: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i],
  prob: d.precipitation_probability_max[i] ?? 0, mm: d.precipitation_sum[i] ?? 0,
}));

// Calidad del aire. Va aparte: si falla, el resto de la pantalla no se queda sin datos.
export async function aire(lat, lon) {
  const { current: c } = await pide('https://air-quality-api.open-meteo.com/v1/air-quality', {
    latitude: lat, longitude: lon, current: 'european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone',
  });
  return { ms: c.time * 1000, indice: c.european_aqi, pm25: c.pm2_5, pm10: c.pm10, no2: c.nitrogen_dioxide, o3: c.ozone };
}

// Tramos del índice europeo de calidad del aire, con los nombres del índice español.
const NIVELES = [[20, 'Buena'], [40, 'Razonablemente buena'], [60, 'Regular'], [80, 'Desfavorable'], [100, 'Muy desfavorable']];
export const nivelAire = (indice) => NIVELES.find(([tope]) => indice <= tope)?.[1] ?? 'Extremadamente desfavorable';

const CIELO = {
  0: 'Despejado', 1: 'Casi despejado', 2: 'Intervalos nubosos', 3: 'Cubierto',
  45: 'Niebla', 48: 'Niebla con escarcha',
  51: 'Llovizna débil', 53: 'Llovizna', 55: 'Llovizna intensa', 56: 'Llovizna helada', 57: 'Llovizna helada intensa',
  61: 'Lluvia débil', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada fuerte',
  71: 'Nieve débil', 73: 'Nieve', 75: 'Nieve fuerte', 77: 'Granos de nieve',
  80: 'Chubascos débiles', 81: 'Chubascos', 82: 'Chubascos fuertes', 85: 'Chubascos de nieve', 86: 'Chubascos de nieve fuertes',
  95: 'Tormenta', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo fuerte',
};
export const cielo = (codigo) => CIELO[codigo] ?? 'Sin descripción';

const RUMBOS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
export const rumbo = (grados) => RUMBOS[Math.round(grados / 45) % 8];
