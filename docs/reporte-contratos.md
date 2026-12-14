# Reporte de contratos activos

Disponible para Dirección en **Gestión de asistencia → Reportes → Finalización de contratos**, con el permiso existente del apartado Gestión. Es una consulta de lectura; no cambia contratos, metas, horarios, asistencia ni estados activos.

## Alcance y orden

Incluye todos los colaboradores activos, tanto practicantes como voluntarios y vínculos mixtos. Orden ascendente por `contrato_fin_referencia`: vencidos primero, próximos después, sin fecha al final. Los empates se ordenan por nombre. Las personas con información incompleta permanecen visibles.

La consulta reutiliza `dash_admin_equipo(p_incluir_inactivos: false)`. Su campo `hoy` fija el corte oficial en America/Lima; sin una fecha válida se bloquean las exportaciones. La fecha y las horas son una fotografía al consultar; cada apertura del modal vuelve a leer la fuente.

## Dos barras independientes

- **Tiempo contractual:** `(hoy - inicio + 1) / (fin - inicio + 1)`, limitado entre 0 y 100 %. Incluye ambos extremos, llega a 100 % el día de fin y permanece en 0 % antes del inicio. Fechas ausentes o invertidas muestran «Sin datos».
- **Horas:** consume `resumen.cumplidas`, `meta`, `semana_horas` y `fecha_fin_estimada` del servidor. No reconstruye asistencias ni duplica créditos de días no laborables. Una meta ausente, resumen incompleto o contrato pendiente muestra «Sin datos», nunca un cumplimiento de 0 % inventado.

En vínculos mixtos se evalúan prácticas y voluntariado por separado. El porcentaje conjunto suma las horas aplicables hasta la meta de cada etapa y divide por la suma de metas. El exceso de una etapa no cubre faltantes de la otra. Ejemplo: 150/100 h de prácticas y 20/100 h de voluntariado son 60 % de avance y 80 h pendientes. El detalle conserva las 170 h reales registradas.

El término por horas toma la última proyección de las etapas pendientes. Si falta una proyección necesaria, indica que se revise la jornada. Si todas las metas están cumplidas muestra «Meta de horas alcanzada»; no inventa una fecha histórica de cumplimiento. Una proyección posterior al fin del contrato requiere revisión, pero no modifica la fecha contractual ni genera una baja.

## Exportaciones

El modal permite elegir todos los colaboradores activos o una sola área antes de generar. El archivo conserva el orden contractual, el corte oficial y los indicadores recalculados para ese alcance.

- **PDF A4 horizontal:** barras vectoriales con porcentaje y datos, colaboradores sin dividir entre páginas, encabezados y resumen repetidos, método y páginas numeradas. Paleta terracota/verde con etiquetas legibles, sin depender solo del color.

Una carga fallida elimina los resultados anteriores y bloquea descargas. Se descartan respuestas tardías y exportaciones si se actualiza el corte o se pierde el permiso. El generador trabaja localmente y usa las bibliotecas PDF ya incluidas en el proyecto.

## Verificación

`npm run test:reporte-contratos`. Evidencia de escritorio y muestras ficticias: [KJA-058](tasks/KJA-058.md). La validación local no acredita publicación ni ensayo con una sesión autenticada real. Reutiliza el campo `hoy` incorporado por SQL 125/132; no requiere una migración nueva.
