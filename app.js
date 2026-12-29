import { alturaEn, cruces, diaSolar, fechaEn } from './sol.js';
import { aire, cielo, nivelAire, rumbo, tiempo } from './api.js';
import { arcoSolar, barrasLluvia, fraseLluvia } from './graficos.js';
import { exposicionEn, proximaVentana, ventana } from './vitamina.js';

const CLAVE = 'meteo-sol.v1';
const MADRID = { nombre: 'Madrid', lat: 40.42, lon: -3.7, zona: 'Europe/Madrid' };
const $ = (id) => document.getElementById(id);

// { lugar: {nombre, lat, lon, zona}, dato: {ms, actual, horas, dias, uv} | null, aire: {ms, indice, …} | null }
let estado = leer();

function leer() {
  try {
    const e = JSON.parse(localStorage.getItem(CLAVE));
    // Lo guardado por una versión anterior no lleva el UV: se conserva el lugar y se vuelve a pedir.
    if (e?.lugar) return { lugar: e.lugar, dato: e.dato?.uv ? e.dato : null, aire: e.aire ?? null };
  } catch { /* dato ilegible o almacenamiento bloqueado: se empieza de cero */ }
  return { lugar: MADRID, dato: null, aire: null };
}

function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* sin almacenamiento, sigue en memoria */ }
}

