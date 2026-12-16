# ASTRA · Observatorio virtual

Aplicación astronómica estática y sin dependencias de runtime. Usa WebGL 2 nativo, ES modules del navegador, Web Workers, `Canvas/OffscreenCanvas` y un service worker. No hay servidor de aplicación ni base de datos. El mismo directorio se puede publicar en GitHub Pages, incluso bajo una subruta.

## Abrir y publicar

La forma más simple de probarla localmente es servir la carpeta por HTTP:

```powershell
cd ASTRA
python -m http.server 8080
```

Abrí `http://localhost:8080/`. WebGL y el worker funcionan en localhost; el service worker requiere localhost o HTTPS. Para GitHub Pages, subí **el contenido de `ASTRA/`** a la rama/carpeta elegida como origen del sitio. No hay paso de build. Las rutas de módulos, datos, manifest y worker son relativas a la raíz publicada.

## Controles

- Arrastrar con botón izquierdo: girar la vista con inercia breve; rueda: zoom amortiguado; mantener pulsada la rueda: trasladar el punto de mira; botón derecho: desplazamiento de vuelo; `WASD`/flechas se mueven respecto de la cámara, `Q/E` baja/sube y `Shift`+rueda avanza/retrocede.
- Click en un planeta: seleccionar; `Shift`+click: selección múltiple.
- Buscar un cuerpo o ciudad; también se aceptan coordenadas `lat, lon` en grados decimales.
- Pestaña **Tierra**: click sobre el globo para situar el observador. Doble click en un cuerpo: acercamiento. Botón **↗**: vista del objeto.
- El reloj usa UTC. Escribí `YYYY-MM-DDTHH:mm:ssZ`; para años antes de 1 d. C. se admite año astronómico negativo (por ejemplo, `-0001` es 2 a. C.; el año `0000` es 1 a. C.).
- La escala de exploración cambia sólo la representación. El disco solar se limita para no tapar la órbita interior. El botón de escala conmuta a tamaños y distancias proporcionales; fichas, coordenadas y medidas siempre conservan AU reales.
- **Medir**: elegí dos cuerpos; **Exportar datos** guarda JSON, incluyendo modelo y metadatos.

## Ciencia y datos

Consultá [modelo científico](docs/SCIENTIFIC_MODEL.md), [estado funcional](docs/FEATURE_STATUS.md) y el [manifiesto de datos](data/manifest.json). La aplicación distingue datos locales y cálculos aproximados; no envía consultas a Horizons ni descarga mosaicos de OpenStreetMap.

La ficha de cada cuerpo enlaza su fact sheet de NASA NSSDCA. Las texturas visuales 2K se atribuyen a Solar System Scope (INOVE), CC BY 4.0; sus caveats y huellas están en `assets/textures/manifest.json`. Se cargan desde archivos locales y quedan disponibles offline. Las capas de día/noche/nubes y el normal map sólo se aplican a la Tierra; Saturno usa una banda de anillos texturada. El fondo estelar es sólo visual, no un catálogo. La Luna y los eclipses calculados funcionan offline mediante Astronomy Engine. Las texturas coloreadas no sustituyen datos de medición; el detalle urbano tipo Google Earth, el relieve, SGP4, los catálogos extensos y las trayectorias de misiones siguen pendientes. Ver [estado funcional](docs/FEATURE_STATUS.md) para la lista completa.

## Pruebas

```powershell
node --test tests/*.test.mjs
```

Las pruebas cubren los módulos astronómicos disponibles, el movimiento de cámara, eclipses, Luna, coordenadas solares, subrutas de Pages, recursos offline y huellas de datos. No constituyen aún una validación integral contra una efeméride SPICE de precisión ni pruebas end-to-end en todos los navegadores.
