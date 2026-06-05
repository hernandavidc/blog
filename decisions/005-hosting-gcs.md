# Decisión 005 — Hosting en GCS: bucket, versioning y caché

**Fecha:** 2026-06-03  
**Estado:** Decidido  
**Depende de:** [001 — Plataforma del blog](001-plataforma-blog.md) · [004 — Pipeline CI/CD](004-pipeline-cicd.md)

---

## Contexto

El output de Hugo (`/public`) es un árbol de archivos estáticos: HTML, CSS, JS e imágenes. GCS puede servir ese árbol directamente como sitio web estático desde un bucket público. Las decisiones en este documento afectan el costo operativo, la estrategia de invalidación de caché, la recuperación ante errores de deploy y el comportamiento del CDN (decisión 006).

---

## Decisiones cubiertas

1. Configuración del bucket (acceso, índices, página de error).
2. Versioning: activar o no.
3. Estrategia de caché: qué TTL por tipo de archivo.
4. Comando de sincronización en el pipeline.

---

## 1. Configuración del bucket

### Acceso público

GCS ofrece dos modelos de control de acceso: **ACLs por objeto** y **Uniform Bucket-Level Access (UBLA)**. Para un sitio estático público, UBLA es la opción correcta.

- UBLA aplica una política única a todos los objetos del bucket. No hay ACLs individuales por archivo.
- Se otorga acceso de lectura pública con un único binding de IAM: `allUsers` con rol `Storage Object Viewer`.
- Más simple de auditar, más simple de revocar.

**ACLs por objeto descartadas:** añaden complejidad sin beneficio. El sitio es completamente público por diseño — no hay contenido que requiera control de acceso diferenciado.

### Configuración de website

GCS permite definir un archivo de índice y uno de error para el bucket:

```
Index page: index.html
Error page: 404.html
```

Hugo genera ambos automáticamente. Sin esta configuración, una URL como `/about/` devuelve un error de GCS en lugar de servir `/about/index.html`.

### Nombre del bucket

Para que GCS sirva el sitio en un dominio propio (`blog.ejemplo.com`), **el nombre del bucket debe coincidir exactamente con el dominio**. Esto es un requisito de GCS para hosting estático con dominio personalizado.

```
Nombre del bucket: blog.ejemplo.com
```

---

## 2. Versioning

GCS Versioning conserva versiones anteriores de cada objeto cuando es sobreescrito o eliminado. Permite recuperar el estado anterior del bucket ante un deploy erróneo.

### Argumento a favor de activarlo

Un deploy defectuoso (Hugo con error de template, config rota) sobreescribe los archivos en producción. Con versioning activo, se puede restaurar la versión anterior sin necesidad de hacer un re-deploy desde git.

### Argumento en contra: git ya es el historial

El repositorio git contiene el estado completo del contenido y la configuración. Un rollback es:

```bash
git revert HEAD
git push
```

El pipeline re-ejecuta y restaura producción en ~45 segundos. No se necesita acceso a versiones del bucket.

### Costo del versioning

Cada versión anterior de cada objeto se cobra como almacenamiento adicional. Con tráfico bajo y deploys frecuentes, el bucket podría acumular cientos de versiones de archivos HTML. Para objetos pequeños el costo es mínimo, pero requiere configurar lifecycle rules para evitar acumulación indefinida.

**Decisión: versioning desactivado.** Git es la fuente de verdad y la herramienta de rollback. El versioning añadiría costo y operación (lifecycle rules) sin una ventaja real frente al re-deploy desde git.

---

## 3. Estrategia de caché

Esta es la decisión con mayor impacto operativo. Una estrategia incorrecta produce dos problemas opuestos:

- **TTL demasiado largo en HTML:** los visitantes ven contenido desactualizado hasta que el caché expira, aunque el sitio ya fue actualizado.
- **TTL demasiado corto en assets:** el CDN y el browser re-descargan CSS, JS e imágenes en cada visita, aumentando latencia y costo de egress.

Hugo resuelve esto con **content hashing en assets**: los archivos CSS y JS generados llevan el hash de su contenido en el nombre (`main.a3f9c1.css`). Si el contenido cambia, el nombre cambia. Si el nombre cambia, es un archivo nuevo — el caché anterior no aplica.

Esto permite una estrategia de dos niveles:

### Archivos HTML — TTL corto

