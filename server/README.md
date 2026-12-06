# AvatarECO v2.9.0-live — motor GPT-Live 1.1 + LiveAvatar LITE
Fecha: 2 de diciembre de 2026. Rama de ensayo: gpt-live-lite. NO fusionada con principal. NO modifica UniECO ni ECO-Realtime.

## Deploy de ensayo independiente en Render
Crear un Web Service nuevo desde el repositorio AscenzoTech/AvatarECO, rama gpt-live-lite.
- Name: avatereco-live (si está disponible).
- Runtime: Node.
- Root Directory: **vacío** (la consola de producción está en la raíz del repositorio).
- Build Command: `npm --prefix server install && npm --prefix server run check && npm --prefix server test`.
- Start Command: `npm --prefix server start`.
- Health Check Path: `/health`.
- Variables privadas: OPENAI_API_KEY, LIVEAVATAR_API_KEY, AVATAR_ECO_ID (UUID del avatar de GOCSA, no el del instructor de UniECO).
- Opcional: OPENAI_LIVE_VOICE=marin (voz de prueba; luciernaga también está disponible).
- Opcional: MAX_ACTIVE_SESSIONS, MAX_SESSION_SECONDS. No se aplican estos límites cuando no se especifican. Considerar límites de concurrencia y presupuesto en las cuentas de proveedores antes de compartir públicamente la URL. No requiere acceso de usuario.
- RENDER_EXTERNAL_URL es la URL del servicio que Render proporciona; si no existe, configurar PUBLIC_BASE_URL con la URL HTTPS pública.
- Abrir la URL del nuevo servicio; sirve la consola de ensayo. No modificar la publicación de GitHub Pages estable. Si se prueba desde una copia de la rama en GitHub Pages, añadir ?liveBackend=URL_HTTPS_DEL_SERVICIO a esa página.

## Arquitectura
1. Producción prepara LiveAvatar LITE vía /api/live/prepare; un handle aleatorio de uso interno y automático vincula la conexión /api/avatar/ws. No hay login, ni claves introducidas por el operador. El WebSocket transmite exclusivamente eventos de control y PCM.
2. El navegador se conecta a LiveKit de forma pasiva (2.26.1, recuperado de UniECO), recibe video y audio. Se conserva preparación silenciosa, lanzamiento, proyección independiente y escenas locales.
3. Al lanzar el bloque, el navegador negocia WebRTC GPT-Live mediante SDP con /api/live/start. La sesión usa gpt-live-1.1, con oai-events y transcript del usuario/asistente. La apertura se solicita en session.input; su locución exacta no está garantizada por el modelo.
4. Pista remota OpenAI -> AudioWorklet -> PCM16 24 kHz mono -> servidor -> LiveAvatar. Nunca se reproduce directamente la pista de OpenAI. El puente detecta silencio para sellar locuciones. La transcripción es exclusivamente registro y señal de interrupción; no alimenta una cadena STT/LLM/TTS.
5. Se conserva escucha continua y mute manual. La interrupción se solicita por agent.interrupt al recibir el primer fragmento de transcripción de una nueva intervención mientras haya audio del avatar pendiente. Las fronteras e interrupciones dependen de detección aproximada, deben verificarse con audio real.
6. LiveKit suministra la única fuente audible; se aplica ganancia 1.8 y compresor de UniECO (-5 dB, ratio 16, knee 3, attack .003, release .12). Si AudioContext no está activo, la pista original de LiveKit puede emplearse antes de desbloquear el sonido. La vista previa se mantiene silenciada.
7. El cierre libera los nodos de audio, WebRTC, LiveKit, WebSocket y solicita cierre a ambos proveedores. Heartbeat WS detecta desconexiones; handles sin conectar expiran a los 120 segundos. Las claves permanecen en el servidor.
8. Diagnóstico /health no revela valores de las claves. Indicadores: negociación inicial, conexión y PCM a inicio del habla de avatar. Las cifras de latencia conversacional extremo a extremo y eficacia de interrupciones deben obtenerse con un ensayo real.

