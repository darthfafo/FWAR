# FWAR: monitor internacional de conflictos

Mapa mundial de conflictos y tensiones, con muertes registradas desde 1989, noticias en vivo, pronósticos de violencia, alianzas y esferas de influencia, recursos estratégicos, grupos armados, barcos, trenes de carga, oleoductos, gasoductos y cables submarinos. Funciona en computadora y en celular.

**Ver en línea: https://darthfafo.github.io/FWAR/** (se actualiza cada hora)

## Qué muestra

- **Conflictos.** Los 10 para seguir de cerca, con los recursos en juego; la lista completa; los recursos estratégicos, con una ficha que explica por qué importa cada uno y 49 yacimientos, puertos y plantas en el mapa; y los actores armados no estatales, con los Estados y grupos que los apoyan.
- **Predictor.** Muertes en los próximos 3 meses, violencia en los próximos 7 días y recursos que dependen de países en riesgo.
- **Alianzas.** En el mapa: los vínculos de un país, las esferas de influencia y los bloques.
- **Rutas.** Barcos por día en 28 pasos marítimos, incidentes recientes, 9 corredores de trenes de carga, 13 oleoductos, 13 gasoductos y 11 cables submarinos o grupos de cables. Los ductos también se ven en el mapa general y en la ficha de cada conflicto.
- **Noticias.** Titulares de medios de varios países.

