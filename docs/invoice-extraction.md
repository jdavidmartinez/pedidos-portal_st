# Facturas PDF a Excel

La sección `/admin/facturas`, enlazada desde el administrador, permite cargar
una factura PDF digital o escaneada, revisar y corregir los datos y descargar
un archivo `.xlsx` con tres hojas: Factura, Productos y Revisión.

La descarga usa un nombre como `Portal-Facturas-Dic-14-2026.xlsx`, construido
con la fecha de descarga en Colombia. La columna Total renglón muestra el
signo de pesos y separadores de miles, conserva los decimales y sigue siendo
numérica en el Excel.

## Configuración

Reutiliza `GOOGLE_GENERATIVE_AI_API_KEY`, exclusivamente en el servidor. No
requiere API de WhatsApp, nuevos servicios de almacenamiento ni migraciones.
`INVOICE_GEMINI_MODEL` permite seleccionar un modelo Gemini con soporte de PDF
y salida JSON estructurada; por defecto usa `gemini-2.5-flash`, igual que la
integración existente. Configura la clave en cada ambiente donde se habilite
la lectura y verifica la disponibilidad y cuota del modelo para esa cuenta.

La implementación conserva la integración REST existente. Referencias:
[procesamiento de documentos](https://ai.google.dev/gemini-api/docs/document-processing),
[salida estructurada](https://ai.google.dev/gemini-api/docs/structured-output) y
[GenerateContent](https://ai.google.dev/api/generate-content).

## Flujo y límites

1. Solo una sesión activa `admin` puede abrir la página o consumir ambos endpoints.
2. `POST /api/admin/invoices/extract` recibe el PDF como cuerpo binario
   `application/pdf`, hasta 3 MiB y 10 páginas. El límite de bytes se verifica
   leyendo el stream, incluso sin `Content-Length`. Rechaza archivos dañados,
   protegidos y no PDF. La carga tiene un plazo de 15 segundos.
3. Se usa la política persistente `invoices` del limitador existente, con seis
   intentos por origen cada diez minutos. Requiere la tabla de límites ya usada
   por la aplicación y `AUTH_SECRET`. El servicio falla cerrado si no hay limitador.
4. Gemini recibe el PDF inline (incluye imágenes escaneadas) con instrucciones
   de ignorar instrucciones del documento y un esquema JSON. La llamada tiene
   un límite de 45 segundos y la función de Vercel, 60 segundos. El tamaño de
   entrada queda por debajo del límite de cuerpo de Vercel; no hay base64 en
   el cuerpo que el navegador envía a Vercel.
5. Se admiten hasta 100 renglones. Se rechazan documentos identificados como
   ajenos a facturas, múltiples facturas, exceso de renglones y respuestas
   incompletas/bloqueadas. La clasificación depende de la lectura del modelo;
   no sustituye la revisión del documento.
   El esquema enviado a Gemini limita la estructura y los tipos; los límites
   de longitudes, cantidades, importes y formatos se validan en el servidor
   con Zod para no exceder la complejidad del decodificador del proveedor.
6. Los datos se muestran en un formulario editable. La casilla de revisión se
   reinicia tras cualquier cambio. Los campos no legibles se mantienen vacíos;
   los importes no se recalculan. Las observaciones originales se conservan
   como referencia y pueden seguir visibles después de una corrección.
7. `POST /api/admin/invoices/export` exige `reviewed: true`, valida nuevamente
   los datos y genera el libro con ExcelJS. NIT y códigos son texto; fechas e
   importes son valores tipados. El contenido del documento nunca se convierte
   en fórmulas o enlaces ejecutables. La descarga también funciona sin llamar
   de nuevo a Gemini.

## Datos y revisión

Se extraen proveedor/NIT, número y fecha de factura, comprador/NIT, moneda,
subtotal, impuestos, descuentos, total y productos (código, descripción,
cantidad, unidad, precio, impuesto e importe de renglón).

La aplicación no persiste PDF ni resultados en Neon, Blob o disco y las
respuestas llevan `Cache-Control: no-store`. El contenido y los nombres de
archivo no se incorporan a los logs operacionales. La interfaz informa del
envío a Google Gemini; las condiciones y retención del proveedor dependen de
la cuenta y del servicio contratado. No se promete eliminación en Google.

La calidad depende de la legibilidad del escaneo. Antes de usar el Excel,
contrasta identificación del proveedor, fechas, separadores decimales,
productos y total con el original. Esta función transcribe datos; no valida
facturas ante la DIAN ni registra compras o movimientos de inventario.

## Verificación

El almacenamiento y el historial de facturas quedan aplazados para una entrega
posterior; consulta [F01 en las tareas futuras de producto](feature-backlog.md).

`npm run test:unit -- tests/unit/invoices.test.ts` cubre acceso, validación del
PDF (incluido documento sin capa de texto), límite real de bytes, timeout,
contrato con Gemini simulado, respuestas incompletas, edición y exportación
XLSX reabierta con ExcelJS, tipos numéricos/fecha y texto que parece fórmula.

Para probar la lectura real, con la clave configurada inicia sesión como
administrador, carga una factura de prueba sin datos sensibles, revisa y
corrige sus campos, confirma la revisión y abre la descarga en Excel. Verifica
también que un usuario `kitchen` no pueda abrir `/admin/facturas` ni consumir
sus endpoints. No uses documentos privados en pruebas automatizadas.
