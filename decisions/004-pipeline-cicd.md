# Decisión 004 — Pipeline CI/CD

**Fecha:** 2026-06-03  
**Estado:** Decidido  
**Depende de:** [001 — Plataforma del blog](001-plataforma-blog.md) · [002 — Generador estático](002-generador-estatico.md)

---

## Contexto

El pipeline tiene una única responsabilidad: cuando se hace `git push` a la rama principal, construir el sitio con Hugo y sincronizar el output estático con el bucket de GCS. No hay tests de aplicación, no hay build de contenedores, no hay base de datos que migrar. Es un pipeline deliberadamente simple.

El repositorio vive en GitHub (asunción estándar — si estuviera en Cloud Source Repositories, Cloud Build sería la opción obvia sin análisis adicional).

---

## Qué debe hacer el pipeline

```
git push → [trigger] → instalar Hugo → hugo build → autenticar con GCP → gsutil rsync → invalidar caché CDN
```

Cinco pasos. El más costoso en tiempo es la autenticación con GCP — la build de Hugo en sí toma menos de 5 segundos.

---

## Opciones evaluadas

### Opción A — GitHub Actions

Sistema de CI/CD integrado en GitHub. Los workflows se definen como archivos YAML en `.github/workflows/`. Tiene un marketplace de actions reutilizables mantenidas por la comunidad y por vendors (incluido Google).

**Costo:**
- Repositorios públicos: gratuito, minutos ilimitados.
- Repositorios privados: 2.000 minutos/mes gratuitos. Una build de Hugo + deploy a GCS toma ~45 segundos → aproximadamente 2.600 builds gratuitas al mes. Para un blog personal, inagotable.

**Workflow completo para este caso:**

```yaml
name: Deploy

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          submodules: true  # necesario para el tema Congo

      - uses: peaceiris/actions-hugo@v3
        with:
          hugo-version: '0.147.0'
          extended: true  # Congo requiere Hugo Extended (Sass)

      - run: hugo --minify

      - uses: google-github-actions/auth@v2
        with:
          credentials_json: ${{ secrets.GCP_SA_KEY }}

      - uses: google-github-actions/upload-cloud-storage@v2
        with:
          path: public
          destination: nombre-del-bucket
          process_gcloudignore: false

      - uses: google-github-actions/setup-gcloud@v2
      - run: gcloud compute url-maps invalidate-cdn-cache URL_MAP --path "/*" --global
```

| Criterio | Evaluación |
|---|---|
| Costo | Gratuito para este volumen |
| Ecosistema de actions | Muy amplio — Hugo, GCS, GCP auth: todo tiene action oficial |
| Configuración | Un archivo YAML en el repo |
| Autenticación con GCP | Service account key como secret, o Workload Identity Federation |
| Tiempo de build estimado | ~45 segundos end-to-end |
| Visibilidad de logs | Excelente — interfaz web de GitHub |
| Curva de entrada | Baja |

**Argumentos a favor:**
- Todo el ecosistema de actions existe y está mantenido: `peaceiris/actions-hugo`, `google-github-actions/auth`, `google-github-actions/upload-cloud-storage`.
- El workflow vive en el mismo repositorio que el contenido — un solo lugar para auditar todo.
- Logs, historial de builds y re-ejecuciones desde la interfaz de GitHub sin salir del repositorio.
- Workload Identity Federation permite autenticar sin almacenar credenciales como secret (más seguro, más operación inicial).

**Argumentos en contra:**
- La autenticación con GCP requiere configurar un service account y un secret en GitHub (o configurar Workload Identity Federation, que tiene más pasos iniciales).
- Dependencia de GitHub como plataforma — si el repo migra, el pipeline migra con él.

---

### Opción B — Cloud Build

Servicio de CI/CD nativo de GCP. Los pipelines se definen en `cloudbuild.yaml`. La integración con GCS y otros servicios GCP es nativa — no requiere autenticación explícita porque Cloud Build corre con una service account de GCP por defecto.

**Costo:**
- 120 minutos/día gratuitos en el tier `e2-standard-2`.
- Más allá: $0.003/minuto. Para este volumen, nunca se sale del tier gratuito.

**Pipeline equivalente:**

