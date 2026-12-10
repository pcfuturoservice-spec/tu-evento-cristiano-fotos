# MAXX LIVE EVENT

Prototipo de Tu Evento Cristiano: administrador, eventos, QR, fotos JPG/PNG/WebP, dedicatorias, moderación y proyección de aprobadas.

## Presentación y álbum
El editor «Fondo y tema del evento» está visible incluso antes de crear el primer evento. Permite elegir el nombre, un tema de colores (violeta, rosa, dorado o azul) y una foto de fondo o invitación (hasta 6 MB). Al guardar se crea el evento con su presentación y su QR. «Nuevo evento» limpia el editor sin modificar los eventos guardados. «Ver como invitado» abre el resultado público. El fondo se comparte en el panel, el acceso de invitados y la pantalla gigante. Los invitados pueden enviar hasta cinco fotos por grupo, con una sola dedicatoria. Cada grupo se aprueba o rechaza completo.

Descargar álbum ZIP incluye las fotos originales de todos los estados y mensajes.json con las dedicatorias y el estado de cada envío. Reiniciar evento exige escribir su nombre, borra todas sus fotos y mensajes y conserva el fondo y el QR. Descargá el álbum antes de reiniciar. Solo el administrador puede descargar o reiniciar.

## Render
Node, main, Oregon, Free, build `npm install`, start `npm start`, health `/health`. Configurar `ADMIN_PASSWORD` con una contraseña larga y exclusiva (mínimo 12 caracteres) en Environment. No agregar secretos al repositorio. Render proporciona `PORT` y `RENDER_EXTERNAL_URL`.

La pantalla de ingreso se dibuja antes de consultar la sesión y no carga eventos ni fotos antes de autenticarse. Render Free suspende el servidor tras 15 minutos sin tráfico y puede mostrar su propia pantalla de arranque durante aproximadamente un minuto antes de entregar el HTML. Cambiar la interfaz no elimina esa espera del alojamiento.

## Pruebas locales
Node 22. Ejecutar `npm install`, configurar `ADMIN_PASSWORD` en el entorno y ejecutar `npm start`. Abrir http://localhost:3000.

## Límites del prototipo
El disco local de Render Free es temporal y se puede perder al reiniciar o suspender. Solo datos ficticios y fotos de prueba con consentimiento. Máximo 100 MB, 500 publicaciones, fotos hasta 6 MB. No admite videos todavía. Antes de eventos reales, implementar almacenamiento persistente, protección de acceso a la galería, eliminación/retención de datos y pruebas de carga.
