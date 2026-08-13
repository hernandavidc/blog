---
title: "Arquitectura proporcional: el costo como restricción de diseño"
date: 2026-08-12
draft: false
description: "Por qué la pregunta correcta no es cómo montar un blog, sino cuánta arquitectura justifica el requerimiento real. Un caso de estudio sobre costo, complejidad y el valor de cambiar de opinión barato."
series: ["Arquitectura de un blog"]
tags: ["arquitectura", "sistemas-distribuidos", "optimización-de-costos", "github-pages", "reversibilidad", "hugo"]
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

Lo que sigue es la síntesis de las decisiones de diseño documentadas durante la
construcción —incluidas las dos veces que el proyecto se contradijo a sí mismo—. No es
una guía de instalación. Es un argumento sobre cómo se decide, y sobre por qué una
arquitectura bien diseñada es la que permite desdecirse barato.

## Empezar por el requerimiento, no por la tecnología

Antes de evaluar una sola herramienta, el proyecto fijó sus restricciones por
escrito: tráfico inicial bajo o nulo, un único autor técnico, presupuesto mensual
acotado, y —la más importante— que el proceso mismo fuera documentable como ejercicio
de ingeniería. Enunciar el requerimiento con honestidad es la parte que se salta con
más frecuencia, y es la que determina todo lo demás. Una arquitectura no es buena o
mala en abstracto: es adecuada o inadecuada *a un requerimiento*. Sin el requerimiento
explícito, "adecuada" no significa nada, y toda discusión técnica degenera en
preferencia estética.

Entre esas restricciones iniciales había una que, más tarde, el propio proyecto tuvo
que revisar: *el despliegue debía hacerse en una nube determinada*. Conviene señalarla
desde ya porque ilustra una trampa sutil. Esa restricción no venía del requerimiento
—publicar contenido, tráfico bajo, costo acotado— sino del deseo de generar decisiones
de infraestructura que documentar. Era una restricción **auto-impuesta**: se confundió
"quiero tener infraestructura que explicar" con "el sistema necesita esta
infraestructura". Volveremos sobre ella, porque su corrección es el mejor ejemplo del
principio que este ensayo defiende.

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
decisión y una corazonada. Y no fue el único: hubo un segundo cambio de opinión, más
profundo, que es el hilo de este ensayo.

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

El ejemplo paradigmático apareció al decidir cómo servir el sitio dentro de la nube que
la restricción inicial imponía. La ruta "nativa" —una CDN gestionada sobre un bucket de
almacenamiento— exigía un HTTPS Load Balancer, porque ese almacenamiento no sirve HTTPS
con dominio propio sin él. Ese Load Balancer cuesta alrededor de **18 USD al mes,
fijos**, encendido o no, con tráfico o sin él. Sobre un sitio que sirve HTML estático a
un puñado de visitantes, ese único componente representaba cerca del 96 % del costo
total. El resto —almacenamiento, egreso— eran centavos.

La primera corrección desacopló el origen del borde: el bucket conservaba únicamente el
rol de origen —almacenamiento de objetos estáticos, que sí es barato— y un CDN externo
en su capa gratuita asumía el borde, el DNS, el TLS y la analítica. El resultado era un
stack **multi-proveedor** que evitaba el costo fijo. La comparación era brutal:

| Escala (egreso/mes) | CDN gestionada + Load Balancer | Origen barato + CDN gratuita |
|---|---|---|
| ~10 GB (miles de visitas) | ~19 USD | ~0,12 USD |
| ~100 GB (~100k visitas) | ~26 USD | ~1 USD |
| ~1 TB (~1M visitas) | ~98 USD | ~6–12 USD |

Lo contraintuitivo no es que la opción barata sea más barata a escala cero: es que la
brecha **se ensancha** al crecer, no se cierra. La intuición del ingeniero suele ser
"lo gratis se satura y termino pagando más". Con contenido estático no ocurre: el
plan gratuito de la CDN no tarifa el ancho de banda web, de modo que su costo por
byte servido es cero mientras la ruta nativa sigue acumulando egreso *sobre* su piso
fijo de 18 dólares. El punto de equilibrio del Load Balancer está en cientos de
gigabytes mensuales sostenidos; un blog personal no lo alcanza en años.

El error a evitar tiene nombre: elegir la arquitectura correcta para el tráfico que
uno *sueña* tener en vez del que *tiene*. Esa nube no es "mala" aquí. Su modelo de
costos asume escala, y penaliza a quien lo usa fuera de ese supuesto. **La decisión de
infraestructura debe ser proporcional a la carga real; comprar capacidad de escala
que no se usa es pagar por opcionalidad que nadie ejerció.**

