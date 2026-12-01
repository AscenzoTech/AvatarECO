# AvatarECO v1.5 — ensayo corporativo (30/11/2026)

## Instalación

1. Reemplaza el contenido de Code.gs por el archivo Code.gs.txt de este repositorio. Guarda.
2. Solo se requieren las propiedades OPENAI_API_KEY y LIVEAVATAR_API_KEY. No agregar contraseñas, identificadores ni contextos.
3. Administrar implementaciones > Editar > Nueva versión. Ejecutar como el propietario corporativo; acceso solo a usuarios de la organización. Conserva la URL /exec.
4. En https://ascenzotech.github.io/AvatarECO/ abre Preparar guion y videos > Conexión IA, configura la URL /exec y pulsa Conectar cuenta corporativa. Mantén abierta la ventana de conexión durante el ensayo. Google valida la identidad; el servidor también verifica el dominio del usuario. No se aceptan llamadas directas anónimas.
5. El motor elige un avatar prediseñado y una voz (prioriza español femenino), y crea o recupera el contexto de control. Guarda sus identificadores automáticamente como propiedades del script. Prefiere el avatar de prueba utilizado previamente si está disponible en el catálogo. No crea un avatar personalizado ni inicia sesiones facturables al comprobar la conexión.

## Prueba

Carga los videos locales, abre la proyección y selecciona un diálogo gris. En los diálogos, el avatar pronuncia su apertura, y producción abre y cierra el micrófono para enviar la intervención a OpenAI. Duración máxima solicitada: 300 segundos por sesión (depende del plan), máximo 30 segundos por grabación. Los cambios de paso cierran las sesiones. Los videos siguen locales.

## Validación

Sintaxis JavaScript verificada. La conexión de la ventana de Google Apps Script con GitHub, el aprovisionamiento del catálogo, la sesión audiovisual y las API aún requieren pruebas en el dominio corporativo. El repositorio sigue siendo público; el código de conexión no contiene claves y el motor restringe las acciones a la cuenta corporativa. No se ha ejecutado una sesión facturable. Para revertir, recuperar el HTML v1.3 (06f18208ce3d6e97ed2b9cf2fe8e01792ba4fa33). Las versiones anteriores del motor no deben desplegarse con acceso anónimo sin protección.
