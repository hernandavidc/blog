---
title: "Arquitectura proporcional: el costo como restricción de diseño"
date: 2026-08-12
draft: false
description: "Por qué la pregunta correcta no es cómo montar un blog, sino cuánta arquitectura justifica el requerimiento real. Un caso de estudio sobre costo, acoplamiento y reversibilidad."
series: ["Arquitectura de un blog"]
tags: ["arquitectura", "sistemas-distribuidos", "optimización-de-costos", "gcp", "cloudflare", "hugo"]
---

En arquitectura de software se practica sobre todo *qué* construir, pero la decisión
que más pesa suele ser *cuánto*. Todo sistema admite una versión mínima y una
monumental, y elegir dónde ubicarse entre esos dos extremos es una de las decisiones
más consecuentes del oficio. Se discute poco, en parte porque el material de referencia
describe casi siempre sistemas grandes, donde la escala justifica de antemano casi
cualquier complejidad. Un patrón nacido para sostener millones de peticiones
—orquestación, particionamiento, mensajería asíncrona— es una buena práctica *dado ese
requerimiento*; separado de él, es apenas una decisión sin fundamento. La dificultad no
está en conocer los patrones, sino en dimensionarlos: sostener una arquitectura
proporcional al requerimiento real, no al aspiracional.

Por eso un blog personal de tráfico inicial nulo —el sistema más pequeño que vale la
pena diseñar— es un sujeto sorprendentemente fértil para un ensayo de arquitectura. No
hay carga que absorba los errores de dimensionamiento ni presupuesto que disimule el
desperdicio: cada decisión queda expuesta. La pregunta que estructura el proyecto no es
"¿cómo monto un blog?", sino una más incómoda: *¿cuánta arquitectura justifica este
requerimiento, y cuánto cuesta cambiar de opinión más adelante?*

Lo que sigue es la síntesis de ocho decisiones de diseño documentadas durante la
construcción. No es una guía de instalación. Es un argumento sobre cómo se decide.

## Empezar por el requerimiento, no por la tecnología

Antes de evaluar una sola herramienta, el proyecto fijó sus restricciones por
escrito: tráfico inicial bajo o nulo, un único autor técnico, presupuesto mensual
acotado, despliegue en GCP, y —la más importante— que el proceso mismo fuera
documentable como ejercicio de ingeniería. Enunciar el requerimiento con honestidad
es la parte que se salta con más frecuencia, y es la que determina todo lo demás.
Una arquitectura no es buena o mala en abstracto: es adecuada o inadecuada *a un
requerimiento*. Sin el requerimiento explícito, "adecuada" no significa nada, y toda
discusión técnica degenera en preferencia estética.

El espacio de soluciones tenía cuatro regiones: una plataforma gestionada (Ghost Pro,
Hashnode), Ghost auto-hospedado, un sitio estático con editor local, y un monolito
construido desde cero (NestJS o Django). El eje que de verdad las separa no es el
técnico sino uno de cuatro dimensiones simultáneas: **control, costo, riqueza de
decisiones documentables y riesgo de no terminar.**

La opción de construir todo desde cero es la trampa más seductora para un ingeniero.
Ofrece control total y el máximo de decisiones documentables —el modelo de datos, la
autenticación, el editor, el pipeline— y por eso mismo es la que más fácilmente
consume el proyecto entero. Un blog que no existe porque su autor sigue construyendo
el CMS es un fracaso de ingeniería, no un logro. **Elegir no construir es una decisión
de arquitectura de primer orden**, y casi siempre la correcta: reinventar un editor
WYSIWYG, la gestión de medios o el manejo de SEO que herramientas maduras ya
resuelven tiene un costo de oportunidad que rara vez se contabiliza.

El proyecto empezó decidiendo Ghost auto-hospedado y luego se revisó a sí mismo. La
única objeción seria al sitio estático era la fricción del editor; una vez que esa
fricción se resolvió con una herramienta de autoría local, la ventaja de Ghost se
evaporó y quedó el costo como factor determinante. Dejar registrado ese cambio de
opinión —con su motivo— no es señal de indecisión. Es la diferencia entre una
decisión y una corazonada.

## El costo como restricción de primera clase

Aquí está el núcleo del argumento, y donde la mayoría de las arquitecturas de bajo
tráfico fallan sin darse cuenta. El costo no es un número que se calcula al final,
cuando la arquitectura ya está decidida. **Es una restricción de diseño que debe
tener el mismo peso que la latencia, la disponibilidad o la seguridad**, y su
estructura —no solo su magnitud— condiciona qué diseños son viables.

La distinción que lo cambia todo es la de **costo fijo frente a costo marginal**. Un
costo fijo se paga por existir, independientemente de la carga; un costo marginal
crece con el uso. A escala cero, un costo fijo lo domina absolutamente todo, y ese es
exactamente el régimen en el que vive un blog nuevo.

