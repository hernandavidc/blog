# Decisión 001 — Plataforma del blog

**Fecha:** 2026-06-03  
**Estado:** Revisado — decisión actualizada el 2026-06-03

---

## Contexto

Se busca montar un blog de arquitectura de software con las siguientes restricciones y objetivos:

- Tráfico inicial bajo o nulo.
- El proceso de montaje debe ser documentable como ejercicio de ingeniería: costos, decisiones estratégicas, mejores prácticas.
- El blog debe desplegarse en GCP.
- Presupuesto mensual acotado.
- El proceso en sí será el primer artículo publicado.

---

## Opciones evaluadas

### Opción A — Plataforma gestionada (Ghost Pro, Hashnode, Substack)

Servicios donde la plataforma está completamente administrada por un tercero. El usuario solo escribe contenido.

**Ejemplos:** Ghost Pro ($9–25/mes), Hashnode (gratuito con dominio propio), Substack (gratuito con comisión sobre suscripciones pagas).

| Criterio | Evaluación |
|---|---|
| Costo | Bajo a nulo |
| Tiempo de setup | < 1 hora |
| Mantenimiento | Ninguno |
| Control técnico | Nulo |
| Decisiones documentables | Casi ninguna |
| Dependencia de terceros | Alta |

**Argumentos a favor:**
- Foco 100% en el contenido desde el día uno.
- Sin fricción operativa.
- Hashnode en particular es gratuito, soporta dominio propio y tiene buena experiencia de escritura para temas técnicos.

**Argumentos en contra:**
- No hay proceso de ingeniería que documentar.
- Vendor lock-in: migración futura costosa.
- Sin control sobre rendimiento, disponibilidad ni datos propios.
- Elimina el objetivo central del proyecto.

---

### Opción B — Ghost self-hosted en GCP

Código open-source de Ghost desplegado en infraestructura propia en GCP. La aplicación no se escribe desde cero, pero toda la infraestructura y el pipeline de entrega son decisiones propias.

**Stack:** Node.js + MySQL/SQLite · Docker · GCP (Cloud Run o GCE) · Nginx o Load Balancer · Cloud SQL o SQLite embebido.

**Costo estimado:** $10–20/mes dependiendo del tier de cómputo y la estrategia de base de datos.

| Criterio | Evaluación |
|---|---|
| Costo | Bajo |
| Tiempo de setup | 4–8 horas |
| Mantenimiento | Bajo-medio (actualizaciones manuales de Ghost) |
| Control técnico | Infraestructura total, aplicación parcial |
| Decisiones documentables | Muchas (IaC, CI/CD, base de datos, SSL, monitoreo) |
| Dependencia de terceros | Media (Ghost como aplicación) |

**Decisiones documentables concretas:**
- Cloud Run vs GCE vs App Engine.
- Cloud SQL (MySQL) vs SQLite embebido: costo frente a resiliencia.
- Pipeline CI/CD: GitHub Actions vs Cloud Build.
- Estrategia de dominio y SSL.
- Observabilidad con Cloud Monitoring y Cloud Logging.
- Backup y recuperación.
- Análisis de costos reales vs estimados.

**Argumentos a favor:**
- El blog existe y funciona mientras se documenta el proceso.
- Genera suficientes decisiones técnicas reales sin construir desde cero.
- Elegir no reinventar la rueda es en sí una decisión de ingeniería argumentable.
- Costo predecible y bajo.

**Argumentos en contra:**
- El código de la aplicación no es propio. Customizaciones no triviales quedan atadas a la arquitectura de Ghost.
- Actualizaciones de Ghost son responsabilidad propia.

---

### Opción C — Sitio estático con generador + editor local (Hugo, Astro, Jekyll)

Generador de sitios estáticos que produce HTML/CSS/JS puro a partir de archivos Markdown. El resultado se despliega en un bucket de GCS con Cloud CDN. El problema del editor se resuelve con una herramienta local que corre solo en la máquina del autor y nunca se despliega al servidor.

**Ejemplos de generador:** Hugo, Astro, Jekyll.  
**Ejemplos de editor local:** Decap CMS en modo local, Tina CMS local, o una interfaz web mínima propia que escribe archivos `.md` al disco.

