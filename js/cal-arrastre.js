/* =========================================================
   ARRASTRAR EN EL CALENDARIO (ratón y táctil)
   - Arrastrar un evento: lo cambia de día (y de hora en las
     vistas Día y Semana).
   - Arrastrar sobre huecos: crea un evento con ese rango
     (varios días en Mes o en la fila «Todo el día», o unas
     horas en la rejilla de horas).
   Con ratón empieza al mover unos píxeles; en el iPhone hay
   que mantener pulsado un momento (como en Google Calendar),
   así deslizar el dedo sigue sirviendo para hacer scroll.
   ========================================================= */

const UMBRAL = 6, ESPERA = 350, PASO = 15;
const DIA = 864e5;
const deIso = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sumarDias = (s, n) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
const entre = (a, b) => Math.round((deIso(b) - deIso(a)) / DIA);
const aMin = (h) => { const [a, b] = (h || '0:0').split(':').map(Number); return a * 60 + b; };
const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const redondear = (m) => Math.round(m / PASO) * PASO;
const fDia = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric' });

// Mientras se arrastra con el dedo, la página no hace scroll
let bloqueaScroll = false;
addEventListener('touchmove', (e) => { if (bloqueaScroll) e.preventDefault(); }, { passive: false });

// Tras soltar, el clic que llega detrás no debe abrir nada
let comerClic = false;
addEventListener('click', (e) => { if (comerClic) { e.stopPropagation(); e.preventDefault(); comerClic = false; } }, true);

/**
 * @param raiz  contenedor del calendario
 * @param op    { alto, hIni, eventoDe(id), finDe(ev), mover(ev, cambios), crear(borrador) }
 */
export function activarArrastre(raiz, op) {
  if (raiz._arrastre) raiz.removeEventListener('pointerdown', raiz._arrastre);
  raiz._arrastre = (e) => empezar(e, raiz, op);
  raiz.addEventListener('pointerdown', raiz._arrastre);
  raiz.addEventListener('contextmenu', (e) => { if (raiz.classList.contains('arrastrando') || raiz._pulsando) e.preventDefault(); });
}

/* ---------- Dónde está el puntero ---------- */
function puntoEn(raiz, op, x, y) {
  const bajo = document.elementFromPoint(x, y);
  if (!bajo || !raiz.contains(bajo)) return null;
  const col = bajo.closest('.dia-col');
  if (col) {
    const r = col.getBoundingClientRect();
    return { tipo: 'hora', dia: col.dataset.dia, col, min: ((y - r.top) / op.alto) * 60 + op.hIni * 60 };
  }
  const cab = bajo.closest('.semana-cab [data-dia]');
  if (cab) return { tipo: 'todo', dia: cab.dataset.dia };
  // Mes y fila «Todo el día»: la columna se saca por la posición (las barras tapan las celdas)
  const fila = bajo.closest('.cal-mes-sem, .cal-todo');
  if (!fila) return null;
  const celdas = [...fila.querySelectorAll(':scope > [data-dia]')];
  let mejor = null, dist = Infinity;
  for (const c of celdas) {
    const r = c.getBoundingClientRect();
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    if (d < dist) { dist = d; mejor = c; }
  }
  return mejor ? { tipo: fila.classList.contains('cal-todo') ? 'todo' : 'mes', dia: mejor.dataset.dia } : null;
}