```yaml
steps:
  - name: 'alpine/git'
    args: ['submodule', 'update', '--init', '--recursive']

  - name: 'gcr.io/cloud-builders/hugo'  # imagen no oficial — requiere build propia o imagen custom
    args: ['--minify']

  - name: 'gcr.io/cloud-builders/gsutil'
    args: ['-m', 'rsync', '-r', '-d', 'public/', 'gs://nombre-del-bucket']

  - name: 'gcr.io/cloud-builders/gcloud'
    args: ['compute', 'url-maps', 'invalidate-cdn-cache', 'URL_MAP', '--path', '/*', '--global']
```

| Criterio | Evaluación |
|---|---|
| Costo | Gratuito para este volumen |
| Integración GCP | Nativa — sin configurar credenciales |
| Imagen oficial de Hugo | No existe — hay que usar imagen custom o community |
| Configuración | `cloudbuild.yaml` en la raíz del repo |
| Trigger desde GitHub | Requiere conectar el repo en Cloud Console |
| Visibilidad de logs | Cloud Console o Cloud Logging |
| Curva de entrada | Media — interfaz GCP menos intuitiva para CI |

**Argumentos a favor:**
- Sin gestión de credenciales para GCP: Cloud Build ya tiene permisos sobre el proyecto por defecto.
- Todo dentro del ecosistema GCP — coherente con el resto de la infraestructura.

**Argumentos en contra:**
- No hay imagen oficial de Hugo en el registry de Cloud Build. Requiere construir y mantener una imagen Docker custom o usar una imagen de la comunidad no auditada.
- Conectar el repositorio de GitHub a Cloud Build requiere pasos en Cloud Console que no están versionados en el repo.
- Los logs viven en Cloud Console separados del código — más contexto que cambiar para debuggear.
- La ventaja de autenticación nativa pierde peso frente a la fricción de la imagen custom de Hugo.

---

## Comparativa

| | GitHub Actions | Cloud Build |
|---|---|---|
| Costo para este volumen | Gratuito | Gratuito |
| Imagen Hugo disponible | Action oficial (`peaceiris/actions-hugo`) | No — imagen custom requerida |
| Autenticación con GCP | Service account secret o WIF | Nativa |
| Config versionada en repo | Sí (`/.github/workflows/`) | Sí (`/cloudbuild.yaml`) |
| Trigger desde GitHub | Nativo | Requiere conexión en Cloud Console |
| Logs integrados con el código | Sí | No |
| Curva de entrada | Baja | Media |

---

## Decisión

**GitHub Actions.**

### Razonamiento

1. **La ventaja central de Cloud Build se neutraliza:** la autenticación nativa con GCP es el argumento más sólido para Cloud Build. Pero la ausencia de imagen oficial de Hugo obliga a mantener una imagen Docker custom — ese overhead supera el beneficio de no configurar un service account.

2. **El ecosistema de actions resuelve el pipeline entero sin código custom:** `peaceiris/actions-hugo` maneja la instalación con versión fijada y soporte para Hugo Extended (necesario para Congo + Sass). `google-github-actions/upload-cloud-storage` maneja la sincronización. Todo mantenido por terceros con miles de usuarios.

3. **Los logs viven donde vive el código:** debuggear un pipeline fallido desde la misma interfaz donde está el commit que lo causó reduce el tiempo de diagnóstico.

4. **Workload Identity Federation como mejora incremental:** la configuración inicial con service account key es más simple. WIF puede adoptarse después como mejora de seguridad sin cambiar la lógica del workflow — es una decisión postergable con bajo costo.

### Configuración de autenticación recomendada

Para el setup inicial: **service account key como GitHub Secret**. Pasos:

1. Crear service account en GCP con roles `Storage Object Admin` y `Compute Load Balancer Admin`.
2. Generar key JSON.
3. Guardar como secret `GCP_SA_KEY` en el repositorio de GitHub.
4. Referenciar en el workflow con `${{ secrets.GCP_SA_KEY }}`.

Migración a Workload Identity Federation: opcional, documentable como mejora de seguridad en un artículo posterior.

---

## Próximas decisiones pendientes

- [ ] `005` — Hosting GCS: configuración de bucket, versioning y caché.
- [ ] `006` — CDN y dominio: Cloud CDN vs Cloudflare free tier.
- [ ] `007` — SSL: certificado gestionado por Cloud CDN vs Cloudflare.
- [ ] `008` — Observabilidad: Google Analytics vs Plausible.
