---
title: "Arquitectura proporcional: el costo como restricción de diseño"
date: 2026-08-12
draft: false
description: "Casi pago 18 dólares al mes por servir HTML a nadie. Un caso de estudio sobre cuánta arquitectura justifica un requerimiento real, y por qué lo valioso es poder cambiar de opinión barato."
series: ["Arquitectura de un blog"]
tags: ["arquitectura", "sistemas-distribuidos", "reversibilidad"]
---

Mientras montaba este blog estuve a punto de pagar 18 dólares al mes por un balanceador
de carga. Su trabajo iba a ser servir HTML estático a exactamente cero visitantes. No
es una cifra que arruine a nadie, pero me dejó incómodo, porque el diseño que me
llevaba ahí no tenía nada raro: era la ruta "correcta" según la documentación de la
nube, la misma que aparece en cualquier tutorial. De eso trata este artículo.

En arquitectura de software practicamos mucho *qué* construir y muy poco *cuánto*.
Todo sistema admite una versión mínima y una monumental, y decidir dónde pararse entre
las dos pesa más que casi cualquier elección de tecnología. Se habla poco del tema, en
parte porque el material de referencia (charlas, libros, blogs de ingeniería de las
grandes empresas) describe sistemas enormes, donde la escala justifica de antemano casi
cualquier complejidad. Orquestación, particionamiento, colas de mensajes: todo eso es
buena práctica *dado ese requerimiento*. Sin el requerimiento, es una decisión sin
fundamento que además alguien tiene que mantener.

Por eso un blog personal sin tráfico, el sistema más pequeño que vale la pena diseñar,
resulta un laboratorio sorprendentemente bueno. No hay carga que disimule un mal
dimensionamiento ni presupuesto que esconda el desperdicio. Cada decisión queda a la
vista. La pregunta de fondo no fue "¿cómo monto un blog?", sino otra más incómoda:
*¿cuánta arquitectura justifica este requerimiento, y cuánto me va a costar cambiar de
opinión después?*

Lo que sigue resume las decisiones que fui documentando mientras lo construía,
incluidas las dos veces que tuve que contradecirme. No es una guía de instalación. Es
el razonamiento detrás, con los errores incluidos, porque ahí está lo más útil.

## Primero el requerimiento, después la tecnología

Antes de mirar una sola herramienta escribí las restricciones: tráfico inicial bajo o
nulo, un solo autor (técnico), presupuesto mensual acotado y, la que más me importaba,
que el proceso completo se pudiera documentar como un ejercicio de ingeniería. Parece
un trámite y es justo el paso que más se salta. Una arquitectura no es buena o mala en
el vacío; es adecuada o no *para un requerimiento*. Si el requerimiento no está
escrito, "adecuada" no significa nada y cualquier discusión técnica termina en gustos.

En esa lista había una restricción más: *el blog debía desplegarse en GCP*. La menciono
desde ya porque fue mi primer error, y el más instructivo. Nada del requerimiento la
pedía. Publicar contenido, poco tráfico, bajo costo: ninguna de esas cosas necesita una
nube en particular. La puse porque quería tener infraestructura interesante que
explicar. Confundí "quiero algo que documentar" con "el sistema necesita esto". Más
adelante vuelvo a ella, porque su caída es el mejor ejemplo de lo que defiendo aquí.

Las opciones eran cuatro: una plataforma gestionada (Ghost Pro, Hashnode), Ghost
auto-hospedado, un sitio estático con editor local, o un monolito hecho desde cero con
NestJS o Django. Lo que las separa no es tanto la tecnología como cuatro cosas a la
vez: control, costo, cantidad de decisiones interesantes que documentar y riesgo de no
terminar nunca.

