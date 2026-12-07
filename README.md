# MAXX LIVE EVENT

Prototipo de Tu Evento Cristiano: administrador, eventos, QR, fotos JPG/PNG/WebP, dedicatorias, moderación y proyección de aprobadas.

## Render
Node, main, Oregon, Free, build `npm install`, start `npm start`, health `/health`. Configurar `ADMIN_PASSWORD` con una contraseña larga y exclusiva (mínimo 12 caracteres) en Environment. No agregar secretos al repositorio. Render proporciona `PORT` y `RENDER_EXTERNAL_URL`.

## Pruebas locales
Node 22. Ejecutar `npm install`, configurar `ADMIN_PASSWORD` en el entorno y ejecutar `npm start`. Abrir http://localhost:3000.

## Límites del prototipo
El disco local de Render Free es temporal y se puede perder al reiniciar o suspender. Solo datos ficticios y fotos de prueba con consentimiento. Máximo 100 MB, 500 publicaciones, fotos hasta 6 MB. No admite videos todavía. Antes de eventos reales, implementar almacenamiento persistente, protección de acceso a la galería, eliminación/retención de datos y pruebas de carga.