## Pruebas y límites
- `npm --prefix server run check`: sintaxis de todos los scripts nuevos y adaptados.
- `npm --prefix server test`: pruebas locales sin facturación: salud, orígenes, cierre inexistente, acceso a consola y remuestreo.
- No se certifica funcionamiento de proveedores, calidad de conversación, sincronía, Safari/iPad o recuperación real hasta que el servicio esté desplegado con las claves y se realicen ensayos.
- Un servicio público sin autenticación puede recibir peticiones automatizadas y generar cargos; CORS no es autenticación. No publicar el enlace más allá del ensayo. El presupuesto de proveedores y límites opcionales son controles complementarios.
- Los textos de diálogo se gestionan en la consola existente; no se almacena grabación en el nuevo servidor. Se configura store:false en GPT-Live.
- El enfoque WebRTC implica un puente de audio en el navegador; el SDK oficial también describe implementaciones con WebSocket de audio directo, que no se adoptan aquí para conservar WebRTC.

Referencias históricas: UniECO ce35c10e681ce035ed70eea1548bafda399e4739 y b5ac3f73efd9c2f655e6d7ce83c110089193c89a; ECO-Realtime 9f97f6dda5258717b9c2e9acf349e758367ba4fa y c17f130763bc125b845ab2e66242306e24d13eca.
Documentación: https://developers.openai.com/api/docs/guides/voice-webrtc ; https://developers.openai.com/api/docs/guides/live-conversations ; https://docs.liveavatar.com/docs/lite-mode/events

## Reversión
La rama respaldo-pre-gpt-live conserva el commit 9b88b0b3325e244e531fa8a843f0dacf9e2d6860. La página estable y Apps Script previos quedan intactos. Para abandonar el ensayo, cerrar sesiones y suspender el servicio nuevo. No fusionar antes de validación por el operador.

## 2.9.1 — controles y contexto del café
Play prepara y lanza el diálogo cuando no hay sesión; durante la conversación el mismo botón alterna micrófono abierto y silenciado. Stop termina GPT-Live y LiveAvatar, incluso si el avatar aún se prepara. Los videos locales y la selección de bloques mantienen sus controles. La pausa no corta la respuesta que ya está pronunciando el avatar ni termina la sesión. El modo café recibe el contexto general, programa completo (guiones, aperturas, instrucciones y seguimientos como referencia), estado de cada bloque, registros confirmados y observaciones. El contexto de café prevalece: sin encuestas ni ejecución del guion del encuentro. Prompt completo visible en el panel izquierdo. El servidor deja de recortar a 12 000 caracteres y rechaza expresamente contextos mayores de 90 000 caracteres. Reversión: commit 954cdfb47706a65f07abb6390e1165b30a8591bc.

## 2.9.2 — proyección única y conversación temática
Se conserva una sola salida audiovisual visible (ventana independiente). En Render se desactivan la vista previa, el espejo de canvas y la preparación anticipada de pistas; se mantiene el estado textual de la proyección, el control de video local y las transiciones en la ventana pública. Al pulsar Play o lanzar un video se abre la proyección si no existe. El contexto de café autoriza de manera explícita abordar conferencias, ideas, reflexiones y aplicaciones sin convertir ejemplos en hechos confirmados ni revelar temas confidenciales. Reversión: cee5e9a49208176c0487793faf05bedac942a076.

## 2.9.3 — tres controles únicos
Play inicia el bloque seleccionado o reanuda micrófono/video. Pausa silencia el micrófono del avatar (sin desconectar) o pausa video local. Stop finaliza el bloque y desconecta. Los controles duplicados quedan ocultos en Render; el botón Play también permite recuperar audio bloqueado por el navegador. Ventana independiente única; la consola conserva estado, selección del programa y guion. No se modifica Universidad ECO. Reversión: df6b1a7be2cb89be73a1a66674f9d1030bac5dde.

