# KJA — contexto vigente

[KJA-064](tasks/KJA-064.md) · REVISAR local. Solicitudes de días libres según saldo individual, sin habilitación global desde Dirección; se conserva el ajuste del tema administrativo. No se cambiaron saldos ni se aplicaron migraciones.

[KJA-063](tasks/KJA-063.md) · REVISAR. Sección voluntaria de tareas personales en `fix/siguiente-cambio`, privada por usuario y aislada de evidencias/asignaciones de asistencia. La implementación y las pruebas son locales; falta revisión y aplicación autorizada de la migración.

[KJA-062](tasks/KJA-062.md) · REVISAR. Retiro semanal en Gestión → Acceso, marcado y evidencias → Evidencias. Pendientes migración, función y publicación.

[KJA-059](tasks/KJA-059.md) · REVISAR. Reglas de marcado con tolerancia presencial y virtual por separado; rama `cambios-horarios` lista para PR. Migración en supabase/migrations sin ejecutar: hasta aplicarla rige la tolerancia general.
[KJA-058](tasks/KJA-058.md) · REVISAR. Reporte PDF de contratos con dos barras y modal para área o equipo completo; versión probada en localhost. PR separado del retiro de imágenes. Publicación y ensayo autenticado pendientes.
[KJA-032](tasks/KJA-032.md) · REVISAR. Retiro sin respaldo: selección privada de 4.924 imágenes (~590 MB). Soporte Supabase aplicado/verificado; ejecutor probado. Pendientes publicar visor e introducir acceso de Storage; sin borrados reales.

[KJA-057](tasks/KJA-057.md) · REVISAR. Seguimiento diario: al aprobar una evidencia pasa a la siguiente y, sin pendientes, al siguiente colaborador; rama local `seguimiento-aprobar-siguiente` sin push.

[KJA-056](tasks/KJA-056.md) · REVISAR. Excel de UTP, Faltas y Asistencia y evidencias con la estética de Comparticiones de Facebook (cuatro hojas), rama local `utp-excel` sin push; ejemplos ficticios en docs/mockups/asistencia.
[KJA-055](tasks/KJA-055.md) · REVISAR. Selector de apartados por cuenta y validación en Supabase. Pendientes integración y activación.

[KJA-054](tasks/KJA-054.md) · REVISAR. Contactos personales retirados de las páginas y scripts del sitio en `codex/retirar-numero-personal`. 54 pruebas aprobadas. Pendiente de integración y verificación en producción.

[KJA-053](tasks/KJA-053.md) · REVISAR. Reporte «Cumplimiento de entregables» (entrada, RPE, Facebook y salida; tres hojas; solo Dirección) y todos los reportes con el calendario del modal de Marcaciones; rama local `reporte-entregables` sin push; pendiente de prueba con sesión de Dirección.

