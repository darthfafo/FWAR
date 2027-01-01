# FWAR: monitor internacional de conflictos

Mapa mundial de conflictos y tensiones, con muertes registradas desde 1989, noticias en vivo, pronósticos de violencia y un análisis de alianzas. Funciona en computadora y en celular.

**Ver en línea: https://darthfafo.github.io/FWAR/** (se actualiza cada hora)

## Uso

Requiere [Node](https://nodejs.org) 24 o superior.

```bash
npm install
npm start
```

Abrir http://localhost:4173. La base histórica viene incluida, así que arranca enseguida y solo descarga los eventos que faltan desde la última actualización. Mientras está encendido, las noticias se renuevan cada 10 minutos, los eventos cada 15 y las muertes cada vez que se publica un mes nuevo.

### Abrirlo en el celular

Con el celular en la misma red wifi que la computadora:

```bash
HOST=0.0.0.0 npm start
```

Después, abrir en el celular `http://IP-DE-LA-COMPUTADORA:4173`. Con esa opción, cualquiera en la misma red puede verlo: conviene usarla solo en redes de confianza.

## De dónde salen los datos

| Dato | Fuente | Desde | Actualización |
|---|---|---|---|
| Muertes por país y mes | [UCDP](https://ucdp.uu.se/), Universidad de Uppsala: GED 26.1 y archivos Candidate | 1989 | Mensual, automática |
| Trato entre países | [GDELT 2.0](https://www.gdeltproject.org/), dos archivos por día | 2015 | Fija |
| Hechos en el mapa, violencia en las noticias | GDELT 2.0, un archivo por hora | 180 días | Automática |
| Titulares | RSS de los medios listados en `server/news.mjs` | 10 días | Automática |
| Fichas de conflictos | `data/conflicts.json`, redactadas a mano con fuentes | | **Manual** |
| Bloques, pactos y rivalidades | `data/alliances.json` | | **Manual** |
| Mapa base | OpenFreeMap, OpenMapTiles y OpenStreetMap | | En línea |
| Países | GeoNames y Natural Earth | | Fija |

Las fichas tienen fecha de revisión (`asOf`). Para agregar un conflicto, copiar una entrada y cambiar sus campos; `match` son expresiones regulares que asignan titulares y `measure` indica qué países o pares se miden.

Las fronteras son las de Natural Earth, salvo Crimea, que se muestra como parte de Ucrania. El mapa no indica líneas de control ni frentes. UCDP registra Gaza y Cisjordania dentro de Israel; acá se separan.

## Los dos pronósticos

### Muertes en los próximos 3 meses

Usa árboles de decisión potenciados, entrenados con 181 países mes por mes desde 1994. Aprende de las muertes recientes, la historia de cinco años, los países vecinos y la población. Como las muertes se publican con más de un mes de demora, el modelo solo usa lo que se habría sabido en cada momento.

Se validó año por año entre 2019 y 2026, entrenando siempre con lo anterior (`npm run evaluate` lo repite en menos de un minuto):

| Prueba | FWAR | Repetir los últimos 3 meses |
|---|---|---|
| Anticipar 25 muertes o más (AUC) | 0,988 | 0,976 |
| Lo mismo, en países en calma (AUC) | 0,931 | 0,849 |
| Error al estimar la cantidad (logaritmos) | 1,09 | 1,35 |

El margen que acompaña a cada número apunta al 80 % de los casos y en la validación contuvo el 77 %.

### Violencia en las noticias en los próximos 7 días

Regresión logística sobre GDELT que se vuelve a entrenar con cada actualización (`npm run evaluate:week`). Apenas supera a suponer que todo sigue igual. Si deja de superarlo, la interfaz no muestra probabilidades.

### Límites

- Ninguno anticipa guerras sin antecedentes ni decisiones repentinas.
- Las muertes son las directas y registradas: quedan por debajo del total real y no incluyen hambre ni enfermedades. Las de 2026 son preliminares.
- La validación usa datos históricos ya revisados, así que el rendimiento en tiempo real puede ser algo menor.
- Se probó sumar 11 años de noticias al pronóstico de muertes y no mejoró.
- No sirve para decisiones de seguridad personal, viajes ni inversiones.

## Versión web

`.github/workflows/web.yml` actualiza los datos cada hora y publica el sitio en GitHub Pages. `npm run site` genera lo mismo en la carpeta `site/`. GitHub pausa las tareas programadas de un repositorio público tras 60 días sin cambios; se reactivan desde la pestaña Actions.

## Mantenimiento

- `npm test`: pruebas.
- `npm run seed`: guarda la base actual en `data/seed.json.gz` para distribuirla.
- Una vez por año, cuando UCDP publica la nueva versión anual: descargar el zip, actualizar `GED_END` en `server/ucdp.mjs` y correr `node scripts/build-deaths-history.mjs archivo.zip`, `npm run evaluate` y `npm run seed`.

## Créditos y licencias de los datos

- UCDP Georeferenced Event Dataset y UCDP Candidate Events Dataset, Uppsala Conflict Data Program, CC BY 4.0. Se distribuyen resumidos por país y mes. Citas: Sundberg y Melander (2013), *Journal of Peace Research* 50(4); Hegre y otros (2020), *Research & Politics* 7(2).
- The GDELT Project, uso libre con atribución.
- GeoNames, CC BY 4.0. Natural Earth, dominio público. OpenStreetMap, ODbL.
- Los titulares pertenecen a cada medio y enlazan a la nota original.