El mapa se puede achicar u ocultar para leer con más lugar. En los gráficos, la línea de puntos une períodos con pocos datos: no es una medición.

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
| Trato entre países | [GDELT 2.0](https://www.gdeltproject.org/): dos archivos por día hasta mediados de 2026, uno por hora desde entonces | 2015 | Automática |
| Hechos en el mapa, violencia en las noticias | GDELT 2.0, un archivo por hora | 180 días | Automática |
| Titulares | RSS de los medios listados en `server/news.mjs` | 10 días | Automática |
| Fichas de conflictos | `data/conflicts.json`, redactadas a mano con fuentes | | **Manual** |
| Bloques, pactos y rivalidades | `data/alliances.json` | | **Manual** |
| Muertes por grupo armado | UCDP, los mismos archivos | 2023 | Mensual, automática |
| Barcos por día en los pasos marítimos | [FMI, PortWatch](https://portwatch.imf.org/) | 2019 | Semanal, automática |
| Incidentes con barcos y rutas | `data/maritime.json`, a partir de avisos navales y prensa | Dic. 2026 | **Manual** |
| Contexto, fuerzas, recursos y los 10 clave | `data/context.json` | | **Manual** |
| Producción mundial de recursos y lugares marcados | `data/resources.json`: [USGS](https://pubs.usgs.gov/publication/mcs2026), [Our World in Data](https://ourworldindata.org/), Asociación Nuclear Mundial y prensa | 2024-2025 | **Manual** |
| Por qué es estratégico cada recurso | `data/guide.json`, con una fuente por dato | 2025-2026 | **Manual** |
| Trenes, oleoductos, gasoductos y cables submarinos | `data/infra.json`: prensa, operadores, [UIC](https://uic.org/) y [UIT](https://www.itu.int/). Trazados propios y aproximados | 2024-2026 | **Manual** |
| Apoyos y aliados de los grupos armados | `data/groups.json` | | **Manual** |
| Armas y comercio con EE. UU., China y Rusia | `data/influence.json`: [SIPRI](https://www.sipri.org/databases/armstransfers) 2021-2025 y [ONU, Comtrade](https://comtradeplus.un.org/) 2024 | | Anual, con `npm run influence` |
| Tropas en el exterior y potencias regionales | `data/spheres.json` | | **Manual** |
| Mapa base | OpenFreeMap, OpenMapTiles y OpenStreetMap | | En línea |
| Países | GeoNames y Natural Earth | | Fija |

Las fichas tienen fecha de revisión (`asOf`). Para agregar un conflicto, copiar una entrada y cambiar sus campos; `match` son expresiones regulares que asignan titulares y `measure` indica qué países o pares se miden.

Las fronteras son las de Natural Earth, salvo Crimea, que se muestra como parte de Ucrania. El mapa no indica líneas de control ni frentes. UCDP registra Gaza y Cisjordania dentro de Israel; acá se separan.

## Cómo se calculan las esferas de influencia

Cada país recibe un punto por señal hacia Estados Unidos, China o Rusia: pacto de defensa, tropas o bases, proveedor del 25 % o más de sus armas importadas (el mayor de los tres) y mayor comercio de bienes entre los tres. Se colorea según quién suma más; si hay empate, figura como disputado. Venezuela lleva una señal extra por la intervención de 2026, y el comercio de Bielorrusia se asigna a mano porque no lo informa.

Una sola señal es un indicio débil. No se miden afinidad política, deuda ni inversiones, y la Unión Europea no se compara.

## Recursos estratégicos

Para cada recurso se suma la parte de la producción mundial que sale de países en conflicto. Cada país cuenta una sola vez, en la situación más seria:

1. Guerra en su territorio o 1.000 muertes o más en 12 meses.
2. Si no, exporta por un paso marítimo con al menos 25 % menos barcos que en 2023. Hoy se aplica a Ormuz.
3. Si no, figura en otro conflicto de la lista.

Los porcentajes de producción y la situación de cada lugar se cargan a mano; las muertes y el tráfico, que definen la categoría, se actualizan solos. El número indica lo que está en riesgo, no lo que se perdió: una mina puede estar lejos de los combates. En el oro queda corto, porque el USGS no separa a Malí, Burkina Faso, Sudán ni Congo.

### Ductos y cables

`data/infra.json` reúne trenes, oleoductos, gasoductos y cables submarinos. Cada línea tiene su estado (funciona, atacada o amenazada, parada, incompleta), por qué importa y sus fuentes. Se carga a mano: no es completa ni en tiempo real, y los trazados son aproximados, no sirven para ubicar una instalación. Los volúmenes no se pueden comparar sin cuidado, porque cada fuente mide algo distinto.

## Recursos en el pronóstico

Para cada recurso se suma lo que aporta cada productor, multiplicado por su probabilidad de llegar a 250 muertes en los próximos 3 meses. Muestra de qué países depende el riesgo, pero para anticipar cambios no le gana de forma pareja a suponer que todo sigue igual. Error medio, en puntos de la producción mundial:

| Años | FWAR | Todo igual |
|---|---|---|
| 2011 a 2018 | 11,0 | 12,4 |
| 2019 a 2026 | 5,3 | 4,7 |

La prueba usa la producción actual en todos los años. No cuenta bloqueos navales ni prohibiciones de exportar.

También se probó sumar al modelo de muertes la dependencia de cada país del petróleo, el gas y los minerales (Banco Mundial) y los precios internacionales. Entre 2019 y 2026 el acierto mejoró apenas; al repetir la prueba entre 2011 y 2018, la estimación de muertes empeoró. Por eso no se usan.

## Trenes de carga

El tren mueve el 6 % de la carga mundial, contra más del 80 % del volumen del comercio que va por mar. Se incluyen los corredores que importan para algún conflicto, mineral estratégico o país sin costa. Cada fuente mide algo distinto, así que los volúmenes no se comparan entre sí.

## Grupos armados

Un grupo aparece si tiene ficha o si UCDP registró 25 muertes o más en 12 meses. Las muertes son las de hechos en los que participó, no solo las que causó, así que no se suman entre grupos. Los apoyos denunciados y los negados están marcados. Algunos nombres de UCDP son de comunidades: designan a milicias locales, no a la población.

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
- `npm run influence`: vuelve a calcular armas y comercio cuando SIPRI y Comtrade publican un año nuevo.
- `npm run seed`: guarda la base actual en `data/seed.json.gz` para distribuirla.
- Una vez por año, cuando UCDP publica la nueva versión anual: descargar el zip, actualizar `GED_END` en `server/ucdp.mjs` y correr `node scripts/build-deaths-history.mjs archivo.zip`, `npm run evaluate` y `npm run seed`.

## Créditos y licencias de los datos

- UCDP Georeferenced Event Dataset y UCDP Candidate Events Dataset, Uppsala Conflict Data Program, CC BY 4.0. Se distribuyen resumidos por país y mes. Citas: Sundberg y Melander (2013), *Journal of Peace Research* 50(4); Hegre y otros (2020), *Research & Politics* 7(2).
- FMI y Universidad de Oxford, PortWatch. SIPRI Arms Transfers Database. Naciones Unidas, UN Comtrade. Se distribuyen solo valores resumidos.
- Recursos: USGS Mineral Commodity Summaries 2026, Our World in Data (con datos del Energy Institute y la FAO, CC BY 4.0), Asociación Nuclear Mundial, Agencia Internacional de la Energía y prensa, con enlace en cada ficha.
- The GDELT Project, uso libre con atribución.
- GeoNames, CC BY 4.0. Natural Earth, dominio público. OpenStreetMap, ODbL.
- Los titulares pertenecen a cada medio y enlazan a la nota original.
