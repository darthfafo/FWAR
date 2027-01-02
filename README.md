# FWAR: monitor internacional de conflictos

Mapa mundial de conflictos y tensiones, con muertes registradas desde 1989, noticias en vivo, pronósticos de violencia, alianzas y esferas de influencia, recursos estratégicos, grupos armados, barcos, trenes de carga, oleoductos, gasoductos y cables submarinos. Funciona en computadora y en celular.

**Ver en línea: https://darthfafo.github.io/FWAR/** (se actualiza cada hora)

## Qué muestra

- **Conflictos.** Los 10 para seguir de cerca, con los recursos en juego, las treguas y negociaciones, y de dónde vienen las armas de cada parte; la lista completa; los recursos estratégicos, con una ficha que explica por qué importa cada uno y 49 yacimientos, puertos y plantas en el mapa; y los actores armados no estatales, con los Estados y grupos que los apoyan.
- **Indicadores** (dentro de Conflictos). Desplazados y refugiados, hambre, inflación y precio de los alimentos, desastres naturales y brotes de enfermedades, focos de calor, golpes de Estado, cortes de internet, interferencia de GPS, ciberataques, sanciones, elecciones próximas, gasto militar, ojivas nucleares y precio del petróleo, con mapa por país y un resumen en la ficha de cada conflicto.
- **Predictor.** Muertes en los próximos 3 meses, violencia en los próximos 7 días y recursos que dependen de países en riesgo.
- **Alianzas.** En el mapa: los vínculos de un país, las esferas de influencia, las bases militares de Estados Unidos, China y Rusia, los puertos del "collar de perlas" y los bloques.
- **Vista satelital.** En «Fondo», un mosaico sin nubes de 2025 o la imagen de ayer. Desde una base, un puerto o un yacimiento, «Ver desde el satélite» acerca el mapa.
- **Rutas.** Barcos por día en 28 pasos marítimos, incidentes recientes, 9 corredores de trenes de carga, 13 oleoductos, 13 gasoductos y 11 cables submarinos o grupos de cables. Los ductos también se ven en el mapa general y en la ficha de cada conflicto.
- **Informes.** Un informe mundial y uno por conflicto, con mapas y gráficos: qué cambió en la última semana, cómo está, cómo puede seguir, qué señales mirar y cómo se llegó. Cada uno se descarga en un PDF con hojas del tamaño de un celular, listo para compartir.
- **Noticias.** Titulares de medios de varios países.
- **Bitácora** (en el encabezado). Qué aspectos estratégicos y técnicos sumó cada versión, qué se probó y no se usó, y qué falta mirar.