**Costo estimado:** $0–5/mes (GCS + Cloud CDN en tier gratuito o cercano a cero por tráfico bajo).

#### Arquitectura del flujo de publicación

```
[Editor local (corre en localhost)] 
        │ escribe archivos .md
        ▼
[Repositorio git (contenido + config del generador)]
        │ git push → trigger CI/CD
        ▼
[GitHub Actions / Cloud Build]
        │ ejecuta hugo build / astro build
        ▼
[GCS Bucket (solo archivos estáticos: HTML, CSS, JS, imágenes)]
        │
        ▼
[Cloud CDN → dominio propio]
```

El miniservicio editor **vive en el mismo repositorio** como parte del proyecto pero solo se usa localmente. El paso de deploy **únicamente sube la carpeta de output estático** al bucket — el editor nunca toca producción.

**Opciones concretas para el editor local:**

| Herramienta | Tipo | Esfuerzo de integración |
|---|---|---|
| Decap CMS (modo `local_backend`) | Web UI lista, escribe Markdown al disco | Bajo — un archivo de config |
| Tina CMS (modo local) | Web UI lista, tipado con GraphQL | Medio |
| Obsidian / Typora | Editor de escritorio externo | Ninguno — solo convención de carpetas |
| Mini-app propia (Node/Python + form HTML) | Control total, muy liviano | Bajo-medio |

La opción más pragmática es **Decap CMS en modo local**: se levanta con `npx decap-server`, da una interfaz web con editor WYSIWYG o Markdown, y escribe los archivos directamente al repositorio local sin ningún servidor externo.

| Criterio | Evaluación |
|---|---|
| Costo | Mínimo o nulo |
| Tiempo de setup | 3–8 horas (generador + editor + pipeline GCS) |
| Mantenimiento | Muy bajo |
| Control técnico | Alto — infraestructura, pipeline y editor propios |
| Decisiones documentables | Altas (pipeline, CDN, GCS, dominio, editor local, estrategia de contenido en git) |
| Dependencia de terceros | Baja |

**Argumentos a favor:**
- Costo prácticamente cero, incluso con dominio propio y CDN.
- Seguridad inherente: sin superficie de ataque de servidor, sin base de datos expuesta.
- Rendimiento excelente por defecto — HTML estático desde CDN.
- El editor local resuelve la fricción de publicación sin añadir infraestructura.
- Separación limpia: contenido en git, build en CI, hosting en GCS. Tres responsabilidades, tres herramientas, ninguna acoplada a las otras.
- El pipeline CI/CD y la configuración de GCS + CDN son decisiones documentables de valor real.

**Argumentos en contra:**
- Flujo de publicación depende de git: publicar = commit + push. Aceptable para un autor técnico, inapropiado para un equipo no técnico.
- Sin backend no hay comentarios nativos, analytics propios ni búsqueda dinámica (se resuelven con servicios externos: Giscus para comentarios, Plausible/Google Analytics, Pagefind para búsqueda estática).
- No demuestra decisiones de infraestructura de aplicación dinámica.

---

### Opción D — Monolito modular desde cero (NestJS o Django) en GCP

Construcción completa de la plataforma de blog como aplicación propia. CMS, editor, autenticación, API y frontend construidos como un monolito modular.

**Stack NestJS:** TypeScript · módulos · inyección de dependencias · PostgreSQL · Cloud Run.  
**Stack Django:** Python · apps modulares · PostgreSQL · Cloud Run o GCE.

**Costo estimado:** $15–30/mes (Cloud Run + Cloud SQL PostgreSQL).

| Criterio | Evaluación |
|---|---|
| Costo | Medio |
| Tiempo de setup | 2–4 semanas para algo production-ready mínimo |
| Mantenimiento | Alto al inicio |
| Control técnico | Total |
| Decisiones documentables | Máximas |
| Dependencia de terceros | Mínima |

**NestJS vs Django:**

| | NestJS | Django |
|---|---|---|
| Arquitectura visible | Alta (módulos explícitos, DI, decoradores) | Media |
| Velocidad de desarrollo | Media | Alta |
| Curva de entrada | Media-alta | Baja-media |
| Ecosistema CMS | Ninguno nativo | `django-cms`, `wagtail` |
| Alineación con patrones de arquitectura | Muy alta | Media |