## Cuando el costo ya es cero, la complejidad es el siguiente costo

La corrección anterior dejó el gasto mensual prácticamente en cero. Y ahí es donde el
proyecto cometió, por un momento, el error contra el que este mismo ensayo advierte:
dar por terminada la pregunta de la proporcionalidad porque el número de la factura ya
era satisfactorio. **El dinero es solo una de las monedas en que se paga la
complejidad.** Hay otras, y a costo cero son las que mandan.

El stack "origen barato + CDN gratuita" costaba casi nada en dólares, pero cobraba en
una moneda distinta: **superficie operativa y ensamblaje**. Eran tres proveedores
—almacenamiento, CDN y registrador de dominio— cosidos entre sí. El pipeline tenía que
autenticarse contra la nube con una credencial de servicio, sincronizar los archivos,
aplicar las cabeceras de caché en tres pasadas según el tipo de archivo, y luego purgar
el borde para que no sirviera HTML viejo. Cuatro secretos en el CI. Cinco o seis piezas
de configuración —permisos del bucket, acceso público, modo de cifrado del borde, regla
de caché— cada una un lugar donde algo puede quedar mal puesto. El modo de cifrado
"laxo" que envía la petición en claro al origen mientras el visitante ve el candado no
es una hipótesis: es la opción por defecto de esa capa, y hay que acordarse de
cambiarla.

Nada de eso costaba dinero. Todo eso *era* costo. Y frente al requerimiento real —un
blog estático, un autor, tráfico nulo— era desproporcionado. La pregunta correcta ya no
era "¿cómo abarato esto?" sino "¿cuántas piezas móviles justifica de verdad servir unos
cuantos archivos HTML?".

La respuesta fue el segundo cambio de opinión, y obligó a mirar de frente aquella
restricción auto-impuesta del principio: *desplegar en una nube determinada*. Al
examinarla, no se sostenía. El requerimiento nunca pidió un proveedor concreto; la
restricción existía para tener infraestructura que documentar. Pero **el artefacto de
ingeniería con valor no es la configuración de un bucket: es el razonamiento sobre
cuánta arquitectura justifica el requerimiento.** Ese razonamiento se demuestra mejor
eligiendo lo más simple que funciona —y explicando por qué— que ensamblando
infraestructura por el gusto de ensamblarla. La restricción se levantó por ser lo que
era: sobre-especificación disfrazada de rigor.

Retirada esa restricción, la opción proporcional era evidente. El pipeline ya vivía en
la misma plataforma donde estaba el código; esa plataforma también sabía alojar sitios
estáticos, con CDN, TLS y dominio propio incluidos, y gratis para un repositorio
público. Colapsaba build, hosting, borde, cifrado y dominio en **un solo proveedor
—el mismo donde el contenido ya residía— y en cero secretos**: el despliegue se firma
con el token efímero del propio flujo de trabajo. El pipeline pasó de seis pasos con
lógica de caché y purga manual a tres acciones oficiales. La estrategia de caché dejó
de ser un problema propio.

No es que la primera arquitectura fuera un error de cálculo: era correcta frente a las
opciones que se compararon entonces. El error habría sido quedarse en ella por inercia
una vez visible una alternativa más proporcional. Bajar el costo en dólares fue la
primera mitad del trabajo; bajar el costo en complejidad fue la segunda, y la más
fácil de olvidar.

## Desacoplamiento y reversibilidad: diseñar para cambiar de opinión

Aquí el ensayo se muerde la cola de la mejor manera posible. El segundo principio que
atraviesa el proyecto es la **reversibilidad**: mantener bajo el costo de cambiar cada
decisión más adelante. Y la migración que acabo de describir es su demostración empírica.

La arquitectura resultante son responsabilidades separadas, cada una en una capa que no
depende de las internas de las otras:

```
Autor (localhost, editor local)
   │ git push
   ▼
GitHub Actions ──build Hugo──► GitHub Pages (hosting + CDN + TLS + dominio)
                                    │
                                    ▼
                                Visitante
```

Contenido en git, construcción en CI, alojamiento y distribución en la plataforma de
Pages. La pregunta interesante es qué hizo falta para pasar de la arquitectura anterior
—tres proveedores— a esta. La respuesta: cambiar el paso de despliegue del pipeline.
Ni una línea de contenido se tocó. Ni una decisión editorial se revisó. El texto, las
imágenes, la configuración del generador: todo intacto, porque **el contenido nunca
estuvo acoplado al hosting.** Vivía en git, que es la única capa cuya permanencia
importa.