Las capas y sus referencias están en una franja bajo el mapa. De lejos se dibuja lo esencial, y el detalle aparece al acercarse. El mapa se puede achicar u ocultar para leer con más lugar. El tema claro u oscuro sigue al del sistema y se cambia con el botón del encabezado. En los gráficos, la línea de puntos une períodos con pocos datos: no es una medición.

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
| Refugiados y desplazados | [ACNUR](https://www.unhcr.org/refugee-statistics/) e [IDMC](https://www.internal-displacement.org/) | 2010 | Dos veces por año; se consulta cada 3 días |
| Conexión a internet por país | [IODA](https://ioda.inetintel.cc.gatech.edu/), Instituto de Tecnología de Georgia | Último año | Cada hora, automática |
| Precio del petróleo Brent | [EIA](https://www.eia.gov/dnav/pet/pet_pri_spt_s1_d.htm), a través de [DataHub](https://github.com/datasets/oil-prices) | 2019 | Cada 6 horas; la fuente tarda unos días |
| Hambre | [CIF](https://data.humdata.org/dataset/global-acute-food-insecurity-country-data), en el catálogo humanitario HDX | Último cálculo de cada país | Diaria; cada país publica a su ritmo |
| Interferencia de GPS | [GPSJAM](https://gpsjam.org/) | Desde dic. 2026 | Diaria, automática |
| Ojivas nucleares | [FAS](https://fas.org/initiative/status-world-nuclear-forces/), a través de [Our World in Data](https://ourworldindata.org/grapher/nuclear-warhead-stockpiles) | 1945 | Anual; se consulta cada semana |
| Acuerdos de paz y treguas | [PA-X](https://www.peaceagreements.org/), Universidad de Edimburgo | 2000 a 2025 | Anual, con `node scripts/build-peace.mjs` |
| Transferencias de armas | [SIPRI Arms Transfers Database](https://www.sipri.org/databases/armstransfers) | 2021 a 2025, comparado con 2016 a 2020 | Anual, con `node scripts/build-arms.mjs` |
| Sanciones | [Mapa de sanciones de la UE](https://www.sanctionsmap.eu/), que incluye las de la ONU, y [Tesoro de EE. UU.](https://ofac.treasury.gov/) | Vigentes | Diaria, automática |
| Elecciones | [Calendario electoral de Wikipedia](https://en.wikipedia.org/wiki/2027_national_electoral_calendar) | Próximos 12 meses | Diaria, automática |
| Ciberataques | [EuRepoC](https://eurepoc.eu/) | Último año | Diaria, automática |
| Gasto militar | [SIPRI](https://www.sipri.org/databases/milex), a través del [Banco Mundial](https://data.worldbank.org/indicator/MS.MIL.XPND.GD.ZS) | Último año y cinco antes | Anual; se consulta cada semana |
| Incidentes con barcos y rutas | `data/maritime.json`, a partir de avisos navales y prensa | Dic. 2026 | **Manual** |
| Contexto, fuerzas, recursos y los 10 clave | `data/context.json` | | **Manual** |
| Producción mundial de recursos y lugares marcados | `data/resources.json`: [USGS](https://pubs.usgs.gov/publication/mcs2026), [Our World in Data](https://ourworldindata.org/), Asociación Nuclear Mundial y prensa | 2024-2025 | **Manual** |
| Por qué es estratégico cada recurso | `data/guide.json`, con una fuente por dato | 2025-2026 | **Manual** |
| Trenes, oleoductos, gasoductos y cables submarinos | `data/infra.json`: prensa, operadores, [UIC](https://uic.org/) y [UIT](https://www.itu.int/). Trazados propios y aproximados | 2024-2026 | **Manual** |
| Apoyos y aliados de los grupos armados | `data/groups.json` | | **Manual** |
| Armas y comercio con EE. UU., China y Rusia | `data/influence.json`: [SIPRI](https://www.sipri.org/databases/armstransfers) 2021-2025 y [ONU, Comtrade](https://comtradeplus.un.org/) 2024 | | Anual, con `npm run influence` |
| Votos en la ONU | `data/leverage.json`: [Biblioteca Dag Hammarskjöld](https://digitallibrary.un.org/record/4060887) | Sesiones 78 a 80 (2023 a 2026) | Anual, con `npm run leverage` |
| Deuda pública externa por acreedor | `data/leverage.json`: [Banco Mundial](https://www.worldbank.org/en/programs/debt-statistics/ids) | 2024 | Anual, con `npm run leverage` |
| Tropas en el exterior y potencias regionales | `data/spheres.json` | | **Manual** |
| Bases militares y puertos con participación china | `data/bases.json`: [Servicio de Investigación del Congreso de EE. UU.](https://www.everycrsreport.com/reports/R48123.html), ARGOS, Wikipedia y prensa, con una fuente por lugar | Ene. 2027 | **Manual** |
| Inflación general y de los alimentos | [FMI](https://data.imf.org/en/datasets/IMF.STA:CPI) y [FAO](https://www.fao.org/faostat/en/#data/CP), con el dato más nuevo de cada país; índice mundial de la [FAO](https://www.fao.org/worldfoodsituation/foodpricesindex/en/) | Últimos 13 meses; índice desde 2019 | Automática, diaria |
| Desastres naturales | [GDACS](https://www.gdacs.org/) | Últimos 60 días | Automática, cada 3 horas |
| Brotes de enfermedades | [OMS, Disease Outbreak News](https://www.who.int/emergencies/disease-outbreak-news) | Últimos 60 días | Automática, cada 12 horas |
| Golpes de Estado | [Powell y Thyne](https://jonathanmpowell.com/coups/) | Desde 1950 | Automática, cada 3 días; los autores suman cada caso |
| Focos de calor | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/), VIIRS en NOAA-20 | Últimos 7 días | Automática, cada 6 horas |
| Imágenes satelitales | [EOxCloudless](https://cloudless.eox.at) 2025 (Sentinel-2, 10 m) y [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) (VIIRS, día anterior) | | En línea |
| Mapa base | OpenFreeMap, OpenMapTiles y OpenStreetMap | | En línea |
| Países | GeoNames y Natural Earth | | Fija |

Las fichas tienen fecha de revisión (`asOf`). Para agregar un conflicto, copiar una entrada y cambiar sus campos; `match` son expresiones regulares que asignan titulares y `measure` indica qué países o pares se miden.

Las fronteras son las de Natural Earth, salvo Crimea, que se muestra como parte de Ucrania. El mapa no indica líneas de control ni frentes. UCDP registra Gaza y Cisjordania dentro de Israel; acá se separan.

## Cómo se calculan las esferas de influencia

Cada país recibe un punto por señal hacia Estados Unidos, China o Rusia: pacto de defensa, tropas o bases, proveedor del 25 % o más de sus armas importadas (el mayor de los tres), mayor comercio de bienes entre los tres, afinidad al votar en la ONU y acreedores con el 25 % o más de su deuda pública externa. Se colorea según quién suma más; si hay empate, figura como disputado. Venezuela lleva una señal extra por la intervención de 2026, y el comercio de Bielorrusia se asigna a mano porque no lo informa.

Una sola señal es un indicio débil. No se miden inversiones, y la Unión Europea no se compara.

**Votos.** Se usan las votaciones de la Asamblea General en las que al menos uno de cada cinco países no siguió a la mayoría: 143 de 390. Votar igual suma 1, abstenerse frente a un voto suma 0,5 y votar al revés, 0. El país típico coincide 81 % con China, 59 % con Rusia y 20 % con Estados Unidos, así que la coincidencia simple pintaría casi todo de un color. La señal va a la potencia con la que el país más se aparta de lo típico, si son 10 puntos o más. Por eso China casi nunca la recibe. Con 8 o 12 puntos en lugar de 10, cambia el resultado de 9 países. Myanmar no cuenta, porque su embajador responde al gobierno derrocado; de Siria se usan los votos posteriores a la caída de Asad. Quedan afuera los países que faltaron a más de la mitad.

**Deuda.** Incluye acreedores públicos y privados de cada país, porque parte de los préstamos chinos sale de bancos comerciales. No incluye al FMI, los préstamos que no se informan ni a los países ricos.

**Bases.** La señal de tropas sale de `data/spheres.json`. Los lugares de `data/bases.json` muestran dónde están y de qué tipo son, pero no suman otro punto. `use` distingue presencia permanente (`base`), uso de una base ajena (`acceso`) y puerto hecho u operado por empresas chinas (`puerto`), que no es una base. Es una selección: no incluye instalaciones menores ni secretas, y las ubicaciones son aproximadas.

## Recursos estratégicos

Para cada recurso se suma la parte de la producción mundial que sale de países en conflicto. Cada país cuenta una sola vez, en la situación más seria:

1. Guerra en su territorio o 1.000 muertes o más en 12 meses.
2. Si no, exporta por un paso marítimo con al menos 25 % menos barcos que en 2023. Hoy se aplica a Ormuz.
3. Si no, figura en otro conflicto de la lista.

Los porcentajes de producción y la situación de cada lugar se cargan a mano; las muertes y el tráfico, que definen la categoría, se actualizan solos. El número indica lo que está en riesgo, no lo que se perdió: una mina puede estar lejos de los combates. En el oro queda corto, porque el USGS no separa a Malí, Burkina Faso, Sudán ni Congo.

### Ductos y cables

`data/infra.json` reúne trenes, oleoductos, gasoductos y cables submarinos. Cada línea tiene su estado (funciona, atacada o amenazada, parada, incompleta), por qué importa y sus fuentes. Se carga a mano: no es completa ni en tiempo real, y los trazados son aproximados, no sirven para ubicar una instalación. Los volúmenes no se pueden comparar sin cuidado, porque cada fuente mide algo distinto.

## Indicadores

`server/indicators.mjs` consulta cada fuente por separado: si una falla, queda lo último guardado y la web se publica igual.

- **Desplazados.** Suma a quienes cruzaron una frontera (refugiados, solicitantes de asilo y otras personas que necesitan protección) y a quienes siguen en su país. Para estos últimos usa el conteo de ACNUR si cubre al menos el 90 % de lo que contó IDMC; si no, el de IDMC, que es del cierre del año anterior. No incluye a los refugiados palestinos que registra UNRWA.
- **Internet.** Cuenta un corte posible cuando las redes que responden en un país caen 15 % o más durante 3 horas, o a la mitad durante una hora, frente a lo habitual del mes. Con las rutas anunciadas (BGP) exige 30 %. Descarta las bajas parciales de más de una semana, que suelen ser cambios de medición, y los países con menos de 100 redes medidas. No distingue un corte ordenado de una falla.
- **Petróleo.** Precio diario en dólares, sin descontar la inflación.
- **Gasto militar.** Dólares corrientes y porcentaje de la economía.
- **Focos de calor.** De los focos de la última semana, sin los de confianza baja, se apartan los puntos con fuego en cuatro días o más a unos 2 km. Del resto cuentan los que están a menos de 5 km de un recurso o una base, o a menos de 10 km de un lugar, dentro de la zona de un conflicto, con un hecho violento de los últimos tres días. Se comparan con un anillo de 60 km: solo quedan los que tendrían menos de un 5 % de probabilidad de aparecer por azar (distribución de Poisson, contando grupos de focos) y suman al menos 3 MW. Como se prueban cientos de lugares, alguno puede ser casual. La causa no se conoce.
- **Hambre.** Personas en fase 3 o más (crisis o peor) de la Clasificación Integrada de las Fases. De los períodos que ya empezaron y terminaron hace menos de un año se usa el que abarca más población, sumando las fases: el total que declara el archivo a veces no coincide. Los países no son comparables en fecha, y la ausencia de un país no significa que no haya hambre.
- **Interferencia de GPS.** Parte de los aviones que informó mala señal en los últimos 7 días, por país o mar. El mapa junta las celdas de la fuente en otras de unos 120 km y marca las que pasan el 10 %. No dice quién interfiere; donde casi no hay vuelos no hay datos.
- **Sanciones.** Regímenes de la ONU y de la UE que se refieren a un país, y cantidad de personas, empresas, barcos y aviones en la lista de Estados Unidos por programa. Las medidas de la UE por la ocupación de Ucrania se cuentan para Rusia. No se cuentan las que persiguen a ex funcionarios ni los programas sin país (terrorismo, drogas).
- **Elecciones.** Votaciones nacionales directas. Las fechas de los países en guerra cambian seguido.
- **Ciberataques.** Incidentes de los últimos 12 meses. Cuentan como estatales los que la fuente atribuye a un Estado o a un grupo vinculado con él. La mayoría no tiene origen conocido, y los países con más prensa y obligación de informar aparecen más.
- **Ojivas nucleares.** Estimaciones de las asignadas a las fuerzas armadas, sin las retiradas.

Se probó sumar al modelo de muertes los desplazados y el gasto militar, con el retraso con que se publican. El resultado fue mixto: el acierto en países en calma (AUC) pasó de 0,934 a 0,930 entre 2013 y 2018, y de 0,931 a 0,932 entre 2019 y 2026. Por eso no se usan. La conexión a internet y el GPS no se pudieron probar: se guarda poco más de un año. El hambre tampoco: los cálculos empiezan en 2017 y son irregulares.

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

### Cómo puede seguir cada conflicto

En los informes, a 3 y a 12 meses. Cuenta cómo siguieron las 300 situaciones más parecidas desde 1990, entre países con al menos 100 muertes en un año. "Parecida" mira cuántas muertes hubo en el año, si los últimos 3 meses van por encima o por debajo de ese ritmo y cómo viene el año frente al anterior. "Más muertes" es pasar de una vez y media las del período de referencia; "menos", no llegar a dos tercios.

Se probó año por año entre 2010 y 2026, solo con casos cuyo desenlace ya se conocía:

| Prueba | 3 meses | 12 meses |
|---|---|---|
| Acierta lo que dio como más probable | 54 % | 53 % |
| Elegir siempre lo más común | 32 % | 30 % |
| Mejora del error (Brier) frente a las frecuencias generales | 12 % | 11 % |

Cuando anunció cerca de 50 %, ocurrió el 52 % de las veces a 3 meses y el 51 % a 12. Los casos vecinos se repiten (el mismo país en meses seguidos), así que la ventaja real puede ser algo menor. Si un conflicto se parece a pocos casos, el informe lo avisa.

Los porcentajes hablan de muertes, no de treguas ni de decisiones. Los textos «Si empeora», «Si sigue igual» y «Si mejora» son análisis de FWAR y están en `data/outlook.json`, junto con lo que estimó la [encuesta de CFR](https://www.cfr.org/reports/conflicts-to-watch-in-2027) para 2027.

### Límites

- Ninguno anticipa guerras sin antecedentes ni decisiones repentinas.
- Las muertes son las directas y registradas: quedan por debajo del total real y no incluyen hambre ni enfermedades. Las de 2026 son preliminares.
- La validación usa datos históricos ya revisados, así que el rendimiento en tiempo real puede ser algo menor.
- Se probó sumar 11 años de noticias al pronóstico de muertes y no mejoró.
- No sirve para decisiones de seguridad personal, viajes ni inversiones.

## Versión web

`.github/workflows/web.yml` actualiza los datos cada hora y publica el sitio en GitHub Pages. `npm run site` genera lo mismo en la carpeta `site/`. Después, `npm run site:pdf` genera con Chrome un PDF por informe en `site/informes/`; si Chrome está en otro lugar, se indica con `CHROME_PATH`. GitHub pausa las tareas programadas de un repositorio público tras 60 días sin cambios; se reactivan desde la pestaña Actions.

## Mantenimiento

Cada versión nueva suma una entrada al principio de `data/log.json`, con lo estratégico (`strategic`), lo técnico (`technical`) y lo que se probó sin adoptar (`tried`). Las pruebas fallan si la versión de `package.json` no tiene la suya.

- `npm test`: pruebas.
- `npm run influence`: vuelve a calcular armas y comercio cuando SIPRI y Comtrade publican un año nuevo.
- `npm run leverage`: vuelve a calcular votos y deuda. Descarga unos 370 MB de la ONU; antes hay que cambiar el archivo, las sesiones y el año en el script.
- Hechos de la semana: lista `events` de `data/outlook.json` (fecha, conflicto, texto y fuente). Cada uno se muestra siete días; los de fecha futura salen en «Fechas para seguir».
- Textos de los informes: `data/outlook.json`. Después de cambiarlos hay que actualizar `asOf`, que es la fecha que se muestra.
- `npm run evaluate:scenarios`: vuelve a comprobar los porcentajes de los informes.
- `npm run seed`: guarda la base actual en `data/seed.json.gz` para distribuirla.
- Una vez por año, cuando UCDP publica la nueva versión anual: descargar el zip, actualizar `GED_END` en `server/ucdp.mjs` y correr `node scripts/build-deaths-history.mjs archivo.zip`, `npm run evaluate` y `npm run seed`.

## Créditos y licencias de los datos

- UCDP Georeferenced Event Dataset y UCDP Candidate Events Dataset, Uppsala Conflict Data Program, CC BY 4.0. Se distribuyen resumidos por país y mes. Citas: Sundberg y Melander (2013), *Journal of Peace Research* 50(4); Hegre y otros (2020), *Research & Politics* 7(2).
- FMI y Universidad de Oxford, PortWatch. SIPRI Arms Transfers Database. Naciones Unidas, UN Comtrade. Se distribuyen solo valores resumidos.
- Recursos: USGS Mineral Commodity Summaries 2026, Our World in Data (con datos del Energy Institute y la FAO, CC BY 4.0), Asociación Nuclear Mundial, Agencia Internacional de la Energía y prensa, con enlace en cada ficha.
- EOxCloudless 2025, de EOX IT Services GmbH (contiene datos Copernicus Sentinel modificados), CC BY-NC-SA 4.0: **sin fines comerciales**. Las imágenes se piden al servicio de EOX; no se guardan copias.
- Imágenes diarias: NASA Global Imagery Browse Services (GIBS), parte de ESDIS, de uso libre.
- Inflación: FMI, Consumer Price Index, y FAO, FAOSTAT, CC BY 4.0. Índice de precios de los alimentos: FAO. Desastres: GDACS. Brotes: OMS; se publican solo el nombre, el país, la fecha y el enlace.
- Golpes de Estado: Powell, Jonathan M. y Clayton L. Thyne (2011), «Global instances of coups from 1950 to 2010: A new dataset», Journal of Peace Research 48(2): 249-259, versión en línea. Los autores lo ofrecen gratis y no indican una licencia.
- Focos de calor: NASA FIRMS, parte de ESDIS, de uso libre.
- Letra de los informes: [Barlow](https://github.com/jpt/barlow), de Jeremy Tribby, licencia SIL OFL 1.1.
- Bases militares: Congressional Research Service, informe R48123 (dominio público); Wikipedia, CC BY-SA 4.0, para parte de la lista y las coordenadas; ARGOS y prensa, con enlace en cada lugar.
- ACNUR, Refugee Data Finder, e IDMC, Global Internal Displacement Database.
- IODA, Georgia Tech Research Corporation. Se publican solo porcentajes y cortes calculados a partir de sus datos; la fuente no indica condiciones explícitas de reutilización.
- Precio del Brent: Administración de Información de Energía de EE. UU. (EIA), dominio público.
- United Nations Dag Hammarskjöld Library, *United Nations General Assembly Voting Data: resolutions 1 (11 December 1946) to 81/1 (17 September 2026)*, United Nations, 2026, https://digitallibrary.un.org/record/4060887, descargado el 2 de enero de 2027. Uso no comercial, con cita. Se guardan solo porcentajes derivados.
- Banco Mundial, International Debt Statistics, CC BY 4.0. Se guardan solo porcentajes derivados.
- SIPRI Arms Transfers Database, https://doi.org/10.55163/SAFC1241. Mismas condiciones que la base de gasto militar: sin fines comerciales y menos del 10 % de la base. Se guarda un resumen por receptor en `data/arms.json`, no las operaciones.
- SIPRI Military Expenditure Database, vía Banco Mundial. SIPRI permite reproducir menos del 10 % de la base y sin fines comerciales: se guardan hasta tres años por país. Quien reutilice este proyecto con otro fin tiene que pedirle permiso.
- CIF (IPC), datos de dominio público (CC0) en HDX. Ojivas: Federación de Científicos Estadounidenses, procesadas por Our World in Data, CC BY 4.0.
- GPSJAM, de John Wiseman, con datos de airplanes.live y ADS-B Exchange. Se publican solo porcentajes agrupados; la fuente no indica condiciones explícitas de reutilización.
- Banderas: [flag-icons](https://github.com/lipis/flag-icons), MIT. Para Afganistán se usa la que reconoce la ONU, salvo cuando la ficha nombra al gobierno talibán.
- Insignias de grupos armados: Wikimedia Commons. Archivo, autor y licencia de cada una en `data/emblems.json`. Se muestran para identificar a los grupos, sin adhesión.
- [PA-X Peace Agreements Database](https://www.peaceagreements.org/), versión 10. Los derechos de autor y de base de datos son de la Universidad de Edimburgo. CC BY-NC-SA 4.0: no permite usos comerciales ni copiar una parte sustancial, y `data/peace.json` se distribuye con esa misma licencia. Cita: Bell y Badanjak (2019), *Journal of Peace Research* 56(3).
- EuRepoC, CC BY-NC 4.0: no permite usos comerciales. Calendario electoral: colaboradores de Wikipedia, CC BY-SA 4.0. Mapa de sanciones: Unión Europea.
- The GDELT Project, uso libre con atribución.
- GeoNames, CC BY 4.0. Natural Earth, dominio público. OpenStreetMap, ODbL.
- Los titulares pertenecen a cada medio y enlazan a la nota original.
