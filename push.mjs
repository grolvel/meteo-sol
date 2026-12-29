// Web Push sin dependencias: cifrado (RFC 8291) y firma VAPID (RFC 8292).
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';

const b64 = (b) => Buffer.from(b).toString('base64url');
const de64 = (s) => Buffer.from(s, 'base64url');
const hkdf = (clave, sal, info, largo) => Buffer.from(hkdfSync('sha256', clave, sal, info, largo));

// `privada` y `sal` solo se fijan en las pruebas; en uso real son nuevas en cada mensaje.
export function cifrar(texto, { p256dh, auth }, { privada, sal = randomBytes(16) } = {}) {
  const ec = createECDH('prime256v1');
  if (privada) ec.setPrivateKey(privada); else ec.generateKeys();
  const suya = de64(p256dh), mia = ec.getPublicKey();
  const ikm = hkdf(ec.computeSecret(suya), de64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), suya, mia]), 32);
  const cifra = createCipheriv('aes-128-gcm',
    hkdf(ikm, sal, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, sal, 'Content-Encoding: nonce\0', 12));
  const cabecera = Buffer.concat([sal, Buffer.from([0, 0, 16, 0, mia.length]), mia]); // registros de 4096 bytes
  return Buffer.concat([cabecera, cifra.update(texto), cifra.update(Buffer.from([2])), cifra.final(), cifra.getAuthTag()]);
}

// Par de claves del servidor. La pública va en el formato que pide el navegador.
export function crearClaves() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  return { jwk, publica: b64(Buffer.concat([Buffer.from([4]), de64(jwk.x), de64(jwk.y)])) };
}

export function firmaVapid(endpoint, { jwk, publica }, ahora = Date.now()) {
  const parte = (o) => b64(JSON.stringify(o));
  const datos = `${parte({ typ: 'JWT', alg: 'ES256' })}.${parte({
    aud: new URL(endpoint).origin, exp: Math.floor(ahora / 1000) + 12 * 3600, sub: 'mailto:avisos@example.com',
  })}`;
  const firma = sign('sha256', Buffer.from(datos), { key: createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${datos}.${b64(firma)}, k=${publica}`;
}

// Devuelve el código HTTP del servicio de avisos; 404 y 410 significan que la suscripción ya no existe.
export async function enviar({ endpoint, keys }, mensaje, claves, segundos) {
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: firmaVapid(endpoint, claves), 'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream', TTL: String(Math.max(0, Math.round(segundos))), Urgency: 'high',
    },
    body: cifrar(JSON.stringify(mensaje), keys),
    signal: AbortSignal.timeout(15_000),
  });
  return r.status;
}
