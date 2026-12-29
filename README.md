# Meteo y Sol

PWA del tiempo con el mediodía solar en primer plano. Sin dependencias ni compilación.

- `sol.js`: posición del sol (NOAA). `api.js`: Open-Meteo. `graficos.js`: arco solar y barras de lluvia. `vitamina.js`: ventana de sol y minutos. `app.js`: pantalla. `servidor.mjs` y `push.mjs`: servir la app y mandar el aviso. `sw.js`: uso sin conexión.
- Pruebas: `npm test`
- Local: `node servidor.mjs` (Node 22 o posterior, sin instalar nada) y abrir `http://localhost:8137`
- Previo en Claude: `node tools/empaquetar.mjs <carpeta>` prepara los ficheros del artifact, con el sol en directo y una lectura fija del tiempo

Datos del tiempo: [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0, API gratuita solo para uso no comercial.
