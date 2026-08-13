# Decisión 009 — Migración a GitHub Pages

**Fecha:** 2026-08-12
**Estado:** Decidido — revisa [001](001-plataforma-blog.md), [005](005-hosting-gcs.md) y [006](006-cdn-dominio.md)
**Depende de:** [002 — Generador estático](002-generador-estatico.md) · [004 — Pipeline CI/CD](004-pipeline-cicd.md)

---

## Contexto

Las decisiones 005 y 006 establecieron una arquitectura de hosting de **origen + borde desacoplados**: GCS como almacenamiento de objetos estáticos y Cloudflare (tier gratuito) como CDN, DNS y gestor de TLS. Esa arquitectura fue una elección de proporcionalidad correcta *frente a las alternativas que se evaluaron entonces*: descartó Cloud CDN por su costo fijo de ~$18/mes (el Load Balancer) y dejó el costo mensual efectivo cerca de cero.

Este documento revisa esa decisión a la luz de una alternativa que las decisiones 005/006 no evaluaron en su momento: **GitHub Pages**. La motivación no es el costo —ambas opciones son esencialmente gratuitas para tráfico bajo— sino la **superficie operativa y el ensamblaje**: número de proveedores, secretos, y pasos del pipeline que un blog estático de autor único con tráfico inicial nulo realmente justifica.

También revisa una restricción de la decisión 001: *"El blog debe desplegarse en GCP."*

---

## Revisión de la restricción "desplegar en GCP"

La decisión 001 fijó como restricción el despliegue en GCP. Al examinarla, esa restricción no proviene del requerimiento real del sistema (publicar contenido técnico, tráfico bajo, presupuesto acotado, proceso documentable). Es una restricción **auto-impuesta y aspiracional**: se adoptó porque configurar infraestructura de nube generaba decisiones documentables, no porque el requerimiento exigiera GCP.

Reconocer que una restricción propia es sobre-especificación es, en sí mismo, una aplicación del principio de proporcionalidad que guía el proyecto. El artefacto de ingeniería con valor no es la configuración de un bucket de GCS; es el **razonamiento sobre cuánta arquitectura justifica el requerimiento**. Ese razonamiento se demuestra mejor eligiendo lo más simple que satisface el requerimiento —y documentando por qué— que construyendo infraestructura por el ejercicio de construirla.

**La restricción "desplegar en GCP" se levanta.** El requerimiento nunca pidió un proveedor específico.

---

## Opciones evaluadas

### Opción A — Mantener GCS + Cloudflare (decisiones 005/006)

La arquitectura vigente. Origen en GCS, borde en Cloudflare Free.