/* ---------- Gesto ---------- */
function empezar(e, raiz, op) {
  if (e.button !== 0 || e.target.closest('button, input, a, .mas')) return;
  const evEl = e.target.closest('[data-ev]');
  const ev = evEl ? op.eventoDe(evEl.dataset.ev) : null;
  if (evEl && !ev) return; // solo lectura (instituto): se queda el clic normal
  const origen = puntoEn(raiz, op, e.clientX, e.clientY);
  if (!origen) return;

  const g = { raiz, op, ev, evEl, origen, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, tactil: e.pointerType === 'touch', activo: false, propuesta: null };
  if (g.tactil) {
    raiz._pulsando = true;
    g.temporizador = setTimeout(() => arrancar(g), ESPERA);
  }
  const mover = (m) => {
    if (m.pointerId !== e.pointerId) return;
    g.x = m.clientX; g.y = m.clientY;
    if (!g.activo) {
      if (Math.hypot(g.x - g.x0, g.y - g.y0) > UMBRAL) { if (g.tactil) terminar(false); else arrancar(g); }
      return;
    }
    m.preventDefault();
    actualizar(g);
  };
  const soltar = (u) => { if (u.pointerId === e.pointerId) terminar(u.type === 'pointerup'); };
  const terminar = (aplicar) => {
    clearTimeout(g.temporizador);
    removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); removeEventListener('pointercancel', soltar);
    raiz._pulsando = false;
    if (!g.activo) return;
    comerClic = true; setTimeout(() => { comerClic = false; }, 400);
    limpiar(g);
    if (aplicar && g.propuesta) {
      if (g.ev) { if (!g.propuesta.igual) op.mover(g.ev, g.propuesta.cambios); }
      else op.crear(g.propuesta.borrador);
    }
  };
  addEventListener('pointermove', mover, { passive: false });
  addEventListener('pointerup', soltar);
  addEventListener('pointercancel', soltar);
}

function arrancar(g) {
  g.activo = true;
  bloqueaScroll = g.tactil;
  g.raiz.classList.add('arrastrando');
  getSelection()?.removeAllRanges();
  if (g.ev) {
    g.evEl.classList.add('origen-arrastre');
    g.offsetMin = g.origen.tipo === 'hora' && g.ev.ini ? g.origen.min - aMin(g.ev.ini) : 0;
    // Copia que sigue al puntero (en la rejilla de horas se ve el hueco de destino en su lugar)
    const r = g.evEl.getBoundingClientRect();
    const f = g.evEl.cloneNode(true);
    f.classList.add('fantasma'); f.classList.remove('origen-arrastre');
    f.removeAttribute('data-ev');
    Object.assign(f.style, { width: Math.min(r.width, 220) + 'px', height: Math.min(r.height, 60) + 'px', left: '0', top: '0', margin: '0', gridColumn: '', gridRow: '' });
    g.dx = Math.min(g.x0 - r.left, Math.min(r.width, 220) - 10); g.dy = Math.min(g.y0 - r.top, 20);
    document.body.append(f);
    g.fantasma = f;
  }
  if (g.tactil) navigator.vibrate?.(12);
  actualizar(g);
}

