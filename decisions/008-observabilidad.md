# Decisión 008 — Observabilidad: analytics y monitoreo

**Fecha:** 2026-06-03  
**Estado:** Decidido  
**Depende de:** [006 — CDN y dominio](006-cdn-dominio.md)

---

## Contexto

Un sitio estático sin servidor no tiene logs de aplicación ni métricas de runtime. La observabilidad se divide en dos capas independientes:

1. **Analytics de visitantes:** qué páginas se leen, de dónde vienen, qué dispositivos usan.
2. **Monitoreo de disponibilidad:** el sitio está arriba o no.

Son problemas distintos con herramientas distintas. Se documentan juntos porque ambos deben decidirse antes del primer deploy.

---

## Capa 1 — Analytics de visitantes

### Opciones evaluadas

#### Google Analytics 4 (GA4)

Herramienta de analytics gratuita de Google. Requiere un script JS en cada página y envía datos de comportamiento a servidores de Google.

| Criterio | Evaluación |
|---|---|
| Costo | Gratuito |
| Precisión de datos | Alta — pero bloqueado por ~40% de usuarios con ad blockers |
| Privacidad | Recolecta datos personales — requiere banner de cookies en la UE (GDPR) |
| Datos del usuario | Van a Google, son de Google |
| Retención de datos | 14 meses por defecto |
| Complejidad | Alta — GA4 tiene curva de aprendizaje significativa |
| Escalabilidad | Muy alta — BigQuery export, Looker Studio, API |

**Argumentos a favor:**
- Gratis, ampliamente conocido, integrado con Google Search Console.
- Si en el futuro el blog crece y se necesita análisis avanzado (funnels, cohortes, exportación a BigQuery), GA4 ya lo soporta.

**Argumentos en contra:**
- El banner de cookies es fricción UX y complejidad legal innecesaria para un blog personal.
- Los ad blockers eliminan hasta el 40% de los datos — la muestra es sesgada hacia usuarios sin bloqueador.
- Los datos pertenecen a Google, no al autor.
- GA4 es considerablemente más complejo que su predecesor (Universal Analytics) para métricas básicas.

#### Plausible Analytics

Herramienta de analytics minimalista centrada en privacidad. Un script de 1KB que no usa cookies, no recolecta datos personales y es compatible con GDPR sin banner.

| Criterio | Evaluación |
|---|---|
| Costo | $9/mes (hasta 10k pageviews) |
| Precisión de datos | Alta — bloqueado por ~5–10% de usuarios (mucho menos que GA4) |
| Privacidad | Sin cookies, sin datos personales, GDPR compliant por diseño |
| Datos del usuario | En servidores de Plausible (EU), exportables en cualquier momento |
| Retención de datos | Indefinida en el plan actual |
| Complejidad | Muy baja — dashboard con 6 métricas claras |
| Escalabilidad | Limitada — no tiene API avanzada, sin BigQuery export |

**Argumentos a favor:**
- Sin banner de cookies — cero fricción legal y UX.
- Los datos son más representativos por el menor bloqueo.
- Dashboard simple: pageviews, visitantes únicos, fuentes, páginas más vistas. Es todo lo que se necesita.
- Self-hosteable en GCP si se quiere costo cero en el futuro (Plausible CE es open-source).

**Argumentos en contra:**
- $9/mes tiene un costo real, aunque bajo.
- Sin exportación avanzada ni integración con BigQuery.

#### Cloudflare Web Analytics

Analytics incluido en el plan Free de Cloudflare. Sin script adicional — Cloudflare lo inyecta en el edge. Sin cookies, sin datos personales.

| Criterio | Evaluación |
|---|---|
| Costo | Gratuito (incluido en Cloudflare Free) |
| Precisión | Media — datos basados en requests al edge, no en el browser |
| Retención | 6 meses en Free |
| Complejidad | Muy baja |
| Escalabilidad | Limitada |

**Argumentos a favor:**
- Costo cero — ya está incluido en la decisión 006.
- Sin script adicional en el HTML.
- Privacy-first por defecto.

**Argumentos en contra:**
- Los datos miden requests al CDN, no sesiones reales de usuario. Bots, crawlers y prefetches inflan las métricas.
- Retención de solo 6 meses en Free.
- No distingue entre una visita real y un asset cargado — requiere configuración adicional para filtrar.
- No hay datos de fuentes de tráfico detallados.