El ejemplo paradigmático apareció al decidir el CDN. La ruta "todo en GCP" —Cloud CDN
sobre un bucket— exige un HTTPS Load Balancer, porque GCS no sirve HTTPS con dominio
propio sin él. Ese Load Balancer cuesta alrededor de **18 USD al mes, fijos**, encendido
o no, con tráfico o sin él. Sobre un sitio que sirve HTML estático a un puñado de
visitantes, ese único componente representa cerca del 96 % del costo total. El resto
—almacenamiento, egreso— son centavos.

La alternativa desacopla el origen del borde: GCS conserva únicamente el rol de origen
—almacenamiento de objetos estáticos, que sí es barato— y Cloudflare, en su capa
gratuita, asume el CDN, el DNS, el SSL y la analítica. El resultado es un stack
**multi-proveedor**, no "todo en un solo cloud". La comparación es brutal:

| Escala (egreso/mes) | Todo en GCP (Cloud CDN) | Origen GCS + Cloudflare |
|---|---|---|
| ~10 GB (miles de visitas) | ~19 USD | ~0,12 USD |
| ~100 GB (~100k visitas) | ~26 USD | ~1 USD |
| ~1 TB (~1M visitas) | ~98 USD | ~6–12 USD |

Lo contraintuitivo no es que la opción barata sea más barata a escala cero: es que la
brecha **se ensancha** al crecer, no se cierra. La intuición del ingeniero suele ser
"lo gratis se satura y termino pagando más". Con contenido estático no ocurre: el
plan gratuito de Cloudflare no tarifa el ancho de banda web, de modo que su costo por
byte servido es cero mientras el de GCP sigue acumulando egreso *sobre* su piso fijo
de 18 dólares. El punto de equilibrio del Load Balancer está en cientos de gigabytes
mensuales sostenidos; un blog personal no lo alcanza en años.

El error a evitar tiene nombre: elegir la arquitectura correcta para el tráfico que
uno *sueña* tener en vez del que *tiene*. GCP no es "malo" aquí. Su modelo de costos
asume escala, y penaliza a quien lo usa fuera de ese supuesto. **La decisión de
infraestructura debe ser proporcional a la carga real; comprar capacidad de escala
que no se usa es pagar por opcionalidad que nadie ejerció.**

## Desacoplamiento y reversibilidad: diseñar para cambiar de opinión

Un costo bajo compra poco si el diseño es una jaula. El segundo principio que
atraviesa el proyecto es la **reversibilidad**: mantener bajo el costo de cambiar
cada decisión más adelante.

La arquitectura resultante son cuatro responsabilidades, cada una en una herramienta
distinta y ninguna acoplada a las otras:

```
Autor (localhost, editor local)
   │ git push
   ▼
GitHub Actions ──build Hugo──► GCS (origen, objetos estáticos)
                                   ▲
                                   │ solo en cache miss
Visitante ──► Cloudflare (CDN + TLS + DNS) ─┘
```

Contenido en git, construcción en CI, alojamiento en almacenamiento de objetos,
distribución en el borde. Cada capa es reemplazable de forma independiente. Se puede
cambiar el origen de GCS a Firebase o a otro bucket sin tocar el dominio ni el CDN,
porque Cloudflare apunta al origen por una dirección que es un detalle de
configuración, no un pilar de la arquitectura. El acoplamiento menor es una ventaja
de diseño, no un accidente.

La misma lógica gobernó decisiones más pequeñas y aparentemente triviales. ¿Activar
el versionado de objetos en el bucket para poder revertir un despliegue defectuoso?
No: git ya es la fuente de verdad y la herramienta de reversión. Un `git revert`
seguido de `push` reconstruye producción en menos de un minuto. Agregar versionado
sería pagar almacenamiento y complejidad operativa (reglas de ciclo de vida) por una
capacidad que otra capa del sistema ya provee gratis. **La reversibilidad no se compra
duplicándola en cada capa; se ubica una vez, en la capa correcta.**

La herramienta de autoría lleva este desacoplamiento al extremo. El editor —Decap CMS
en modo local— vive en el repositorio pero **nunca se despliega**: corre solo en
`localhost` y escribe archivos Markdown al disco. La separación entre la herramienta
que produce contenido y la infraestructura que lo sirve es limpia y deliberada. En
producción, la ruta del editor sencillamente no es funcional, y eso no es una medida
de seguridad que haya que configurar: es el comportamiento por defecto del modo local.
La seguridad más barata es la que se obtiene por construcción, no por vigilancia.

## Seguridad por eliminación de superficie

Lo cual conduce al tercer principio. Un sitio estático no es solo más barato y más
rápido: es más seguro por una razón estructural, no por endurecimiento. **Elimina una
categoría entera de superficie de ataque.** No hay servidor de aplicación que
parchear, ni proceso que reiniciar ante una caída, ni base de datos expuesta, ni
dependencias de runtime envejeciendo en producción. La ausencia de un componente es la
defensa más sólida contra las vulnerabilidades de ese componente.

