# Estado funcional de ASTRA

ASTRA es un primer observatorio estático utilizable y offline. No es todavía el observatorio integral descrito en la especificación original. Esta lista distingue lo calculado hoy de lo que aún requiere datos, modelos o validación.

## Disponible

- **Sistema solar 3D:** Sol y ocho planetas en un visor WebGL 2. Selección, búsqueda, seguimiento, medición física, órbitas, comparación básica y exportación CSV/JSON.
- **Posiciones y medidas:** elementos analíticos NASA/JPL SSD, vectores cartesianos heliocéntricos J2000, distancias, velocidades, aceleraciones por diferencias finitas y parámetros orbitales cuando el cuerpo los tiene. Las fichas exponen época, modelo y error nominal publicado; los resultados no son una integración DE440/DE441.
- **Luna:** vector geocéntrico de Astronomy Engine 2.1.19, fase, libración, velocidad y trayectoria. Para que sea visible en la vista de exploración, su separación y órbita se dibujan ×8; las fichas, las coordenadas y mediciones usan el vector lunar sin esa exageración.
- **Reloj único:** fecha UTC seleccionable, pausa, reproducción, dirección inversa y velocidades configurables. Los modelos marcan su intervalo válido y detienen la reproducción fuera de él.
- **Cámara:** giro amortiguado con inercia angular, zoom de rueda interpolado en escala logarítmica, arrastre de rueda para trasladar, botón derecho para vuelo, WASD/flechas y Q/E para desplazamiento libre. Los cambios de foco son graduales; un origen flotante acompaña los cambios entre el sistema y la Tierra para conservar precisión de renderizado.
- **Fondo estelar visual:** campo determinista de puntos luminosos para dar contexto visual. Es decorativo, no una posición de estrellas observada ni un catálogo científico.
- **Tierra e iluminación:** globo esférico con cartografía Natural Earth local 1:110m y 1:10m. El nivel detallado se prepara en Web Worker y se mezcla gradualmente. El terminador y el sombreado superficial dependen de la dirección solar calculada para la fecha; existen capas cartográficas, nocturnas, de nubes, máscara especular y normal map terrestre.
- **Ubicación y horizonte:** elección por clic, búsqueda de localidades empaquetadas o coordenadas. El módulo observatorio calcula altura y azimut geométricos del Sol, la Luna y los planetas. Presenta expresamente que no estima visibilidad práctica ni aplica refracción.
- **Eclipses:** búsqueda offline de eclipses solares y lunares globales y del próximo eclipse solar local, con Astronomy Engine. El resto de los tipos de fenómenos no está implementado.
- **Datos y despliegue:** mapas de superficie licenciados y atribuidos, fichas con fuentes, documentación de modelos, aplicación estática, rutas relativas para GitHub Pages bajo subruta y service worker con precaché para volver a abrirla offline.

## Pendiente, con datos o precisión limitados

- La navegación terrestre **no** es un globo de teselas tipo Google Earth. 1:10m mejora los contornos regionales, pero ASTRA todavía no tiene imágenes satelitales/terrestres de alta resolución, barrios, calles, relieve, batimetría ni descarga de tiles urbanos. No promete ese nivel de detalle.
- No hay todavía SGP4, TLE/OMM, catálogo de satélites artificiales, pasos sobre estaciones ni avisos de antigüedad orbital.
- No se incluyen catálogos amplios de lunas, asteroides, cometas, objetos transneptunianos, estrellas/Gaia, constelaciones, exoplanetas, galaxias o nebulosas.
- No existe catálogo de misiones ni trayectorias de naves.
- El módulo de eventos no calcula todavía tránsitos, ocultaciones, conjunciones, oposiciones, lluvias de meteoros ni eventos entre lunas.
- El observatorio no contiene catálogo estelar ni magnitudes, refracción, extinción atmosférica, clima o contaminación lumínica; su lista es una clasificación geométrica de cuerpos del modelo local.
- Faltan datos detallados de rotación/orientación para todos los cuerpos, modelos de marcos ICRF/de fecha completos, UT1/IERS, topocentro de precisión y correcciones aparentes observacionales.
- No hay validación integral contra SPICE/DE440, cobertura de tolerancias para cada módulo ni pruebas end-to-end en los navegadores y GPU objetivo.

Las texturas 2K son materiales de visualización atribuidos, no mapas científicos para medir. Sólo la Tierra tiene normal map y capas adicionales en esta versión. Los mapas de Venus y de los gigantes son estáticos; no son imágenes actuales ni simulan clima en tiempo real.
