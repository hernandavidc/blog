# Decisión 006 — CDN y dominio

**Fecha:** 2026-06-03  
**Estado:** Decidido  
**Depende de:** [005 — Hosting GCS](005-hosting-gcs.md)

---

## Contexto

El bucket de GCS sirve archivos estáticos pero no es un CDN. Sin una capa de distribución, todos los requests van directamente al bucket en la región donde fue creado. Para un blog de tráfico bajo esto es funcional, pero un CDN añade:

- Menor latencia para visitantes fuera de la región del bucket.
- Reducción de egress desde GCS (el CDN cachea, GCS solo sirve misses).
- HTTPS con dominio propio.
- Protección básica contra picos de tráfico.

La decisión de CDN y la de SSL (007) están acopladas: la mayoría de los CDN gestionan el certificado. Se documentan por separado para claridad pero se deciden en conjunto.

---

## Opciones evaluadas

### Opción A — Cloud CDN (GCP nativo)

Cloud CDN es el servicio de distribución de contenido de GCP. Se integra directamente con GCS a través de un **HTTPS Load Balancer** — no existe forma de conectar Cloud CDN a un bucket sin el Load Balancer intermedio.

**Arquitectura requerida:**

```
Internet → Cloud Load Balancer (HTTPS) → Cloud CDN → GCS Bucket
```

**Costo:**

| Componente | Costo mensual estimado |
|---|---|
| HTTPS Load Balancer (forwarding rule) | ~$18/mes fijo |
| Egress CDN → usuario (primeros 10 TB) | $0.08/GB |
| Egress GCS → CDN (cache miss) | $0.12/GB |
| Certificado SSL gestionado | Gratis |

El Load Balancer tiene un costo fijo de ~$0.025/hora independientemente del tráfico. Para un blog con tráfico mínimo, este costo no se amortiza en ningún escenario razonable.

**Costo real para este proyecto:** ~$18–20/mes solo por tener el Load Balancer encendido, antes de contar un solo byte de tráfico.

| Criterio | Evaluación |
|---|---|
| Costo fijo mensual | ~$18 (Load Balancer) |
| Integración con GCS | Nativa pero requiere LB |
| SSL gestionado | Sí |
| Dominio propio | Sí |
| PoPs globales | Sí |
| Complejidad de setup | Alta (LB, backend bucket, URL map, SSL cert) |

**Argumentos a favor:**
- Todo dentro de GCP — una sola consola, una sola factura.
- Integración nativa con Cloud Monitoring y Cloud Logging.
- Si el proyecto escala y el tráfico justifica el LB, ya está configurado.

**Argumentos en contra:**
- El costo fijo del Load Balancer (~$18/mes) supera el costo total de las demás opciones combinadas.
- Para tráfico bajo, pagar $18/mes por infraestructura de CDN es una decisión que no pasa ningún análisis costo-beneficio.
- La configuración es significativamente más compleja: backend bucket, URL map, target HTTPS proxy, forwarding rule, SSL certificate — cinco recursos de GCP para servir HTML estático.

**Descartada por costo.** Cloud CDN es la opción correcta cuando el volumen de tráfico justifica el Load Balancer (~18/mes de break-even). Para tráfico inicial bajo o nulo, no lo justifica.

---

### Opción B — Cloudflare (free tier)

Cloudflare actúa como proxy inverso entre el visitante y GCS. El DNS del dominio apunta a Cloudflare, que sirve el contenido desde su red de PoPs globales. GCS solo recibe requests de Cloudflare cuando hay un cache miss.

**Arquitectura:**

```
Internet → Cloudflare CDN (proxy) → GCS Bucket
                                    (solo en cache miss)
```

**Costo:**

| Componente | Costo mensual |
|---|---|
| Cloudflare CDN | Gratis |
| Cloudflare DNS | Gratis |
| SSL (certificado gestionado por Cloudflare) | Gratis |
| Egress GCS → Cloudflare (cache miss) | ~$0.01–0.12/GB según región |
| Dominio (.com/.dev/etc) | ~$10–15/año (registrar externo) |

Para un blog con tráfico bajo, el egress desde GCS hacia Cloudflare en cache misses es prácticamente cero. El único costo real es el dominio.

| Criterio | Evaluación |
|---|---|
| Costo fijo mensual | $0 (excl. dominio) |
| Integración con GCS | Indirecta — Cloudflare apunta al bucket como origen |
| SSL gestionado | Sí — Universal SSL gratuito |
| Dominio propio | Sí |
| PoPs globales | Sí — más de 300 ubicaciones |
| Complejidad de setup | Baja — cambiar nameservers + una regla de caché |