Construir desde cero es la trampa favorita de cualquier ingeniero, y confieso que la
consideré en serio. Da control total y el máximo de decisiones para documentar: modelo
de datos, autenticación, editor, pipeline. Justamente por eso es la opción que con más
facilidad se come el proyecto entero. Un blog que no existe porque su autor sigue
construyendo el CMS no es un logro técnico; es un blog que no existe. Decidir no
construir es una decisión de arquitectura tan seria como cualquier otra, y casi
siempre la correcta. Reescribir un editor, la gestión de imágenes o el SEO que
herramientas maduras ya resuelven tiene un costo de oportunidad que casi nadie anota.

Mi primera elección fue Ghost auto-hospedado. Me duró poco. La única objeción seria al
sitio estático era tener que escribir Markdown a pelo, sin un editor decente. Cuando
resolví eso con un editor que corre en local, la ventaja de Ghost desapareció, y lo
único que quedó sobre la mesa fue el costo de mantener un servidor encendido. Cambié de
opinión y dejé escrito por qué. Ese "por qué" por escrito es lo que convierte una
corazonada en una decisión. Y no sería el último cambio.

## El costo también es una restricción de diseño

Esta es la parte central, y la razón por la que muchas arquitecturas de poco tráfico
salen caras sin que nadie lo note. Solemos calcular el costo al final, cuando el diseño
ya está cerrado. Pero el costo merece el mismo peso que la latencia, la disponibilidad
o la seguridad, y lo que más importa no es cuánto es, sino *de qué está hecho*.

La distinción clave es entre **costo fijo y costo marginal**. El fijo se paga por
existir, haya carga o no. El marginal crece con el uso. Cuando la escala es cero, el
fijo lo domina todo. Y un blog nuevo vive exactamente ahí.

Me lo encontré al decidir cómo servir el sitio desde GCP. La ruta "nativa" era un
bucket de Cloud Storage con Cloud CDN delante. El detalle es que Cloud Storage no sirve
HTTPS con dominio propio por sí solo, así que Cloud CDN exige un HTTPS Load Balancer. Y
ese balanceador cuesta alrededor de **18 USD al mes, fijos**: con tráfico o sin él, lo
lea alguien o no lo lea nadie. En un sitio que entrega HTML estático a un puñado de
personas, ese único componente era cerca del 96 % de la factura. Almacenamiento y
egreso eran centavos.

La primera corrección fue separar el origen del borde. El bucket se quedaba solo como
origen, que es la parte barata, y Cloudflare en su plan gratuito se encargaba del CDN,
el DNS, el TLS y de paso la analítica. Tres proveedores, cero costo fijo. La
comparación no dejaba mucho que discutir:

| Escala (egreso/mes) | Cloud CDN + Load Balancer | Cloud Storage + Cloudflare Free |
|---|---|---|
| ~10 GB (miles de visitas) | ~19 USD | ~0,12 USD |
| ~100 GB (~100k visitas) | ~26 USD | ~1 USD |
| ~1 TB (~1M visitas) | ~98 USD | ~6–12 USD |

Que la opción barata gane cuando no hay tráfico era de esperarse. Lo que sorprende es
que la diferencia **crece** a medida que sube el tráfico. La intuición dice "lo gratis
se satura y al final terminas pagando más". Con contenido estático no pasa: el plan
gratuito de Cloudflare no cobra el ancho de banda y casi todo se sirve desde su caché,
así que lo único que crece es el poco egreso del origen. La ruta nativa, en cambio,
sigue sumando egreso encima de sus 18 dólares de piso. Para que el balanceador empiece
a tener sentido haría falta servir cientos de gigas al mes de forma sostenida. Un blog
personal no llega ahí en años, si es que llega.

El error tiene nombre: diseñar para el tráfico que uno *sueña* tener y no para el que
*tiene*. GCP no es una mala nube; su modelo de costos asume escala y castiga a quien la
usa por debajo de ese supuesto. Comprar capacidad de escala que no se va a usar es
pagar por una opción que nadie va a ejercer.

## Cuando la factura llega a cero, empieza a cobrar la complejidad