Ese es el pago de haber diseñado desacoplado desde el principio. La primera
arquitectura invirtió, deliberadamente, en separar origen de borde para poder cambiar
uno sin el otro. Resultó que esa opción concreta —cambiar el borde manteniendo el
origen— nunca se ejerció, y eso enseña algo incómodo: **no toda reversibilidad que uno
diseña termina siendo la que necesita.** Pero la reversibilidad que sí importaba
—desacoplar el *contenido* de la *infraestructura*— estaba puesta en la capa correcta,
y por eso cambiar de nube entera costó una tarde en lugar de una reescritura. Se pagó
por dos grados de libertad; se usó uno. La lección no es "diseña para todo cambio
posible" —eso es sobre-ingeniería de la reversibilidad— sino "identifica cuál es el eje
de cambio probable y desacopla *ese*". El contenido sobrevive a cualquier hosting; el
hosting es un detalle de configuración. Acertar en dónde poner la costura es la
habilidad.

La misma lógica gobernó decisiones más pequeñas. ¿Activar el versionado de objetos en
el almacenamiento para poder revertir un despliegue defectuoso? No: git ya es la fuente
de verdad y la herramienta de reversión. Un `git revert` seguido de `push` reconstruye
producción en menos de un minuto. Agregar versionado sería pagar almacenamiento y
complejidad operativa por una capacidad que otra capa del sistema ya provee gratis.
**La reversibilidad no se compra duplicándola en cada capa; se ubica una vez, en la
capa correcta.**

La herramienta de autoría lleva este desacoplamiento al extremo. El editor —Decap CMS
en modo local— vive en el repositorio pero **nunca se despliega**: corre solo en
`localhost` y escribe archivos Markdown al disco. La separación entre la herramienta
que produce contenido y la infraestructura que lo sirve es limpia y deliberada. En
producción, la ruta del editor sencillamente no existe, y eso no es una medida de
seguridad que haya que configurar: es el comportamiento por defecto del modo local.
La seguridad más barata es la que se obtiene por construcción, no por vigilancia.

## Seguridad por eliminación de superficie

Lo cual conduce al tercer principio. Un sitio estático no es solo más barato y más
rápido: es más seguro por una razón estructural, no por endurecimiento. **Elimina una
categoría entera de superficie de ataque.** No hay servidor de aplicación que
parchear, ni proceso que reiniciar ante una caída, ni base de datos expuesta, ni
dependencias de runtime envejeciendo en producción. La ausencia de un componente es la
defensa más sólida contra las vulnerabilidades de ese componente.

La migración reforzó este principio en una dimensión que suele ignorarse: la superficie
de *configuración*. La arquitectura de tres proveedores tenía, cada uno, su propia
consola, sus propios permisos y su propio modo de equivocarse: una credencial de
servicio con más alcance del necesario, un permiso de bucket mal acotado, un modo de
cifrado laxo elegido por defecto, un token de API guardado como secreto. Cada secreto
es algo que puede filtrarse; cada opción, algo que puede quedar en el valor inseguro.
Consolidar en un solo proveedor y despliegue sin secretos —firmado con un token efímero
del propio pipeline— no endurece esa superficie: la **borra**. No hay credencial de
larga vida que rotar ni fugar, porque no existe. El cifrado y el certificado los
gestiona la plataforma, y no hay un modo "laxo" que recordar desactivar. La
configuración más segura es la que no hace falta hacer.

## Diferir lo diferible: opcionalidad sin pagarla por adelantado

El cuarto principio es temporal. No todas las decisiones deben tomarse ahora, y forzar
las que pueden esperar es otra forma de sobre-ingeniería. La disciplina consiste en
**diferir cada decisión hasta el último momento responsable, manteniendo barata su
adopción futura.** Es pensamiento de opciones reales aplicado a la arquitectura: no se
paga por una capacidad hasta que el requerimiento la exige, pero se conserva abierta
la vía de migración.

La analítica lo ilustra, y la migración le añadió un matiz honesto. La arquitectura
anterior traía analítica básica incluida en la capa de CDN; la nueva no trae ninguna.
Lejos de ser una pérdida, eso alinea la herramienta con el requerimiento: a tráfico
nulo, un panel de analítica es una respuesta a una pregunta que nadie está haciendo. Se
arranca, entonces, sin analítica. La ruta de escalado está trazada pero no ejecutada:
cuando el volumen justifique medir, entra una herramienta respetuosa de la privacidad;
y solo si algún día se necesita análisis avanzado —embudos, exportación a un *data
warehouse*— se considera una plataforma más pesada. Cada salto se justifica por un
requerimiento que hoy no existe. Igual se trató la autenticación del pipeline: empezar
con el mecanismo simple —en el caso de Pages, el token efímero del propio flujo, sin
secretos de larga vida— y adoptar algo más elaborado solo si otra necesidad lo pide.
**Se documenta la ruta de escalado para no tener que rediseñar; no se construye la ruta
hasta que haya por dónde transitarla.**

