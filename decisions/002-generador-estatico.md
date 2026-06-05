# Decisión 002 — Generador de sitio estático

**Fecha:** 2026-06-03  
**Estado:** Decidido  
**Depende de:** [001 — Plataforma del blog](001-plataforma-blog.md)

---

## Contexto

Definida la arquitectura general (sitio estático en GCS + Cloud CDN), la siguiente decisión es qué herramienta convierte el contenido Markdown en HTML deployable. El generador afecta directamente la experiencia de desarrollo, el ecosistema de temas disponibles y la velocidad del pipeline CI/CD.

Restricciones conocidas:
- El autor tiene preferencia por el ecosistema Go.
- Se parte de un tema existente con customización media — no se construye UI desde cero, pero tampoco se acepta el tema sin modificar.
- El output es HTML/CSS/JS estático puro.

---

## Opciones evaluadas

### Opción A — Jekyll

Generador escrito en Ruby, el más antiguo de los tres. Fue el estándar durante años por su integración nativa con GitHub Pages.

| Criterio | Evaluación |
|---|---|
| Lenguaje | Ruby |
| Velocidad de build | Lenta (segundos a minutos en sitios grandes) |
| Ecosistema de temas | Amplio pero envejecido |
| Actividad de desarrollo | Baja — mantenimiento mínimo |
| Curva de entrada | Baja |

**Descartado.** No hay ventaja competitiva frente a Hugo o Astro en ningún criterio relevante para este proyecto. El ecosistema de temas está desactualizado en diseño y las builds son lentas. Solo tendría sentido si ya existiera un sitio Jekyll a migrar.

---

### Opción B — Astro

Generador moderno escrito en TypeScript. Su propuesta central es la arquitectura de "islas" — HTML estático por defecto, con hidratación de componentes interactivos solo donde se necesita. Soporta React, Vue, Svelte y Lit como librerías de componentes opcionales.

| Criterio | Evaluación |
|---|---|
| Lenguaje | TypeScript / JavaScript |
| Velocidad de build | Rápida (Vite bajo el capó) |
| Ecosistema de temas | Creciente, moderno en diseño |
| Soporte MDX | Nativo |
| Curva de entrada | Media (requiere entender el modelo de islas) |
| Comunidad | Activa y en crecimiento |

**Argumentos a favor:**
- Ideal si se quieren componentes interactivos sin configuración extra.
- Temas visualmente modernos.
- MDX permite mezclar Markdown con componentes directamente en el contenido.

**Argumentos en contra:**
- Ecosistema JS: `node_modules`, dependencias que envejecen, actualizaciones frecuentes de Astro mismo.
- El modelo de islas agrega complejidad conceptual que no se necesita para un blog de contenido textual.
- Sin preferencia por JS/TS declarada, no hay razón para asumir esta complejidad.

---

### Opción C — Hugo

Generador escrito en Go. Binario único, sin dependencias de runtime. Es el generador de sitios estáticos más rápido en términos de tiempo de build y el más maduro del ecosistema moderno.

| Criterio | Evaluación |
|---|---|
| Lenguaje | Go (templates de Go) |
| Velocidad de build | Extremadamente rápida — cientos de páginas en < 1 segundo |
| Ecosistema de temas | Amplio, activo, muchos orientados a blogs técnicos |
| Soporte de contenido | Markdown + YAML/TOML frontmatter, shortcodes |
| Curva de entrada | Media — templates de Go tienen sintaxis propia |
| Comunidad | Grande y estable |
| Dependencias | Ninguna — un solo binario |

**Argumentos a favor:**
- Sin `node_modules` ni gestión de dependencias de runtime. El pipeline CI/CD instala Hugo en segundos con `hugo-setup` action.
- Build times de < 1 segundo incluso con decenas de artículos — el feedback loop local es inmediato.
- Ecosistema de temas con opciones de calidad para blogs técnicos: PaperMod, Congo, Blowfish.
- Configuración central en un solo archivo `hugo.toml` — fácil de versionar y auditar.
- Shortcodes permiten extender el Markdown con componentes reutilizables sin necesitar JS.
- Alineado con la preferencia declarada por el ecosistema Go.

**Argumentos en contra:**
- La sintaxis de templates de Go (`{{ range .Pages }}`, `{{ .Params.title }}`) es diferente a cualquier otro sistema de templates. Tiene curva inicial.
- Menos flexible que Astro si se necesitan componentes interactivos complejos — no es el caso aquí.
- Algunos temas tienen documentación escasa.

---

## Comparativa

| | Jekyll | Astro | Hugo |
|---|---|---|---|
| Lenguaje del generador | Ruby | TypeScript | Go |
| Velocidad de build | Lenta | Rápida | Muy rápida |
| Dependencias de runtime | Ruby + Gems | Node.js + npm | Ninguna |
| Temas para blog técnico | Envejecidos | Modernos | Modernos y maduros |
| Curva de templates | Baja | Media | Media |
| Actividad del proyecto | Baja | Alta | Alta |
| Tamaño del binario CI | ~200MB (Ruby) | ~300MB (Node) | ~50MB (binario único) |

---

## Tema seleccionado

Con Hugo decidido, la siguiente subdecisión es el tema base. Los candidatos principales para blog técnico:

| Tema | Estilo | Customización | Características notables |
|---|---|---|---|
| **PaperMod** | Minimalista | Fácil | Muy popular, rápido, SEO sólido, búsqueda integrada con Fuse.js |
| **Congo** | Limpio, moderno | Media-alta | Tailwind CSS, múltiples layouts, soporte para series de artículos |
| **Blowfish** | Moderno | Media-alta | Tailwind CSS, modo oscuro, analytics integrado, muy completo |

**Elección: Congo.**

- Usa Tailwind CSS, lo que hace que la customización media sea editar clases utilitarias en lugar de reescribir SCSS complejo.
- Soporta nativamente "series de artículos" — útil para documentar procesos multi-parte como este.
- Documentación completa y activa.
- No tan omnipresente como PaperMod (diferenciación visual).

---

## Decisión

**Hugo + tema Congo.**

### Razonamiento

1. **Alineación con ecosistema preferido:** Go declarado como preferencia. Hugo es el generador canónico del ecosistema.
2. **Cero dependencias en producción y CI:** un binario de 50MB frente a instalar Ruby o Node en el runner. Builds más rápidas, pipeline más simple.
3. **Feedback loop local inmediato:** `hugo server` reconstruye en milisegundos. Publicar un artículo nuevo no requiere esperar una build.
4. **Tema con customización alcanzable:** Congo + Tailwind permite llegar a un diseño propio sin reescribir el tema desde cero, que era el objetivo declarado.
5. **Sin sobreingeniería:** para un blog de contenido textual con un autor, el modelo de islas de Astro no aporta valor real. Hugo hace exactamente lo que se necesita sin capas adicionales.

---

## Próximas decisiones pendientes

- [ ] `003` — Editor local: Decap CMS vs Tina CMS vs mini-app propia.
- [ ] `004` — Pipeline CI/CD: GitHub Actions vs Cloud Build.
- [ ] `005` — Hosting GCS: configuración de bucket, versioning y caché.
- [ ] `006` — CDN y dominio: Cloud CDN vs Cloudflare free tier.
- [ ] `007` — SSL: certificado gestionado por Cloud CDN vs Cloudflare.
- [ ] `008` — Observabilidad: Google Analytics vs Plausible.
