import test from 'node:test';
import assert from 'node:assert/strict';
import { nivelAire, porHoras } from '../api.js';
import { arcoSolar, barrasLluvia, fraseLluvia } from '../graficos.js';
import { cruces, diaSolar } from '../sol.js';

test('la lluvia se asigna a la hora en que cae, no a la que termina', () => {
  const h = porHoras({ time: [0, 3600, 7200], precipitation_probability: [90, 10, null], precipitation: [5, 0.2, 0] });
  assert.deepEqual(h, [{ ms: 0, prob: 10, mm: 0.2 }, { ms: 3_600_000, prob: 0, mm: 0 }]);
});

test('tramos del índice europeo de calidad del aire', () => {
  assert.deepEqual([0, 20, 21, 45, 80, 100, 101].map(nivelAire), [
    'Buena', 'Buena', 'Razonablemente buena', 'Regular', 'Desfavorable', 'Muy desfavorable', 'Extremadamente desfavorable',
  ]);
});

test('el arco solar se dibuja de día, de noche, con sol de medianoche y no en noche polar', () => {
  const pinta = (fecha, lat, lon, zona, desfase = 0) => {
    const dia = diaSolar(fecha, lat, lon, zona);
    return arcoSolar({ dia, sol: cruces(dia, lat, -0.833), lat, lon, ahora: dia.mediodia + desfase, hora: () => '00:00', angulo: '1°' });
  };
  const madrid = ['2026-12-27', 40.42, -3.7, 'Europe/Madrid'];
  const svalbard = [78.22, 15.65, 'Arctic/Longyearbyen'];
  const centro = (svg) => svg.match(/<circle cx="([\d.]+)" cy="([\d.]+)"/).slice(1).map(Number);
  const HORA = 3_600_000;
  const [mediodia, tarde, noche, madrugada] = [0, 3, 6, 18].map((h) => pinta(...madrid, h * HORA));
  assert.deepEqual(centro(mediodia), [160, 42]);
  assert.ok(centro(tarde)[0] > 160 && centro(tarde)[1] > 42);
  assert.doesNotMatch(mediodia, /noche/);
  assert.match(noche, /arco-sol noche/);
  assert.ok(centro(noche)[0] > centro(madrugada)[0] && centro(madrugada)[1] > 126); // de noche vuelve hacia la salida
  assert.match(pinta('2027-06-21', ...svalbard), /arco-sol/);
  assert.equal(pinta('2026-12-21', ...svalbard), '');
  assert.doesNotMatch(pinta(...madrid) + barrasLluvia([{ ms: 0, prob: 40, mm: 1 }], () => '00:00'), /NaN|undefined/);
});

test('la frase de lluvia exige probabilidad y cantidad, y resume los tramos', () => {
  // La hora 0 del día simulado es la hora en curso; las que no se dan, son secas.
  const frase = (lluvia) => fraseLluvia(
    Array.from({ length: 24 }, (_, i) => ({ ms: i, prob: 0, mm: 0, ...lluvia[i] })),
    (ms) => `${String(ms).padStart(2, '0')}:00`,
  );
  const si = { prob: 50, mm: 0.2 };
  const todas = (de, a) => Object.fromEntries(Array.from({ length: a - de }, (_, i) => [de + i, si]));
  assert.equal(frase({ 5: { prob: 49, mm: 3 } }), null);
  assert.equal(frase({ 5: { prob: 90, mm: 0.1 } }), null);
  assert.equal(frase({ 5: si }), 'Lluvia probable de 05:00 a 06:00');
  assert.equal(frase({ 5: si, 7: si }), 'Lluvia probable de 05:00 a 08:00');
  assert.equal(frase({ 5: si, 8: si }), 'Lluvia probable de 05:00 a 06:00 y otra vez desde las 08:00');
  assert.equal(frase(todas(0, 3)), 'Lluvia probable hasta las 03:00');
  assert.equal(frase(todas(20, 24)), 'Lluvia probable desde las 20:00');
  assert.equal(frase(todas(0, 24)), 'Lluvia probable las próximas 24 horas');
});