**Argumentos a favor:**
- Máximo control y máximas decisiones documentables.
- Ejercicio técnico completo: desde el modelo de datos hasta el pipeline de deploy.
- NestJS en particular es ideal para demostrar arquitectura modular explícita.

**Argumentos en contra:**
- El blog puede no existir mientras se construye la plataforma.
- Riesgo de que el proyecto quede incompleto o la plataforma consuma todo el tiempo.
- Reinventar funcionalidad (editor WYSIWYG, gestión de medios, SEO) que Ghost ya resuelve.
- El costo de oportunidad es alto si el objetivo es publicar contenido.

---

## Comparativa general

| | A — Gestionado | B — Ghost self-hosted | C — Estático + editor local | D — Desde cero |
|---|---|---|---|---|
| Costo/mes | $0–25 | $10–20 | $0–5 | $15–30 |
| Setup | < 1h | 4–8h | 3–8h | 2–4 semanas |
| Decisiones documentables | Mínimas | Altas | Altas | Máximas |
| Riesgo de no terminar | Nulo | Bajo | Bajo | Alto |
| Control técnico | Nulo | Parcial | Alto | Total |
| Servidor en producción | No (gestionado) | Sí | No | Sí |
| Editor de contenido | Web UI | Web UI | Local (no deployado) | A construir |
| Contenido disponible desde | Día 1 | Día 1 | Día 1 | Semana 2–4 |

---

## Decisión

**Opción C — Sitio estático con generador + editor local en GCP (GCS + Cloud CDN).**

### Razonamiento

La objeción original a la opción C era la fricción del editor. Una vez resuelta con un editor local que no requiere servidor (Decap CMS en modo local o equivalente), los argumentos restantes a su favor superan a los de la opción B:

1. **Costo mínimo real:** GCS con tráfico bajo está en el tier gratuito o por debajo de $1/mes. No hay servidor corriendo permanentemente, no hay base de datos, no hay instancia que cobrar por hora.
2. **Sin servidor en producción:** elimina una categoría entera de problemas operativos — actualizaciones de seguridad, parches de OS, gestión de procesos, reinicio ante fallos.
3. **Decisiones documentables equivalentes a B:** pipeline CI/CD, configuración de GCS como hosting estático, Cloud CDN, dominio y SSL, estrategia de contenido en git, elección del generador. No son menos ricas que las de Ghost self-hosted.
4. **El editor local es una decisión de arquitectura documentable en sí misma:** la separación entre herramienta de autoría (local, sin deploy) e infraestructura de hosting (GCS, CDN) es un patrón deliberado que vale la pena argumentar por escrito.
5. **Separación de responsabilidades limpia:** contenido en git, build en CI, hosting en objeto estático. Cada capa es reemplazable de forma independiente.

La opción B sigue siendo válida si se necesita funcionalidad dinámica (membresías, newsletters, comentarios nativos). Para un blog de contenido técnico con autor único y tráfico inicial bajo, ese overhead no se justifica.

### Decisión anterior

La primera versión de este documento decidía la opción B (Ghost self-hosted). Se revisó al evaluar que la fricción del editor en C tiene solución sin infraestructura adicional, lo que elimina la ventaja principal de B y deja el costo como factor diferenciador determinante.

---

## Próximas decisiones pendientes

- [ ] `002` — Generador estático: Hugo vs Astro vs Jekyll.
- [ ] `003` — Editor local: Decap CMS vs Tina CMS vs mini-app propia.
- [ ] `004` — Pipeline CI/CD: GitHub Actions vs Cloud Build.
- [ ] `005` — Hosting GCS: configuración de bucket público, versioning y reglas de caché.
- [ ] `006` — CDN y dominio: Cloud CDN vs Firebase Hosting vs Cloudflare free tier.
- [ ] `007` — SSL: certificado gestionado por Cloud CDN vs Cloudflare.
- [ ] `008` — Observabilidad: Google Analytics vs Plausible (privacidad y costo).
