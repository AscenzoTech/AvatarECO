# AvatarECO v2.1 — ensayo (30/11/2026)

## Instalación
Reemplazar Code.gs por Code.gs.txt. Conservar OPENAI_API_KEY y LIVEAVATAR_API_KEY. Editar la implementación existente: nueva versión, ejecutar como propietario, acceso Cualquier persona (incluidos usuarios sin sesión), si el administrador de Workspace lo permite. No se utiliza autenticación adicional, por decisión expresa del operador. La URL normalizada /macros/s/.../exec conserva el identificador de la implementación.

## Uso
Abrir https://ascenzotech.github.io/AvatarECO/. La consola solicita micrófono al inicio y realiza check JSON sin llamadas a proveedores. El micrófono permanece silenciado, y solo se captura/transmite en un diálogo cuando producción lo abre y cierra. No hay ventanas de conexión, contraseñas o inicio manual. Safari controla permisos y reproducción. Los videos locales y escucha no inician sesiones de LiveAvatar; el inicio de diálogo solicita token y establece sesión, al cambiar se llama stop. Se mantienen tres columnas, programa y textos. Avatar y voz fijos. No se exponen claves API.

## Límites
El endpoint sin autenticación puede ser invocado por terceros y generar cargos. El acceso anónimo debe estar permitido por la empresa. Conserva límites de solicitudes ya presentes. Solo se comprobó sintaxis y simulación de inicio sin llamadas facturables; falta verificar despliegue, Safari y servicios reales. Reversión: recuperar index.html de 7ab92232305fc32608e3130abc3b7a92e1f76237 y avatar-live.js de c9520d3594fbd6270c92efbbbb49b81681d1b18b; restaurar la versión anterior del despliegue de Apps Script. No se declara estable hasta ensayo real.