function actualizar(g) {
  const { raiz, op, ev, origen } = g;
  // Scroll automático en la rejilla de horas al acercarse al borde
  const sc = raiz.querySelector('.cal-cuerpo');
  if (sc) {
    const r = sc.getBoundingClientRect();
    if (g.y < r.top + 36 && g.y > r.top - 40) sc.scrollTop -= 12;
    else if (g.y > r.bottom - 36 && g.y < r.bottom + 40) sc.scrollTop += 12;
  }
  const p = puntoEn(raiz, op, g.x, g.y) || g.ultimo;
  if (g.fantasma) {
    g.fantasma.style.transform = `translate(${g.x - g.dx}px, ${g.y - g.dy}px) rotate(-1.5deg)`;
    g.fantasma.hidden = p?.tipo === 'hora' && origen.tipo === 'hora' && !!ev?.ini && !ev.todoElDia && op.finDe(ev) === ev.fecha;
  }
  if (!p) return;
  g.ultimo = p;

  let horas = null, rango = null, texto = '';
  if (ev) {
    const conHora = !ev.todoElDia && ev.ini && op.finDe(ev) === ev.fecha;
    if (conHora && origen.tipo === 'hora' && p.tipo === 'hora') {
      const dur = Math.max(PASO, aMin(ev.fin) - aMin(ev.ini));
      const ini = Math.min(Math.max(op.hIni * 60, redondear(p.min - g.offsetMin)), 24 * 60 - dur);
      const fin = Math.min(ini + dur, 23 * 60 + 59);
      const cambios = { fecha: p.dia, fechaFin: '', ini: hh(ini), fin: hh(fin) };
      g.propuesta = { cambios, igual: p.dia === ev.fecha && hh(ini) === ev.ini };
      horas = { col: p.col, ini, fin, color: ev.color };
      texto = `${hh(ini)} – ${hh(fin)}`;
    } else {
      const n = entre(origen.dia, p.dia);
      const fecha = sumarDias(ev.fecha, n), fechaFin = op.finDe(ev) !== ev.fecha ? sumarDias(op.finDe(ev), n) : '';
      g.propuesta = { cambios: { fecha, fechaFin }, igual: n === 0 };
      rango = [fecha, fechaFin || fecha];
    }
  } else if (origen.tipo === 'hora' && p.tipo === 'hora') {
    const [a, b] = (origen.dia + hh(Math.floor(origen.min))) <= (p.dia + hh(Math.floor(p.min))) ? [origen, p] : [p, origen];
    let ini = Math.max(op.hIni * 60, Math.floor(a.min / PASO) * PASO), fin = Math.min(23 * 60 + 59, Math.ceil(b.min / PASO) * PASO);
    if (a.dia === b.dia) {
      if (fin - ini < 30) fin = Math.min(23 * 60 + 59, ini + 30);
      horas = { col: a.col, ini, fin, nuevo: true };
      texto = `${hh(ini)} – ${hh(fin)}`;
      g.propuesta = { borrador: { fecha: a.dia, ini: hh(ini), fin: hh(fin) } };
    } else {
      rango = [a.dia, b.dia];
      g.propuesta = { borrador: { fecha: a.dia, fechaFin: b.dia, ini: hh(ini), fin: hh(fin), todoElDia: false } };
    }
  } else {
    const [a, b] = origen.dia <= p.dia ? [origen.dia, p.dia] : [p.dia, origen.dia];
    rango = [a, b];
    g.propuesta = { borrador: { fecha: a, fechaFin: b > a ? b : '', todoElDia: true } };
  }

  // Resaltado de los días
  raiz.querySelectorAll('.cal-mes-d, .cal-todo-celda').forEach((c) => {
    const d = c.dataset.dia;
    c.classList.toggle('destino', !!rango && d >= rango[0] && d <= rango[1]);
  });
  // Hueco en la rejilla de horas
  let pre = raiz.querySelector('.ev-previa');
  if (horas) {
    if (!pre || pre.parentElement !== horas.col) { pre?.remove(); pre = document.createElement('div'); horas.col.append(pre); }
    pre.className = `ev-previa ${horas.color ? 'c-' + horas.color : 'nuevo'}`;
    pre.style.top = ((horas.ini - op.hIni * 60) / 60) * op.alto + 'px';
    pre.style.height = Math.max(20, ((horas.fin - horas.ini) / 60) * op.alto - 3) + 'px';
    pre.innerHTML = `<strong>${ev ? escapar(ev.titulo) : 'Nuevo evento'}</strong>${texto}`;
  } else pre?.remove();
  // Etiqueta con el rango de días
  let etq = document.querySelector('.etq-arrastre');
  if (rango) {
    if (!etq) { etq = document.createElement('div'); etq.className = 'etq-arrastre cristal'; document.body.append(etq); }
    const dias = entre(rango[0], rango[1]) + 1;
    etq.textContent = rango[0] === rango[1] ? cap(fDia.format(deIso(rango[0]))) : `${cap(fDia.format(deIso(rango[0])))} – ${fDia.format(deIso(rango[1]))} · ${dias} días`;
    etq.style.transform = `translate(${Math.min(g.x + 14, innerWidth - 200)}px, ${g.y - (g.tactil ? 70 : 38)}px)`;
  } else etq?.remove();
}

function limpiar(g) {
  bloqueaScroll = false;
  g.raiz.classList.remove('arrastrando');
  g.evEl?.classList.remove('origen-arrastre');
  g.fantasma?.remove();
  g.raiz.querySelector('.ev-previa')?.remove();
  document.querySelector('.etq-arrastre')?.remove();
  g.raiz.querySelectorAll('.destino').forEach((c) => c.classList.remove('destino'));
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const escapar = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