Con eso el gasto mensual quedó prácticamente en cero, y ahí cometí justo el error
contra el que advierte este artículo: di la pregunta por cerrada porque el número de la
factura se veía bien. Pero el dinero es solo una de las monedas en las que se paga la
complejidad. Cuando esa moneda llega a cero, las otras pasan a mandar.

El stack Cloud Storage + Cloudflare costaba casi nada en dólares y bastante en otra
cosa: **piezas móviles**. Eran tres proveedores (almacenamiento, CDN y registrador del
dominio) cosidos a mano. El pipeline tenía que autenticarse contra GCP con una cuenta
de servicio, sincronizar archivos, aplicar cabeceras de caché en tres pasadas según el
tipo de archivo y, al final, purgar Cloudflare para que no siguiera sirviendo HTML
viejo. Cuatro secretos en el CI: `GCP_SA_KEY`, `GCS_BUCKET`, `CLOUDFLARE_ZONE_ID` y
`CLOUDFLARE_API_TOKEN`. Media docena de ajustes (permisos del bucket, acceso público,
modo de cifrado, reglas de caché), cada uno un lugar donde algo puede quedar mal
puesto. Un ejemplo concreto: el modo SSL "Flexible" de Cloudflare cifra entre el
visitante y el borde, pero del borde al origen viaja en claro, mientras el usuario ve
su candado muy tranquilo. Es muy fácil dejarlo así sin darse cuenta.

Nada de eso costaba dinero, y aun así todo eso era costo. Para un blog estático, con un
autor y sin tráfico, era desproporcionado. La pregunta ya no era "¿cómo lo abarato?"
sino "¿cuántas piezas justifica servir unos cuantos archivos HTML?".

La respuesta me obligó a volver a aquella restricción del principio: desplegar en GCP.
Mirada con calma, no se sostenía. El requerimiento nunca pidió un proveedor; la
restricción estaba ahí para que yo tuviera infraestructura que documentar. Y lo que
vale la pena documentar no es la configuración de un bucket, sino el razonamiento sobre
cuánta arquitectura hace falta. Ese razonamiento se demuestra mejor eligiendo lo más
simple que funciona, y explicando por qué, que armando infraestructura por el gusto de
armarla. Así que la quité. Era sobre-especificación disfrazada de rigor.

Sin esa restricción, la respuesta estaba a la vista, literalmente en el mismo sitio
donde ya vivía el código. GitHub Pages hace hosting estático con CDN, TLS y dominio
propio, gratis para un repositorio público. Build, hosting, borde, certificado y
dominio pasaron a **un solo proveedor, el mismo donde ya estaba el contenido, y sin un
solo secreto**: el despliegue se autentica con un token efímero que emite el propio
workflow (OIDC). El pipeline pasó de seis pasos, con lógica de caché y purga manual, a
un build y un deploy con acciones estándar. La estrategia de caché dejó de ser problema
mío.

Ojo, la primera arquitectura no fue un error de cálculo. Era correcta frente a las
opciones que comparé en ese momento; simplemente GitHub Pages no estaba en la lista. El
error habría sido quedarme en ella por inercia después de ver algo más proporcional.
Bajar el costo en dólares fue la mitad del trabajo. Bajar la complejidad fue la otra
mitad, y es la que más fácil se olvida.

## Diseñar para poder cambiar de opinión

Aquí el artículo se muerde la cola, en el buen sentido. El segundo principio que
atraviesa el proyecto es la **reversibilidad**: que cambiar una decisión más adelante
salga barato. Y la migración que acabo de contar es la prueba.

La arquitectura que quedó separa responsabilidades en capas que no dependen de las
entrañas de las demás:

```
Autor (localhost, editor local)
   │ git push
   ▼
GitHub Actions ──build Hugo──► GitHub Pages (hosting + CDN + TLS + dominio)
                                    │
                                    ▼
                                Visitante
```