## 2.9.4 — audio directo y conversación amplia
Sideband oficial GPT-Live refleja PCM16 24kHz en Render. WebRTC sigue transportando el micrófono; el navegador no recaptura la voz en modo directo. Se conserva fallback inicial al puente anterior si no abre sideband (AVATAR_AUDIO_ROUTE=browser permite forzarlo). Los eventos directos no ofrecen fin de turno: cierre por 1.25s de silencio o 1.5s sin datos; no se cancela por fragmentos de transcripción en modo directo, lo que puede dejar audio previamente en cola al interrumpir. Mantiene buffer y event_id de Universidad ECO. Diagnóstico muestra ruta y huecos. En café se amplía ancho/alto del chat y se integran fragmentos en curso. Prueba audiovisual pendiente. Reversión d094a11d3511d41aeecbff441786cdf818b02528.

## v3.0.0 — conductora integral en vivo (2 diciembre 2026)
Render conserva una sesión audiovisual LiveAvatar durante el evento y crea/cierra sesiones GPT-Live independientes por locución o diálogo. Iniciar avatar / Finalizar evento controla presencia; Play/Pausa/Stop controla intervención. El botón Improvisar selecciona un bloque libre de guion. Los siete bloques video migran a speech preservando los scripts editados/locales y los cinco listen ya no cargan archivos. Stop en locución registra transcripción; si no coincide exactamente solicita confirmación del operador antes de avanzar. No se garantiza literalidad del modelo ni duración ilimitada de LiveAvatar; si el proveedor termina la sesión, el operador debe reiniciar el avatar. No se implementa rotación transparente automática. Reversión: 606a96781cbe6f660f192acde1f5c62a43588e11. Universidad ECO no modificada.

La locución negocia una pista WebRTC sin capturar micrófono; el diálogo solicita micrófono al usar Play. Se conservan notas de las ponencias. Los cierres de voz usan tokens de intervención para descartar eventos atrasados y evitar reactivaciones canceladas. El encabezado muestra v3.0.0 y el botón de presencia. Stop no marca un guion parcial como leído salvo confirmación expresa.

## v3.0.1 — corrección de inicio
Renderizado completo del primer bloque antes de verificar el servidor; mensajes de arranque y error visibles; comprobación de salud tolerante al arranque en frío. Prueba de ejecución de la interfaz con DOM y proveedor simulados: inicio, guion, cierre de voz y escucha. No modifica la arquitectura ni Universidad ECO. Reversión: 90b05ce86a9e27cc703d65e6aa4d908e60701be3.

## v3.0.2 — locución sin micrófono físico
GPT-Live requiere entrada activa aun durante una apertura. Para locución, Web Audio genera una pista de silencio local, que se libera al terminar la voz. Estado de inicio depende del evento de reproducción de LiveAvatar; Stop antes de dicho evento no confirma ni avanza el guion. Tiempo de seguridad de 25s tras conexión de voz; se mantiene la presencia, se deja pendiente el bloque. Diagnósticos sin contenido ni claves. La voz real todavía debe verificarse en ensayo. Reversión: 710d014b5cd0dd97f80b78d64885fef87699cd1d.

## v3.0.3 — identidad escénica de la conductora
Se aplica una identidad permanente de maestra de ceremonias profesional, alegre, optimista y expresiva a locuciones, diálogos, improvisaciones y café, incluso con contexto antiguo guardado localmente. Dirección vocal específica por bloque. Guiones originales, modelo, voz, transporte de audio y controles sin cambios. Verificar expresividad auditiva en ensayo real. Reversión: e255fff6e4aa14d265383d3c50c651d96784a4ee.

