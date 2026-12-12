# Demà, millor

Español · [中文](README.md)

**Demà, millor** («Mañana, mejor») es un prototipo web para móvil que reúne un diario de bienestar y un registro de los costes de los cuidados. La interfaz está disponible en catalán e inglés. La demo sigue a Marc, un personaje ficticio con esclerosis múltiple, mientras registra cómo se encuentra, decide cómo organizar el día siguiente y prepara un resumen para su próxima visita.

El perfil Marc permite probar la calibración personal con 30 pares de días de datos simulados y el ajuste por horas de luz. El registro incluye avisos opcionales sobre cambios de síntomas y sensibilidad al calor. Los registros se cifran en el navegador mediante AES-GCM. La clave permanece en ese navegador. Los índices y las exportaciones no están cifrados. Usa HTTPS o la dirección local de bucle invertido.

Con Marc puedes simular el día siguiente en el historial, registrar la fatiga y comparar el resultado con la previsión guardada. El periodo de 30 días muestra asociaciones personales. Los campos ampliados del CSV son opcionales. La previsión combina el tiempo actual y el previsto para las 18 h de mañana a partes iguales cuando están disponibles. El ajuste es experimental.

## Qué puedes probar

| Función | Qué encontrarás |
|---|---|
| Diario | Fatiga de 1 a 10, estrés de 1 a 5 y síntomas opcionales. Las cuatro mediciones se introducen a mano. Marc incluye datos simulados. Puedes omitir respuestas y corregir el registro del día. El historial muestra los registros de los últimos 7 o 30 días. |
| Tiempo de la ciudad | Temperatura, humedad, presión y variación máxima de temperatura en 6 horas. Marc usa datos simulados de Barcelona. En la previsión se puede elegir una ciudad de Open-Meteo. En un perfil local puedes autorizar la consulta de una ciudad en Open-Meteo. |
| Estimación y plan para mañana | Una puntuación para mañana por la tarde y su diferencia con la de hoy. Puedes ver qué factores han influido más en el cálculo y guardar un plan. |
| Cuentas familiares | Evolución del gasto, adelantos, reembolsos, coste neto y horas de cuidados. Se pueden valorar las horas por separado y comparar el plazo de resolución con el objetivo de 60 días. |
| Accesibilidad | Activa los controles grandes en el menú Més. En el diario puedes elegir las respuestas con un pulsador, la barra espaciadora o Intro. La lectura en voz alta es opcional y requiere una voz local del idioma elegido. |
| Resumen y exportación | Un resumen imprimible de 7 o 30 días. Puedes añadir gastos y cuidados con tu autorización. La exportación de un CSV de demostración requiere un permiso de investigación independiente. |

## Cómo arrancar

Necesitas Node.js 20.19 o posterior de la rama 20, o Node.js 22.12 o posterior.

```sh
git clone https://github.com/easonlines2007/tomorrow-better.git
cd tomorrow-better
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Abre la [vista previa de producción](http://127.0.0.1:4173/). Tras abrirla por primera vez con conexión, espera a que el navegador guarde los recursos de la aplicación para poder volver a abrirla sin conexión. Para desarrollar con recarga automática, usa `npm run dev` y la dirección que indique Vite.

## Demo con Marc

1. En [la pantalla inicial](http://127.0.0.1:5173/#inici), selecciona **Demo d’en Marc**. La opción **Comença de zero** crea un diario vacío con permiso para guardar entradas en el navegador.
2. En **Previsió** se muestra una estimación de **6,2/10** con los datos simulados. En **Historial** puedes comparar las previsiones anteriores con los registros reales del personaje.
3. En **Despeses** verás los 23 días hasta el cobro, los 100 € adelantados, los 60 € reembolsados y 40 € de coste neto.
4. En **Més** puedes abrir el resumen, cambiar de diario o restablecer la demo conservando los permisos. Consulta los ejemplos [solo con el diario](output/pdf/marc-diari.pdf) y [con gastos y cuidados](output/pdf/marc-familia.pdf).

## Datos y estimación de fatiga

La aplicación usa Vite, React, IndexedDB y un *service worker*. El diario y las cuentas se guardan en el navegador, sin necesidad de crear una cuenta. Si autorizas la consulta meteorológica de un perfil local, la petición usa la ubicación de la ciudad elegida. Trabaja únicamente con datos ficticios al usar este prototipo.

El modelo de fatiga usa dos valoraciones y cuatro medidas simuladas del reloj (horas de sueño, pulso en reposo, pasos y desviación de la temperatura de la muñeca). Funciona desde el primer registro completo. Con permiso, ajusta la base según la temperatura, la humedad, la presión y el cambio máximo de temperatura en seis horas. Los modelos de dolor, hormigueo y rigidez sí pueden usar el tiempo con permiso. No hay validación clínica.

## Cómo verificar el prototipo

```sh
npm test
npm run backtest
```

La prueba compara 5.340 predicciones con la referencia de Python. El error absoluto medio frente a las etiquetas simuladas es de 0,997 puntos. El modo de prueba cronometrada mantiene el formulario anterior de cinco preguntas.

El registro de desarrollo recoge las pruebas automatizadas y de navegador. Quedan pendientes las pruebas con teléfonos físicos, lectores de pantalla y cinco participantes independientes. El [modo de prueba cronometrada](http://127.0.0.1:4173/?prova=1) usa un perfil separado. Consulta el [protocolo de prueba](docs/TRIAL.md) y la [ficha de observación](output/pdf/prova-de-registre.pdf).

El código, las pruebas y la ilustración son material de práctica previo al evento creado o revisado con ayuda de IA. La [hoja de ruta](docs/BUILD_PLAN.md) y el [registro de desarrollo](docs/BUILD_LOG.md) están en chino.
