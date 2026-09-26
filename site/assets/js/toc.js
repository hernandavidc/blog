// Índice lateral: muestra siempre las secciones (h2) y despliega solo las
// subsecciones de la que se está leyendo. Sin JS, el índice queda completo.
(function () {
  var nav = document.querySelector(".toc #TableOfContents");
  if (!nav) return;

  var links = Array.prototype.slice.call(nav.querySelectorAll("a[href^='#']"));
  var targets = links
    .map(function (link) {
      var id = decodeURIComponent(link.getAttribute("href").slice(1));
      return { link: link, heading: document.getElementById(id) };
    })
    .filter(function (t) { return t.heading; });
  if (!targets.length) return;

  nav.closest(".toc").classList.add("toc-js");

  var current = null;

  function activate(target) {
    if (target === current) return;
    if (current) current.link.classList.remove("toc-active");
    nav.querySelectorAll("li.toc-open").forEach(function (li) {
      li.classList.remove("toc-open");
    });

    current = target;
    target.link.classList.add("toc-active");
    // Abre la cadena de ancestros para que la subsección activa sea visible.
    for (var li = target.link.parentElement; li && nav.contains(li); li = li.parentElement) {
      if (li.tagName === "LI") li.classList.add("toc-open");
    }

    // Mantiene el enlace activo a la vista si el índice tiene scroll propio.
    var box = nav.closest(".toc");
    var linkTop = target.link.offsetTop - box.offsetTop;
    if (linkTop < box.scrollTop || linkTop > box.scrollTop + box.clientHeight - 40) {
      box.scrollTop = linkTop - box.clientHeight / 3;
    }
  }

  // El encabezado activo es el último que ya pasó el primer tercio de la pantalla.
  var ticking = false;
  function update() {
    ticking = false;
    var line = window.innerHeight / 3;
    var active = targets[0];
    for (var i = 0; i < targets.length; i++) {
      if (targets[i].heading.getBoundingClientRect().top <= line) active = targets[i];
      else break;
    }
    activate(active);
  }

  window.addEventListener("scroll", function () {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }, { passive: true });
  window.addEventListener("resize", update);
  update();
})();
