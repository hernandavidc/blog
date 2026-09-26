---
title: "Arquitectura Orientada a Servicios: Dispatcher y Broker como patrones de comunicación"
date: 2026-09-26
draft: false
description: "Cómo SOA organiza las capacidades de negocio de un sistema distribuido, y cómo los patrones Client-Server-Dispatcher y Broker resuelven el enrutamiento, la comunicación asíncrona y el desacoplamiento entre servicios."
tags: ["arquitectura", "sistemas-distribuidos", "soa", "mensajería"]
---

Cuando un sistema crece, llega un momento en que la pregunta deja de ser "¿qué
framework uso?" y pasa a ser otra más difícil: *¿cómo organizo lo que el negocio sabe
hacer, y cómo se van a hablar las piezas entre sí?* Elegir mal ahí sale caro, porque
ese error no vive en un archivo: vive en la forma de todo el sistema.

Para esa pregunta hay tres ideas que aparecen juntas una y otra vez: la **Arquitectura
Orientada a Servicios** (SOA), el patrón **Client-Server-Dispatcher** y el patrón
**Broker**. En este artículo las recorro una por una, con ejemplos que podrías llevar a
un clúster real, y con lo que cada una aporta y cobra.

Antes de empezar, una aclaración que ahorra muchas discusiones: las tres no compiten
entre sí. Viven en niveles distintos. Una analogía que me ayuda a explicarlo es una
notaría:

- **SOA** decide qué ventanillas existen y qué trámite atiende cada una. Es la forma de
  organizar el negocio.
- **El dispatcher** es la persona de la entrada que te pregunta a qué vienes y te
  manda a la ventanilla correcta. Tú esperas la respuesta.
- **El broker** es el casillero donde dejas un sobre. Te vas, y quien lo necesite lo
  recoge cuando pueda.

Para aterrizarlo, voy a usar el mismo escenario en todo el artículo. **Supongamos una
plataforma de comercio electrónico** con app web, app móvil e integraciones de
terceros. Maneja usuarios, pedidos, pagos y notificaciones, recibe picos fuertes en
fechas como el Black Friday, y la desarrollan varios equipos en paralelo. Es justo el
tipo de sistema donde estas tres ideas brillan.

## Service-Oriented Architecture (SOA)

### Definición y características

