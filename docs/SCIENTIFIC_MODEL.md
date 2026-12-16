# Modelo científico de ASTRA 0.2

## Planetas y sistema de referencia

Los estados planetarios se calculan a partir de los elementos keplerianos y tasas publicados por NASA/JPL Solar System Dynamics. Para 1800–2050 se usa la Tabla 1; fuera de ese intervalo, entre 3000 a. C. y 3000 d. C., se usan las Tablas 2a/2b y los términos correctivos publicados para los planetas exteriores. El solucionador itera la ecuación de Kepler y entrega vectores en el plano eclíptico/equinoccio J2000.

Son posiciones analíticas aproximadas de dos cuerpos ajustadas a soluciones JPL; no son SPICE ni una integración numérica DE440/DE441. Los errores nominales de longitud, latitud y radio se informan desde el modelo JPL, pero no equivalen a una garantía para cualquier instante, marco u observador. La posición terrestre usa el baricentro Tierra–Luna publicado como aproximación al centro de la Tierra. Las velocidades y aceleraciones se derivan numéricamente de ese mismo modelo.

## Luna

ASTRA usa Astronomy Engine 2.1.19, empaquetado localmente bajo MIT, para obtener el vector lunar geocéntrico en EQJ y rotarlo a ECL J2000. Fase, fracción iluminada y libración se consultan al mismo motor. Velocidad y aceleración se calculan por diferencias centrales alrededor de la fecha seleccionada. La posición heliocéntrica mostrada suma ese vector a la posición terrestre aproximada.

La geometría que alimenta cálculos y fichas es física; sólo la escena de exploración dibuja el radio orbital lunar ×8 por legibilidad. El factor no participa en posiciones científicas ni mediciones. El adaptador no declara elementos osculantes lunares que no calcula. La teoría lunar tiene límites temporales y de precisión propios del motor upstream; ASTRA aún no la compara en toda su extensión con kernels SPICE.

## Tiempo y coordenadas

La aplicación conserva una fecha de simulación UTC compartida. En las tablas JPL usa `TDB ≈ UTC + 69.184 s`, sin el término periódico TDB−TT ni `UT1−UTC`. Para la rotación terrestre aproxima UT1 por UTC y calcula GMST con una fórmula polinómica; no aplica IERS, nutación ni movimiento polar. Las coordenadas ecuatoriales derivan de vectores eclípticos usando oblicuidad J2000. La conversión horizontal usa GMST y la longitud del observador.

El módulo de horizonte incluye Sol, Luna y planetas con altitud y azimut **geométricos**. No aplica refracción atmosférica y no mide visibilidad práctica. El diagnóstico de tiempo de luz es geométrico: no sustituye las posiciones aparentes con iteración de tiempo retardado, aberración, corrección topocéntrica u otros términos observacionales.

Las búsquedas de eclipses son cálculos analíticos locales de Astronomy Engine 2.1.19. No usan la integración planetaria de JPL de ASTRA; los resultados deben interpretarse según la precisión declarada por ese motor y no como efemérides SPICE.

## Cámara, coordenadas de render y escalas

Los cálculos conservan coordenadas `Number` en AU. Antes de convertir a buffers `Float32Array`, el render resta un origen flotante que sigue el foco. Así se mejora la resolución numérica de dibujo al pasar del sistema solar a la vista terrestre. La cámara limita el paso temporal de la física de movimiento, el cabeceo y el radio; el zoom interpola logarítmicamente.

La escala visual aplica compresión a distancias y un multiplicador a diámetros. El modo Tierra, la exageración de tamaños, el campo de estrellas y la órbita lunar ×8 son elecciones de representación: no cambian las efemérides ni las mediciones físicas. El Sol se limita gráficamente frente a la trayectoria de Mercurio para dejar visible la órbita interior.

El fondo de estrellas se genera determinísticamente para el render y **no corresponde a Gaia ni a coordenadas astronómicas**. No debe usarse para identificar o medir estrellas.

## Tierra, mapa e iluminación

La superficie es una esfera de radio medio, no un elipsoide ni un terreno digital. La capa se genera localmente desde los polígonos Natural Earth: 1:110m al inicio y 1:10m como raster regional más detallado. Un worker prepara el segundo raster y el shader cruza ambas texturas. Esto no es teselado por vista, cobertura de barrios ni nivel de detalle urbano.

El shader calcula día y noche mediante la normal del fragmento y la dirección geométrica al Sol del estado seleccionado. La textura cartográfica y la iluminación son entradas separadas: el mapa no reemplaza el terminador. Un término crepuscular suaviza la transición visual. La Tierra tiene capas visuales de noche, nubes, máscara especular y normal map. Los datos de nubes y los mapas de superficie no se actualizan meteorológicamente.

La salida y puesta del Sol se encuentran buscando cruces del umbral convencional −0.833°; el crepúsculo civil usa −6°. No se modela el horizonte del relieve, la refracción cambiante ni la elevación local. El módulo geográfico carece de calles, imágenes satelitales, elevación y batimetría.

## Materiales gráficos

Los mapas equirectangulares 2K proceden de Solar System Scope (INOVE), CC BY 4.0, con atribución y huellas en `assets/textures/manifest.json`. El proveedor indica que rellena algunas zonas sin cobertura de forma sintética y realza ligeramente colores; estos mapas son materiales de visualización, no observaciones para análisis. La Tierra dispone de un normal map incluido. ASTRA no deriva mapas de relieve ficticios para los demás cuerpos. Los anillos reciben iluminación direccional aproximada, pero todavía no proyectan una sombra físicamente calculada sobre Saturno.

## Validación implementada y límites

La suite automatizada prueba las posiciones del modelo, una referencia geométrica de Marte de Horizons, coordenadas/horas solares, fechas válidas, la trayectoria y fase lunar, eclipses de referencia, navegación de cámara, subrutas de GitHub Pages, caché offline y huellas de conjuntos geográficos. Los umbrales incluidos son regresiones de este código; no son validación multidominio ni certificación de precisión científica.

Falta comparación amplia con SPICE/DE440 para posiciones, rotación y orientación; no se prueban todavía SGP4, objetos menores, estrellas, refracción, acontecimientos distintos de eclipses o trayectorias de misiones.

## Fuentes

- [JPL approximate positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html): coeficientes, intervalos y errores nominales.
- [JPL API policy](https://ssd-api.jpl.nasa.gov/doc/): ASTRA no integra consultas web de Horizons.
- [NASA NSSDCA planetary fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/): magnitudes físicas resumidas.
- [Astronomy Engine](https://github.com/cosinekitty/astronomy): teoría lunar, libración, fase y búsqueda de eclipses; código/licencia local en `src/vendor/`.
- [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/): cartografía de dominio público.
- [UNGEGN La Plata record](https://ungegn.un.org/dashboard/cities/details?id=3047): coordenada atribuida al Instituto Geográfico Nacional de Argentina.
- [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/): el servidor público estándar no se usa como fuente de descarga offline.
- [Solar System Scope textures](https://www.solarsystemscope.com/textures/): texturas CC BY 4.0 y advertencias sobre zonas sintéticas/colores.

Las fechas y huellas de los conjuntos de datos se conservan en `data/manifest.json` y `assets/textures/manifest.json`.
