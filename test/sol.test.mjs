import test from 'node:test';
import assert from 'node:assert/strict';
import { diaSolar, cruces, alturaEn, fechaEn } from '../sol.js';

const MADRID = 'Europe/Madrid';
const min = (ms, zona = MADRID) => {
  const [h, m] = new Date(ms + 30_000)
    .toLocaleTimeString('es-ES', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .split(':').map(Number);
  return h * 60 + m;
};
const hm = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

// Tabla de referencia calculada aparte: altura máxima y ventana con el sol a 45° o más.
const TABLA = [
  ['2026-09-01', 57.7, '11:54', '16:36'],
  ['2026-09-11', 54.0, '12:11', '16:11'],
  ['2026-09-22', 49.8, '12:39', '15:36'],
  ['2026-09-30', 46.7, '13:12', '14:57'],
  ['2026-10-10', 42.8, null, null],
];
for (const [fecha, altura, abre, cierra] of TABLA) {
  test(`tabla de referencia ${fecha}`, () => {
    const d = diaSolar(fecha, 40.42, -3.7, MADRID);
    assert.ok(Math.abs(d.alturaMax - altura) <= 0.1, `altura ${d.alturaMax}`);
    const v = cruces(d, 40.42, 45);
    if (!abre) return assert.equal(v, null);
    assert.ok(Math.abs(min(v[0]) - hm(abre)) <= 1);
    assert.ok(Math.abs(min(v[1]) - hm(cierra)) <= 1);
  });
}

test('orto y ocaso de Madrid como los da Open-Meteo (2026-12-24)', () => {
  const s = cruces(diaSolar('2026-12-24', 40.42, -3.7, MADRID), 40.42, -0.833);
  assert.ok(Math.abs(min(s[0]) - hm('08:35')) <= 1);
  assert.ok(Math.abs(min(s[1]) - hm('17:53')) <= 1);
});

test('la altura instantánea al mediodía es la máxima', () => {
  for (const [lat, lon, zona] of [[40.42, -3.7, MADRID], [-36.85, 174.76, 'Pacific/Auckland'], [-13.83, -171.76, 'Pacific/Apia']]) {
    const d = diaSolar('2027-06-21', lat, lon, zona);
    assert.ok(Math.abs(alturaEn(d.mediodia, lat, lon) - d.alturaMax) < 0.05);
    assert.equal(fechaEn(d.mediodia, zona), '2027-06-21');
  }
});

test('noche polar: sin orto y altura máxima negativa', () => {
  const d = diaSolar('2026-12-21', 78.22, 15.65, 'Arctic/Longyearbyen');
  assert.ok(d.alturaMax < 0);
  assert.equal(cruces(d, 78.22, -0.833), null);
});
