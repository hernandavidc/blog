# Decisión 003 — Editor local de contenido

**Fecha:** 2026-06-03  
**Estado:** Decidido  
**Depende de:** [001 — Plataforma del blog](001-plataforma-blog.md) · [002 — Generador estático](002-generador-estatico.md)

---

## Contexto

El flujo de publicación definido en la decisión 001 separa la herramienta de autoría (local, nunca deployada) del hosting (GCS). El editor corre en `localhost`, escribe archivos `.md` al repositorio local, y un `git push` dispara el pipeline que construye y despliega el sitio.

Requisitos concretos del editor:
- Interfaz visual WYSIWYG — no Markdown crudo.
- Soporte para insertar HTML cuando el Markdown no alcanza.
- Escribe archivos `.md` compatibles con Hugo (frontmatter YAML/TOML).
- Corre localmente sin infraestructura adicional.
- No se deploya a producción — es exclusivamente una herramienta del autor.

---

## Opciones evaluadas

### Opción A — Decap CMS en modo local

Decap CMS (antes Netlify CMS) es una aplicación web de administración de contenido open-source que corre en el browser. En **modo `local_backend`** escribe directamente al sistema de archivos local en lugar de hacer commits via API de GitHub. No requiere servidor externo ni cuenta de ningún servicio.

**Setup:**
```
# En el repo, una sola vez
npx decap-server   # levanta el proxy local en puerto 8081

# En otra terminal
hugo server        # levanta el preview del sitio en puerto 1313
```

La UI de administración queda en `http://localhost:1313/admin/`.

**Configuración:** un archivo `static/admin/config.yml` que define los campos del frontmatter (título, fecha, tags, descripción) y apunta a la carpeta de contenido de Hugo.

**Ejemplo de config para Hugo:**
```yaml
backend:
  name: git-gateway  # reemplazado por local_backend en desarrollo

local_backend: true

media_folder: static/images
public_folder: /images

collections:
  - name: posts
    label: Artículos
    folder: content/posts
    create: true
    fields:
      - { name: title, label: Título, widget: string }
      - { name: date, label: Fecha, widget: datetime }
      - { name: draft, label: Borrador, widget: boolean, default: true }
      - { name: tags, label: Tags, widget: list }
      - { name: description, label: Descripción, widget: text }
      - { name: body, label: Contenido, widget: markdown }
```

El widget `markdown` incluye barra de herramientas WYSIWYG con negrita, cursiva, encabezados, listas, imágenes, links y un botón para alternar a **modo HTML/raw** cuando se necesita insertar bloques HTML directamente.

| Criterio | Evaluación |
|---|---|
| WYSIWYG | Sí — editor rico con barra de herramientas |
| Soporte HTML | Sí — toggle a modo raw en el widget markdown |
| Integración con Hugo | Nativa — escribe en `content/` con frontmatter |
| Setup | Muy bajo — un archivo de config + `npx decap-server` |
| Dependencias | `decap-cms-app` en `static/admin/` (un script tag) |
| Deploy a producción | No — `local_backend: true` solo funciona en localhost |
| Mantenimiento | Mínimo |

**Argumentos a favor:**
- El único proceso que hay que levantar es `npx decap-server` — sin instalar nada globalmente.
- La carpeta `static/admin/` va al repositorio pero la UI solo funciona en local por la flag `local_backend: true`. En producción esa ruta simplemente no es funcional.
- Gestión de medios integrada: sube imágenes a `static/images/` directamente desde el editor.
- Si en el futuro se quiere colaboración multi-autor, se elimina `local_backend: true` y se conecta a GitHub — el mismo archivo de config, sin reescribir nada.

**Argumentos en contra:**
- Depende de Node.js para correr `npx decap-server` (aunque Hugo no lo necesita, Node sí debe estar instalado en la máquina del autor).
- La UI visual tiene limitaciones para layouts complejos — shortcodes de Hugo no tienen representación WYSIWYG nativa.

---

### Opción B — Tina CMS en modo local

Tina CMS es un CMS headless con editor visual que genera un schema tipado en GraphQL. Tiene modo local que escribe al sistema de archivos.

| Criterio | Evaluación |
|---|---|
| WYSIWYG | Sí — editor avanzado con soporte MDX |
| Soporte HTML | Sí, via MDX |
| Integración con Hugo | Parcial — orientado a Next.js/Astro, requiere adaptación |
| Setup | Alto — schema GraphQL, CLI propio, configuración TypeScript |
| Dependencias | `@tinacms/cli`, múltiples paquetes npm |
| Deploy a producción | Tiene tier cloud (Tina Cloud) — requiere cuenta para multi-autor |