// signDisplay evita el «-0» al redondear valores como -0,2.
const num = (n, dec = 0) => n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec, signDisplay: 'negative' });
const hora = (ms) => new Date(ms).toLocaleTimeString('es-ES', {
  timeZone: estado.lugar.zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const coordenadas = ({ lat, lon }) =>
  `${num(Math.abs(lat), 2)}° ${lat < 0 ? 'S' : 'N'}, ${num(Math.abs(lon), 2)}° ${lon < 0 ? 'O' : 'E'}`;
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
  const angulo = `${num(dia.alturaMax, 1)}°`;
  $('altura-max').textContent = angulo;
  $('coordenadas').textContent = coordenadas(estado.lugar);
  $('mediodia').textContent = hora(alMinuto(dia.mediodia));
  $('relativo').textContent =
    Math.abs(falta) < 60_000 ? 'Es ahora' : falta > 0 ? `Faltan ${duracion(falta)}` : `Fue hace ${duracion(-falta)}`;
  $('arco').innerHTML = arcoSolar({ dia, sol, lat, lon, ahora, angulo, hora: (ms) => hora(alMinuto(ms)) });
  const altura = alturaEn(ahora, lat, lon);
  const ahoraMismo = `Ahora, a las ${hora(ahora)}, está ${altura > -0.833 ? `a ${num(altura, 1)}°` : 'bajo el horizonte'}.`;
  $('altura-ahora').textContent = `${ahoraMismo}${sol ? '' : dia.alturaMax > 0 ? ' Hoy no se pone.' : ' Hoy no sale.'}`;
}

// Recalcular un año de ventanas en cada minuto sobra: cambia solo con el día o el lugar.
let proxima = { clave: null, valor: null };
function proximaDe(ahora) {
  const { lat, lon, zona } = estado.lugar;
  const clave = [fechaEn(ahora, zona), lat, lon].join();
  if (proxima.clave !== clave) proxima = { clave, valor: proximaVentana(ahora, estado.lugar) };
  return proxima.valor;
}

function pintarVitamina() {
  const { lugar } = estado;
  const uv = estado.dato?.uv ?? [];
  const ahora = Date.now();
  const v = ventana(fechaEn(ahora, lugar.zona), lugar, uv);
  const queda = v && ahora < v.fin;
  const dentro = queda && ahora >= v.ini;
  const e = dentro ? exposicionEn(ahora, lugar, uv) : v;
  $('vit-datos').hidden = !queda;
  if (queda) {
    $('vit-frase').textContent = dentro ? `Buen momento: hasta las ${hora(v.fin)}` : `Hoy, de ${hora(v.ini)} a ${hora(v.fin)}`;
    $('vit-torso').textContent = `${e.torso} min`;
    $('vit-manga').textContent = `${e.manga} min`;
    $('vit-nota').textContent = `${dentro ? 'Minutos si sales ahora' : `Minutos a las ${hora(v.mejor)}, el mejor momento`}, con UV ${num(e.uvi, 1)}. `
      + 'Estimación para unas 1.000 UI con piel de fototipo III sin broncear; bronceado, entre dos y tres veces más. Alargarlo no da más vitamina, solo daña la piel.';
    return;
  }
  const p = proximaDe(ahora);
  $('vit-frase').textContent = v ? `Por hoy ha terminado, a las ${hora(v.fin)}`
    : ventana(fechaEn(ahora, lugar.zona), lugar) ? 'Hoy no hay ventana: demasiadas nubes' : 'Hoy no hay ventana';
  $('vit-nota').textContent = p
    ? `La próxima, si está despejado: ${new Date(p.ms).toLocaleDateString('es-ES', { timeZone: lugar.zona, weekday: 'long', day: 'numeric', month: 'long' })}.`
    : 'En esta latitud no la habrá en todo el año.';
}

function pintarPrevision() {
  const { horas = [], dias = [] } = estado.dato ?? {};
  const seco = horas.every((h) => h.prob === 0 && h.mm === 0);
  $('lluvia-frase').textContent = !horas.length ? 'Sin previsión todavía'
    : seco ? 'Sin lluvia prevista' : fraseLluvia(horas, hora) ?? '';
  $('lluvia-grafico').innerHTML = seco ? '' : barrasLluvia(horas, hora);
  $('lluvia-total').textContent = seco ? '' : `Total previsto: ${num(horas.reduce((t, h) => t + h.mm, 0), 1)} mm`;

  const hoy = estado.dato && fechaEn(estado.dato.ms, estado.lugar.zona);
  $('dias').replaceChildren(...dias.map((d) => {
    const nombre = fechaEn(d.ms, estado.lugar.zona) === hoy ? 'Hoy' : new Date(d.ms).toLocaleDateString('es-ES', {
      timeZone: estado.lugar.zona, weekday: 'short', day: 'numeric',
    });
    const agua = d.prob || d.mm ? `${num(d.prob)} %${d.mm ? ` · ${num(d.mm, 1)} mm` : ''}` : 'Seco';
    const li = document.createElement('li');
    li.append(...[
      ['dia', nombre], ['cielo', cielo(d.codigo)], ['agua', agua], ['grados', `${num(d.min)}° / ${num(d.max)}°`],
    ].map(([clase, texto]) => Object.assign(document.createElement('span'), { className: clase, textContent: texto })));
    return li;
  }));
}

function pintarAire() {
  const a = estado.aire;
  $('aire-nivel').textContent = a ? nivelAire(a.indice) : 'Sin datos';
  $('aire-indice').textContent = a ? `Índice europeo ${num(a.indice)}, dato de las ${hora(a.ms)}` : '';
  for (const id of ['pm25', 'pm10', 'no2', 'o3']) $(id).textContent = a ? `${num(a[id])} µg/m³` : '–';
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
  pintarTiempo();
  pintarPrevision();
  pintarAire();
  pintarSol();
  pintarVitamina();
}

async function actualizar() {
  const lugar = estado.lugar;
  const [t, a] = await Promise.allSettled([tiempo(lugar.lat, lugar.lon), aire(lugar.lat, lugar.lon)]);
  if (estado.lugar !== lugar) return; // cambió el lugar mientras llegaban las respuestas
  if (t.status === 'fulfilled') {
    const { zona, ...dato } = t.value;
    estado = { ...estado, lugar: { ...lugar, zona }, dato };
  }
  if (a.status === 'fulfilled') estado = { ...estado, aire: a.value };
  guardar();
  $('estado').textContent = t.status === 'rejected'
    ? 'No se ha podido actualizar el tiempo. El sol se calcula sin conexión.'
    : a.status === 'rejected' ? 'No se ha podido actualizar la calidad del aire.' : '';
  pintar();
}

// `callado`: al abrir la app se renueva sin mensajes, porque nadie ha pulsado nada.
function ubicar(callado) {
  if (!callado) {
    $('ubicar').disabled = true;
    $('estado').textContent = 'Buscando tu ubicación…';
  }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      $('ubicar').disabled = false;
      if (!callado) $('estado').textContent = '';
      // Dos decimales, cerca de 1 km: no sale del móvil nada más preciso.
      const cerca = (n) => Math.round(n * 100) / 100;
      const [lat, lon] = [cerca(coords.latitude), cerca(coords.longitude)];
      const { lugar } = estado;
      if (lugar.nombre === 'Mi ubicación' && lugar.lat === lat && lugar.lon === lon) return;
      const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
      estado = { lugar: { nombre: 'Mi ubicación', lat, lon, zona }, dato: null, aire: null };
      guardar();
      pintar();
      actualizar();
      renovarAviso();
    },
    (e) => {
      $('ubicar').disabled = false;
      if (callado) return;
      $('estado').textContent = e.code === e.PERMISSION_DENIED
        ? 'Sin permiso de ubicación. Puedes darlo en los ajustes del navegador.'
        : 'No se ha podido obtener la ubicación. Inténtalo de nuevo.';
    },
    { timeout: 15_000, maximumAge: 600_000 },
  );
}

