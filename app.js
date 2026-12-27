import { alturaEn, cruces, diaSolar, fechaEn } from './sol.js';
import { cielo, rumbo, tiempoActual } from './api.js';

const CLAVE = 'meteo-sol.v1';
const MADRID = { nombre: 'Madrid', lat: 40.42, lon: -3.7, zona: 'Europe/Madrid' };
const $ = (id) => document.getElementById(id);

// { lugar: {nombre, lat, lon, zona}, dato: {ms, actual} | null }
let estado = leer();

function leer() {
  try {
    const e = JSON.parse(localStorage.getItem(CLAVE));
    if (e?.lugar) return e;
  } catch { /* dato ilegible o almacenamiento bloqueado: se empieza de cero */ }
  return { lugar: MADRID, dato: null };
}

function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* sin almacenamiento, sigue en memoria */ }
}

// signDisplay evita el «-0» al redondear valores como -0,2.
const num = (n, dec = 0) => n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec, signDisplay: 'negative' });
const hora = (ms) => new Date(ms).toLocaleTimeString('es-ES', {
  timeZone: estado.lugar.zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const alMinuto = (ms) => Math.round(ms / 60_000) * 60_000;

function duracion(ms) {
  const min = Math.round(ms / 60_000);
  const h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}

// Texto de aviso según los minutos que tiene el último dato del tiempo,
// o null si todavía es fiable. Open-Meteo lo renueva cada 15 minutos.
function avisoAntiguedad(minutos) {
  if (minutos < 60) return null;
  if (minutos < 180) return `Dato de hace ${duracion(minutos * 60_000)}: puede haber cambiado`;
  return `Dato de hace ${duracion(minutos * 60_000)}: no te fíes`;
}

function pintarSol() {
  const { lat, lon, zona } = estado.lugar;
  const ahora = Date.now();
  const dia = diaSolar(fechaEn(ahora, zona), lat, lon, zona);
  const sol = cruces(dia, lat, -0.833); // borde superior del disco, con refracción
  const falta = dia.mediodia - ahora;
  $('mediodia').textContent = hora(alMinuto(dia.mediodia));
  $('relativo').textContent =
    Math.abs(falta) < 60_000 ? 'Es ahora' : falta > 0 ? `Faltan ${duracion(falta)}` : `Fue hace ${duracion(-falta)}`;
  $('altura-max').textContent = `${num(dia.alturaMax, 1)}°`;
  const altura = alturaEn(ahora, lat, lon);
  $('altura-ahora').textContent = altura > -0.833 ? `${num(altura, 1)}°` : 'Bajo el horizonte';
  const sinCruce = dia.alturaMax > 0 ? 'No se pone' : 'No sale';
  $('orto').textContent = sol ? hora(alMinuto(sol[0])) : sinCruce;
  $('ocaso').textContent = sol ? hora(alMinuto(sol[1])) : sinCruce;
}

function pintarTiempo() {
  const a = estado.dato?.actual;
  const valores = {
    temp: a && `${num(a.temperature_2m)} °C`,
    cielo: a && cielo(a.weather_code),
    sensacion: a && `${num(a.apparent_temperature)} °C`,
    humedad: a && `${num(a.relative_humidity_2m)} %`,
    viento: a && `${num(a.wind_speed_10m)} km/h ${rumbo(a.wind_direction_10m)}`,
    rachas: a && `${num(a.wind_gusts_10m)} km/h`,
    presion: a && `${num(a.pressure_msl)} hPa`,
    nubes: a && `${num(a.cloud_cover)} %`,
  };
  for (const [id, v] of Object.entries(valores)) $(id).textContent = v ?? (id === 'cielo' ? '' : '–');
  $('hora-dato').textContent = a ? `Dato de las ${hora(estado.dato.ms)}` : 'Sin datos del tiempo todavía';
  const aviso = a ? avisoAntiguedad(Math.floor((Date.now() - estado.dato.ms) / 60_000)) : null;
  $('aviso').textContent = aviso ?? '';
  $('aviso').hidden = !aviso;
}

function pintar() {
  $('lugar').textContent = estado.lugar.nombre;
  pintarSol();
  pintarTiempo();
}

async function actualizar() {
  const lugar = estado.lugar;
  try {
    const { zona, ms, actual } = await tiempoActual(lugar.lat, lugar.lon);
    if (estado.lugar !== lugar) return; // cambió el lugar mientras llegaba la respuesta
    estado = { lugar: { ...lugar, zona }, dato: { ms, actual } };
    guardar();
    $('estado').textContent = '';
  } catch {
    if (estado.lugar !== lugar) return;
    $('estado').textContent = 'No se ha podido actualizar el tiempo. El sol se calcula sin conexión.';
  }
  pintar();
}

$('ubicar').addEventListener('click', () => {
  if (!navigator.geolocation) {
    $('estado').textContent = 'Este navegador no da la ubicación.';
    return;
  }
  $('ubicar').disabled = true;
  $('estado').textContent = 'Buscando tu ubicación…';
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      $('ubicar').disabled = false;
      // Dos decimales, cerca de 1 km: no sale del móvil nada más preciso.
      const cerca = (n) => Math.round(n * 100) / 100;
      const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
      estado = { lugar: { nombre: 'Mi ubicación', lat: cerca(coords.latitude), lon: cerca(coords.longitude), zona }, dato: null };
      guardar();
      $('estado').textContent = '';
      pintar();
      actualizar();
    },
    (e) => {
      $('ubicar').disabled = false;
      $('estado').textContent = e.code === e.PERMISSION_DENIED
        ? 'Sin permiso de ubicación. Puedes darlo en los ajustes del navegador.'
        : 'No se ha podido obtener la ubicación. Inténtalo de nuevo.';
    },
    { timeout: 15_000, maximumAge: 600_000 },
  );
});

pintar();
actualizar();
setInterval(pintar, 60_000);
setInterval(() => { if (!document.hidden) actualizar(); }, 15 * 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { pintar(); actualizar(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
