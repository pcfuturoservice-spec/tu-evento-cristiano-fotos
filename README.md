# MAXX LIVE EVENT

Prototipo de Tu Evento Cristiano: administrador, eventos, QR, fotos JPG/PNG/WebP, dedicatorias, moderación y proyección de aprobadas.

## Presentación y álbum
El editor «Fondo y tema del evento» está visible incluso antes de crear el primer evento. Permite elegir el nombre, un tema de colores (violeta, rosa, dorado o azul) y una foto de fondo o invitación (hasta 6 MB). Al guardar se crea el evento con su presentación y su QR. «Nuevo evento» limpia el editor sin modificar los eventos guardados. «Ver como invitado» abre el resultado público. El fondo se comparte en el panel, el acceso de invitados y la pantalla gigante. Los invitados pueden enviar hasta cinco fotos por grupo, con una sola dedicatoria. Los grupos anteriores mantienen su formato; los envíos nuevos se revisan foto por foto.

Descargar álbum ZIP incluye las fotos originales de todos los estados y mensajes.json con las dedicatorias y el estado de cada envío. Reiniciar evento exige escribir su nombre, borra todas sus fotos y mensajes y conserva el fondo y el QR. Descargá el álbum antes de reiniciar. Solo el administrador puede descargar o reiniciar.

## Render
Node, main, Oregon, Free, build `npm install`, start `npm start`, health `/health`. Configurar `ADMIN_PASSWORD` con una contraseña larga y exclusiva (mínimo 12 caracteres) en Environment. No agregar secretos al repositorio. Render proporciona `PORT` y `RENDER_EXTERNAL_URL`.

La pantalla de ingreso se dibuja antes de consultar la sesión y no carga eventos ni fotos antes de autenticarse. Render Free suspende el servidor tras 15 minutos sin tráfico y puede mostrar su propia pantalla de arranque durante aproximadamente un minuto antes de entregar el HTML. Cambiar la interfaz no elimina esa espera del alojamiento.

## Pruebas locales
Node 22. Ejecutar `npm install`, configurar `ADMIN_PASSWORD` en el entorno y ejecutar `npm start`. Abrir http://localhost:3000.

## Límites del prototipo
El disco local de Render Free es temporal y se puede perder al reiniciar o suspender. Solo datos ficticios y fotos de prueba con consentimiento. Máximo 5 GB en total y 1 GB por evento, 5.000 publicaciones por evento y fotos hasta 6 MB. No admite videos todavía. Antes de eventos reales, conectar y verificar el almacenamiento persistente y el filtro, y realizar pruebas con la carga prevista.


## Actualización: eventos simultáneos, previa y filtro

Cada evento conserva su ID y su QR. Recepción abierta desde su creación, sin depender de la fecha ni de tener el panel abierto. El administrador puede cerrar o reabrir la recepción sin borrar las fotos. Mis eventos muestra pendientes por evento y un aviso total. No se impone un número fijo de eventos; siguen aplicando la capacidad disponible y el límite de 5.000 publicaciones por evento.

Los nuevos grupos se guardan primero como pendientes y cada foto recibe una revisión independiente. El filtro usa OpenAI `omni-moderation-latest` (clave exclusivamente en `OPENAI_API_KEY` del servidor). Las categorías sexual, violencia, violencia gráfica, amenazas y autolesión quedan pendientes; besos y abrazos no se bloquean por regla. La clasificación puede equivocarse: el administrador puede aprobar o rechazar cualquier foto. Ante falta de clave, error o respuesta incompleta, no hay aprobación automática. El consentimiento de invitados informa el envío de fotos y texto a OpenAI para revisión. No se vuelve a enviar contenido marcado a otro modelo ni se implementan reintentos automáticos. Las dedicatorias se revisan junto a cada imagen. Los grupos anteriores mantienen su formato y estado.

### Publicación segura en el servicio existente