[KJA-052](tasks/KJA-052.md) · REVISAR. Catálogo de Reportes incorporado en [PR #199](https://github.com/kjabienestar-ux/KJA/pull/199). Facebook actualizado en `feat/pierokja`, base `c2c3aa8`: PDF con resumen al inicio y Excel con Colaborador / Área en una sola columna. Excel nativo y 329 pruebas aprobadas. Pendientes revisión del PR y ensayo autenticado.

Último cierre: [KJA-051](tasks/KJA-051.md), **HECHO local** (100 % del alcance convenido, etapa E cerrada), 26/11/2026. Piero aprobó el [reconocimiento global](auditorias/KJA-051/reconocimiento.html) el 25/11; cuatro diferencias menores posteriores revisadas y registradas. Tokens v0.7.3: 114 entradas, 100 variables Figma, 14 estilos de texto, cuatro efectos; [39 familias, 31 secciones y 68 nodos correspondientes](auditorias/KJA-051/correspondencias.json). Indicador circular con 12 variantes editables, cuatro instancias y seis variables de series. CSS de 85 hojas: 5.871 literales inventariados frente a 6.906, cero nuevos, 4.419 respaldos gestionados, 1.269 fuera de ámbito y 183 excepciones específicas; **0 pendientes**. [Puerta de cierre](auditorias/KJA-051/cierre-final.json) HECHO; 42 escenarios ficticios, 192→37 colores, 29→9 sombras, 25→20 radios, geometría clasificada y contraste AA evaluado sin fallos en once vistas, tres fondos muestreados. PR #196 ya integrado en master (e3889e6); entrega de KJA-051 en [PR #197](https://github.com/kjabienestar-ux/KJA/pull/197). Corregidas las cinco pruebas heredadas: `npm test` 327/327, cero fallos. La integración requiere verificación en GitHub. Sin tocar diseño móvil ni lógica/operaciones de backend. [KJA-050](tasks/KJA-050.md) conserva evidencia de fluidez.

Revisión visual de Piero en localhost: los seis defectos de filtros, campos, acción primaria y casillas se corrigieron y pasaron regresiones en cuatro anchos de escritorio; se reconciliaron los controles equivalentes en Figma. La evidencia está en KJA-051; las pruebas automatizadas usan datos ficticios y no certifican una publicación.

[KJA-048](tasks/KJA-048.md) convierte Colaboradores, Contratos, Roles, Mes, Facebook, Ranking y Acceso, con correcciones de filas y desbordamientos. [KJA-049](tasks/KJA-049.md) sustituye el criterio estático por reflejo neutro común y retira avisos visibles de carga. Con reducir movimiento el esqueleto queda estático; los errores/reintentos y anuncios accesibles se conservan. Sus evidencias anteriores son históricas; KJA-050 reúne la validación final y la entrega. Sin merge ni despliegue.

Última tarea: [KJA-047](tasks/KJA-047.md), SQL preparado para Arellis (62) solo el 20/11/2026, 14:00–19:00 Lima. Viernes figura no laborable: el script habilita únicamente esa fecha. Lectura real y prueba PostgreSQL local 1/1; no ejecutado en producción ni incluido en PR #196. Siguiente acción: Piero ejecuta el archivo y comprueba la consulta final.

Actualizado: 30/12/2026. Este contexto recoge lo comprobado en esta copia; no reconstruye el estado global de producción.

## Base y restricciones

- Rama autorizada: `feat/pierokja`. Base de KJA-048/049/050: `6f54c2c97b5f89d2175699840871e62858f994d2`, con el PR #195 incorporado. El PR #196 de fluidez fue integrado en `master`; la entrega de KJA-051 se realiza en un PR posterior. SQL, Excel y formulario son entregables separados; no se ejecutan ni se publican por esta tarea.
- Para KJA-063, la copia clonada `KJA` y la rama `fix/siguiente-cambio` fueron indicadas expresamente por Wilson; no cambiar a `master`. La autorización es específica de esta tarea.
- Aplicación estática con Supabase. Leer [PRODUCT](../PRODUCT.md) y la documentación del módulo. Conservar asistencia, permisos, historial, activaciones y hora oficial del servidor en America/Lima.
- Administración: diseño y validación solo de escritorio por instrucción de Piero; no ampliar ni eliminar adaptaciones móviles existentes. Sin migraciones ni despliegue de funciones para tareas documentales.

## Trabajo vigente

[KJA-036](tasks/KJA-036.md): **HECHO en alcance documental**. La norma elegida por Piero y sus motivos están en [140-esqueletos-neutros-con-contexto](140-esqueletos-neutros-con-contexto.md).

[KJA-038](tasks/KJA-038.md): **HECHO local**; Piero aprobó el aspecto de Resumen operativo y pidió seguir con Seguimiento diario usando el portal completo. La revisión aislada anterior en puerto 3010 sigue como herramienta de prueba, no como entorno principal.

[KJA-040](tasks/KJA-040.md): **REVISAR**. Antes de implementar, se incorporó PR #195 por avance directo, sin conflictos, recuperando los cambios locales y conservando su respaldo Git. Seguimiento ya aplica el criterio en escritorio. Comprobados 29/29 casos específicos, la suite amplia con el mismo fallo heredado de sidebar (53/54) y ambos módulos en tres tamaños de escritorio. En el navegador se observó una sesión real existente, su listado y la nueva carga tras recargar; sin escrituras operativas ni publicación. Evidencia y límites en la ficha.

Entorno principal: `http://localhost:3000/dashboard`, portal completo servido desde esta copia sin fixtures. Arranque: `npx --yes serve@14.2.8 . -l tcp://127.0.0.1:3000`. Usa el acceso y backend normales. Las pruebas simulan servicios solo dentro de Playwright. [113-skeleton-loading-panel](113-skeleton-loading-panel.md) distingue las dos vistas convertidas del mecanismo heredado de las restantes.

[KJA-041](tasks/KJA-041.md): **REVISAR**. Piero aprobó las filas operativas y la columna propia de estados. Su esqueleto ya aplica Neutro con contexto en escritorio: etiquetas/calendario visibles, gris único estático, consultas dependientes, datos válidos conservados al actualizar y errores/reintento diferenciados del vacío. Verificados 43/43 casos específicos y diez estados en cuatro tamaños de escritorio; filas de 1/5/6 personas sin superposición. Localhost recargado y comprobado con la sesión existente. Recursos `contexto-41-1`, reglas de negocio conservadas. Pendiente aprobación visual del esqueleto.

Los índices [documentación](README.md) y [tareas](tasks/README.md) permiten abrir referencias concretas. Los estados y evidencias de tareas anteriores se consultan en sus fichas; no se reinterpretan aquí.

[KJA-042](tasks/KJA-042.md): **HECHO en preparación del SQL**, sin ejecución remota. Ajustes fechados Carlos 20/11 y Doris 21/11, 08:00–13:00, sin cambiar sus jornadas habituales. Identidades/esquema contrastados por lectura real; prueba PostgreSQL local aprobada, incluyendo retorno automático, idempotencia y reversión. Entregable y límite de modalidad en la ficha.

[KJA-043](tasks/KJA-043.md): **HECHO**. Excel del 17/10 al 20/11/2026 para las mismas nueve personas de UTP Lima Centro del archivo aportado. Tres hojas y formato conservados; 315 fechas/persona, fuente Supabase de solo lectura con corte 20/11 09:03 Lima. Datos y totales conciliados, revisión visual y validación del XLSX final. La jornada del 20/11 estaba en curso al consultar. Entregable en la ficha.

## Siguiente acción

[KJA-044](tasks/KJA-044.md): **REVISAR**. Piero rechazó la primera presentación por dejar casi toda la vista completa. La revisión amplía la primera carga a los tres paneles: cuerpo del formulario y cuadrícula del calendario en gris estático, conservando encabezado/títulos. El formulario real y sus valores se restauran al resolver; al actualizar se conservan datos y borrador. Calendario independiente, errores/reintentos separados del vacío. Revisión comprobada con 24 pruebas y nueve estados en cuatro tamaños; evidencia anterior de 61 casos en la ficha. Sin cambios de backend ni publicación; pendiente aprobación de la nueva captura.

[KJA-045](tasks/KJA-045.md): **REVISAR**. Formulario de Asignaciones con espaciado 8/16/24 y título centrado. Sin scroll interno, aviso de fecha ni subtítulo; cuerpo y acción en flujo natural. Las tres columnas comparten altura, ampliando Resumen del día. Recursos `espaciado-45-4`. La comprobación final de cuatro tamaños incluye Sorteo expandido, ausencia de scroll interno y acceso por teclado; las capturas anteriores con fecha/scroll no representan el resultado final.

[KJA-065](tasks/KJA-065.md) · REVISAR. Contacto de Ingeniería para Wilson y Dayana con sus horarios habituales de gestión confirmados en Supabase. Sustituye [KJA-046](tasks/KJA-046.md).

Validación previa al PR: 51/51 pruebas seleccionadas de esqueletos/panel y formulario en cuatro tamaños. Se amplió la ventana temporal de una prueba para evitar un fallo por carga del entorno, sin cambiar tiempos de producción. No se acredita la suite histórica completa ni despliegue. Reportes, capturas temporales y SQL de horarios quedan fuera del cambio de producto. Siguiente acción: revisión del PR de `feat/pierokja` a `master`.
