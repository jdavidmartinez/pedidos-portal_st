# Configuración del WhatsApp del restaurante

En `/admin`, la sección **Configuración del restaurante** permite cambiar el
número del botón público de WhatsApp. Solo los usuarios activos con rol `admin`
pueden consultar o modificar la configuración administrativa.

## Uso

1. Ingresa como administrador y abre **Configuración** en la barra superior.
2. Escribe el número completo con `+` y código de país, por ejemplo
   `+57 321 316 6885`. Se admiten espacios, guiones y paréntesis.
3. Usa **Probar número ingresado** para revisar el enlace y pulsa **Guardar WhatsApp**.
4. Abre o recarga `/menu` para consultar el número guardado.

El número se conserva en Neon por ambiente. Los cambios en desarrollo no
modifican producción. Los enlaces de cocina para contactar al cliente siguen
usando el teléfono de ese cliente.

## Preparación del despliegue

Aplicar `0026_restaurant_settings.sql` antes de publicar el código en cada
ambiente. La migración crea un registro único y conserva como valor inicial
el contacto existente, `573213166885`. Es aditiva y una nueva ejecución no
sobrescribe un número ya configurado. Utiliza los comandos protegidos del
proyecto para Development y Testing; Production requiere su conexión y
procedimiento de migración correspondiente.

El valor se almacena como dígitos internacionales, sin `+` ni separadores. La
tabla también registra la fecha de actualización y el administrador que hizo
el último cambio. No es un historial completo de modificaciones.

## API y disponibilidad

- `GET /api/admin/restaurant-settings`: requiere sesión `admin`.
- `PATCH /api/admin/restaurant-settings`: requiere sesión `admin`, limita el
  cuerpo a 4 KiB y valida el formato y el origen del navegador. El usuario que
  modifica se obtiene de la sesión, nunca del cuerpo enviado por el cliente.
- `GET /api/restaurant-settings`: expone únicamente el número de contacto para
  el menú público. No expone IDs de usuarios ni metadatos de auditoría.

Todas las respuestas usan `Cache-Control: no-store`. El menú lee el contacto
al cargar; guardar un número nuevo no requiere otro despliegue. Si la consulta
falla, el botón de contacto permanece oculto y el catálogo puede seguir cargando.
No se muestra un número anterior como sustituto de una consulta fallida.

La aplicación valida el formato; el administrador debe verificar que el número
pertenezca al restaurante y tenga WhatsApp habilitado.

## Verificación

Las pruebas unitarias cubren normalización, formatos inválidos, permisos,
orígenes, tamaño del cuerpo y respuestas sin caché. Las pruebas de navegador
guardan un contacto de prueba en la base aislada de Testing, comprueban que
persiste al recargar el administrador y que `/menu` usa ese contacto. Al
terminar restauran la configuración original de Testing y no abren WhatsApp.