Contenido en git, build en CI, hosting y distribución en Pages. ¿Qué hizo falta para
pasar de tres proveedores a uno? Cambiar el paso de despliegue del pipeline. Ningún
artículo modificado, ninguna imagen movida, ni una línea de configuración de Hugo que
dependiera del proveedor. El contenido nunca estuvo amarrado al hosting: vivía en git,
que es la única capa cuya permanencia de verdad importa.

Eso sí, hay una lección incómoda. En la arquitectura anterior yo había invertido a
propósito en separar origen y borde, para poder cambiar uno sin tocar el otro. Esa
flexibilidad concreta nunca la usé. La que sí importó fue otra: separar el *contenido*
de la *infraestructura*. Pagué por dos grados de libertad y usé uno. No toda la
reversibilidad que uno diseña termina siendo la que necesita, y diseñar para cualquier
cambio posible es sobre-ingeniería con otro nombre. La habilidad está en identificar el
eje de cambio probable y poner la costura justo ahí. Por eso cambiar de nube completa
me tomó una tarde y no una reescritura.

La misma lógica aplicó a decisiones más pequeñas. ¿Activar versionado de objetos en el
bucket para poder revertir un deploy malo? No hacía falta: git ya es la fuente de
verdad y la herramienta de reversión. Un `git revert` y un `push` reconstruyen
producción en un par de minutos. Duplicar esa capacidad en otra capa era pagar
almacenamiento y complejidad por algo que ya tenía gratis. La reversibilidad se ubica
una vez, en la capa correcta, no en todas.

El editor sigue la misma idea. Decap CMS corre en modo local: lo abro en `localhost`,
escribo, y lo que produce son archivos Markdown en el disco, que luego van a git como
cualquier otro cambio. La herramienta que produce el contenido y la infraestructura que
lo sirve no saben nada la una de la otra.

## Seguridad por ausencia

Un sitio estático no solo es más barato y más rápido. También es más seguro, y no
porque alguien lo haya endurecido, sino porque le falta una categoría entera de cosas
atacables: no hay servidor de aplicación que parchear, ni proceso que reiniciar a las
tres de la mañana, ni base de datos expuesta, ni dependencias envejeciendo en
producción. La mejor defensa contra las vulnerabilidades de un componente es no tener
ese componente.

La migración sumó algo en un frente que se suele ignorar: la superficie de
*configuración*. Con tres proveedores había tres consolas, tres esquemas de permisos y
tres maneras distintas de equivocarse: una cuenta de servicio con más alcance del
necesario, un bucket mal acotado, un modo de cifrado flojo, un token de API guardado
como secreto. Cada secreto es algo que se puede filtrar. Con un solo proveedor y un
despliegue sin secretos, esa superficie no queda endurecida; desaparece. No hay
credencial de larga vida que rotar ni que se pueda fugar, porque no existe. La
configuración más segura es la que nunca hubo que hacer.

## Dejar para después lo que puede esperar

Otro principio tiene que ver con el tiempo. No todas las decisiones hay que tomarlas
hoy, y forzar las que pueden esperar es otra forma de sobre-ingeniería. La idea es
aplazar cada decisión hasta el último momento responsable, pero dejando listo el
camino para cuando toque. Es pensar en opciones reales: no se paga por una capacidad
hasta que el requerimiento la pide, pero tampoco se cierra la puerta.

La analítica es el mejor ejemplo. Con Cloudflare venía una analítica básica incluida;
GitHub Pages no trae ninguna. Podría verse como una pérdida, pero con tráfico nulo un
panel de métricas responde una pregunta que nadie está haciendo. Así que arranqué sin
analítica. El camino está trazado, no recorrido: cuando haya volumen que medir, entra
una herramienta respetuosa de la privacidad, y solo si algún día necesito embudos o
exportar datos a un *data warehouse* consideraré algo más pesado. Cada paso lo tiene
que justificar un requerimiento que hoy no existe. Documento la ruta para no tener que
rediseñar después, pero no la construyo hasta que haya alguien que la transite.