## v3.0.4 — transición de escucha a diálogo
Seleccionar otro paso desde una escucha activa registra la finalización de esa escucha, libera el bloque sin desconectar el avatar y habilita Play. Seleccionar otro paso durante una intervención permite cerrar la anterior al pulsar Play; Stop conserva una selección posterior. Play autoriza expresamente la apertura de los diálogos sin esperar otro saludo. Los textos originales y la identidad escénica se conservan. Prueba simulada de escenas 1–3, incluida apertura de Francisco y selección posterior. Reversión: c52b872eeb49515f7b39a1bc852ce657a9d9091d.

## v3.0.5 — continuidad de voz y Stop seguro
Se amplía la tolerancia a pausas naturales (3 s de silencio, 3.2 s de inactividad), se conservan los fragmentos PCM y no se sella por un hueco de timeline aislado; búfer inicial 600 ms y posteriores 400 ms, con envío de cola parcial. El Stop silencia localmente la salida, invalida la intervención, cancela temporizadores y exige confirmación correlacionada de agent.audio_buffer_cleared antes de continuar. Si no hay confirmación se detiene el avatar completo por seguridad. Eventos tardíos se filtran por identificador de intervención. Los cambios de pose de escucha se aplazan mientras hay voz. Sin cambios de guion, modelo ni Universidad ECO. Reversión: 05a5f58386822f0ff1876a6f81fa1a5173b93198. Ensayo audiovisual pendiente.

## v3.0.6 — arranque único
La consola en vivo es el único diseño visible desde HTML. El arranque muestra un indicador hasta el renderizado completo; se retiran los monitores, carga local de archivos, botones duplicados, selección de motores anteriores y pie obsoleto del DOM visible. Los identificadores todavía requeridos por rutinas heredadas se mantienen en un contenedor inerte y oculto, sin fuentes de video ni acceso visual. Los defaults ya son locuciones; se conserva migración de guiones guardados. Sin cambios de transporte PCM, personalidad o controles Play/Pausa/Stop. Reversión: 033234d768c41037d8ce81084c50dbc36802aba3.

## v3.1.0 — Navidad ECO (demo Gerencia)
Una videollamada integrada en la consola, sin pantalla de producción separada. Avatar específico por sesión y voz Destello; Santa y Eventos mantienen sesiones/contextos separados. Se exige confirmación de adulto con datos ficticios. No se guardan campos, audios ni transcripciones en la app; store:false no equivale a ZDR. Solo pruebas con adultos hasta validar retención, protección infantil, consentimiento y términos de proveedores. Temporizador 1–5 min con aviso 25 s antes, límite duro servidor, una llamada Santa simultánea y máximo 12 preparaciones por hora en memoria; no es autenticación ni protección completa de gasto del endpoint público. No se agregaron dependencias. El avatar debe validarse en una llamada real. Reversión frontend main: 508aa27ffb635de7e1ad8c663752be30255106a3; motor gpt-live-lite: 6437cd8c42699b94ae02eea792cc252925e2dbd1. No se modificó Universidad ECO.

## v3.1.1 — entrada exclusiva y voz de Santa
GitHub Pages /AvatarECO/navidad/ y Render /navidad/ sirven únicamente el formulario y videollamada. Conservan el motor compartido y la entrada de Eventos. La aclaración de IA y ficción está en la pantalla adulta de preparación, no en el saludo ni pantalla de llamada. Solo adultos con datos ficticios; se mantiene respuesta honesta a preguntas directas. Se refuerza interpretación de abuelo mexicano de 70–75 años. Voz propia por OPENAI_SANTA_VOICE_ID; fallback Cedar con prompt. Aprovisionamiento explícito temporal SANTA_PROVISION_VOICE=1 en arranque; guardar ID y desactivar bandera inmediatamente. No se modifica la voz institucional. Reversión: 73691c6256eae91233475d0e978dd463b962a0d2 y 7edbf7d8e3ab4a5b00ace5e6ee903f654c659baa.