1. Antes de cualquier despliegue, respaldar los eventos actuales (IDs, nombres, temas, fondos y álbumes ZIP) desde la versión que sigue funcionando. No cambiar `main` hasta comprobar el respaldo, salvo que el dueño autorice descartar los datos actuales. El redeploy del alojamiento temporal puede borrar todo, incluidos los QR existentes si se pierden sus IDs.
2. Iniciar sesión en Render y verificar el servicio exacto `tu-evento-cristiano-fotos`. El plan Free actual no permite discos persistentes. Cotizar y aprobar el cambio de plan antes de contratarlo; este código no cambia automáticamente el plan ni agrega un disco.
3. Adjuntar disco en `/var/data` y establecer `DATA_DIR=/var/data/maxlive`, `STORAGE_PERSISTENT=true`. El panel solo muestra almacenamiento permanente configurado cuando el directorio está en otro dispositivo de filesystem. Este indicador no reemplaza la prueba de reinicio. No marcar la variable sin montar el disco.
4. Configurar `OPENAI_API_KEY` en Environment usando una clave propia; nunca publicarla ni escribirla en el chat. Conservar `ADMIN_PASSWORD`. No registrar cuerpos ni secretos.
5. Con el respaldo y la configuración verificados, publicar esta rama. Restaurar los datos respaldados conservando sus IDs y referencias antes de compartir QR previos. La migración de los datos existentes no se ejecuta automáticamente.
6. Probar desde dos teléfonos: eventos separados, fotos limpias, fotos retenidas, aprobar/rechazar manualmente, álbum ZIP, cerrar/reabrir y reiniciar el servicio verificando QR, fondos y fotos. El filtro real requiere credenciales; las pruebas automatizadas simulan la respuesta externa.

Capacidad: 5 GB totales de archivos, 1 GB por evento y 6 MB por foto. Adjuntar un disco de al menos 6 GB para dejar margen al estado y metadatos. El álbum ZIP se transmite por partes, sin cargar todas las fotos en memoria. Verificar espacio antes del evento; este cambio no promete capacidad ilimitada. El ZIP incluye originales de todos los estados. No reiniciar un evento para liberar espacio sin descargar y comprobar el álbum.

Pruebas: `npm install`, `npm run check`, `node --test test/*.test.js`. El servidor requiere Node 22 o posterior compatible. No ejecutar el archivo `test/fake-moderation.cjs` en producción.

## Operador del salón y pantalla (actualización)

El administrador crea o renueva un acceso por evento desde «Acceso del salón». La clave aleatoria se muestra solo al crearla; se guarda derivada con scrypt y sal aleatoria. El operador ingresa en `/operator`, modera únicamente el evento asignado y abre su pantalla. No puede crear eventos, cambiar fondos, descargar álbumes, reiniciar ni crear accesos. «Cerrar acceso del salón» invalida la credencial y sus sesiones en el servidor; panel y pantalla comprueban el acceso cada tres segundos. Renovar invalida el acceso anterior. Las sesiones duran doce horas y se cierran tras reiniciar el servidor; las credenciales vigentes persisten con el estado. Los enlaces públicos de invitados y pantalla siguen siendo públicos como antes.

La pantalla elimina el encabezado de marca, amplía fotos completas sin recortarlas y conserva el fondo del evento. La franja derecha muestra QR de invitados arriba, nombre del evento al medio y publicidad con QR de WhatsApp abajo (https://wa.me/5491122379069). El botón de pantalla completa aparece al mover el puntero o enfocarlo. Cambios guardados al fondo se reflejan en la proyección en la siguiente actualización. La altura de dedicatorias largas queda limitada y puede desplazarse para no reducir toda la foto.

Validación: pruebas de permisos por evento, moderación, revocación, bloqueo de funciones administrativas, credenciales privadas y QR de WhatsApp, además de pruebas existentes de persistencia y separación entre eventos. Publicar siguiendo el procedimiento de respaldo y verificación del servicio existente indicado arriba.


## Mosaico móvil y descarga de fotos

Administrador y operador ven mosaico de dos columnas en celular (opción de tres), filtros por estado y orden por fecha. Tocar una miniatura abre la foto completa con botones de aceptar/rechazar. Una barra lateral permite desplazarse por la galería y saltar al principio o al final. El refresco periódico conserva la galería si no cambió su contenido.

Solo el administrador tiene descarga individual y «Compartir foto» mediante el menú nativo del dispositivo, cuando el navegador permite compartir archivos. Si no lo permite, se indica guardar la foto y compartir desde Archivos. El ZIP completo sigue incluyendo todos los estados; «Descargar aprobadas» contiene solo las aprobadas y sus mensajes. Las descargas no se importan automáticamente a la galería del celular: el ZIP debe extraerse desde Archivos. Las fotos del servidor no se borran al descargarlas.

El operador puede aceptar/rechazar pendientes sin aprobación adicional del administrador. El análisis visual para determinar pertenencia al evento y el soporte de video permanecen pendientes.
