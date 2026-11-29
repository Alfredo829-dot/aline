# Aline — Compañera IA +18

Simulador de compañera IA adulta, para celular. Chat + avatar 3D VRM. Sin servidor, sin cuentas, sin claves en el código.

## Qué es

- **Personaje:** Aline, adulta ficticia. Pelo castaño en dos coletas, ojos rojos, top negro de Hello Kitty. (El modelo 3D por defecto es una muestra oficial, no su mismo diseño; puedes subir tu propio `.vrm`.)
- **Avatar 3D VRM:** three.js 0.170 + `@pixiv/three-vrm` 3.3. Parpadeo, idle, lip-sync con la voz y expresiones según el ánimo o palabras del chat (beso, guiño, tímida…). En Ajustes puedes subir tu propio archivo `.vrm` (queda solo en este teléfono, en IndexedDB).
- **Voz:** por defecto Piper TTS neural en el navegador, en español (modelo `es_AR-daniela-high`, femenina, MIT). Nunca usa la voz del sistema. ElevenLabs es opcional (BYOK). El micrófono usa el dictado del navegador (sin pitido nuestro); si no está, transcribe con Groq Whisper y la misma key de Groq. Deepgram es opcional (BYOK).
- **Chat con modelo real (BYOK):** conecta tu propia API OpenAI-compatible en Ajustes del sitio: proveedor, endpoint, modelo y key. La key se guarda solo en tu navegador (localStorage). Nunca va al repo ni al chat. Sin key, responde offline con respuestas locales en `js/personaje.js`. Si la key falla, el chat muestra el error claro y sigue offline.
- **Proveedores listos:** Groq (por defecto, `openai/gpt-oss-120b` — `llama-3.3-70b-versatile` ya no existe en cuentas nuevas de Groq, la API da 404), Together AI (`meta-llama/Llama-3.3-70B-Instruct-Turbo`), OpenAI (`gpt-4o-mini`), OpenRouter y DeepSeek, o uno personalizado con su endpoint de `chat/completions`.
- **Servidor propio (opcional, carpeta `server/`):** Node + Express que conecta con modelos open-source (Llama/Mistral vía Together AI, Replicate o tu propio servidor con GPUs con Ollama/vLLM) y motores de imagen (Stable Diffusion vía Together, Replicate o tu Automatic1111 local), y guarda los chats en PostgreSQL cifrados con AES-256-GCM. En Ajustes pon la URL de tu servidor y marca “Usar mi servidor”: ahí el chat y el botón 🎨 Generar imagen van por tu servidor, y la key ya no va en el navegador. El servidor acepta `system` por llamada, así los modos de skills llegan al modelo. Ver `server/README.md`.
- **Imágenes siempre de Aline, sin modificarla:** el botón 🎨 Generar imagen siempre usa el bloqueo de personaje (`ALINE_AI.buildImagePrompt()` en `js/ai.js`): misma cara, mismo pelo castaño en dos coletas, mismos ojos rojos, mismo top negro Hello Kitty, choker con cruz y shorts negros. Lo que escribas solo cambia escena, lugar o pose; si pides otra cosa, sale Aline con eso, no la cosa sola. Sin servidor, genera directo con Together FLUX gratis (`FLUX.1-schnell-Free`) usando la key de Together que pegues en Ajustes (Key para imágenes); si Together bloquea la llamada desde el navegador, usa tu servidor.
- **Sitio con contraseña:** al abrir el sitio pide contraseña antes de la puerta +18. En el código solo va su hash SHA-256 (`ALINE_PASS_HASH` en `js/app.js`), nunca la contraseña en texto. Se recuerda en ese teléfono con `aline-unlocked`. No es seguridad real: el código es público y se puede saltar leyendo el código, solo aleja curiosos.
- **Skills y expresiones (`js/aline-skills.js`, `js/aline-animaciones.js`):** comandos en el chat. Skills: `/modo [libre|perito|arquitecta|sucia|tierna]`, `/recuerda`, `/olvida`, `/estado`, `/perito`, `/arquitecta`, `/ayuda` — el modo y la memoria se inyectan en el system prompt con `getSystemConSkills()`. Expresiones 3D: `/lista`, `/anima [nombre]`, `/pose [coqueta|de lado|tímida|beso|sensual|playa|alberca]`, `/idle`, además de detección automática por palabras (beso, playa, parque…).
- **Puerta +18:** pide confirmar 18+ antes de entrar. Se guarda solo en el teléfono.

## Modelo 3D y licencia

El archivo `models/aline.vrm` es la muestra oficial **VRM1_Constraint_Twist_Sample** de pixiv Inc. (c) 2022, con [VRM Public License 1.0](https://vrm.dev/licenses/1.0/). Los ajustes del propio VRM permiten redistribución, uso como avatar, modificación y uso comercial. Detalle en `models/LICENSE.txt`.

Origen: https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample

Es un personaje femenino adulto de estilo anime, no el diseño visual de Aline. Para que se vea como ella, sube tu propio `.vrm` adulto desde Ajustes.

## Animaciones en vídeo (quitadas)

Los 7 vídeos (`clips/*.mp4`) se quitaron del sitio a pedido del usuario, el 29 de noviembre de 2026. El avatar queda solo en 3D, sin interruptor Vídeo/3D.

Respaldo para recuperarlos (mismo commit `9f4c835` de antes del cambio):

- Rama: `backup/pre-vrm-con-videos-20261129`
  https://github.com/Alfredo829-dot/aline/tree/backup/pre-vrm-con-videos-20261129
- Tag: `pre-vrm-con-videos-20261129`
  https://github.com/Alfredo829-dot/aline/releases/tag/pre-vrm-con-videos-20261129

Para restaurar solo los vídeos en una copia local:

```
git checkout pre-vrm-con-videos-20261129 -- clips/
```

## Archivos

```
index.html              — puerta +18, escenario 3D, chat, ajustes
css/app.css             — diseño móvil, vertical
js/personaje.js         — Aline: expresiones, triggers, respuestas offline
js/ai.js                — cliente de modelo real OpenAI-compatible (BYOK)
js/app.js               — puerta, chat (modelo o offline), mic, ajustes
js/vrm-avatar.js        — carga y anima el VRM (parpadeo, idle, lip-sync, expresiones)
js/voz.js               — Piper TTS + STT del navegador / Groq Whisper; ElevenLabs y Deepgram opcionales
js/aline-skills.js
js/aline-animaciones.js
js/system-prompt-libre.js
models/aline.vrm        — avatar 3D de muestra (licencia VRM 1.0, pixiv)
models/LICENSE.txt
img/poster.jpg          — póster (pantalla de entrada y avatar del encabezado)
manifest.webmanifest
.nojekyll               — para GitHub Pages
```

## Publicar en GitHub Pages

1. Crear el repo `Alfredo829-dot/aline` (público).
2. Subir todo el contenido de esta carpeta a la rama `main`.
3. En Settings → Pages → Deploy from branch → `main` / `/ (root)`.
4. Abrir `https://alfredo829-dot.github.io/aline/`.

## Privacidad

- Sin cuentas, sin servidor, sin analítica.
- La confirmación +18, tu nombre, tus API keys (si las pones) y un `.vrm` subido viven solo en tu navegador.
- “Borrar mis datos de este teléfono” limpia todo y vuelve a pedir la edad.

## Estado

Avatar 3D VRM, chat BYOK u offline, voz neural Piper, micrófono, puerta +18, skills y expresiones. Los vídeos quedaron solo en el respaldo indicado arriba.