```
Cache-Control: public, max-age=0, must-revalidate
```

- `max-age=0`: el browser siempre valida contra el servidor antes de usar la copia en caché.
- `must-revalidate`: sin excepciones.
- El CDN sirve la versión más reciente en cada request de HTML.
- Consecuencia: cada visita a una página HTML genera un request al CDN (pero no necesariamente a GCS si el CDN tiene la versión actual).

### Assets con hash (CSS, JS) — TTL largo

```
Cache-Control: public, max-age=31536000, immutable
```

- `max-age=31536000`: 1 año.
- `immutable`: le indica al browser que el archivo nunca cambiará — no intenta revalidar.
- Funciona porque el nombre del archivo cambia cuando cambia el contenido. Un archivo con ese nombre exacto es siempre el mismo contenido.

### Imágenes — TTL medio

```
Cache-Control: public, max-age=86400
```

- 24 horas.
- Las imágenes no tienen hash automático en Hugo (a menos que se use Hugo Pipes para procesarlas). TTL medio es el balance entre frescura y costo de re-descarga.

### Configuración en el pipeline

Los metadata de caché se aplican durante el sync con GCS. El workflow de GitHub Actions sincroniza en tres pasadas para aplicar headers diferenciados:

```yaml
# 1. HTML — sin caché
- name: Upload HTML
  run: |
    gsutil -m -h "Cache-Control:public, max-age=0, must-revalidate" \
      rsync -r -d public/ gs://blog.ejemplo.com \
      -x ".*\.(css|js|png|jpg|jpeg|gif|webp|svg|ico|woff|woff2)$"

# 2. Assets con hash — caché largo
- name: Upload hashed assets
  run: |
    gsutil -m -h "Cache-Control:public, max-age=31536000, immutable" \
      rsync -r public/ gs://blog.ejemplo.com \
      -x ".*\.html$"

# 3. Invalidar CDN
- name: Invalidate CDN cache
  run: gcloud compute url-maps invalidate-cdn-cache URL_MAP --path "/*" --global
```

> La invalidación de CDN en cada deploy garantiza que el CDN sirva el HTML más reciente inmediatamente, sin depender del TTL de 0.

---

## 4. Comando de sincronización

`gsutil rsync -d` vs `gsutil cp`:

| | `gsutil rsync -d` | `gsutil cp -r` |
|---|---|---|
| Archivos eliminados localmente | Se eliminan del bucket | Permanecen en el bucket |
| Archivos sin cambios | No se re-suben | Se re-suben siempre |
| Velocidad | Rápido (solo cambios) | Lento (todo siempre) |

**Decisión: `gsutil rsync -r -d`.**

La flag `-d` es crítica: si se elimina un artículo o se renombra una página, `rsync -d` elimina el archivo viejo del bucket. Sin `-d`, URLs eliminadas siguen siendo accesibles indefinidamente desde GCS.

---

## Configuración completa del bucket

```bash
# Crear bucket con nombre igual al dominio
gsutil mb -p PROJECT_ID -l us-central1 gs://blog.ejemplo.com

# Activar hosting estático
gsutil web set -m index.html -e 404.html gs://blog.ejemplo.com

# Acceso público de lectura
gsutil iam ch allUsers:objectViewer gs://blog.ejemplo.com

# Uniform Bucket-Level Access
gcloud storage buckets update gs://blog.ejemplo.com --uniform-bucket-level-access
```

---

## Resumen de decisiones

| Decisión | Elección | Razón |
|---|---|---|
| Control de acceso | UBLA + IAM público | Más simple, auditable, sin ACLs por objeto |
| Versioning | Desactivado | Git es el historial y la herramienta de rollback |
| TTL HTML | `max-age=0, must-revalidate` | Contenido que cambia con cada deploy |
| TTL assets (CSS/JS) | `max-age=31536000, immutable` | Hash en nombre garantiza unicidad del contenido |
| TTL imágenes | `max-age=86400` | Sin hash automático, balance frescura/costo |
| Sincronización | `gsutil rsync -r -d` | Elimina archivos obsoletos del bucket |

---

## Próximas decisiones pendientes

- [ ] `006` — CDN y dominio: Cloud CDN vs Cloudflare free tier.
- [ ] `007` — SSL: certificado gestionado por Cloud CDN vs Cloudflare.
- [ ] `008` — Observabilidad: Google Analytics vs Plausible.