**Descartado.** Tina está diseñado para frameworks JS (Next.js, Astro). La integración con Hugo requiere workarounds no documentados oficialmente. El overhead de configuración (schema GraphQL, TypeScript) no se justifica para un autor único con Hugo.

---

### Opción C — Mini-app propia (Node/Python + editor rico)

Una aplicación web mínima construida a medida: un formulario con un editor WYSIWYG (TipTap, Quill, o ProseMirror) que serializa a Markdown y escribe el archivo `.md` al disco.

| Criterio | Evaluación |
|---|---|
| WYSIWYG | Sí — según el editor elegido |
| Soporte HTML | Total — control completo |
| Integración con Hugo | Total — se construye a medida |
| Setup | Alto — hay que construirla |
| Dependencias | Node/Python + librerías del editor |
| Mantenimiento | Alto — es código propio |

**Descartado.** Construir un editor propio es reinventar Decap CMS con más trabajo y más superficie de bugs. El valor diferencial de tener control total sobre el editor no compensa el tiempo de desarrollo para un caso de uso estándar. Si Decap CMS tuviera limitaciones concretas que no puede resolver, esta opción volvería a considerarse.

---

### Opción D — Obsidian

Editor de notas en Markdown con preview en vivo, plugins y vault local.

**Descartado rápidamente.** No es WYSIWYG en el sentido tradicional — sigue siendo Markdown con renderizado al lado. No tiene soporte para frontmatter estructurado como formulario. El soporte HTML existe pero requiere edición manual. No cumple el requisito principal.

---

## Comparativa

| | Decap CMS local | Tina CMS local | Mini-app propia | Obsidian |
|---|---|---|---|---|
| WYSIWYG real | Sí | Sí | Sí | No |
| Soporte HTML directo | Sí (toggle raw) | Sí (MDX) | Total | Parcial |
| Integración Hugo | Nativa | Con workarounds | Total (custom) | Manual |
| Setup | Muy bajo | Alto | Alto | Muy bajo |
| Mantenimiento | Mínimo | Medio | Alto | Mínimo |
| Escalable a multi-autor | Sí (quitar local_backend) | Sí (Tina Cloud) | A construir | No |

---

## Decisión

**Decap CMS en modo `local_backend`.**

### Razonamiento

1. **Cumple todos los requisitos sin construcción adicional:** WYSIWYG, soporte HTML via toggle raw, escribe `.md` con frontmatter compatible con Hugo.
2. **Setup mínimo verificable:** un archivo `config.yml` y un `npx decap-server`. Se puede tener funcionando en menos de una hora.
3. **Aislamiento de producción garantizado por diseño:** `local_backend: true` hace que la UI sea inoperante fuera de localhost. No es una medida de seguridad a configurar — es el comportamiento por defecto del modo local.
4. **Ruta de escalado clara:** si en el futuro se necesita publicar desde otra máquina o con otro autor, el mismo archivo de config se conecta a GitHub OAuth eliminando una línea. No hay reescritura.
5. **Gestión de imágenes incluida:** sube y referencia imágenes desde el propio editor, sin copiar rutas manualmente.

La mini-app propia sería la decisión correcta si Decap CMS tuviera una limitación bloqueante concreta. No la tiene para este caso de uso.

---

## Nota sobre shortcodes de Hugo

El widget `markdown` de Decap CMS no renderiza shortcodes de Hugo (`{{< youtube id >}}`, `{{< figure >}}`) en el preview WYSIWYG — los muestra como texto plano. Esto es una limitación conocida y aceptada: los shortcodes se escriben en modo raw HTML del editor y se verifican en `hugo server`. No afecta la publicación, solo el preview del editor.

---

## Próximas decisiones pendientes

- [ ] `004` — Pipeline CI/CD: GitHub Actions vs Cloud Build.
- [ ] `005` — Hosting GCS: configuración de bucket, versioning y caché.
- [ ] `006` — CDN y dominio: Cloud CDN vs Cloudflare free tier.
- [ ] `007` — SSL: certificado gestionado por Cloud CDN vs Cloudflare.
- [ ] `008` — Observabilidad: Google Analytics vs Plausible.