SOA es un estilo arquitectónico que organiza una aplicación como un conjunto de
servicios. Cada servicio expone una capacidad de negocio mediante un **contrato
estable** (una API REST, gRPC o SOAP/WSDL) que oculta su implementación, de modo que
distintos consumidores pueden usarlo sin depender de su tecnología, su lenguaje o su
plataforma. El [modelo de referencia de OASIS](https://docs.oasis-open.org/soa-rm/v1.0/soa-rm.html)
lo define como un marco abstracto, y eso es importante: SOA no está atada a ninguna
tecnología en particular.

![Representación conceptual de SOA: consumidores que acceden a capacidades de negocio a través de contratos de servicio](soa-conceptual.png "Figura 1. Los consumidores acceden a capacidades de negocio mediante contratos; cada servicio encapsula su lógica y sus datos.")

Sus principios fundamentales son cuatro:

- **Autonomía.** Cada servicio controla su propia lógica y sus propios datos.
- **Composabilidad.** Los servicios se combinan para formar procesos más grandes, ya
  sea por **orquestación** (un coordinador dirige el flujo) o por **coreografía** (cada
  servicio reacciona a eventos, sin coordinador central).
- **Interoperabilidad.** Servicios escritos en tecnologías distintas se entienden
  gracias al contrato.
- **Reutilización.** Una misma capacidad la consumen muchos clientes: la web, la app
  móvil, un socio externo.

En nuestra plataforma, eso se traduce en servicios como `user-service`,
`order-service`, `payment-service` y `notification-service`. Cada uno es dueño de una
parte del negocio, y ninguno mete la mano en la base de datos de otro.

### Implementación en microservicios

Hoy lo más común es llevar SOA a la práctica con microservicios desplegados en
contenedores, con un API Gateway en la entrada, descubrimiento de servicios y, a veces,
un service mesh. Conviene tener clara la relación: los microservicios son *una* forma
de implementar SOA, no la única. Kubernetes no hace que algo sea SOA; lo que lo hace
SOA es que cada capacidad tenga un contrato explícito y un dueño claro.

Así se vería el servicio de usuarios en Kubernetes:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: user-service
spec:
  replicas: 3
  selector:
    matchLabels: { app: user-service, version: v1 }
  template:
    metadata:
      labels: { app: user-service, version: v1 }
    spec:
      containers:
      - name: user-service
        image: registry.example.com/user-service:1.4.2
        ports:
        - containerPort: 3000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef: { name: user-db, key: url }
        readinessProbe:
          httpGet: { path: /health, port: 3000 }
        resources:
          requests: { cpu: 100m, memory: 128Mi }
```

Y como cada servicio es independiente, cada uno escala según su propia demanda. En
Black Friday el servicio de pedidos puede crecer a veinte réplicas mientras el de
usuarios se queda en tres:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: order-service
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: order-service }
  minReplicas: 3
  maxReplicas: 20
  metrics:
  - type: Resource
    resource:
      name: cpu
      target: { type: Utilization, averageUtilization: 70 }
```

Para la tolerancia a fallos entre servicios se suman patrones como el **circuit
breaker** (Resilience4j en Java, o las políticas de outlier detection del propio mesh):
si el servicio de pagos empieza a fallar, el resto deja de insistirle y degrada con
elegancia en lugar de caerse en cadena.

### ¿Por qué este ejemplo representa SOA?

**1. Autonomía del servicio.** El `user-service` tiene su propia imagen versionada, su
propia configuración y su propio almacén de datos (el `DATABASE_URL` apunta a una base
que solo él usa). Se puede desplegar, actualizar y escalar sin pedirle permiso a nadie.

**2. Encapsulación de responsabilidades.** Todo lo que tiene que ver con usuarios vive
ahí, detrás de una API. Quien lo consume no sabe, ni necesita saber, si por dentro hay
Node.js, PostgreSQL o lo que sea.

**3. Desacoplamiento.** No hay direcciones quemadas en el código de otros servicios:
lo encuentran por nombre, a través del DNS del clúster. Los demás consumen sus
capacidades solo a través del contrato.

**4. Diseño stateless.** Ninguna réplica guarda información propia; el estado está en
la base de datos. Eso hace que cualquier réplica pueda atender cualquier petición, sin
afinidad de sesión, y que Kubernetes pueda crear o destruir instancias (escalar y
desescalar) sin perder nada. Es lo que hace seguras esas `replicas: 3` y el autoscaler.

### Ventajas

- **Escalabilidad granular.** Cada servicio escala según su propia demanda. Pagas
  capacidad donde se necesita, no en todo el sistema.
- **Resiliencia por aislamiento.** Si falla el servicio de notificaciones, los usuarios
  siguen comprando. Una falla no tumba toda la plataforma.
- **Tecnología adecuada para cada problema.** Un servicio puede estar en Go porque
  necesita rendimiento y otro en Python porque ahí está el equipo de datos.
- **Desarrollo en paralelo.** Cada equipo es dueño de sus servicios y despliega a su
  ritmo, sin esperar un release conjunto.
- **Reutilización real.** La web, la app y los socios externos consumen la misma
  capacidad, con las mismas reglas.
- **Evolución independiente.** Mientras el contrato se respete, un servicio se puede
  reescribir por completo sin que sus consumidores se enteren.

### Desventajas

- **Complejidad operacional.** Muchos servicios significan muchos despliegues,
  pipelines, alertas y versiones que coordinar.
- **Consistencia de datos.** Una transacción que antes era un `COMMIT` ahora cruza
  varios servicios, y hay que recurrir a patrones como Saga.
- **Latencia de red.** Cada llamada entre servicios cruza la red, algo que dentro de
  un monolito era una llamada a función.
- **Depuración distribuida.** Seguir un error entre cinco servicios exige trazabilidad
  distribuida (OpenTelemetry, por ejemplo) desde el primer día.

### Casos de uso ideales

SOA vale la pena cuando el sistema deja de ser una aplicación aislada y empieza a
comportarse como un **ecosistema de capacidades de negocio**, donde varios dominios
tienen que evolucionar, escalar e integrarse sin depender rígidamente unos de otros.

Supongamos, por ejemplo, que nuestra plataforma quiere abrir su catálogo y su sistema
de pedidos a vendedores externos. Con SOA, eso significa exponer contratos que ya
existen. Sin SOA, significa desenredar un monolito para descubrir dónde termina
"pedidos" y dónde empieza "inventario".

En resumen, SOA encaja en:

- Sistemas empresariales con múltiples dominios de negocio.
- Organizaciones con varios equipos que necesitan autonomía.
- Aplicaciones donde cada componente tiene una carga muy distinta.
- Sistemas de alta disponibilidad donde una falla parcial es aceptable, pero una
  caída total no.

### Cuándo NO usar SOA

- Aplicaciones pequeñas, donde la complejidad de distribuir no se paga sola.
- Equipos pequeños que no pueden sostener la operación de muchos servicios.
- Sistemas de latencia ultra baja, donde cada salto de red cuenta.
- Dominios con transacciones fuertemente consistentes que cruzan muchas capacidades.

## Client-Server-Dispatcher

![Diagrama del patrón Client-Server-Dispatcher: clientes web, móvil y externos pasan por autenticación, validación, rate limiting y routing antes de llegar a los servicios de backend](client-server-dispatcher.png "Figura 2. El dispatcher concentra lo transversal y enruta cada petición a su servicio.")

### Definición y características

El patrón Client-Server-Dispatcher pone un componente intermedio (el dispatcher) entre
los clientes y los servidores. El cliente no sabe dónde vive cada servicio: le habla
al dispatcher, y el dispatcher decide a dónde va cada petición. Es especialmente útil
cuando se necesita enrutamiento inteligente, balanceo de carga o transformación de
mensajes.

Sus componentes son tres:

- **Cliente:** inicia las peticiones.
- **Dispatcher:** recibe, aplica reglas y enruta.
- **Servidor:** procesa la petición específica.

En arquitecturas modernas, este rol casi siempre lo cumple un **API Gateway** o un
**service mesh**.

### Implementación en microservicios

Con Istio, el dispatcher se declara. El `VirtualService` define las reglas de
enrutamiento para el tráfico que entra por el gateway público:

```yaml
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: api
spec:
  hosts: ["api.tienda.example.com"]
  gateways: ["public-gateway"]
  http:
  - match:
    - uri: { prefix: /users }
    route:
    - destination: { host: user-service, subset: v1 }
      weight: 90
    - destination: { host: user-service, subset: v2 }
      weight: 10
  - match:
    - uri: { prefix: /orders }
    route:
    - destination: { host: order-service }
```

Y la `DestinationRule` le dice qué pods son `v1` y cuáles `v2`, usando las etiquetas
del Deployment:

```yaml
apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata:
  name: user-service
spec:
  host: user-service
  subsets:
  - name: v1
    labels: { version: v1 }
  - name: v2
    labels: { version: v2 }
```

### ¿Por qué este ejemplo representa Client-Server-Dispatcher?

**1. Hay un dispatcher centralizado.** Todas las peticiones externas entran por el
mismo punto, y una sola configuración decide a dónde va cada una. Los clientes no
conocen la topología interna.

**2. Enruta por contenido.** Mira la ruta de la petición y decide:

```text
GET /users/123       → prefijo /users   → user-service
POST /orders/create  → prefijo /orders  → order-service
```

![Diagrama de secuencia: el cliente envía POST /users/register al dispatcher, que analiza la URI, consulta sus reglas de routing, reenvía al user-service y devuelve la respuesta](dispatcher-flujo.png "Figura 3. Flujo de una petición a través del dispatcher.")

**3. Controla el tráfico entre versiones.** Ese `weight: 90 / 10` es un despliegue
canario: el 10 % de los usuarios prueba la versión nueva del servicio de usuarios. Si
las métricas se ven bien, se sube al 50 % y luego al 100 %. Si algo se rompe, se vuelve
a 0 % cambiando un número, sin redesplegar nada.

```text
GET /users/profile
  → 90 % a user-service v1 (estable)
  → 10 % a user-service v2 (nueva versión)
```

### Ventajas

- **Lo transversal en un solo lugar.** Autenticación, autorización, rate limiting y
  logging se resuelven una vez en el dispatcher, no en cada servicio.
- **Enrutamiento inteligente.** Por ruta, por encabezado, por versión, por tenant o
  por región.
- **Despliegues seguros.** Canarios, blue-green y pruebas A/B se vuelven un cambio de
  configuración.
- **Transformación de protocolos.** El cliente habla HTTP/JSON y el servicio interno
  habla gRPC; el dispatcher traduce.
- **Observabilidad centralizada.** Un solo punto donde medir latencia, errores y
  volumen de todo lo que entra.
- **Libertad para reorganizar el backend.** Puedes partir, fusionar o mover servicios
  sin que los clientes se enteren, porque ellos solo conocen al dispatcher.

### Desventajas

- **Punto crítico de disponibilidad.** Si el dispatcher cae, cae la entrada a todo el
  sistema. Por eso se despliega replicado y sin estado detrás de un balanceador; así
  deja de ser un punto único de falla, pero sigue siendo el componente que más
  cuidado exige.
- **Un salto adicional.** Cada petición pasa por un intermediario más, con su latencia.
- **Riesgo del gateway que todo lo sabe.** Si se deja, la lógica de negocio se va
  colando en el dispatcher, regla por regla, hasta que nadie se atreve a tocarlo. El
  dispatcher enruta y aplica políticas; las reglas de negocio viven en los servicios.
- **Sobrecarga operativa.** Es un componente crítico más que desplegar, parchear,
  versionar y monitorear. En sistemas grandes suele necesitar un equipo dedicado a
  soportarlo, con el costo organizativo que eso implica.

### Casos de uso ideales

- API Gateways en arquitecturas de microservicios.
- Modernización gradual de sistemas legacy: el dispatcher manda algunas rutas al
  servicio nuevo y el resto al sistema viejo, hasta que el viejo se puede apagar (el
  patrón *strangler fig*).
- Aplicaciones multi-tenant con enrutamiento por cliente.
- Sistemas con requisitos complejos de autenticación y autorización.

### Cuándo NO usar Client-Server-Dispatcher

- Sistemas donde cada microsegundo cuenta, como el trading de alta frecuencia.
- Sistemas simples, con un solo backend, donde la capa extra no aporta.
- Arquitecturas peer-to-peer, donde la intermediación es justamente lo que se quiere
  evitar.

## Broker

![Diagrama del patrón Broker: productores publican eventos en un broker que los enruta a colas de distintos consumidores](broker.png "Figura 4. El broker desacopla a quien produce un evento de quienes lo consumen.")

### Definición y características

El patrón Broker también pone un intermediario, pero con otra promesa. El que produce
un mensaje y el que lo consume no necesitan conocerse, ni estar activos al mismo
tiempo. El productor publica, el broker guarda y enruta, y cada consumidor procesa a su
propio ritmo. A diferencia del dispatcher, que atiende peticiones que esperan
respuesta, el broker está pensado para la comunicación **asíncrona**.

Sus características clave:

- **Desacoplamiento temporal.** Productores y consumidores no necesitan estar activos a
  la vez.
- **Persistencia de mensajes.** Los mensajes se guardan hasta que alguien los procese.
- **Enrutamiento flexible.** Por tópico, por patrón o por contenido.
- **Escalabilidad horizontal.** Varios nodos del broker trabajan como un clúster, y
  cada tipo de consumidor escala por separado.

### Implementación en microservicios

Para operar RabbitMQ en Kubernetes, lo más sano es usar su operador oficial, que se
encarga del clúster, la persistencia y las actualizaciones. Con tres nodos, el broker
tolera la caída de uno sin perder mensajes:

```yaml
apiVersion: rabbitmq.com/v1beta1
kind: RabbitmqCluster
metadata:
  name: events-broker
spec:
  replicas: 3
  persistence:
    storage: 20Gi
  resources:
    requests: { cpu: 500m, memory: 1Gi }
```

El `user-service` publica un evento cada vez que alguien se registra. Fíjate en tres
detalles: el exchange se declara como durable, el mensaje se marca como persistente y
el productor pide confirmación al broker. Sin eso, un reinicio del broker podría
llevarse mensajes que aún no se habían entregado.

```python
import json
import uuid
from datetime import datetime, timezone

import pika

connection = pika.BlockingConnection(pika.ConnectionParameters("events-broker"))
channel = connection.channel()
channel.exchange_declare(exchange="events", exchange_type="topic", durable=True)
channel.confirm_delivery()


def publish_event(event_type: str, payload: dict) -> None:
    event = {
        "event_id": str(uuid.uuid4()),
        "event_type": event_type,
        "payload": payload,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "service_id": "user-service",
    }
    channel.basic_publish(
        exchange="events",
        routing_key=event_type,
        body=json.dumps(event),
        properties=pika.BasicProperties(delivery_mode=2),  # persistente
    )


publish_event("user.registered", {"user_id": 123, "email": "ana@example.com"})
```

Del otro lado, el `notification-service` tiene su propia cola, suscrita a ese tipo de
evento. Usa una *quorum queue*, que se replica entre los nodos del clúster, y solo
confirma el mensaje cuando ya lo procesó:

```python
channel.queue_declare(
    queue="notifications.user-registered",
    durable=True,
    arguments={"x-queue-type": "quorum"},
)
channel.queue_bind(
    exchange="events",
    queue="notifications.user-registered",
    routing_key="user.registered",
)
channel.basic_qos(prefetch_count=10)


def handle(ch, method, properties, body):
    event = json.loads(body)
    if not already_processed(event["event_id"]):  # el mismo mensaje puede llegar dos veces
        send_welcome_email(event["payload"]["email"])
        mark_processed(event["event_id"])
    ch.basic_ack(delivery_tag=method.delivery_tag)


channel.basic_consume(queue="notifications.user-registered", on_message_callback=handle)
channel.start_consuming()
```

### ¿Por qué este ejemplo representa Broker?

Porque hay un intermediario explícito entre quien produce eventos y quien los consume.
El `user-service` no llama al servicio de notificaciones: publica un evento en
RabbitMQ y sigue con su vida. El broker lo recibe, lo guarda, lo enruta según su
`routing_key` y lo entrega a las colas interesadas. En el modelo de RabbitMQ, los
productores publican en *exchanges* y estos distribuyen los mensajes a las colas según
reglas de enrutamiento. Es publish-subscribe en su forma más directa.

La consecuencia más valiosa se ve cuando el negocio crece. Supongamos que mañana, al
registrarse un usuario, además del correo de bienvenida hay que registrar el evento en
analítica, dejar una traza de auditoría y asignarle un cupón de bienvenida. Con un broker, cada uno de esos equipos
crea su propia cola suscrita a `user.registered`. **El `user-service` no cambia ni una
línea.** Eventos como `user.registered`, `order.placed` o `payment.confirmed` se vuelven
la columna vertebral de la plataforma, y el broker no solo transporta mensajes: permite
que los servicios evolucionen sin depender directamente unos de otros.

### Ventajas

- **Desacoplamiento fuerte.** Productores y consumidores no se conocen. Agregar un
  consumidor nuevo no toca al productor.
- **Absorción de picos.** En Black Friday, los pedidos entran a la velocidad de los
  clientes y se procesan a la velocidad que los servicios aguanten. La cola hace de
  amortiguador.
- **Tolerancia a fallos.** Si el servicio de notificaciones está caído una hora, los
  mensajes lo esperan en su cola. Cuando vuelve, se pone al día.
- **Escalado por consumidor.** Si una cola crece, se suman réplicas de ese consumidor y
  solo de ese.
- **Patrones de comunicación flexibles.** Publish-subscribe, colas de trabajo,
  request-reply y enrutamiento por tópicos con la misma infraestructura.
- **Auditoría y replay, con la herramienta adecuada.** Una cola clásica de RabbitMQ
  borra el mensaje cuando se confirma. Si necesitas conservar el historial para
  auditarlo o reprocesarlo, eso lo dan Kafka o RabbitMQ Streams, y es la base de
  arquitecturas como *event sourcing*.

### Desventajas

- **Consistencia eventual.** Entre que se publica un evento y se procesa pasa un
  tiempo, y durante ese tiempo el sistema "no está de acuerdo" consigo mismo. El diseño
  tiene que contar con eso.
- **Mensajes duplicados.** La entrega típica es *al menos una vez*, así que cada
  consumidor tiene que ser idempotente, como el `already_processed` del ejemplo.
- **Depuración compleja.** Seguir un flujo asíncrono entre varios consumidores exige
  trazabilidad: un identificador de correlación que viaje con cada evento.
- **Operación especializada.** Un broker es un sistema con estado: discos, réplicas,
  monitoreo de colas y alguien que sepa qué hacer cuando una cola crece sin control.

### Casos de uso ideales

- Arquitecturas orientadas a eventos con microservicios.
- Sistemas de alta disponibilidad que necesitan tolerar la caída de componentes.
- IoT, con miles de dispositivos generando eventos.
- Procesamiento de datos casi en tiempo real.
- Arquitecturas CQRS y event sourcing (con un broker que conserve el historial).

### Cuándo NO usar Broker

- Cuando el negocio exige consistencia inmediata y el usuario necesita la respuesta
  para seguir.
- Aplicaciones simples, donde una llamada directa resuelve el problema.
- Sistemas que requieren latencia predecible, donde la asincronía introduce variación.
- Equipos sin experiencia en sistemas distribuidos que no pueden sostener la operación.

## Consideraciones para arquitectos

Comparar SOA, Client-Server-Dispatcher y Broker exige cuidado, porque no están en el
mismo nivel de abstracción. SOA es el estilo que organiza las capacidades de negocio
como servicios autónomos, reutilizables y gobernados por contratos. Dispatcher y
Broker son patrones de comunicación que se usan *dentro* de ese estilo.

Por eso la decisión no debería plantearse como "SOA vs Dispatcher vs Broker", sino
así: *¿qué capacidades del negocio deben exponerse como servicios, y qué patrón de
comunicación conviene entre ellas?*

En nuestra plataforma de ejemplo, la respuesta usa los tres a la vez:

```text
App web / móvil / socios
        │
        ▼
  API Gateway (dispatcher) ── /users ──► user-service ──┐
        │                 ── /orders ─► order-service ─┤  publican eventos
        │                 ── /payments ► payment-service┤
        │                                               ▼
        │                                 RabbitMQ (broker)
        │                                     │      │       │
        │                                     ▼      ▼       ▼
        │                         notification  analytics  audit
```

Las peticiones que esperan respuesta (ver un pedido, pagar) entran por el dispatcher.
Lo que pasa *como consecuencia* de esas peticiones (notificar, medir, auditar) viaja
por el broker.

### Factores de decisión

**Naturaleza del sistema.** SOA es apropiada cuando hay múltiples dominios de negocio,
integraciones con sistemas externos o capacidades que deben evolucionar de forma
independiente.

**Tipo de comunicación.** Si el cliente necesita una respuesta inmediata, el
dispatcher es el camino: recibe, aplica las políticas y enruta. Si nadie espera la
respuesta, o si varios consumidores deben reaccionar al mismo hecho, el broker encaja
mejor.

**Grado de desacoplamiento.** El dispatcher desacopla a los clientes de la estructura
interna del backend. El broker va más allá: desacopla a los servicios entre sí, porque
ni siquiera se invocan.

**Consistencia y latencia.** Si el proceso requiere consistencia inmediata, conviene la
comunicación síncrona a través de APIs. Si tolera consistencia eventual y se beneficia
de procesamiento diferido, el broker mejora la resiliencia y la escalabilidad.

**Complejidad operacional.** SOA exige gobierno: versionado de contratos,
observabilidad, seguridad entre servicios y disciplina con los límites. El dispatcher
concentra enrutamiento, autenticación y rate limiting, pero hay que cuidar que no se
convierta en el gateway que todo lo sabe. El broker mejora el desacoplamiento y la
tolerancia a fallos, pero trae idempotencia, reintentos, trazabilidad y consistencia
eventual.

| Si necesitas... | Usa... |
|---|---|
| Organizar el negocio en capacidades con dueño y contrato | SOA |
| Un punto de entrada con seguridad, límites y enrutamiento | Dispatcher (API Gateway) |
| Desplegar versiones nuevas con poco riesgo | Dispatcher (canary, blue-green) |
| Que varios servicios reaccionen al mismo hecho | Broker (publish-subscribe) |
| Absorber picos o tolerar caídas de un consumidor | Broker (colas persistentes) |
| Historial de eventos para auditar o reprocesar | Broker con log (Kafka, RabbitMQ Streams) |

## En síntesis

SOA define la estructura del sistema: qué capacidades existen y quién es dueño de
cada una. Dispatcher y Broker definen cómo se hablan esas capacidades: el primero para
lo que necesita respuesta ya, el segundo para lo que puede pasar después y le importa a
varios. Juntos forman una arquitectura que escala por partes, tolera fallas parciales
y deja que cada equipo avance a su ritmo.

El precio también es real: operación, observabilidad y disciplina. Por eso, como
conté en el [artículo sobre arquitectura proporcional]({{< ref "posts/arquitectura-proporcional" >}}),
la pregunta de fondo siempre es cuánta arquitectura justifica el requerimiento. Cuando
el requerimiento es una plataforma con varios dominios, varios equipos y picos de
carga, la respuesta suele parecerse mucho a la de este artículo.