$('ubicar').addEventListener('click', () => {
  if (navigator.geolocation) ubicar(false);
  else $('estado').textContent = 'Este navegador no da la ubicación.';
});

// Al abrir la app o volver a ella: datos nuevos y, si ya hay permiso, la posición actual del móvil.
async function alAbrir() {
  pintar();
  actualizar();
  const permiso = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null);
  if (permiso?.state === 'granted') ubicar(true);
}

// Aviso al empezar la ventana. Lo manda el servidor, porque una web cerrada no puede avisar sola.
let registro = null, clave = null, suscripcion = null;

const pideAviso = (method, s) => fetch('api/aviso', {
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ suscripcion: s, lugar: estado.lugar }),
}).then((r) => { if (!r.ok) throw new Error(`El servidor respondió ${r.status}`); });

const pintarAviso = () => { $('avisar').textContent = suscripcion ? 'Quitar el aviso' : 'Avisarme al empezar'; };

// El servidor calcula la ventana con el último lugar que le llega.
function renovarAviso() {
  if (suscripcion && clave) pideAviso('POST', suscripcion).catch(() => { $('avisar-estado').textContent = 'El aviso sigue con tu ubicación anterior: no he podido cambiarla.'; });
}

async function prepararAvisos() {
  registro = await navigator.serviceWorker.register('sw.js');
  if (!registro.pushManager) return;
  const r = await fetch('api/clave');
  if (!r.ok) return; // servida sin servidor.mjs: no hay quien avise
  clave = (await r.json()).publica;
  suscripcion = await registro.pushManager.getSubscription();
  $('avisar').hidden = false;
  pintarAviso();
  renovarAviso();
}

$('avisar').addEventListener('click', async () => {
  $('avisar').disabled = true;
  $('avisar-estado').textContent = '';
  try {
    if (suscripcion) {
      await pideAviso('DELETE', suscripcion);
      await suscripcion.unsubscribe();
      suscripcion = null;
    } else if (await Notification.requestPermission() !== 'granted') {
      $('avisar-estado').textContent = 'Sin permiso para avisarte. Puedes darlo en los ajustes del navegador.';
    } else {
      await navigator.serviceWorker.ready;
      const nueva = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
      await pideAviso('POST', nueva).catch(async (e) => { await nueva.unsubscribe(); throw e; });
      suscripcion = nueva;
      $('avisar-estado').textContent = 'Hecho. Debería llegarte ya un aviso de prueba.';
    }
  } catch {
    $('avisar-estado').textContent = 'No se ha podido cambiar el aviso. Inténtalo de nuevo.';
  }
  pintarAviso();
  $('avisar').disabled = false;
});

alAbrir();
setInterval(pintar, 60_000);
setInterval(() => { if (!document.hidden) actualizar(); }, 30 * 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) alAbrir(); });
if ('serviceWorker' in navigator) prepararAvisos().catch(() => {});
