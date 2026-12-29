import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPublicKey, verify } from 'node:crypto';
import { porUv } from '../api.js';
import { cifrar, crearClaves, firmaVapid } from '../push.mjs';
import { arrancar, valida } from '../servidor.mjs';
import { esUtil, minutosPara, PIEL, proximaVentana, ventana } from '../vitamina.js';

const MADRID = { lat: 40.42, lon: -3.7, zona: 'Europe/Madrid' };
const hora = (ms, zona = 'Europe/Madrid') => new Date(ms).toLocaleTimeString('es-ES', { timeZone: zona, hour: '2-digit', minute: '2-digit' });

test('la ventana cuadra con la tabla de referencia, con 1 minuto de margen', () => {
  const sitio = { lat: 40.42, lon: -3.7, zona: 'Europe/Madrid' };
  const min = (t) => { const [h, m] = t.split(':'); return h * 60 + +m; };
  for (const [fecha, ini, fin] of [
    ['2026-09-01', '11:54', '16:36'], ['2026-09-11', '12:11', '16:11'], ['2026-09-22', '12:39', '15:36'], ['2026-09-30', '13:12', '14:57'],
  ]) {
    const v = ventana(fecha, sitio);
    assert.ok(Math.abs(min(hora(v.ini)) - min(ini)) <= 1, `${fecha} empieza ${hora(v.ini)}`);
    assert.ok(Math.abs(min(hora(v.fin)) - min(fin)) <= 1, `${fecha} acaba ${hora(v.fin)}`);
  }
  assert.equal(ventana('2026-10-10', sitio), null);
});

test('la ventana depende de las coordenadas y la próxima se busca hacia delante', () => {
  const diciembre = Date.parse('2026-12-29T11:00Z');
  assert.equal(ventana('2026-12-29', MADRID), null);
  assert.ok(ventana('2026-12-29', { lat: -34.6, lon: -58.38, zona: 'America/Argentina/Buenos_Aires' }));
  assert.equal(proximaVentana(diciembre, MADRID).fecha, '2027-03-09');
  assert.equal(proximaVentana(diciembre, { lat: 78.22, lon: 15.65, zona: 'Arctic/Longyearbyen' }), null);
});

test('los minutos son los de la guía: julio y octubre', () => {
  assert.deepEqual([minutosPara(9, PIEL.torso), minutosPara(9, PIEL.manga)], [3, 13]);
  assert.deepEqual([minutosPara(3, PIEL.torso), minutosPara(3, PIEL.manga)], [10, 38]);
});

test('el UV de cada hora se sitúa en su punto medio y manda sobre el calculado', () => {
  assert.deepEqual(porUv({ time: [3600, 7200], uv_index: [2, null] }), [{ ms: 1_800_000, uvi: 2 }]);
  const dia = Date.parse('2027-07-01T00:00Z');
  const uv = Array.from({ length: 30 }, (_, i) => ({ ms: dia + i * 3_600_000, uvi: 4 }));
  assert.equal(ventana('2027-07-01', MADRID, uv).uvi, 4);
});

test('solo cuenta con el sol a 45° y UV de 3 o más', () => {
  assert.ok(esUtil({ altura: 45, uvi: 3 }));
  assert.ok(!esUtil({ altura: 44.9, uvi: 6 }));
  assert.ok(!esUtil({ altura: 60, uvi: 2.9 }));
  const dia = Date.parse('2027-07-01T00:00Z');
  const uv = (f) => Array.from({ length: 30 }, (_, i) => ({ ms: dia + i * 3_600_000, uvi: f(i) }));
  assert.equal(ventana('2027-07-01', MADRID, uv(() => 2)), null, 'cubierto todo el día');
  // Se despeja a las 14:00 UTC: la ventana empieza cuando el UV llega a 3, no a las 11:00.
  const tarde = ventana('2027-07-01', MADRID, uv((i) => (i < 14 ? 1 : 5)));
  assert.equal(hora(tarde.ini), '15:30');
});

test('cifrado del ejemplo del RFC 8291 y firma VAPID válida', () => {
  const b = (s) => Buffer.from(s, 'base64url');
  const cifrado = cifrar('When I grow up, I want to be a watermelon', {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, { privada: b('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), sal: b('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(cifrado.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  const claves = crearClaves();
  const [, datos, firma] = firmaVapid('https://fcm.googleapis.com/x', claves).match(/t=([^.]+\.[^.]+)\.([^,]+),/);
  const { d, ...publica } = claves.jwk;
  assert.ok(verify('sha256', Buffer.from(datos), { key: createPublicKey({ key: publica, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, b(firma)));
});

test('el servidor avisa una vez al día, al empezar, y olvida las suscripciones caducadas', async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'meteo-'));
  const enviados = [];
  let codigo = 201;
  const { servidor, revisar } = arrancar({
    carpeta, puerto: 0, prevision: async () => { throw new Error('sin red'); },
    manda: async (s, m) => { enviados.push(m); return codigo; },
  });
  t.after(() => servidor.close());
  if (!servidor.listening) await new Promise((r) => servidor.once('listening', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const suscripcion = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'a', auth: 'b' } };
  const pide = (method, cuerpo) => fetch(`${base}/api/aviso`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const guardados = () => JSON.parse(readFileSync(join(carpeta, 'avisos.json'), 'utf8'));

  assert.equal((await pide('POST', { suscripcion, lugar: MADRID })).status, 200);
  assert.equal(enviados.pop().titulo, 'Avisos activados');
  await pide('POST', { suscripcion, lugar: MADRID }); // renovar el lugar no repite la prueba
  assert.equal(enviados.length, 0);
  assert.equal(guardados().length, 1);

  const { ini } = ventana('2027-07-01', MADRID);
  await revisar(ini - 60_000);
  assert.equal(enviados.length, 0);
  codigo = 500;
  await revisar(ini); // falla: se reintenta al minuto siguiente
  codigo = 201;
  await revisar(ini + 60_000);
  await revisar(ini + 120_000);
  assert.equal(enviados.length, 2);
  assert.match(enviados[1].texto, /^Ahora: \d+ min con torso/);

  codigo = 410;
  await revisar(ini + 86_400_000 + 120_000);
  assert.equal(guardados().length, 0);

  assert.equal(valida({ suscripcion: { ...suscripcion, endpoint: 'https://interno.local/' }, lugar: MADRID }), null);
  assert.equal((await pide('POST', { suscripcion, lugar: { lat: 200, lon: 0, zona: 'Europe/Madrid' } })).status, 400);
  assert.equal((await fetch(base)).status, 200);
  for (const f of ['servidor.mjs', '.git/config', '..%2f..%2fetc/passwd']) assert.equal((await fetch(`${base}/${f}`)).status, 404);
  assert.equal(statSync(join(carpeta, 'claves.json')).mode & 0o777, 0o600);
});
