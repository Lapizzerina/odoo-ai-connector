# Telefonía desde la ficha de incidencia

Rama de desarrollo. Sin despliegue. El primer piloto conecta dos personas mediante Zadarma. La conversación autónoma necesita un proveedor de voz con acceso controlado al caso.

## Para el equipo de la app SAT

En la ficha privada, añadir «Simular llamada a guardia» solo para personal autorizado. El servidor de la app comprueba sesión, cliente, permisos, incidencia abierta y turno. Genera un UUID por acción y guarda el intento antes del POST. Nunca enviar claves al navegador. No aceptar números, instrucciones ni datos de cliente en el cuerpo de la llamada.

POST /sat/calls con Content-Type application/json y x-sat-api-key del servidor.

~~~json
{"caseId":"TEST-37","requestId":"12345678-0000-4000-8000-012345678901","target":"guard","mode":"simulate"}
~~~

200 simulated valida el formato en el conector. No comprueba que exista el caso o que el teléfono esté disponible. No cursa llamadas. Mostrar «Simulación completada» y registrar como prueba, sin cambiar el estado del caso. Desactivar el botón mientras se procesa la petición.

## Piloto interno de una llamada

Usar solo en una instancia aislada y con aprobación previa. Se llama primero a la extensión 200 y después al móvil interno autorizado. Confirmar destino, disponibilidad, desvíos y buzón de 200 antes del ensayo. La app no habla por voz.

El servidor necesita SAT_API_KEY y las credenciales ZADARMA_API_KEY y ZADARMA_API_SECRET. Para mode pilot también requiere x-sat-call-key con un secreto independiente SAT_CALL_KEY de 32 bytes o más, SAT_CALL_CASE y SAT_CALL_REQUEST iguales al caso y UUID autorizados, SAT_GUARD_PHONE con 34 y nueve cifras de móvil español, SAT_CALL_UNTIL en ISO UTC de corta duración (usar cinco minutos). Retirar estos ajustes al terminar. Nunca registrar credenciales ni la URL de salida.

| Respuesta | Acción en SAT |
|---|---|
| 202 requested | Mostrar «Solicitud aceptada». Verificar el resultado en el historial antes de marcar como atendida. |
| 400, 401, 403, 415, 429, 503 | Detener y revisar formato, autorización, límites o configuración. |
| 409 already_attempted | Revisar el intento existente. |
| 502 rejected | Revisar rechazo del proveedor. |
| 502 unknown, desconexión o timeout | Resultado incierto. Comprobar el historial y evitar reintentos automáticos. |

El bloqueo local se pierde al reiniciar y no se comparte entre réplicas. Antes de automatizar, exigir una reserva persistente única por incidencia, evento y turno, límite de gasto, comprobación de guardia vigente y conciliación con el identificador de llamada de Zadarma. No asociar grabaciones por teléfono a solas. La app conserva el historial y el conocimiento validado. Odoo recibe una actividad vinculada sin duplicar la incidencia.

## Pruebas

Ejecutar node --test sat-calls.test.js con las dependencias del proyecto. Proveedor simulado. Probar sin tráfico de clientes la 101 hacia la 102, Sonia (0-1) hacia 200, transferencia fallida, segunda llamada a 102 ocupada y ausencia de respuesta. Evitar bucles de retorno a la recepción. No alterar 201 hasta verificar el buzón.

## Voz autónoma pendiente

Tras verificar la identidad, el proveedor solo podrá consultar el caso autorizado y añadir un resumen con trazabilidad. Si nadie responde, evitar exponer información técnica o personal en el buzón. Solicitar confirmación del operador para cerrar. Escalar al técnico cuando falte conocimiento validado. Medir llamadas atendidas, transferencias completadas, coste por caso, claridad de voz en ambos sentidos y tiempo de respuesta.