| Criterio | Evaluación |
|---|---|
| Costo fijo/mes | $0 (excl. dominio) |
| Proveedores | 3 (GCP + Cloudflare + registrar) |
| Secretos en CI | 4 (`GCP_SA_KEY`, `GCS_BUCKET`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN`) |
| Pasos del pipeline | Build → auth GCP → rsync → 3 pasadas de `setmeta` (caché) → purge Cloudflare |
| HTTPS + dominio propio | Sí (vía Cloudflare) |
| Superficie a configurar | Bucket UBLA, IAM público, website config, modo SSL "Full (Strict)", Page Rule de caché |

**A favor:** ya está construido; separa origen de borde, lo que permite cambiar uno sin el otro.

**En contra:** para el requerimiento real es *ensamblaje*. Tres proveedores y cuatro secretos para servir HTML estático a un puñado de visitantes. Cada pieza es un punto de configuración que puede quedar mal puesto (el modo SSL "Flexible" que envía HTTP en claro; una Page Rule que cachea de más; una service account con más permiso del necesario).

---

### Opción B — GitHub Pages

GitHub Pages construye y aloja el sitio estático, con CDN (respaldado por Fastly), TLS gestionado y dominio propio incluidos. El pipeline ya vive en GitHub Actions (decisión 004), de modo que el build no se mueve de lugar: solo cambia el destino del artefacto.

**Arquitectura:**

```
Autor (localhost) ──git push──► GitHub Actions ──build Hugo──► GitHub Pages
                                                               (host + CDN + TLS + dominio)
                                                                    │
                                                                    ▼
                                                                Visitante
```

| Criterio | Evaluación |
|---|---|
| Costo fijo/mes | $0 (repositorio público) |
| Proveedores | 1 (GitHub, donde el código ya vive) |
| Secretos en CI | 0 (despliegue vía OIDC con `id-token`) |
| Pasos del pipeline | Build → upload artifact → deploy (acciones oficiales) |
| HTTPS + dominio propio | Sí, gestionado automáticamente |
| Superficie a configurar | Fuente de Pages = "GitHub Actions" (un ajuste) |

**A favor:**
- Colapsa build, hosting, CDN, TLS y dominio en **un solo proveedor**, que además es donde el contenido ya reside.
- **Cero secretos**: el despliegue usa el token OIDC del propio workflow. Se elimina la superficie de una service account de GCP y de un API token de Cloudflare.
- El pipeline pasa de ~6 pasos con lógica de caché y purga manual a tres acciones oficiales mantenidas por GitHub.
- La estrategia de caché deja de ser responsabilidad propia: Pages sirve con headers razonables y su CDN respeta el hashing de contenido de Hugo sin configuración.

**En contra:**
- **Acoplamiento origen–borde:** a diferencia de GCS+Cloudflare, el hosting y el CDN son el mismo proveedor. No se puede cambiar el borde sin cambiar el origen. Para este requerimiento el acoplamiento es aceptable; el contenido sigue en git, que es la reversibilidad que importa.
- **Sin analítica incluida:** Cloudflare Free aportaba analítica básica; GitHub Pages no. Ver decisión 008 — se arranca sin analítica y se adopta una herramienta respetuosa de la privacidad cuando el tráfico lo justifique.
- Límites blandos de Pages (repos ~1 GB, ~100 GB/mes de ancho de banda blando). Muy por encima del requerimiento.
- Dependencia de un solo proveedor para build+host. Mitigado porque el output es Hugo estándar: migrar a cualquier host estático es re-apuntar el paso de deploy.

---

## Comparativa

| | GCS + Cloudflare | GitHub Pages |
|---|---|---|
| Costo fijo/mes | $0 | $0 |
| Proveedores | 3 | 1 |
| Secretos en CI | 4 | 0 |
| Piezas de config propias | 5+ | 1 |
| Origen/borde | Desacoplados | Acoplados (mismo proveedor) |
| Analítica incluida | Básica (Cloudflare) | Ninguna |
| Reversibilidad del contenido | git | git |

---

## Decisión

**GitHub Pages como plataforma de build + hosting.** Se retiran GCS (005) y Cloudflare (006) del camino de despliegue.

### Razonamiento

1. **A costo cero en ambas opciones, la variable de decisión ya no es el dinero sino la complejidad.** El principio de proporcionalidad que gobierna el proyecto aplica igual a la superficie operativa: tres proveedores y cuatro secretos son desproporcionados frente a un blog estático de tráfico nulo. GitHub Pages satisface el requerimiento con un proveedor y cero secretos.

2. **El desacoplamiento origen/borde de 005/006 era reversibilidad que el requerimiento no ejercía.** Se diseñó la posibilidad de cambiar el CDN sin tocar el origen; ese grado de libertad nunca se usó ni había motivo previsible para usarlo. Pagar complejidad por opcionalidad que nadie ejerce es lo que el proyecto argumenta evitar.

3. **La reversibilidad que sí importa se conserva intacta.** El contenido vive en git y el output es Hugo estándar. Migrar a otro host estático (Netlify, Cloudflare Pages, de vuelta a GCS) es cambiar el paso de deploy del workflow. Esta migración misma —barata, de una tarde, sin tocar una línea de contenido— es la prueba de que la arquitectura desacoplada de contenido/build/hosting funcionó.

4. **El costo de esta reversibilidad es tolerable y explícito:** se acepta acoplar origen y borde en un proveedor, y perder la analítica incluida, a cambio de eliminar dos proveedores y cuatro secretos.

### Qué se conserva de 005/006

Las decisiones 005 y 006 no se borran: quedan como el registro de la primera arquitectura y de su razonamiento de costos (fijo vs marginal, el rechazo de Cloud CDN). Ese análisis sigue siendo válido y es parte de la historia del proyecto. Esta decisión las **revisa**, no las invalida.

---

## Configuración requerida (una sola vez)

1. En el repositorio: **Settings → Pages → Build and deployment → Source = "GitHub Actions"**.
2. El workflow [`deploy.yml`](../.github/workflows/deploy.yml) ya está adaptado: build con Hugo → `upload-pages-artifact` → `deploy-pages`.
3. Sin secretos que configurar. Sin bucket, sin service account, sin API token.
4. Dominio propio (futuro, opcional): añadir un archivo `CNAME` y el registro DNS; el `baseURL` lo deriva el workflow automáticamente.

---

## Decisiones afectadas

- `001` — Restricción "desplegar en GCP": **levantada**.
- `005` — Hosting GCS: **retirada del camino de despliegue** (queda como registro histórico).
- `006` — CDN Cloudflare: **retirada del camino de despliegue** (queda como registro histórico).
- `007` — SSL: ahora gestionado por GitHub Pages, no por Cloudflare.
- `008` — Observabilidad: sin analítica incluida; se arranca sin ella (ver 008).
