/* =========================================================
   CALENDARIO
   Vistas Día / Semana / Mes, crear y editar eventos (nombre,
   tipo, horas, importancia, avisos, color, ubicación y
   descripción) y resumen por tipo según la vista.
   Eventos de varios días (fecha + fechaFin) y arrastrar para
   mover o crear (ver cal-arrastre.js).
   Preparado para sincronizar con Google Calendar más adelante.
   ========================================================= */
import { tarjeta, rejilla, esc } from '../ui.js';
import { icono } from '../iconos.js';
import { mes, contador, animarNumeros } from '../graficos.js';
import { datos } from '../datos.js';
import { TIPOS } from '../tipos.js';
import { eventosGoogle, conectadoGoogle, estadoGoogle, conectarGoogle, desconectarGoogle, sincronizarGoogle, subirAGoogle, actualizarEnGoogle, borrarEnGoogle } from '../google.js';
import { usuarioActual } from '../nube.js';
import { eventosInstituto, conectadoInstituto, confInstituto, conectarInstituto, desconectarInstituto, sincronizarInstituto, marcarHechaInstituto } from '../instituto.js';
import { celebrar, felicitar } from '../celebrar.js';
import { finDe, cubre, esLargo } from '../agenda.js';
import { activarArrastre } from '../cal-arrastre.js';

const H_INI = 7, H_FIN = 24, ALTO = 48;
const COLORES = ['cielo', 'lavanda', 'menta', 'melocoton', 'rosa', 'limon'];
const AVISOS = [[0, 'Al empezar'], [10, '10 min'], [30, '30 min'], [60, '1 h'], [1440, '1 día']];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const deIso = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
const aMin = (h) => { const [a, b] = (h || '0:0').split(':').map(Number); return a * 60 + b; };
const sumar = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const lunesDe = (d) => sumar(d, -((d.getDay() + 6) % 7));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (o) => new Intl.DateTimeFormat('es-ES', o);

let estado = { vista: 'semana', fecha: new Date() };
try { estado.vista = localStorage.getItem('hub:cal-vista') || 'semana'; } catch {}
let el, eventos = [];

async function cargarEventos() {
  const propios = await datos.listar('eventos');
  eventos = [...propios.map((p) => ({ ...p, id: p.ref || p.id, _propio: p.id })), ...eventosGoogle(), ...eventosInstituto()];
}

export async function render(sub, contenedor) {
  el = contenedor;
  await cargarEventos();
  document.getElementById('acciones-pagina').innerHTML = `<button class="boton" id="boton-instituto">${conectadoInstituto() ? '● Instituto' : 'Calendario del instituto'}</button><button class="boton" id="boton-google">${conectadoGoogle() ? '● Google Calendar' : 'Conectar Google Calendar'}</button><button class="boton primario" id="nuevo-evento">${icono('calendario')} Nuevo evento</button>`;
  document.getElementById('nuevo-evento').onclick = () => abrirEditor({ fecha: iso(estado.fecha), ini: '10:00', fin: '11:00' });
  document.getElementById('boton-google').onclick = abrirGoogle;
  document.getElementById('boton-instituto').onclick = abrirInstituto;
  pintar();
  // Trae lo último de Google sin bloquear
  const repintar = async (cambio) => { if (cambio && el.isConnected && !document.querySelector('dialog[open]')) { await cargarEventos(); pintar(); } };
  sincronizarGoogle().then(repintar).catch(() => {});
  sincronizarInstituto().then(repintar).catch(() => {});
}

/* ---------- Rango de la vista ---------- */
function rango() {
  const f = estado.fecha;
  if (estado.vista === 'dia') return [f, f];
  if (estado.vista === 'semana') { const l = lunesDe(f); return [l, sumar(l, 6)]; }
  return [new Date(f.getFullYear(), f.getMonth(), 1), new Date(f.getFullYear(), f.getMonth() + 1, 0)];
}
const enRango = (e, [a, b]) => e.fecha <= iso(b) && finDe(e) >= iso(a);
const entreDias = (a, b) => Math.round((deIso(b) - deIso(a)) / 864e5);
const fCorta = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
/** «Lun 7 – mié 9 dic» o «Lun 7 dic · 10:00» */
function cuandoTexto(e) {
  if (esLargo(e)) return `${cap(fCorta.format(deIso(e.fecha)))}${e.ini && !e.todoElDia ? ' ' + e.ini : ''} – ${fCorta.format(deIso(finDe(e)))}${e.fin && !e.todoElDia ? ' ' + e.fin : ''}`;
  return cap(fCorta.format(deIso(e.fecha))) + (e.ini && !e.todoElDia ? ' · ' + e.ini : '');
}