**Argumentos a favor:**
- Costo cero en la capa de CDN y SSL.
- Setup en ~30 minutos: registrar dominio → apuntar nameservers a Cloudflare → crear registro CNAME al bucket → activar proxy.
- Cloudflare Free incluye DDoS protection, Page Rules básicas y analytics de tráfico (visitas, países, bytes servidos).
- Si en el futuro se migra de GCS a otro origen, solo cambia la dirección de origen en Cloudflare — el dominio y el CDN son independientes del hosting.

**Argumentos en contra:**
- El tráfico pasa por infraestructura de Cloudflare, no queda completamente dentro de GCP.
- Cloudflare Free tiene limitaciones: 3 Page Rules, analytics con retención de 24hs, sin custom SSL.
- Si GCS y Cloudflare están en regiones alejadas, hay latencia en cache misses (mitigable eligiendo una región de GCS cercana geográficamente).

---

### Opción C — Sin CDN (GCS directo)

Servir el sitio directamente desde el bucket de GCS sin intermediario. GCS soporta hosting estático con dominio propio via CNAME al bucket.

**Limitación crítica: GCS no soporta HTTPS con dominio propio sin Load Balancer.**

Un CNAME a `c.storage.googleapis.com` solo funciona en HTTP. Para HTTPS se requiere Cloud CDN + Load Balancer (opción A) o un proxy como Cloudflare (opción B).

**Descartada.** Un blog en 2026 sin HTTPS no es una opción. Los browsers marcan el sitio como inseguro, Google penaliza el SEO y la experiencia de usuario es inaceptable.

---

## Comparativa

| | Cloud CDN | Cloudflare Free | Sin CDN |
|---|---|---|---|
| Costo fijo/mes | ~$18 (LB) | $0 | $0 |
| HTTPS con dominio propio | Sí | Sí | No |
| PoPs globales | Sí | Sí (300+) | No |
| Complejidad de setup | Alta | Baja | — |
| Todo en GCP | Sí | No | Sí |
| Analytics incluido | Cloud Monitoring | Básico (24hs) | No |
| Escalabilidad | Alta | Alta (upgrade pago) | No aplica |

---

## Decisión

**Cloudflare free tier como CDN y gestor de SSL.**

### Razonamiento

1. **El costo fijo del Load Balancer descarta Cloud CDN sin análisis adicional.** $18/mes para un blog de tráfico inicial bajo o nulo no tiene justificación técnica ni económica. La decisión de infraestructura debe ser proporcional al tráfico real, no al tráfico aspiracional.

2. **Cloudflare Free cumple todos los requisitos funcionales:** HTTPS, dominio propio, CDN global, DDoS básico. No hay ninguna funcionalidad que el proyecto necesite hoy y que Cloudflare Free no cubra.

3. **La separación CDN/hosting es una ventaja de diseño.** Cloudflare como capa independiente de GCS significa que se puede cambiar el hosting (GCS por Firebase, por otro bucket, por cualquier cosa) sin tocar el dominio ni el CDN. El acoplamiento menor es mejor.

4. **Ruta de migración clara si escala:** Cloudflare Pro ($20/mes) añade analytics completos, más Page Rules y mejor soporte. Cloud CDN puede adoptarse si el proyecto migra a una arquitectura con Load Balancer por otras razones (múltiples orígenes, routing avanzado).

### Setup resumido

```
1. Registrar dominio en cualquier registrar (Namecheap, Google Domains, Porkbun)
2. Agregar el dominio a Cloudflare (free plan)
3. Cambiar nameservers del registrar a los de Cloudflare
4. Crear registro CNAME:  blog  →  c.storage.googleapis.com
5. Activar proxy (nube naranja) en el registro
6. En Cloudflare SSL/TLS: modo "Full" (cifra Cloudflare ↔ GCS)
7. Crear Page Rule: blog.ejemplo.com/*  →  Cache Level: Cache Everything
```

El modo SSL **Full** es importante: cifra la conexión entre Cloudflare y GCS además de la conexión entre el visitante y Cloudflare. El modo "Flexible" (defecto) solo cifra el primer tramo y envía HTTP a GCS — funcionalmente inseguro aunque el visitante vea el candado.

---

## Próximas decisiones pendientes

- [ ] `007` — SSL: detalles del certificado y configuración de seguridad en Cloudflare.
- [ ] `008` — Observabilidad: Google Analytics vs Plausible.
