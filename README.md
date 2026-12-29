# Meteo y Sol

PWA del tiempo con el mediodía solar en primer plano. Sin dependencias ni compilación.

- `sol.js`: posición del sol (NOAA). `api.js`: Open-Meteo. `graficos.js`: arco solar y barras de lluvia. `app.js`: pantalla. `sw.js`: uso sin conexión.
- Pruebas: `npm test`
- Local: `python3 -m http.server 8137 --bind 127.0.0.1` y abrir `http://localhost:8137`
- Previo en Claude: `node tools/empaquetar.mjs <carpeta>` prepara los ficheros del artifact, con el sol en directo y una lectura fija del tiempo

Datos del tiempo: [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0, API gratuita solo para uso no comercial.
