# Retiro definitivo de imágenes sin respaldo — KJA-032

Piero eligió eliminar las imágenes de octubre y noviembre de 2026, conservar sus registros y revisiones y evitar descargas de respaldo. No se transforman pendientes u observaciones en aprobaciones. No se alteran asistencia, horas, metas ni referencias de las entregas.

## Estado comprobado el 12/12/2026

- Selección privada: 4.924 imágenes / 590.136.971 bytes. Solo JPEG/PNG/WebP enlazados a entradas o entregas del 01/10 al 30/11, America/Lima. Se excluyeron 25 versiones posteriores al corte. Las rutas y sus metadatos permanecen fuera de Git y del sitio.
- Ambos buckets son privados y tienen `versioning_status=DISABLED`.
- Migración `20261212201335_retiro_imagenes_sin_respaldo` aplicada y verificada en producción: auditoría distingue retiro sin respaldo, admite campos de copia nulos y restringe las funciones al rol de servicio. No contiene borrados de imágenes ni de registros de negocio.
- Ejecutor y mensaje neutral preparados; todavía no se ejecutó el retiro. El visor publicado debe incluir el marcador `archive-retirement-no-backup:v1`; el ejecutor lo comprueba antes de modificar datos.

## Ejecución

1. Publicar `assets/js/evidence-archive.js` y el cambio de versión en `dashboard.html`. El texto del historial conserva presentación y revisión sin afirmar que existe un respaldo.
2. Mantener `manifest.json` en una carpeta privada, fuera del sitio y de Git. Es solo una lista de metadatos y huellas, sin copias de las imágenes. No usar el script de respaldo antiguo para este alcance.
3. Validar el plan local: `node scripts/retire-evidence-no-backup.mjs DIRECTORIO_PRIVADO`. Este modo no hace peticiones remotas; genera la selección exacta con una huella y un identificador de lote estable.
4. Ejecutar `scripts/preparar-retiro-local.ps1 -DirectorioPlan DIRECTORIO_PRIVADO`. Solicita la clave administrativa existente mediante entrada oculta y solo la usa en memoria. No pegar claves en el chat, pasarlas por argumentos ni guardarlas en archivos. La alternativa para un entorno ya configurado es `node scripts/retire-evidence-no-backup.mjs DIRECTORIO_PRIVADO --execute` con `KJA_ARCHIVE_SERVICE_KEY` disponible solo en ese proceso.
5. Conservar el progreso textual privado. Cada lote se valida contra los objetos y las referencias actuales antes del DELETE por Storage API. Después se confirma que los objetos ya no existen y que la huella de presentación/revisión se conserva. Objetos nuevos, modificados, con otra auditoría o con referencias cambiadas se excluyen y se informan; no se fuerza su retiro.

El script no crea credenciales, modifica permisos ni publica el visor por su cuenta. El plugin de Supabase usado en este chat ofrece SQL, pero no expone la API de eliminación de objetos ni una clave administrativa local. El retiro real queda pendiente hasta disponer de ese acceso.

## Consumo y recuperación de interrupciones

No se descargan imágenes, no se consultan logs ni se exporta contenido como base64 por SQL. El borrado ocurre únicamente mediante Storage API; borrar metadatos de `storage.objects` por SQL no libera los bytes y está excluido del ejecutor.

Lotes secuenciales de hasta 250 imágenes, pausa de 500 ms, máximo 100 peticiones por ejecución y presupuesto de 15 MB para cuerpos de control. Son límites del ejecutor; no prometen cuota facturada exacta ni ausencia de logs. Con la selección original se esperan 21 lotes y unas 65 peticiones de control, sin transferir los 590 MB de imágenes.

Un HTTP 429 o cualquier error detiene la ejecución sin reintentos automáticos. Si el DELETE terminó y falló la confirmación, la siguiente ejecución reconoce la auditoría del mismo lote y confirma las rutas ausentes sin repetir el DELETE. Si cambia el manifiesto cambia el lote; no se mezcla con operaciones anteriores. Los bytes retirados antes de una interrupción no pueden restaurarse: se eligió explícitamente no conservar las imágenes.

## Validación

`npm run test:retiro-evidencias`: pruebas ficticias de esquema repetible, permisos, preservación de estados, referencias compartidas y posteriores, cambios de revisión, objetos modificados, versionado, precondición de visor, clave moderna, errores y reanudación. No ejecutar pruebas destructivas contra producción.

La copia de metadatos del 11/12 fija la selección, pero no autoriza retirar una versión distinta ni evita las validaciones en vivo. El consumo visible de Storage puede tardar en reflejar el retiro por ser un promedio del ciclo. Referencia de conservación previa: [archivo con respaldo](../133-archivado-evidencias.md); la orden sin respaldo de esta operación sustituye aquel requisito para este lote.