Lo que queda de superficie —la cadena TLS— se resuelve también por construcción. El
modo SSL entre Cloudflare y el origen se fijó en *Full (Strict)*, el único que cifra y
además valida el certificado del origen de extremo a extremo. No porque hoy sea
estrictamente necesario, sino porque es el modo que sigue siendo correcto si el origen
cambia mañana. Un diseño *correcto por construcción* no obliga a recordar "endurecer
esto al migrar": la configuración segura ya está puesta, y las alternativas laxas
—que dejan viajar tráfico en claro mientras el visitante ve el candado— quedan
descartadas de entrada como los compromisos inaceptables que son.

## Diferir lo diferible: opcionalidad sin pagarla por adelantado

El cuarto principio es temporal. No todas las decisiones deben tomarse ahora, y forzar
las que pueden esperar es otra forma de sobre-ingeniería. La disciplina consiste en
**diferir cada decisión hasta el último momento responsable, manteniendo barata su
adopción futura.** Es pensamiento de opciones reales aplicado a la arquitectura: no se
paga por una capacidad hasta que el requerimiento la exige, pero se conserva abierta
la vía de migración.

La analítica lo ilustra. Se arranca con la que ya viene incluida y cuesta cero
(Cloudflare Web Analytics), suficiente cuando el tráfico real es mínimo y el ruido de
bots es tolerable. La ruta de escalado está trazada pero no ejecutada: cuando el
volumen haga que esos datos sean ruidosos, se salta a una herramienta de analítica
respetuosa de la privacidad; y solo si algún día se necesita análisis avanzado
—embudos, exportación a un *data warehouse*— entra en consideración una plataforma
más pesada. Cada salto se justifica por un requerimiento que hoy no existe. Igual se
trató la autenticación del pipeline: empezar con el mecanismo simple y adoptar la
federación de identidad como mejora incremental, sin reescribir la lógica. **Se
documenta la ruta de escalado para no tener que rediseñar; no se construye la ruta
hasta que haya por dónde transitarla.**

## Escala frente a naturaleza: cuál es el verdadero punto de inflexión

Conviene ser preciso sobre qué rompería esta arquitectura, porque la respuesta
intuitiva es la equivocada. No es el crecimiento del tráfico: ya vimos que la ventaja
de costos se agranda al escalar. Un blog estático detrás de un CDN absorbe órdenes de
magnitud más de visitas sin cambiar de forma.

Lo que quiebra el diseño no es un cambio de **escala** sino de **naturaleza**: el día
que el sitio necesite comportamiento dinámico real —comentarios con backend propio,
búsqueda del lado del servidor, membresías, un boletín con autenticación—. Ahí deja de
ser un sitio estático y el modelo entero se reconsidera: se vuelve a la opción del
servidor auto-hospedado o del monolito, y el costo salta de centavos a decenas de
dólares mensuales. Distinguir escala de naturaleza es, quizá, la habilidad
arquitectónica más subestimada. La primera se resuelve con más de lo mismo; la segunda
exige un diseño distinto. Confundirlas lleva a sobre-construir para una escala que no
llega, o a subestimar un cambio de naturaleza que sí. Y —punto crucial— la decisión de
cruzar esa frontera es de producto, no de infraestructura: se justifica por lo que el
blog *debe hacer*, no por cuántos lo leen.

## El registro de decisiones como artefacto de ingeniería

Cada una de estas decisiones se documentó con su contexto, sus alternativas evaluadas,
sus argumentos a favor **y en contra**, y la razón explícita de la elección. Ese
formato —el *Architecture Decision Record*— no es burocracia. Es la diferencia entre
un sistema cuyas decisiones se pueden auditar y uno cuyo diseño es un conjunto de
accidentes que nadie recuerda haber elegido. Un ADR captura lo que el código nunca
podrá: no *qué* se hizo, sino *por qué*, y —igual de importante— qué se descartó y a
cambio de qué. Cuando una decisión se revierte, el registro del cambio de opinión, con
su motivo, vale más que la decisión original.

Que este blog documente su propia construcción no es una casualidad estética. El medio
es el mensaje: un sistema diseñado bajo el principio de proporcionalidad, cuyo primer
contenido es la defensa razonada de esa proporcionalidad.

## El principio que generaliza

Nada de lo anterior es realmente sobre blogs. El blog es el pretexto. El principio que
se traslada a cualquier sistema —de un sitio estático a una plataforma con millones de
peticiones— es este:

> La arquitectura es el arte de gastar la menor complejidad y el menor costo que
> satisfacen el requerimiento real, manteniendo bajo el costo de cambiar de opinión.

Gastar de más en capacidad, en abstracción o en infraestructura de escala que el
requerimiento no pide no es rigor: es su ausencia. El ingeniero maduro no es el que
construye lo más sofisticado que puede, sino el que construye lo más simple que el
requerimiento tolera —y deja las puertas abiertas para cuando el requerimiento cambie.
Diseñar un blog de tráfico cero con esa disciplina, y no con menos, es precisamente el
punto.