## Escala no es lo mismo que naturaleza

¿Qué rompería esta arquitectura? La respuesta intuitiva, "que crezca el tráfico", es la
equivocada. Ya vimos que la ventaja de costos aumenta con la escala. Un sitio estático
detrás de un CDN aguanta órdenes de magnitud más visitas sin cambiar de forma. Y si
algún día se acercara a los límites blandos de GitHub Pages (del orden de 100 GB de
ancho de banda al mes), mover el sitio a otro host estático sería, otra vez, cambiar el
paso de deploy.

Lo que sí lo rompe es un cambio de **naturaleza**: el día que el blog necesite
comportamiento dinámico de verdad. Comentarios con backend propio, búsqueda del lado
del servidor, membresías, un boletín con autenticación. Ahí deja de ser un sitio
estático y toca repensarlo todo: volver a Ghost o a un monolito, con un costo que pasa
de cero a decenas de dólares al mes.

Distinguir escala de naturaleza es, creo, una de las habilidades más subestimadas en
arquitectura. La escala se resuelve con más de lo mismo; un cambio de naturaleza pide
otro diseño. Confundirlas lleva a construir de más para una escala que nunca llega, o a
subestimar un cambio que sí llegó. Y un detalle importante: la decisión de cruzar esa
frontera es de producto, no de infraestructura. La justifica lo que el blog *tiene que
hacer*, no cuánta gente lo lee.

## Por qué escribo las decisiones

Cada una de estas decisiones quedó documentada con su contexto, las alternativas que
evalué, los argumentos a favor y en contra, y la razón de la elección. Ese formato, el
*Architecture Decision Record* (ADR), tiene fama de burocracia, y entiendo por qué.
Pero es lo que separa un sistema cuyas decisiones se pueden auditar de uno cuyo diseño
es un montón de accidentes que nadie recuerda haber elegido. El código dice *qué* se
hizo. El ADR dice *por qué*, qué se descartó y a cambio de qué. Si te interesa ver los
de este blog, están todos en [el repositorio](https://github.com/hernandavidc/blog/tree/main/decisions).

Donde más valen es cuando una decisión se revierte. Este proyecto se contradijo dos
veces: de Ghost a estático, y de tres proveedores a uno. No lo escondo; son las partes
más instructivas de toda la historia. Un ADR que dice "elegí esto, después vi que
aquello era más proporcional, y aquí está el porqué de ambos" vale mucho más que uno
que finge que la primera decisión fue la definitiva. Por eso las decisiones retiradas
no se borran: se quedan como registro de lo que era razonable con la información de ese
momento.

Que este blog documente su propia construcción tampoco es casualidad. Me parecía
coherente que el primer contenido de un sistema diseñado con criterio de
proporcionalidad fuera, justamente, la defensa de ese criterio, con las correcciones de
rumbo incluidas.

## Lo que queda cuando quitas el blog

Nada de esto es realmente sobre blogs. El blog es la excusa. Lo que se traslada a
cualquier sistema, desde un sitio estático hasta una plataforma con millones de
peticiones, cabe en una frase:

> La arquitectura es el arte de gastar la menor complejidad y el menor costo que
> satisfacen el requerimiento real, manteniendo barato el cambiar de opinión.

Gastar de más en capacidad, en abstracciones o en infraestructura que el requerimiento
no pide no es rigor. Y "gastar de más" no se mide solo en dinero: un stack gratuito con
cinco piezas móviles de sobra también es desperdicio, solo que la factura no lo delata.
El buen ingeniero no es el que construye lo más sofisticado que sabe, sino el que
construye lo más simple que el problema aguanta y deja las puertas abiertas para cuando
el problema cambie. La prueba de que las dejó bien puestas llega el día en que cambia
de opinión y descubre que le cuesta una tarde.

A mí me costó una tarde. Y 18 dólares al mes que nunca llegué a pagar.