## v3.1.2 — Santa más cercano y pausado
Conserva Cedar y los parámetros del motor. Dirección vocal específica: ritmo aproximado 10–15% más lento, pausas naturales, frases cortas, risa profunda; no se impone una velocidad DSP ni se promete exactitud. Recorte CSS limitado a #santaVideo: object-fit cover, centro hacia Santa (derecha del plano), zoom 1.32 escritorio y 1.12 móvil sobre el encuadre de cobertura. Sin modificar flujo de llamada, controles, privacidad, avatar institucional ni voz GOCSA. Verificar encuadre y voz en iPhone real. Respaldo de motor c5d941d89a1093162db660069ea2ef0e5837bc5d y frontend 659e9ab67812c5f4377c05ae7c661db8e8f84c98.

## v3.1.3 — alternativas de voz y risa característica
Hornero por defecto; Compás y Echo como alternativas seleccionables antes de llamar, validadas por el servidor y limitadas al modo Santa. Hornero y Compás son voces masculinas de español con influencia argentina; el prompt conserva español mexicano sin voseo. No se ha comprobado el timbre real de estas voces. Saludo inicia literalmente con «¡Jo, jo, jo!» y despedida incluye la risa, sin repetición mecánica. Se conserva recorte v3.1.2 y tempo pausado. Sin cambios de modelo ni transporte de audio ni voz de Eventos. Reversión motor 41edf291d586d2275044e5a84d8362ae5cb8f30b; frontend f92ae30280aee0100fc897609d7195ffd6d67495.

## v3.1.4 — laboratorio temporal de voz Santa
Panel en llamada con tono -8 a +2 semitonos, graves 180 Hz, medios 1.2 kHz, agudos 3.5 kHz y volumen 50–180%. Sugerido -3/+3/-1/-2/125%; comparación original (EQ plano, tono 0 y ganancia anterior 180%), plano y sugerido. Valores conservados solo en memoria de pestaña entre llamadas; no datos personales. El módulo inserta AudioWorklet de dos retardos interpolados con fundido cruzado y filtros Biquad entre fuente LiveAvatar y ganancia existente, exclusivamente en salida local Santa. Si no hay worklet, EQ sin tono; sin nuevos servicios ni cambios del micrófono, avatar, modelo o audio de Eventos. El cambio de tono puede producir artefactos o pequeño desfase labial, requiere ensayo auditivo iPhone. Reversión motor d55e572de93f4f657f6829e092db2f637251f9e5; frontend 2e0d29688c997a8598d5d266b70cda9631eddd5c.

## v3.1.5 — voz mexicana
Destello (influencia regional mexicana documentada) vuelve como voz por defecto con laboratorio de audio v3.1.4 intacto. Alternativas anteriores solo para comparación. Dirección vocal completamente en español, seseo y léxico mexicano, entonación del occidente de México, risa de pecho. No se garantiza acento exacto ni resultado auditivo sin prueba real. Reversión motor 36d9cb95f178686cd73043f9d47ab1b6ca1b63ff y frontend ba7be1af170a8190f109088080a42f8c6a81a2dd. Sin cambios en Eventos ni otros servicios.

## v3.1.6 — profundidad vocal Santa
Mantiene el preset sugerido aprobado como referencia (-3 st, +3 dB graves, -2 dB agudos, 125% volumen) y reduce medios de -1 a -2 dB. Nuevo control Profundidad 0–20%, sugerido 6%, con cuatro reflexiones breves (23–93 ms) filtradas a 2.1 kHz, sin realimentación; ruta seca conservada. Bypass y plano desactivan reflexiones. Exclusivo de salida local Santa; no altera el micrófono ni Eventos. Confirmación auditiva pendiente. Reversión motor 88b374422b5abc1169fcea201673481353f8fab4, frontend 4de13fa1f552efa92df39e60e69d9f083029fe30.