#### Comparativa analytics

| | GA4 | Plausible | Cloudflare Analytics |
|---|---|---|---|
| Costo/mes | $0 | $9 | $0 |
| Cookies / banner GDPR | Sí | No | No |
| Bloqueado por ad blockers | ~40% | ~5–10% | ~0% (edge) |
| Precisión de visitas reales | Alta (sesgada) | Alta | Media (incluye bots) |
| Retención de datos | 14 meses | Indefinida | 6 meses |
| Escalabilidad | Muy alta | Limitada | Limitada |
| Self-hosteable | No | Sí (CE) | No |

### Decisión analytics

**Cloudflare Web Analytics como baseline, con ruta clara a Plausible.**

**Razonamiento:**

Para tráfico inicial bajo o nulo, Cloudflare Analytics es suficiente: da pageviews, países de origen y dispositivos sin costo adicional y sin fricción. Los datos de bots no son un problema cuando el tráfico real es mínimo — la señal/ruido es manejable.

La ruta de escalado es Plausible, no GA4:
- Cuando el tráfico sea suficiente para que los datos de Cloudflare (con bots) sean ruidosos, Plausible da datos limpios por $9/mes.
- Plausible CE es self-hosteable en Cloud Run — si el proyecto ya tiene infraestructura GCP más adelante, el costo de analytics puede bajar a $0 nuevamente.
- GA4 solo entra en consideración si se necesita análisis avanzado (funnels, exportación a BigQuery, integración con Google Ads). No es el caso ahora.

Esta decisión es explícitamente gradual: se empieza con lo gratuito disponible y se escala cuando el tráfico lo justifica, no antes.

---

## Capa 2 — Monitoreo de disponibilidad

El sitio es estático en GCS detrás de Cloudflare. Los puntos de fallo son:
- GCS bucket inaccesible o mal configurado.
- Cloudflare con problema de configuración (registro DNS incorrecto, modo SSL mal seteado).
- Pipeline de deploy roto (el sitio desplegado tiene un build defectuoso).

### Opciones

#### Cloudflare Health Checks (Free tier)

Cloudflare ofrece health checks básicos en el plan Free: verifica que el origen responde a HTTP/HTTPS cada cierto intervalo.

**Limitación:** en Free, los health checks son para load balancing — no envían alertas directas. Las alertas están en planes de pago.

#### UptimeRobot (free tier)

Servicio externo de monitoreo de disponibilidad. Verifica la URL cada 5 minutos desde múltiples ubicaciones y envía alertas por email, Slack o webhook cuando detecta un fallo.

| Criterio | Evaluación |
|---|---|
| Costo | Gratuito hasta 50 monitores |
| Frecuencia de chequeo | Cada 5 minutos (free) |
| Alertas | Email, Slack, webhook |
| Retención de logs | 3 meses |

#### Better Uptime / Pagerduty

Servicios de monitoreo más avanzados con on-call routing, incident management e integraciones. Overkill para un blog personal.

### Decisión monitoreo

**UptimeRobot free tier.**

Un monitor sobre `https://blog.ejemplo.com` con alerta por email es suficiente. El sitio estático tiene muy pocos puntos de fallo y el tiempo de recuperación (re-deploy desde git) es de menos de 2 minutos. No se necesita on-call routing ni gestión de incidentes.

---

## Stack de observabilidad resultante

| Capa | Herramienta | Costo | Cuándo escalar |
|---|---|---|---|
| Analytics (ahora) | Cloudflare Web Analytics | $0 | Cuando el ruido de bots sea significativo |
| Analytics (futuro) | Plausible (cloud o self-hosted CE) | $9/mes o ~$5/mes en Cloud Run | Cuando tráfico real justifique datos limpios |
| Disponibilidad | UptimeRobot | $0 | Si se necesitan SLAs o alertas multi-canal |
| Logs de deploy | GitHub Actions (integrado) | $0 | — |

---

## Nota sobre Google Search Console

Google Search Console no es analytics de visitantes — es la vista de cómo Google indexa el sitio (keywords, impresiones, CTR, errores de crawl). Es gratuito, no requiere cookies y no tiene alternativa real. Se activa independientemente de la decisión de analytics mediante un meta tag en el HTML de Hugo.

Se activa en el primer deploy como parte del setup de SEO básico.
