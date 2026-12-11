# Demà, millor

Español · [中文](README.md)

**Demà, millor** («Mañana, mejor») es un prototipo web para móvil que reúne un diario de bienestar y un registro de los costes de los cuidados. La interfaz está en catalán. La demo sigue a Laia, un personaje ficticio con esclerosis múltiple, mientras registra cómo se encuentra, decide cómo organizar el día siguiente y prepara un resumen para su próxima visita.

## Qué puedes probar

| Función | Qué encontrarás |
|---|---|
| Diario | Cinco preguntas sobre síntomas, fatiga de 0 a 4, sueño, estrés y actividad. Puedes omitir respuestas y corregir el registro del día. El historial muestra los registros de los últimos 7 o 30 días. |
| Tiempo de la ciudad | Temperatura, humedad, presión y variación máxima de temperatura en 6 horas. Los perfiles de demostración usan datos sintéticos. En un perfil local puedes autorizar la consulta de una ciudad en Open-Meteo. |
| Estimación y plan para mañana | Una estimación de la fatiga alta para la tarde-noche del día siguiente en relación con el nivel habitual del perfil. Puedes ver qué factores han influido más en el cálculo y guardar un plan. |
| Cuentas familiares | Gastos adelantados, tiempo de cuidados no remunerados, solicitudes de ayuda, cobros y coste neto para la familia. |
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

## Demo con Laia

1. En la portada, abre **Perfils de demostració**, elige **Laia** y pulsa **Carrega l’escenari**. En **Permisos i dades**, activa el diario, el tiempo de la ciudad y las cuentas familiares. Deja desactivado el uso para investigación.
2. En **Registre d’avui**, elige **Cap símptoma**, fatiga **3**, sueño **Regular**, estrés **Alt** y actividad **Moderada**. Guarda y abre **Veure la previsió**. Después, guarda un descanso para mañana por la tarde.
3. En **Llibre de comptes**, reproduce el caso de la demo. La familia solicitó una ayuda el 2 de noviembre, recibió la aprobación el día 20 y cobró por primera vez el día 25. Adelantó 80 € en tratamiento y 20 € en transporte. Al asignar el cobro de 60 € al gasto del tratamiento, el resultado es **23 días hasta el cobro, 40 € de coste neto y 4 horas de cuidados no remunerados**. La [guía de demostración](docs/DEMO.md) recoge todas las fechas y los pasos de preparación.
4. En **Resum per a la visita**, elige 30 días. El resumen inicial muestra el diario. Marca las opciones de gastos y cuidados para incluirlos. Puedes consultar los PDF de ejemplo [solo con el diario](output/pdf/visita-diari.pdf) y [con gastos y cuidados](output/pdf/visita-familia.pdf).

Laia y Marc tienen 90 días de historial sintético. El perfil nuevo permite ver la aplicación sin historial. Para repetir la demo, usa **Restableix l’escenari**. El restablecimiento borra los cambios de ese perfil y conserva sus permisos.

## Datos y estimación de fatiga

La aplicación usa Vite, React, IndexedDB y un *service worker*. El diario y las cuentas se guardan en el navegador, sin necesidad de crear una cuenta. Si autorizas la consulta meteorológica de un perfil local, la petición usa la ubicación de la ciudad elegida. Trabaja únicamente con datos ficticios al usar este prototipo.

El modelo `fatigue-nb-1` usa un clasificador bayesiano ingenuo por perfil para estimar la probabilidad de que la fatiga autodeclarada alcance 3 o 4 puntos al final del día siguiente. Usa el diario y, con el permiso correspondiente, la temperatura disponible al registrar el día. Requiere al menos 28 pares de días consecutivos válidos. Los factores de la pantalla describen asociaciones dentro del modelo. Las pruebas usan datos sintéticos. La validez clínica está pendiente de evaluación.

## Cómo verificar el prototipo

```sh
npm test
npm run backtest
```

La evaluación retrospectiva compara el modelo con una línea base que usa la frecuencia histórica de fatiga alta de cada perfil. En las mismas fechas evaluables, la puntuación de Brier fue de **0,1563 frente a 0,1860** para Laia (21 días) y de **0,2035 frente a 0,2346** para Marc (16 días). Una puntuación menor indica un mejor resultado en esa prueba.

El prototipo superó 40 pruebas automatizadas y el flujo completo se verificó en Chrome y WebKit con vistas de móvil. Quedan pendientes las pruebas con teléfonos físicos, lectores de pantalla y cinco participantes independientes. El [modo de prueba cronometrada](http://127.0.0.1:4173/?prova=1) usa un perfil separado. Consulta el [protocolo de prueba](docs/TRIAL.md) y la [ficha de observación](output/pdf/prova-de-registre.pdf).

El código, las pruebas y la ilustración son material de práctica previo al evento creado o revisado con ayuda de IA. La [hoja de ruta](docs/BUILD_PLAN.md) y el [registro de desarrollo](docs/BUILD_LOG.md) están en chino.
