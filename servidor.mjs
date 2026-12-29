// Sirve la app y manda el aviso cuando empieza la ventana de sol. Solo escucha en local:
// hacia fuera lo publica `tailscale serve`, que pone el https. Arranque: `node servidor.mjs`
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { tiempo } from './api.js';
import { crearClaves, enviar } from './push.mjs';
import { fechaEn } from './sol.js';
import { exposicionEn, ventana } from './vitamina.js';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const FICHEROS = new Set(['index.html', 'styles.css', 'app.js', 'api.js', 'sol.js', 'graficos.js', 'vitamina.js', 'sw.js',
  'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png']);
// Solo se envía a los servicios de avisos de los navegadores, nunca a una dirección cualquiera.
const SERVICIOS = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\//;
const MEDIA_HORA = 30 * 60_000;

export function valida(d) {
  const { suscripcion: s, lugar: l } = d ?? {};
  if (!SERVICIOS.test(s?.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return null;
  if (!(Math.abs(l?.lat) <= 90) || !(Math.abs(l?.lon) <= 180) || typeof l.zona !== 'string') return null;
  try { fechaEn(0, l.zona); } catch { return null; }
  return {
    suscripcion: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } },
    lugar: { lat: +l.lat, lon: +l.lon, zona: l.zona },
  };
}

// Aviso que toca mandar ahora, o null. Uno al día como mucho.
export function avisoDe({ lugar, ultimo }, ahora, uv = []) {
  const fecha = fechaEn(ahora, lugar.zona);
  if (ultimo === fecha) return null;
  const v = ventana(fecha, lugar, uv);
  if (!v || ahora < v.ini || ahora >= v.fin) return null;
  const hora = (ms) => new Date(ms).toLocaleTimeString('es-ES', { timeZone: lugar.zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const e = exposicionEn(ahora, lugar, uv);
  return {
    fecha, segundos: (v.fin - ahora) / 1000, titulo: `Buen sol hasta las ${hora(v.fin)}`,
    texto: `Ahora: ${e.torso} min con torso y brazos al sol, o ${e.manga} min en manga corta. Mejor momento, ${hora(v.mejor)}.`,
  };
}

export function arrancar({ carpeta, puerto = 8137, manda = enviar, prevision = tiempo }) {
  mkdirSync(carpeta, { recursive: true, mode: 0o700 });
  const guarda = (f, d) => {
    const ruta = join(carpeta, f);
    writeFileSync(`${ruta}.tmp`, JSON.stringify(d), { mode: 0o600 });
    renameSync(`${ruta}.tmp`, ruta);
  };
  const lee = (f) => {
    try { return JSON.parse(readFileSync(join(carpeta, f), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  };
  let claves = lee('claves.json');
  if (!claves) guarda('claves.json', claves = crearClaves());
  let avisos = lee('avisos.json') ?? []; // [{ suscripcion, lugar, ultimo }]
  const uvs = new Map(); // coordenadas → { ms, uv }

  async function uvDe({ lat, lon }, ahora) {
    const clave = `${lat},${lon}`;
    const previo = uvs.get(clave);
    if (previo && ahora - previo.ms < MEDIA_HORA) return previo.uv;
    // Si falla, vale la previsión anterior; y sin ella se calcula con cielo despejado.
    const uv = await prevision(lat, lon).then((t) => t.uv, () => previo?.uv ?? []);
    uvs.set(clave, { ms: ahora, uv });
    return uv;
  }

  async function revisar(ahora = Date.now()) {
    for (const a of [...avisos]) {
      try {
        const fecha = fechaEn(ahora, a.lugar.zona);
        if (a.ultimo === fecha || !ventana(fecha, a.lugar)) continue; // ni despejado hay ventana
        const m = avisoDe(a, ahora, await uvDe(a.lugar, ahora));
        if (!m) continue;
        const codigo = await manda(a.suscripcion, { titulo: m.titulo, texto: m.texto }, claves, m.segundos);
        if (codigo === 404 || codigo === 410) avisos = avisos.filter((x) => x.suscripcion.endpoint !== a.suscripcion.endpoint);
        else if (codigo < 300) a.ultimo = m.fecha;
        else throw new Error(`el servicio de avisos respondió ${codigo}`);
        guarda('avisos.json', avisos);
      } catch (e) { console.error(new Date(ahora).toISOString(), 'aviso sin enviar:', e.message); }
    }
  }

  async function cuerpo(req) {
    let t = '';
    for await (const trozo of req) if ((t += trozo).length > 10_000) return null;
    try { return JSON.parse(t); } catch { return null; }
  }

  const servidor = createServer(async (req, res) => {
    const responde = (codigo, datos, tipo = 'application/json') => {
      res.writeHead(codigo, { 'Content-Type': tipo, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(datos);
    };
    try {
      const ruta = new URL(req.url, 'http://local').pathname;
      if (req.method === 'GET' && ruta === '/api/clave') return responde(200, JSON.stringify({ publica: claves.publica }));
      if (ruta === '/api/aviso' && (req.method === 'POST' || req.method === 'DELETE')) {
        // Exigir JSON impide que otra web lo llame desde el navegador sin permiso previo.
        if (!req.headers['content-type']?.startsWith('application/json')) return responde(415, '{}');
        const d = await cuerpo(req);
        const endpoint = d?.suscripcion?.endpoint;
        const previo = avisos.find((a) => a.suscripcion.endpoint === endpoint);
        const nuevo = req.method === 'POST' ? valida(d) : null;
        if (req.method === 'POST' && !nuevo) return responde(400, '{}');
        avisos = avisos.filter((a) => a !== previo);
        if (nuevo) avisos.push({ ...nuevo, ultimo: previo?.ultimo });
        guarda('avisos.json', avisos);
        // El primer alta manda una confirmación: prueba el camino entero sin esperar a que haya ventana.
        const codigo = nuevo && !previo
          ? await manda(nuevo.suscripcion, { titulo: 'Avisos activados', texto: 'Te avisaré cuando empiece la ventana de sol.' }, claves, 600)
          : 200;
        if (codigo < 300) return responde(200, '{}');
        avisos = avisos.filter((a) => a.suscripcion.endpoint !== endpoint); // si la prueba no llega, el alta no vale
        guarda('avisos.json', avisos);
        return responde(502, '{}');
      }
      const f = ruta === '/' ? 'index.html' : ruta.slice(1);
      if ((req.method !== 'GET' && req.method !== 'HEAD') || !FICHEROS.has(f)) return responde(404, 'No existe', 'text/plain');
      responde(200, await readFile(join(import.meta.dirname, f)), TIPOS[extname(f)]);
    } catch (e) {
      console.error(new Date().toISOString(), req.method, e.message);
      if (!res.headersSent) responde(500, '{}');
    }
  });
  servidor.listen(puerto, '127.0.0.1');
  const reloj = setInterval(revisar, 60_000);
  servidor.on('close', () => clearInterval(reloj));
  return { servidor, revisar };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  // Las claves de firma y las coordenadas se quedan fuera del código, solo en esta máquina.
  arrancar({ carpeta: process.env.METEO_DATOS ?? join(homedir(), '.config/meteo-sol'), puerto: Number(process.env.PORT ?? 8137) });
  console.log('Meteo y Sol en marcha');
}
