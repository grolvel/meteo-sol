// Prepara la copia para publicarla como artifact de Claude: `node tools/empaquetar.mjs <carpeta de destino>`
// Allí no hay red hacia Open-Meteo, ni ubicación, ni service worker. El sol se calcula igual que en la app;
// el tiempo y el aire son una lectura real de Madrid tomada al empaquetar.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { aire, tiempo } from '../api.js';

const destino = process.argv[2];
if (!destino) throw new Error('Falta la carpeta de destino');
const origen = join(import.meta.dirname, '..');
const lee = (f) => readFile(join(origen, f), 'utf8');
const escribe = (f, texto) => writeFile(join(destino, f), texto);

// Falla si el original ha cambiado y la sustitución ya no encaja, en vez de publicar una copia a medias.
function cambia(texto, busca, pon) {
  if (!texto.match(busca)) throw new Error(`No encuentro ${busca}`);
  return texto.replace(busca, pon);
}

const [muestra, muestraAire] = await Promise.all([tiempo(40.42, -3.7), aire(40.42, -3.7)]);
const cuando = new Date(muestra.ms).toLocaleString('es-ES', {
  timeZone: muestra.zona, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
});

await mkdir(destino, { recursive: true });
await copyFile(join(origen, 'sol.js'), join(destino, 'sol.js'));
await copyFile(join(origen, 'graficos.js'), join(destino, 'graficos.js'));
await copyFile(join(origen, 'vitamina.js'), join(destino, 'vitamina.js'));
await copyFile(join(origen, 'icon.svg'), join(destino, 'icon.svg'));

// Mismo módulo de cara a app.js, pero tiempo() y aire() devuelven la lectura guardada.
await copyFile(join(origen, 'api.js'), join(destino, 'api-real.js'));
await escribe('api.js', `export { cielo, nivelAire, rumbo } from './api-real.js';
const TIEMPO = ${JSON.stringify(muestra)};
const AIRE = ${JSON.stringify(muestraAire)};
export const tiempo = async () => TIEMPO;
export const aire = async () => AIRE;
`);

await escribe('app.js', cambia(await lee('app.js'), /^if \('serviceWorker' in navigator\).*\n/m, ''));

// El visor de Claude fija el tema con data-theme; la app solo mira el del sistema.
const css = await lee('styles.css');
const [claro, oscuro] = [...css.matchAll(/:root \{([^}]*)\}/g)].map((m) => m[1]);
if (!oscuro) throw new Error('No encuentro los dos temas en styles.css');
await escribe('styles.css', `${css}
:root[data-theme="light"] {${claro.replace('light dark', 'light')}}
:root[data-theme="dark"] {${oscuro} color-scheme: dark; }
`);

let html = await lee('index.html');
html = cambia(html, /^<meta http-equiv="Content-Security-Policy".*\n/m, '');
html = cambia(html, /^<link rel="(manifest|apple-touch-icon)".*\n/gm, '');
html = cambia(html, '</title>', `</title>
<meta name="claude:search" content="Previo de una app móvil del tiempo para Madrid: tiempo actual, lluvia, próximos días y calidad del aire, y una tarjeta amarilla con el arco del sol, su ángulo máximo y el mediodía solar. Fondo claro u oscuro.">`);
html = cambia(html, '<button id="ubicar" type="button">', '<button id="ubicar" type="button" hidden>');
html = cambia(html, '>Tiempo ahora<', '>Tiempo de muestra<');
html = cambia(html, '<footer>', `<footer>Previo. El sol se calcula en directo; el tiempo, la previsión y el aire son una lectura fija del ${cuando}. `);
await escribe('index.html', html);

console.log(`Copia lista en ${destino}, con el tiempo del ${cuando}`);