## v3.1.7 — perfil de voz aprobado
Valores de la captura del operador: Destello, tono -3 semitonos, graves +7 dB, medios -1 dB, agudos -8 dB, volumen 125%. Reverberación ajustada a 10% (decisión de calibración, antes 6%); mismas reflexiones cortas 23–93 ms y filtro 2.1 kHz. Se elimina panel temporal y selector en ambas entradas. Servidor fija Destello independientemente de clientes antiguos. Procesamiento se aplica automáticamente a la única salida local Santa; eventos y micrófono sin cambios. Si AudioWorklet no está disponible se conserva EQ sin cambio de tono; pendiente comprobación auditiva final. Respaldo recuperable: motor c448bca67483992095d42b891bea47a4b316cd9f; frontend 9d0429b7586c4a449be3262634cbe5b0d927d9bf.

## v3.1.8 — indicador de versión visible
Solo cambio visual: texto pequeño v3.1.8 bajo el encabezado de Navidad, en formulario y llamada. Sin cambios en voz, audio, video ni motor (0.3.17). Reversión motor d372b572d7811ec0958d62496d674a8631c4b918; frontend c28437cfeb478e948c77b724a1d74571170554f2.

## v3.1.9 — formulario simplificado
Se retira el bloque introductorio de demostración y se conserva el aviso mínimo de IA y privacidad en el consentimiento obligatorio del operador adulto. Solo cambio de texto; motor y audio intactos. Reversión frontend 42877a94202473ccd913cacb7bf292acf202a722; rama motor 8ccd8ebd172062952bc02de24362c0bd8d6d574a.

## v3.1.10 — logo institucional en Navidad
Se incorpora el PNG oficial «Eco Coca Cola Transparente.png» (67,774 bytes) de la carpeta Logos ECO del Drive institucional, sin cambios de color ni contenido. Sustituye el texto de marca redundante y se centra sobre NAVIDAD ECO en ambas entradas; tamaño adaptable 240px. Se sirve localmente sin cambiar permisos del archivo de Drive. Solo presentación y ruta estática PNG; voz, video, consentimiento y lógica intactos. Reversión frontend 49ce092a7f26c5b8c8bb946bf356572291b722da; rama motor 740796ffd8997868103295105c77c95e602b95d8.

## v3.1.11 — paleta roja Navidad
Se sustituye la gama verde por rojo Coca-Cola (#F40009 como acento y rojo oscuro para superficies y llamada), con texto blanco/crema, detalles dorados y formulario claro. Logo original, encuadre, audio, voz y duración intactos. Botón de colgar distinguible con contorno claro. Reversión motor 2bdcce67dd87ef74e05eccd805f5dfe1a5b9bf34; frontend 373d2cbc32c751b5f73e3b81e07be7955c7bebad.

## v3.1.12 — formulario sin casilla
Se elimina la casilla de confirmación. Pulsar Llamar a Santa constituye la acción afirmativa informada del adulto; permanece una nota breve vinculada al botón (IA, adultos y datos ficticios). El servidor conserva su validación de modalidad demo y límites; sin cambios de voz, encuadre ni lógica de conversación. Se actualiza reset del formulario y prueba de ciclo sin checkbox. Reversión motor 6e6dfaa47262e9d86779bc511a54d54759265fac; frontend e098509bbb577cb67245a75b0f580c73cda1d5f8.

## v3.1.13 — limpieza visual del formulario
Se elimina la nota visible de confirmación y su referencia ARIA. Se mantienen los campos ficticios y la lógica existente de demo, sin cambios de voz, audio, límites o motor. La eliminación visual no acredita consentimiento ni habilita uso con menores reales; se mantiene el alcance de prueba adulta acordado y las verificaciones de privacidad pendientes. Reversión motor f29f854848d478f2fde552c34df0ed5e12791065; frontend 0d0d2eace62e2a5c7cc34857c283a7f4532d88bc.