function tituloRango([a, b]) {
  if (estado.vista === 'dia') return cap(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(a));
  if (estado.vista === 'mes') return cap(fmt({ month: 'long', year: 'numeric' }).format(a));
  const m = fmt({ month: 'short' });
  return a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${m.format(b)}` : `${a.getDate()} ${m.format(a)} – ${b.getDate()} ${m.format(b)}`;
}

/* ---------- Pintado ---------- */
let mantenerScroll = false;
function pintar() {
  const scPrevio = el.querySelector('.cal-cuerpo')?.scrollTop;
  const r = rango();
  const visibles = eventos.filter((e) => enRango(e, r));

  // Resumen por tipo: solo los que tienen al menos uno
  const cuenta = {};
  visibles.forEach((e) => { cuenta[e.tipo] = (cuenta[e.tipo] || 0) + 1; });
  const resumen = Object.entries(TIPOS).filter(([k]) => cuenta[k]).map(([k, t], i) =>
    `<span class="resumen-chip c-${t.color}" style="--j:${i}"><b>${contador(cuenta[k])}</b> ${cuenta[k] === 1 ? t.nombre.toLowerCase() : t.plural}</span>`).join('');
  const texto = { dia: 'Hoy tienes', semana: 'Esta semana', mes: 'Este mes' }[estado.vista];

  const cabecera = `
    <div class="cal-barra">
      <div class="segmentado cal-vistas">${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']].map(([v, t]) =>
        `<button type="button" data-vista="${v}" class="${estado.vista === v ? 'activo' : ''}">${t}</button>`).join('')}</div>
      <div class="cal-nav">
        <button type="button" class="boton" data-ir="-1" aria-label="Anterior">‹</button>
        <button type="button" class="boton" data-ir="0">Hoy</button>
        <button type="button" class="boton" data-ir="1" aria-label="Siguiente">›</button>
        <strong>${tituloRango(r)}</strong>
      </div>
    </div>
    ${resumen ? `<div class="resumen-vista"><span class="cifra-sub">${estado.vista === 'dia' && iso(estado.fecha) !== iso(new Date()) ? 'Ese día' : texto}:</span>${resumen}</div>` : ''}`;

  const cuerpo = estado.vista === 'mes' ? vistaMes(r) : vistaHoras(r);
  const proximos = eventos.filter((e) => finDe(e) >= iso(new Date())).sort((a, b) => (a.fecha + (a.ini || '')).localeCompare(b.fecha + (b.ini || ''))).slice(0, 5);

  el.innerHTML = rejilla(
    tarjeta({ titulo: tituloRango(r), icono: 'calendario', color: 'cielo', ancho: '2', clase: 'cal-principal', contenido: cabecera + cuerpo }),
    tarjeta({ titulo: cap(fmt({ month: 'long', year: 'numeric' }).format(estado.fecha)), icono: 'calendario', color: 'lavanda', contenido: `
      <div class="mini-mes">${mes(estado.fecha, (d) => {
        const f = iso(new Date(estado.fecha.getFullYear(), estado.fecha.getMonth(), d));
        return (eventos.some((e) => cubre(e, f) && e.tipo === 'examen') ? 'c-rosa ' : eventos.some((e) => cubre(e, f) && e.tipo !== 'clase' && e.tipo !== 'deporte') ? 'c-cielo ' : '') + (f === iso(estado.fecha) ? 'sel' : '');
      })}</div>
      <p class="cifra-sub" style="margin-top:10px">Próximos</p>
      <ul class="lista-d">${proximos.map((e, j) => `<li style="--j:${j}" data-ev="${e.id}" class="clicable">
        <span class="prioridad" style="background:var(--${e.color}-f)"></span>
        <div class="principal"><strong>${esc(e.titulo)}</strong><small>${cuandoTexto(e)}</small></div>
        ${e.importancia === 'alta' ? '<span class="etq c-rosa">Importante</span>' : ''}</li>`).join('')}</ul>` }),
  );
  el.querySelector('.cal-principal h3').textContent = 'Calendario';
  conectar();
  animarNumeros(el, 100);
  const sc = el.querySelector('.cal-cuerpo');
  if (sc) sc.scrollTop = mantenerScroll && scPrevio != null ? scPrevio : Math.max(0, (Math.max(new Date().getHours(), 9) - H_INI - 2) * ALTO);
  mantenerScroll = false;
}

function vistaHoras([a]) {
  const dias = estado.vista === 'dia' ? [a] : Array.from({ length: 7 }, (_, i) => sumar(a, i));
  const hoy = iso(new Date());
  const cols = dias.length;
  const cab = dias.map((d) => `<div class="${iso(d) === hoy ? 'hoy' : ''}" data-dia="${iso(d)}">${fmt({ weekday: 'short' }).format(d)}<b>${d.getDate()}</b></div>`).join('');
  // Fila «Todo el día»: eventos de día entero y de varios días, como barras que cruzan los días
  const d0 = iso(dias[0]), dN = iso(dias[cols - 1]);
  const arriba = eventos.filter((e) => (e.todoElDia || esLargo(e)) && e.fecha <= dN && finDe(e) >= d0);
  const piezas = carriles(arriba, d0, cols);
  const nFilas = Math.max(1, ...piezas.map((p) => p.c + 1));
  const todoDia = `<div class="cal-todo" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr));grid-template-rows:repeat(${nFilas}, 22px)">
    ${dias.map((d, i) => `<div class="cal-todo-celda" data-dia="${iso(d)}" style="grid-column:${i + 1}"></div>`).join('')}
    ${piezas.map((p) => barra(p)).join('')}</div>`;

  let j = 0;
  const columnas = dias.map((d) => {
    const lista = eventos.filter((e) => e.fecha === iso(d) && !e.todoElDia && !esLargo(e)).sort((x, y) => aMin(x.ini) - aMin(y.ini));
    // Reparto en carriles cuando se solapan
    const carriles = [];
    lista.forEach((e) => {
      let c = carriles.findIndex((fin) => fin <= aMin(e.ini));
      if (c < 0) { c = carriles.length; carriles.push(0); }
      carriles[c] = aMin(e.fin); e._c = c;
    });
    const n = Math.max(1, carriles.length);
    const evs = lista.map((e) => {
      const top = ((aMin(e.ini) - H_INI * 60) / 60) * ALTO, alto = Math.max(22, ((aMin(e.fin) - aMin(e.ini)) / 60) * ALTO - 3);
      return `<div class="ev c-${e.color}" data-ev="${e.id}" style="top:${top}px;height:${alto}px;left:calc(${(e._c / n) * 100}% + 3px);width:calc(${100 / n}% - 6px);--j:${j++}">
        ${e.importancia === 'alta' ? '<span class="imp" title="Importante"></span>' : ''}<strong>${esc(e.titulo)}</strong>${e.ini} – ${e.fin}${e.lugar ? `<br>${esc(e.lugar)}` : ''}</div>`;
    }).join('');
    const ahora = new Date(), min = ahora.getHours() * 60 + ahora.getMinutes();
    const linea = iso(d) === hoy && min >= H_INI * 60 ? `<div class="ahora" style="top:${((min - H_INI * 60) / 60) * ALTO}px"></div>` : '';
    return `<div class="dia-col" data-dia="${iso(d)}" style="height:${(H_FIN - H_INI) * ALTO}px">${evs}${linea}</div>`;
  }).join('');
  const horas = Array.from({ length: H_FIN - H_INI }, (_, k) => `<span>${String(H_INI + k).padStart(2, '0')}:00</span>`).join('');
  const plantilla = `48px repeat(${cols}, minmax(0, 1fr))`;
  return `<div class="cal-scroll ${cols === 1 ? 'un-dia' : ''}">
    <div class="semana" style="grid-template-columns:${plantilla}"><div class="semana-cab"><div></div>${cab}</div></div>
    <div class="semana" style="grid-template-columns:${plantilla}"><div class="horas-todo">Todo el día</div>${todoDia}</div>
    <div class="cal-cuerpo"><div class="semana" style="grid-template-columns:${plantilla}"><div class="horas">${horas}</div>${columnas}</div></div>
  </div>`;
}

/** Reparte los eventos de un tramo de días en filas sin que se pisen (los largos primero) */
function carriles(lista, d0, n) {
  const fin = [];
  return lista
    .map((e) => ({ e, s: Math.max(0, entreDias(d0, e.fecha)), f: Math.min(n - 1, entreDias(d0, finDe(e))) }))
    .sort((x, y) => (y.f - y.s) - (x.f - x.s) || x.s - y.s || (x.e.todoElDia ? -1 : 0) - (y.e.todoElDia ? -1 : 0) || aMin(x.e.ini) - aMin(y.e.ini))
    .map((p) => {
      let c = fin.findIndex((u) => u < p.s);
      if (c < 0) { c = fin.length; fin.push(-1); }
      fin[c] = p.f;
      return { ...p, c, corteIzq: p.e.fecha < iso(sumar(deIso(d0), p.s)), corteDer: finDe(p.e) > iso(sumar(deIso(d0), p.f)) };
    });
}

function barra(p, fila = p.c + 1) {
  const e = p.e;
  const hora = e.ini && !e.todoElDia && !p.corteIzq ? e.ini + ' ' : '';
  return `<span class="pildora c-${e.color} ${e.hecha ? 'hecha' : ''} ${p.f > p.s || esLargo(e) ? 'larga' : ''} ${p.corteIzq ? 'corte-izq' : ''} ${p.corteDer ? 'corte-der' : ''}" data-ev="${e.id}" title="${esc(e.titulo)}"
    style="grid-column:${p.s + 1} / ${p.f + 2};grid-row:${fila}">${e.hecha ? '✓ ' : e.importancia === 'alta' ? '● ' : ''}${p.corteIzq ? '‹ ' : ''}${hora}${esc(e.titulo)}</span>`;
}

function vistaMes([a, b]) {
  const ini = lunesDe(a), hoy = iso(new Date());
  const celdas = [];
  for (let d = ini; d <= b || celdas.length % 7; d = sumar(d, 1)) celdas.push(d);
  const MAX = 3;
  const semanas = [];
  for (let k = 0; k < celdas.length; k += 7) {
    const dias = celdas.slice(k, k + 7), d0 = iso(dias[0]), d6 = iso(dias[6]);
    const piezas = carriles(eventos.filter((e) => e.fecha <= d6 && finDe(e) >= d0), d0, 7);
    // Lo que no cabe en 3 filas se cuenta como «+N más» en cada día
    const ocultos = Array(7).fill(0);
    piezas.filter((p) => p.c >= MAX).forEach((p) => { for (let i = p.s; i <= p.f; i++) ocultos[i]++; });
    semanas.push(`<div class="cal-mes-sem">
      ${dias.map((d, i) => `<div class="cal-mes-d ${d.getMonth() !== a.getMonth() ? 'fuera' : ''} ${iso(d) === hoy ? 'hoy' : ''}" data-dia="${iso(d)}" style="grid-column:${i + 1};--j:${k + i}"><span class="num">${d.getDate()}</span></div>`).join('')}
      ${piezas.filter((p) => p.c < MAX).map((p) => barra(p, p.c + 2)).join('')}
      ${ocultos.map((n, i) => n ? `<span class="mas" data-dia="${iso(dias[i])}" style="grid-column:${i + 1}">+${n} más</span>` : '').join('')}
    </div>`);
  }
  return `<div class="cal-mes">
    <div class="cal-mes-cab">${['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((n) => `<div class="cal-mes-ds">${n}</div>`).join('')}</div>
    ${semanas.join('')}
  </div>`;
}

/* ---------- Interacción ---------- */
function conectar() {
  el.querySelectorAll('[data-vista]').forEach((b) => b.onclick = () => {
    estado.vista = b.dataset.vista; try { localStorage.setItem('hub:cal-vista', estado.vista); } catch {} pintar();
  });
  el.querySelectorAll('[data-ir]').forEach((b) => b.onclick = () => {
    const n = +b.dataset.ir, f = estado.fecha;
    if (!n) estado.fecha = new Date();
    else if (estado.vista === 'dia') estado.fecha = sumar(f, n);
    else if (estado.vista === 'semana') estado.fecha = sumar(f, 7 * n);
    else estado.fecha = new Date(f.getFullYear(), f.getMonth() + n, 1);
    pintar();
  });
  el.querySelectorAll('[data-ev]').forEach((x) => x.onclick = (e) => { e.stopPropagation(); const v = eventos.find((v) => v.id === x.dataset.ev); v?._instituto ? verInstituto(v) : abrirEditor(v); });
  // Clic en una hora libre: nuevo evento a esa hora
  el.querySelectorAll('.dia-col').forEach((c) => c.onclick = (e) => {
    const y = e.clientY - c.getBoundingClientRect().top;
    const min = Math.floor(((y / ALTO) * 60) / 30) * 30 + H_INI * 60;
    const hh = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    abrirEditor({ fecha: c.dataset.dia, ini: hh(min), fin: hh(min + 60) });
  });
  // Clic en un día del mes o de la cabecera: vista día
  el.querySelectorAll('.cal-mes-d, .cal-mes .mas, .semana-cab [data-dia]').forEach((c) => c.onclick = () => { estado.fecha = deIso(c.dataset.dia); estado.vista = 'dia'; pintar(); });
  el.querySelectorAll('.mini-mes .d:not(.vacio)').forEach((c) => c.onclick = () => {
    estado.fecha = new Date(estado.fecha.getFullYear(), estado.fecha.getMonth(), +c.textContent); estado.vista = 'dia'; pintar();
  });
  // Arrastrar: mover eventos o crear uno nuevo con el rango arrastrado
  const zona = el.querySelector('.cal-principal');
  if (zona) activarArrastre(zona, {
    alto: ALTO, hIni: H_INI, finDe,
    eventoDe: (id) => { const v = eventos.find((x) => x.id === id); return v && (v._propio || v._google) ? v : null; },
    mover: moverEvento,
    crear: (b) => abrirEditor({ ini: '10:00', fin: '11:00', ...b }),
  });
}

/* ---------- Guardar ---------- */
const CAMPOS = ['titulo', 'fecha', 'fechaFin', 'todoElDia', 'ini', 'fin', 'tipo', 'color', 'importancia', 'lugar', 'descripcion', 'avisos'];
const filaDe = (e) => Object.fromEntries(CAMPOS.map((k) => [k, e[k] ?? (k === 'avisos' ? [] : k === 'todoElDia' ? false : '')]));

/** Guarda en la app y/o en Google según de dónde venga el evento */
async function guardarFila(e, fila) {
  if (e._google) await actualizarEnGoogle(e.googleId, fila);
  else if (e._propio) {
    await datos.actualizar('eventos', e._propio, fila);
    if (e.googleId) actualizarEnGoogle(e.googleId, fila).catch(() => {});
  } else {
    const nuevoEv = await datos.crear('eventos', fila);
    subirAGoogle(nuevoEv).then((googleId) => googleId && datos.actualizar('eventos', nuevoEv.id, { googleId }));
  }
}

async function moverEvento(ev, cambios) {
  const antes = filaDe(ev), ref = { _propio: ev._propio, _google: ev._google, googleId: ev.googleId };
  const fila = { ...antes, ...cambios };
  Object.assign(ev, cambios); mantenerScroll = true; pintar(); // se ve al momento
  try { await guardarFila(ref, fila); }
  catch (err) { avisoFlotante(`No se ha podido mover: ${err.message}`); }
  await cargarEventos(); mantenerScroll = true; pintar();
  const dia = fmt({ weekday: 'long', day: 'numeric' }).format(deIso(fila.fecha));
  avisoFlotante(`«${fila.titulo}» movido al ${dia}${fila.ini && !fila.todoElDia && !esLargo(fila) ? ' a las ' + fila.ini : ''}`, async () => {
    try { await guardarFila(ref, antes); } catch (err) { avisoFlotante(err.message); }
    await cargarEventos(); mantenerScroll = true; pintar();
  });
}

function avisoFlotante(texto, deshacer) {
  document.querySelector('.aviso-flotante.cal-aviso')?.remove();
  const a = document.createElement('div');
  a.className = 'aviso-flotante cristal cal-aviso';
  a.innerHTML = `<span>${esc(texto)}</span>${deshacer ? '<button type="button" class="boton">Deshacer</button>' : ''}`;
  a.querySelector('button')?.addEventListener('click', () => { a.remove(); deshacer(); });
  document.body.append(a);
  const quitar = () => { a.remove(); removeEventListener('hashchange', quitar); };
  addEventListener('hashchange', quitar);
  setTimeout(quitar, 6000);
}

/* ---------- Editor de eventos ---------- */
function abrirEditor(ev = {}) {
  const nuevo = !ev.id;
  const e = { titulo: '', tipo: 'evento', color: 'melocoton', importancia: 'media', avisos: [30], todoElDia: false, descripcion: '', lugar: '', ...ev };
  let dlg = document.getElementById('panel-evento');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'panel-evento'; dlg.className = 'hoja cristal';
    document.body.append(dlg);
    dlg.addEventListener('click', (x) => { if (x.target === dlg || x.target.closest('[data-cerrar]')) dlg.close(); });
  }
  dlg.innerHTML = `
    <div class="hoja-cabecera"><h2>${nuevo ? 'Nuevo evento' : 'Editar evento'}</h2><button class="cerrar" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button></div>
    <form class="hoja-cuerpo form-evento" id="form-evento">
      <input class="campo titulo-ev" name="titulo" placeholder="Añade un título" required value="${esc(e.titulo)}">
      <div class="grupo"><p class="grupo-titulo">Tipo</p>
        <div class="chips">${Object.entries(TIPOS).map(([k, t]) => `<button type="button" class="chip-opcion ${e.tipo === k ? 'activo' : ''}" data-tipo="${k}">${t.nombre}</button>`).join('')}</div></div>
      <div class="grupo"><p class="grupo-titulo">Cuándo</p>
        <div class="fila fechas-ev"><label>Empieza<input class="campo" type="date" name="fecha" value="${e.fecha}" required></label><label>Termina<input class="campo" type="date" name="fechaFin" value="${e.fechaFin && e.fechaFin > e.fecha ? e.fechaFin : e.fecha}" min="${e.fecha}" required></label></div>
        <label class="fila"><input type="checkbox" name="todoElDia" ${e.todoElDia ? 'checked' : ''}> Todo el día</label>
        <div class="fila horas-ev" ${e.todoElDia ? 'hidden' : ''}><input class="campo" type="time" name="ini" value="${e.ini || '10:00'}"> – <input class="campo" type="time" name="fin" value="${e.fin || '11:00'}"></div></div>
      <div class="grupo"><p class="grupo-titulo">Importancia</p>
        <div class="segmentado" data-grupo="importancia">${[['baja', 'Baja'], ['media', 'Media'], ['alta', 'Alta']].map(([v, t]) => `<button type="button" data-valor="${v}" class="${e.importancia === v ? 'activo' : ''}">${t}</button>`).join('')}</div></div>
      <div class="grupo"><p class="grupo-titulo">Color</p>
        <div class="muestras">${COLORES.map((c) => `<button type="button" class="muestra c-${c} ${e.color === c ? 'activo' : ''}" style="background:var(--${c}-f)" data-color="${c}" aria-label="${c}"></button>`).join('')}</div></div>
      <div class="grupo"><p class="grupo-titulo">Avisos</p>
        <div class="chips">${AVISOS.map(([m, t]) => `<button type="button" class="chip-opcion ${e.avisos?.includes(m) ? 'activo' : ''}" data-aviso="${m}">${t}</button>`).join('')}</div>
        <p class="nota">Te llegan como notificación si las tienes activadas en Ajustes → Notificaciones.</p></div>
      <div class="grupo"><p class="grupo-titulo">Ubicación</p><input class="campo" name="lugar" value="${esc(e.lugar || '')}" placeholder="Dónde"></div>
      <div class="grupo"><p class="grupo-titulo">Descripción</p><textarea class="campo" name="descripcion" rows="3" placeholder="Notas, enlaces…">${esc(e.descripcion || '')}</textarea></div>
      <div class="botones">
        <button class="boton primario" type="submit">Guardar</button>
        ${nuevo ? '' : '<button class="boton peligro" type="button" id="borrar-ev">Eliminar</button>'}
      </div>
    </form>`;
  const f = dlg.querySelector('form');
  f.todoElDia.onchange = () => { dlg.querySelector('.horas-ev').hidden = f.todoElDia.checked; };
  // Si cambias el inicio, el fin se mueve con él (mantiene la duración)
  let inicioPrevio = f.fecha.value;
  f.fecha.onchange = () => {
    if (f.fecha.value && inicioPrevio && f.fechaFin.value) {
      const dur = Math.max(0, entreDias(inicioPrevio, f.fechaFin.value));
      f.fechaFin.value = iso(sumar(deIso(f.fecha.value), dur));
    }
    f.fechaFin.min = f.fecha.value; inicioPrevio = f.fecha.value;
  };
  dlg.querySelectorAll('[data-tipo]').forEach((b) => b.onclick = () => {
    e.tipo = b.dataset.tipo; e.color = TIPOS[e.tipo].color;
    if (nuevo && e.tipo === 'recordatorio' && !f.todoElDia.checked) { f.todoElDia.checked = true; f.todoElDia.onchange(); }
    dlg.querySelectorAll('[data-tipo]').forEach((x) => x.classList.toggle('activo', x === b));
    dlg.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('activo', x.dataset.color === e.color));
  });
  dlg.querySelectorAll('[data-grupo] button').forEach((b) => b.onclick = () => {
    e.importancia = b.dataset.valor; b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('activo', x === b));
  });
  dlg.querySelectorAll('[data-color]').forEach((b) => b.onclick = () => {
    e.color = b.dataset.color; dlg.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('activo', x === b));
  });
  dlg.querySelectorAll('[data-aviso]').forEach((b) => b.onclick = () => b.classList.toggle('activo'));

  f.onsubmit = async (x) => {
    x.preventDefault();
    const fechaFin = f.fechaFin.value > f.fecha.value ? f.fechaFin.value : '';
    const fila = {
      titulo: f.titulo.value.trim(), fecha: f.fecha.value, fechaFin, todoElDia: f.todoElDia.checked,
      ini: f.todoElDia.checked ? '' : f.ini.value, fin: f.todoElDia.checked ? '' : (fechaFin || f.fin.value > f.ini.value ? f.fin.value : f.ini.value),
      tipo: e.tipo, color: e.color, importancia: e.importancia, lugar: f.lugar.value.trim(), descripcion: f.descripcion.value.trim(),
      avisos: [...dlg.querySelectorAll('[data-aviso].activo')].map((b) => +b.dataset.aviso),
    };
    const boton = f.querySelector('[type=submit]'); boton.disabled = true;
    try { await guardarFila(e, fila); } catch (err) { boton.disabled = false; alert(err.message); return; }
    celebrar(boton, 'pequeno');
    dlg.close(); estado.fecha = deIso(fila.fecha); await cargarEventos(); pintar();
  };
  dlg.querySelector('#borrar-ev')?.addEventListener('click', async () => {
    try {
      if (e._google) await borrarEnGoogle(e.googleId);
      else { await datos.borrar('eventos', e._propio); if (e.googleId) borrarEnGoogle(e.googleId).catch(() => {}); }
    } catch (err) { alert(err.message); return; }
    dlg.close(); await cargarEventos(); pintar();
  });
  dlg.showModal();
  if (nuevo) f.titulo.focus();
}

/* ---------- Google Calendar ---------- */
function abrirGoogle() {
  let dlg = document.getElementById('panel-google');
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'panel-google'; dlg.className = 'hoja cristal'; document.body.append(dlg);
    dlg.addEventListener('click', (x) => { if (x.target === dlg || x.target.closest('[data-cerrar]')) dlg.close(); });
  }
  const g = estadoGoogle(), sesion = !!usuarioActual();
  dlg.innerHTML = `<div class="hoja-cabecera"><h2>Google Calendar</h2><button class="cerrar" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button></div>
    <div class="hoja-cuerpo">
      ${g.conectado ? `<p class="nota" style="margin-top:0">Conectado${g.correo ? ` con <b>${esc(g.correo)}</b>` : ''}. Tus eventos de Google salen aquí, en Próximos eventos y, si son entregas, exámenes o recordatorios, en Prioridades de hoy. Lo que crees en la app o con Elena se guarda también en Google.</p>
        <div class="botones"><button class="boton primario" data-sinc>Sincronizar ahora</button><button class="boton peligro" data-desc>Desconectar</button></div>`
      : `<p class="nota" style="margin-top:0">Conecta tu Google Calendar para ver tus eventos aquí y que lo que apuntes en la app (o le digas a Elena) aparezca también en Google, en el móvil y en el Mac.</p>
        ${sesion ? '<div class="botones"><button class="boton primario" data-con>Conectar con Google</button></div><p class="nota">Google te avisará de que la app no está verificada: pulsa «Configuración avanzada» y luego «Ir a EVANGELISTA\'S HUB». Es tu propia app.</p>' : '<p class="nota"><b>Primero inicia sesión en Perfil.</b></p>'}`}
      <p class="nota" data-msg></p>
    </div>`;
  const msg = dlg.querySelector('[data-msg]');
  const ocupado = (b, t) => { b.disabled = true; b.textContent = t; };
  dlg.querySelector('[data-con]')?.addEventListener('click', async (ev) => { ocupado(ev.target, 'Abriendo Google…'); try { await conectarGoogle(); } catch (err) { msg.textContent = err.message; ev.target.disabled = false; ev.target.textContent = 'Conectar con Google'; } });
  dlg.querySelector('[data-sinc]')?.addEventListener('click', async (ev) => { ocupado(ev.target, 'Sincronizando…'); try { await sincronizarGoogle(); dlg.close(); await cargarEventos(); pintar(); } catch (err) { msg.textContent = err.message; ev.target.disabled = false; ev.target.textContent = 'Sincronizar ahora'; } });
  dlg.querySelector('[data-desc]')?.addEventListener('click', async (ev) => { ocupado(ev.target, 'Desconectando…'); try { await desconectarGoogle(); } catch {} dlg.close(); dispatchEvent(new Event('hub:recargar')); });
  dlg.showModal();
}

/* ---------- Calendario del instituto (iCal, solo lectura) ---------- */
function hojaSimple(id) {
  let dlg = document.getElementById(id);
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = id; dlg.className = 'hoja cristal'; document.body.append(dlg);
    dlg.addEventListener('click', (x) => { if (x.target === dlg || x.target.closest('[data-cerrar]')) dlg.close(); });
  }
  return dlg;
}

function verInstituto(e) {
  const dlg = hojaSimple('panel-ev-instituto');
  const cuando = cap(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(e.fecha + 'T12:00'))) + (e.limite ? ` · hasta las ${e.limite}` : e.todoElDia || !e.ini ? '' : ` · ${e.ini}${e.fin ? ` – ${e.fin}` : ''}`);
  dlg.innerHTML = `<div class="hoja-cabecera"><h2>${esc(e.titulo)}</h2><button class="cerrar" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button></div>
    <div class="hoja-cuerpo">
      <p class="nota" style="margin-top:0"><b>${esc(TIPOS[e.tipo]?.nombre || 'Evento')}</b> · ${esc(cuando)}${e.lugar ? `<br>${esc(e.lugar)}` : ''}</p>
      ${e.descripcion ? `<p class="nota" style="white-space:pre-line">${esc(e.descripcion)}</p>` : ''}
      <label class="fila"><input type="checkbox" data-hecha ${e.hecha ? 'checked' : ''}> Hecho</label>
      <p class="nota">Viene del calendario del instituto. Para cambiarlo, hazlo en el aula virtual.</p>
    </div>`;
  dlg.querySelector('[data-hecha]').addEventListener('change', async (x) => {
    marcarHechaInstituto(e.id.slice(2), x.target.checked);
    if (x.target.checked) celebrar(x.target, 'pequeno');
    await cargarEventos(); pintar();
  });
  dlg.showModal();
}

function abrirInstituto() {
  const dlg = hojaSimple('panel-instituto');
  const c = confInstituto(), sesion = !!usuarioActual();
  dlg.innerHTML = `<div class="hoja-cabecera"><h2>Calendario del instituto</h2><button class="cerrar" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button></div>
    <div class="hoja-cuerpo">
      ${c?.url ? `<p class="nota" style="margin-top:0">Conectado a <b>${esc(c.nombre || 'Instituto')}</b>. Las entregas, exámenes y clases del aula virtual salen aquí, en Próximos eventos y, si son entregas o exámenes, en Prioridades de hoy. Se actualiza solo cada vez que abres la app.</p>
        <div class="botones"><button class="boton primario" data-sinc>Actualizar ahora</button><button class="boton peligro" data-desc>Desconectar</button></div>`
      : `<p class="nota" style="margin-top:0">Pega el enlace de exportación del calendario de tu aula virtual. En Moodle: <b>Calendario → Exportar calendario</b>, elige «Todos los cursos» y «Eventos recientes y próximos», pulsa <b>Obtener URL del calendario</b> y cópiala.</p>
        ${sesion ? `<input class="campo" data-url type="url" inputmode="url" placeholder="https://…/calendar/export_execute.php?…" autocomplete="off">
        <div class="botones"><button class="boton primario" data-con>Conectar</button></div>` : '<p class="nota"><b>Primero inicia sesión en Perfil.</b></p>'}`}
      <p class="nota" data-msg></p>
    </div>`;
  const msg = dlg.querySelector('[data-msg]');
  const ocupado = (b, t) => { b.disabled = true; b.dataset.txt = b.textContent; b.textContent = t; };
  const libre = (b) => { b.disabled = false; b.textContent = b.dataset.txt; };
  dlg.querySelector('[data-con]')?.addEventListener('click', async (ev) => {
    const url = dlg.querySelector('[data-url]').value.trim();
    if (!url) { msg.textContent = 'Pega primero el enlace.'; return; }
    ocupado(ev.target, 'Conectando…');
    try { const n = await conectarInstituto(url); dlg.close(); await render(null, el); felicitar(`Instituto conectado: ${n} ${n === 1 ? 'evento' : 'eventos'}`); }
    catch (err) { msg.textContent = err.message; libre(ev.target); }
  });
  dlg.querySelector('[data-sinc]')?.addEventListener('click', async (ev) => {
    ocupado(ev.target, 'Actualizando…');
    try { await sincronizarInstituto(); dlg.close(); await cargarEventos(); pintar(); } catch (err) { msg.textContent = err.message; libre(ev.target); }
  });
  dlg.querySelector('[data-desc]')?.addEventListener('click', async () => { desconectarInstituto(); dlg.close(); await render(null, el); });
  dlg.showModal();
}

