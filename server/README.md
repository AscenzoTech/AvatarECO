# AvatarECO — motor GPT-Live + LiveAvatar LITE (fase de integración)

Versión experimental 0.1.0 — 2 diciembre 2026. Rama `gpt-live-lite`. **No modifica el servicio de Universidad ECO.**

## Deploy en Render, servicio NUEVO

- Source: repositorio existente `AscenzoTech/AvatarECO`, rama `gpt-live-lite`.
- Root Directory: `server`.
- Runtime: Node (Node 22 o superior).
- Build Command: `npm install`.
- Start Command: `npm start`.
- Health Check Path: `/health`.
- Variables privadas: `OPENAI_API_KEY`, `LIVEAVATAR_API_KEY`, `AVATAR_ECO_ID`. Opcionales: `OPENAI_LIVE_VOICE`, `MAX_SESSION_SECONDS`, `MAX_ACTIVE_SESSIONS`.

## Protocolo de prueba actual

- `GET /health`: confirma configuración sin revelar secretos.
- `POST /api/live/start` con `{sdp, instructions}`: negocia SDP con GPT-Live, genera `handle`, devuelve SDP respuesta.
- WebSocket `/api/avatar/ws?handle=...`: inicia avatar LITE; emite `avatar_media` con credenciales efímeras de LiveKit. El navegador debe conectar LiveKit y confirmar `{type:'media_ready',ok:true}`.
- El navegador envía PCM 16-bit mono 24 kHz en base64 como `{type:'pcm',audio:'...'}`; envía `{type:'end'}` al cerrar cada locución. Es **una integración de ensayo**, pendiente de validar encadenamiento real GPT-Live -> PCM -> LiveAvatar, gestión de interrupciones y sincronía.
- `POST /api/live/stop` con `{handle}`: libera sesión, avatar y conexión OpenAI.

## Pendientes antes de activar en consola

1. Capturar sin pérdida la pista remota OpenAI WebRTC, y convertirla correctamente a PCM para LiveAvatar, sin reproducir audio duplicado.
2. Confirmar contrato exacto de eventos y cancelación/interrupción de LiveAvatar y GPT-Live con pruebas reales.
3. Conectar motor a la consola existente; preservar todos los controles y ventana de proyección.
4. Probar Safari, iPad, latencia real, gestión de errores, una sola fuente audible y cierre de recursos.
5. Medir el riesgo del endpoint sin autenticación (requerimiento explícito del prototipo): límites de sesiones controlan concurrencia, no impiden abuso desde el mismo origen si hay scripts no confiables.

## Recuperación

Se mantiene el respaldo `respaldo-pre-gpt-live`, commit `9b88b0b3325e244e531fa8a843f0dacf9e2d6860`. No fusionar esta rama con principal antes de la validación final. No configurar Render hasta tener la ruta audiovisual integrada para evitar consumo no necesario.
