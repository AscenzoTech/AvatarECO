# AvatarECO v1.4 — configuración de ensayo (30/11/2026)

## Instalar el motor

1. Desde la cuenta corporativa, abre https://script.google.com/ y crea un proyecto independiente llamado AvatarECO.
2. Copia íntegramente el archivo Code.gs de este repositorio en el editor Code.gs del proyecto.
3. En Configuración del proyecto > Propiedades del script, crea estas propiedades:

| Propiedad | Valor |
|---|---|
| OPENAI_API_KEY | Clave API de OpenAI de la empresa |
| LIVEAVATAR_API_KEY | Clave API de LiveAvatar de la empresa (no la de video de HeyGen) |
| AVATAR_ID | Identificador del avatar prediseñado elegido en LiveAvatar |
| VOICE_ID | Identificador de la voz compatible |
| CONTEXT_ID | Identificador de un contexto de LiveAvatar que no inicie conversaciones por su cuenta |
| OPERATOR_CODE | Contraseña aleatoria privada, mínimo 24 caracteres; no es una clave de proveedor |
| OPENAI_MODEL | Opcional: gpt-5.4-mini (predeterminado). Modelo compatible con Responses API |
| OPENAI_TRANSCRIBE_MODEL | Opcional: gpt-4o-mini-transcribe (predeterminado; revisar sustitución antes de su retiro el 26/02/2027) |
| MAX_SESSION_SECONDS | Opcional: 120 por defecto; usar un valor permitido por el plan, máximo 600 |
| LIVEAVATAR_SANDBOX | Opcional: false por defecto; true solo con avatar y configuración compatibles con sandbox |

4. Implementar > Nueva implementación > Aplicación web. Ejecutar como la cuenta propietaria. Para la prueba con GitHub Pages, el acceso debe admitir solicitudes sin cookies de Google (opción «Cualquier persona», si la política corporativa lo permite). El motor exige OPERATOR_CODE antes de cualquier llamada facturable. Si la organización impide acceso anónimo, no eludir la política: habrá que implementar autenticación compatible o un backend autorizado.
5. Copia la URL /exec. No copies claves API al navegador, al repositorio ni al chat.

## Probar

Abre https://ascenzotech.github.io/AvatarECO/ en Chrome. En Preparar guion y videos > Conexión IA, pega la URL /exec y escribe el código privado del operador. Pulsa Comprobar conexión. Esta comprobación valida la configuración, no inicia una sesión facturable.

Carga los videos locales y abre la proyección antes de ejecutar el programa. Selecciona un bloque gris: debe abrir una sesión del avatar y pronunciar su apertura. Tras terminar de hablar, abre el micrófono, responde y ciérralo. La grabación se envía a Apps Script, que transcribe con OpenAI y genera la respuesta; LiveAvatar la pronuncia. Máximo 30 segundos por grabación. El micrófono de LiveAvatar permanece silenciado: solo nuestra grabación por turnos se envía a OpenAI. Al cambiar de bloque se cancela la captura y se cierra la sesión del avatar. El programa previo y notas confirmadas alimentan el contexto de cada bloque; las ponencias no se transcriben automáticamente.

La URL queda guardada localmente; el código del operador se mantiene en memoria hasta recargar. No se usa Google Sheets. No registrar datos sensibles durante las pruebas. Los prompts en GitHub son de demostración públicos: no publicar datos internos adicionales. Ajustar cuotas, acceso y privacidad antes del evento real.

## Validación y reversión

- Base v1.3: commit 06f18208ce3d6e97ed2b9cf2fe8e01792ba4fa33.
- Nuevos archivos: Code.gs y avatar-live.js. index.html conserva la reproducción local y añade configuración y llamada al módulo de IA.
- Sintaxis JavaScript verificada; pruebas con credenciales corporativas, CORS, permisos del micrófono, voz, latencia y proyección real pendientes.
- No se ha activado ni contratado ningún servicio de pago.
- Si el motor no está configurado, el HTML conserva el modo anterior de contexto manual. Para revertir completamente, restaurar index.html de v1.3.