## Escala frente a naturaleza: cuál es el verdadero punto de inflexión

Conviene ser preciso sobre qué rompería esta arquitectura, porque la respuesta
intuitiva es la equivocada. No es el crecimiento del tráfico: ya vimos que la ventaja
de costos se agranda al escalar. Un blog estático detrás de un CDN absorbe órdenes de
magnitud más de visitas sin cambiar de forma —y si algún día rozara los límites blandos
de Pages, mover el origen a otro host estático es, de nuevo, cambiar el paso de deploy—.

Lo que quiebra el diseño no es un cambio de **escala** sino de **naturaleza**: el día
que el sitio necesite comportamiento dinámico real —comentarios con backend propio,
búsqueda del lado del servidor, membresías, un boletín con autenticación—. Ahí deja de
ser un sitio estático y el modelo entero se reconsidera: se vuelve a la opción del
servidor auto-hospedado o del monolito, y el costo salta de cero a decenas de dólares
mensuales. Distinguir escala de naturaleza es, quizá, la habilidad arquitectónica más
subestimada. La primera se resuelve con más de lo mismo; la segunda exige un diseño
distinto. Confundirlas lleva a sobre-construir para una escala que no llega, o a
subestimar un cambio de naturaleza que sí. Y —punto crucial— la decisión de cruzar esa
frontera es de producto, no de infraestructura: se justifica por lo que el blog *debe
hacer*, no por cuántos lo leen.

## El registro de decisiones como artefacto de ingeniería

Cada una de estas decisiones se documentó con su contexto, sus alternativas evaluadas,
sus argumentos a favor **y en contra**, y la razón explícita de la elección. Ese
formato —el *Architecture Decision Record*— no es burocracia. Es la diferencia entre
un sistema cuyas decisiones se pueden auditar y uno cuyo diseño es un conjunto de
accidentes que nadie recuerda haber elegido. Un ADR captura lo que el código nunca
podrá: no *qué* se hizo, sino *por qué*, y —igual de importante— qué se descartó y a
cambio de qué.

El valor del registro se ve mejor cuando una decisión se revierte. Este proyecto se
contradijo dos veces: de Ghost a estático, y de un stack de tres proveedores a uno
solo. Ninguno de esos giros es una vergüenza que ocultar; son la parte más instructiva
de la historia. Un ADR que dice "elegimos esto, luego vimos que aquello era más
proporcional, y aquí está el porqué de ambos" vale más que uno que finge que la primera
decisión fue la definitiva. **El registro del cambio de opinión, con su motivo, es el
artefacto de ingeniería más honesto que un sistema puede tener.** Las decisiones
retiradas no se borran: quedan como testimonio del razonamiento que era correcto con la
información de entonces.

Que este blog documente su propia construcción no es una casualidad estética. El medio
es el mensaje: un sistema diseñado bajo el principio de proporcionalidad, cuyo primer
contenido es la defensa razonada de esa proporcionalidad —incluidas las veces que hubo
que corregir el rumbo para seguir siendo fiel a ella.

## El principio que generaliza

Nada de lo anterior es realmente sobre blogs. El blog es el pretexto. El principio que
se traslada a cualquier sistema —de un sitio estático a una plataforma con millones de
peticiones— es este:

> La arquitectura es el arte de gastar la menor complejidad y el menor costo que
> satisfacen el requerimiento real, manteniendo bajo el costo de cambiar de opinión.

Gastar de más en capacidad, en abstracción o en infraestructura de escala que el
requerimiento no pide no es rigor: es su ausencia. Y "gastar de más" no se mide solo en
dinero: un stack gratuito con cinco piezas móviles de sobra también es desperdicio, uno
que la factura no delata. El ingeniero maduro no es el que construye lo más sofisticado
que puede, sino el que construye lo más simple que el requerimiento tolera —y deja las
puertas abiertas para cuando el requerimiento cambie—. La prueba de que las dejó bien
puestas es el día en que cambia de opinión y descubre que le cuesta una tarde. Diseñar
un blog de tráfico cero con esa disciplina, y no con menos, es precisamente el punto.
