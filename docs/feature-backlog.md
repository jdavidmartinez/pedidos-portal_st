# Tareas futuras de producto

## F01 Guardar y consultar facturas

Estado: pendiente, fuera de la entrega actual. Aplazado por decisión del cliente
el 14 de diciembre de 2026.

La versión actual convierte una factura PDF a Excel y permite revisar los datos
antes de descargarlos. No guarda el documento ni los resultados; al refrescar
la página se pierde la revisión en curso.

Alcance propuesto para una entrega posterior:

- Guardar borradores, datos extraídos y correcciones en Neon, con detalle de productos.
- Conservar los PDF originales en almacenamiento privado, separado del catálogo público.
- Incorporar un historial con búsqueda por proveedor, número y fecha y descarga del Excel.
- Recuperar la revisión al volver a abrir o refrescar la página.
- Registrar quién creó, revisó o modificó cada factura y restringir el acceso al administrador.
- Definir retención, copias de seguridad y eliminación según las necesidades del restaurante.
- Generar el Excel al descargar, evitando almacenar copias redundantes.

Criterio principal de aceptación: una factura guardada conserva su PDF, datos
y correcciones al refrescar y al volver a iniciar sesión. No debe ser accesible
para clientes públicos ni usuarios de cocina.

La solución de almacenamiento, costos y política de conservación se acordarán
antes de implementar esta tarea. Las correcciones técnicas A01–A13 continúan
registrándose en [su lista oficial](official-fix-list.md).
