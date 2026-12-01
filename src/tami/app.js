// app.js — junta todo en la página: avatar + voz + subtítulos + conversación + ciclo de feria.
//
// Ciclo de feria:
//   - nadie le habla → cada ~90 s invita a quien pase («¿Ya sabes qué carrera…?»)
//   - alguien conversa y luego se queda callado 90 s → se despide y empieza de cero para el siguiente

import { crearAvatar } from './avatar.js';
import { Voz } from './voz.js';
import { Oido } from './oido.js';
import { crearDemo } from './demo.js';

const INVITAR_CADA = 90_000;      // ms sin nadie → invita en voz alta (era 45 s: en un auditorio lleno cansaba;
                                  // entre medio, las poses de ocio llaman la atención sin ruido)
const DESPEDIRSE_TRAS = 90_000;   // ms sin respuesta en medio de una charla → se despide y reinicia
const UNIFORME = { Tops: '#1b1b1b', Bottoms: '#2a2a2a' }; // polera negra (colores de Unifranz)

const $ = (id) => document.getElementById(id);
// modo stand (pantalla completa en la feria) o escritorio (ventanita): lo dice main.js en la dirección
const STAND = new URLSearchParams(location.search).get('modo') === 'stand';
document.body.classList.toggle('stand', STAND);
// escala del modo stand (tami.css usa --z): 1 en una laptop 1366×768, más en monitores y TV grandes.
// Se toma el lado más justo (ancho o alto) para que nada se salga de la pantalla.
// VERTICAL (25/11): si la pantalla es más alta que ancha (monitor girado), el stand cambia solo a un diseño de
// «tótem»: Tami grande arriba, casi de cuerpo entero, y el texto abajo. Sin menú (en la feria un visitante podría
// desconfigurarlo). Se puede forzar con INICIAR_TAMI.bat --vertical / --horizontal (main.js → ?orientacion=).
const ORIENTACION = new URLSearchParams(location.search).get('orientacion'); // 'vertical' | 'horizontal' | null
const esVertical = () => (ORIENTACION ? ORIENTACION === 'vertical' : innerHeight > innerWidth * 1.1);
function escalar() {
  const vertical = esVertical();
  document.body.classList.toggle('vertical', vertical);
  // en vertical se mide contra un 768×1366 (la misma pantalla, girada): el texto queda del mismo tamaño
  const z = vertical ? Math.min(innerWidth / 768, innerHeight / 1366) : Math.min(innerWidth / 1366, innerHeight / 768);
  document.body.style.setProperty('--z', Math.max(0.8, z).toFixed(3));
}
if (STAND) { escalar(); addEventListener('resize', escalar); }
// modo feria (blindado): muestra el botón de minimizar
document.body.classList.toggle('feria', new URLSearchParams(location.search).get('feria') === '1');
let minimizada = false; // mientras está minimizada no habla ni invita (Juan está usando otra ventana)
const burbuja = $('burbuja');
const burbujaTexto = $('burbuja-texto');
const entrada = $('entrada');
const estado = $('estado');

const avatar = await crearAvatar($('avatar'), '../../avatar/tami.vrm', { uniforme: UNIFORME });
avatar.emocion('relaxed', 0.3);
// encuadre de la cámara según la orientación (y otra vez si giran el monitor con Tami abierta)
const encuadrar = () => avatar.encuadrar(STAND && esVertical() ? 'vertical' : 'normal');
encuadrar();
if (STAND) addEventListener('resize', encuadrar);
// las demos de cuando está sola (solo en el stand: en la ventanita de escritorio no hay lugar)
const demo = crearDemo($('demo-lienzo'), $('demo-titulo'), $('demo-sub'));

const voz = new Voz({
  alVolumen: (v) => avatar.boca(v),
  alEmpezar: () => { avatar.mirar(0, 0); avatar.emocion('happy', 0.35); },
  alTerminar: () => { avatar.emocion('relaxed', 0.3); if (!pensando && !explicando) ocultarLuego(12_000); },
});

// --- subtítulos ----------------------------------------------------------------------------------
let ocultarBurbuja = null;
function mostrarBurbuja(contenido, { estudiante = false, html = false } = {}) {
  // habla alguien (o ella): la demo se va para dejar lugar a la burbuja. EXCEPTO en la presentación F7:
  // ahí la demo ES la lámina (memoria, camino) y los subtítulos van en la franja de abajo (1/12: se borraban).
  if (!document.body.classList.contains('con-jurado')) demo.ocultar();
  clearTimeout(ocultarBurbuja);
  burbuja.classList.remove('oculta');
  burbuja.classList.toggle('estudiante', estudiante);
  if (html) burbujaTexto.innerHTML = contenido; else burbujaTexto.textContent = contenido;
  // texto largo: mostrar el FINAL (lo que está diciendo ahora); lo de arriba se desvanece (tami.css .desborda)
  burbuja.scrollTop = burbuja.scrollHeight;
  burbuja.classList.toggle('desborda', burbuja.scrollHeight > burbuja.clientHeight + 2);
}
function ocultarLuego(ms = 12_000) {
  clearTimeout(ocultarBurbuja);
  ocultarBurbuja = setTimeout(() => burbuja.classList.add('oculta'), ms);
}
const PENSANDO = '<span class="pensando"><span></span><span></span><span></span></span>';
// lo que escribe o dice el estudiante nunca se mete como HTML tal cual (alguien podría escribir <img …>)
const escaparHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// --- conversación --------------------------------------------------------------------------------
let enCharla = false;       // ¿hay un estudiante conversando ahora?
let ultimaActividad = Date.now();
let ultimaInvitacion = 0;
let pensando = false;

// --- gestos según lo que dice ---------------------------------------------------------------------
// Como una persona: las manos acompañan las palabras. Se elige por frase (la frase llega justo antes de decirla).
const GESTO_POR_FRASE = [
  [/\bsoy tami\b|\bme llamo tami\b/i, 'yo'],
  [/admisiones|no tengo (ese|el|esos) dato|no est[aá] en (los|mis) datos|no (lo )?s[eé]\b|no tenemos esa/i, 'noSe'],
  [/te recomiendo|encaja(r[ií]a)? (perfecto|muy bien)|ideal para ti|qu[eé] (lindo|genial|emoci[oó]n)|me encanta/i, 'alegria'],
];
function gestoPara(frase) {
  return GESTO_POR_FRASE.find(([re]) => re.test(frase))?.[1] || null;
}
// La cara acompaña cada frase cuando EMPIEZA a sonar (25/11): si pregunta, sube las cejas (curiosa); si dice algo
// alegre, sonríe más. Valores elegidos con fotos: surprised > 0,3 abre la boca raro; happy > 0,45 cierra los ojos.
function caraPara(frase) {
  if (/\?\s*[)»"]?\s*$/.test(frase)) return ["surprised", 0.2];
  if (/qu[eé] (bien|lindo|genial|emoci[oó]n|bueno)|me encanta|genial|excelente|felicidades|incre[ií]ble|perfecto|¡qu[eé] gusto/i.test(frase)) return ["happy", 0.42];
  return ["happy", 0.32];
}
// SUBTÍTULOS SINCRONIZADOS (25/11): en el ensayo el globo mostraba todo el texto apenas el cerebro lo escribía,
// mucho antes de que la voz lo dijera. Ahora cada frase se agrega al globo cuando EMPIEZA A SONAR (como los
// subtítulos de una película). Si la voz falla, voz.js avisa igual y el texto aparece sin audio.
let dicho = '';                        // lo que ya dijo en esta respuesta (se vacía con cada pregunta o invitación)
const alSonarFrase = (frase, g = null, subtitulo = true) => () => {
  if (subtitulo) {
    dicho = dicho ? `${dicho} ${frase}` : frase;
    // con la malla o las láminas, el subtítulo es una franja chica: solo la frase que suena (como en la tele)
    const franja = STAND && document.body.matches('.con-malla, .con-jurado');
    mostrarBurbuja(franja ? frase : dicho);
  }
  avatar.emocion(...caraPara(frase));
  if (g) { avatar.gesto(g); proximoExplicar = Date.now() + 3000; }
};
// entre frase y frase, si no está haciendo nada, a veces la mano acompaña («explicar»)
let proximoExplicar = 0;
setInterval(() => {
  if (!voz.hablando || avatar.ocupada() || Date.now() < proximoExplicar) return;
  avatar.gesto('explicar');
  proximoExplicar = Date.now() + 4000 + Math.random() * 4000; // cada 4 a 8 s, sin patrón fijo
}, 700);

let yaRespondio = false; // ¿llegó la primera frase de verdad (no la muletilla)?
window.cerebro.alDecirFrase(({ frase, muletilla }) => {
  if (muletilla) mostrarBurbuja(`${frase} ${PENSANDO}`, { html: true });
  else if (!yaRespondio) { yaRespondio = true; avatar.soltarGesto(); avatar.mirar(0, 0); } // deja de pensar y responde
  const g = muletilla ? null : gestoPara(frase);
  // el gesto y el subtítulo empiezan cuando ESA frase empieza a sonar (las frases llegan antes: la voz las tiene
  // en cola). La muletilla ya se ve arriba con los puntitos: no se repite en el subtítulo.
  voz.decir(frase, alSonarFrase(frase, g, !muletilla));
});
// (el texto que el cerebro va escribiendo ya NO se muestra al instante: lo muestran las frases al sonar)
window.cerebro.alEscribir(() => {});
// --- la ficha con QR -----------------------------------------------------------------------------
const FICHA_DURA = 90_000; // se cierra sola después de 1,5 min (o al llegar otro estudiante)
const ficha = $('ficha');
let cerrarFichaLuego = null;
let fichaAbierta = false;

async function mostrarFicha(f) {
  demo.ocultar(); // la ficha ocupa el mismo lugar
  $('ficha-titulo').textContent = f.titulo;
  $('ficha-detalle').textContent = f.detalle;
  const chips = (id, lista) => $(id).replaceChildren(...lista.map((t) => Object.assign(document.createElement('span'), { textContent: t })));
  chips('ficha-puntos', f.puntos);
  chips('ficha-trabajo', f.trabajo);
  $('ficha-qr').innerHTML = f.qr; // SVG que arma main.js con la librería qrcode (no viene del estudiante)
  $('ficha-contacto').textContent = f.contacto;
  if (!fichaAbierta) {
    fichaAbierta = true;
    await window.cerebro.ficha(true); // primero crece la ventana…
    await new Promise((r) => requestAnimationFrame(r));
  }
  ficha.classList.remove('oculta'); // …y luego entra la tarjeta
  document.body.classList.add('con-ficha');
  avatar.mirar(-0.35, -0.1); // la mira de reojo, como quien la presenta
  avatar.gesto('presentar'); // y le abre la mano: «mira, aquí está»
  setTimeout(() => avatar.mirar(0, 0), 1800);
  clearTimeout(cerrarFichaLuego);
  cerrarFichaLuego = setTimeout(cerrarFicha, FICHA_DURA);
}

async function cerrarFicha() {
  clearTimeout(cerrarFichaLuego);
  if (!fichaAbierta) return;
  fichaAbierta = false;
  ficha.classList.add('oculta');
  document.body.classList.remove('con-ficha');
  await new Promise((r) => setTimeout(r, 380)); // que termine de desvanecerse
  if (!fichaAbierta) window.cerebro.ficha(false);
}

window.cerebro.alMostrar((f) => { cerrarMalla(); mostrarFicha(f); });

// --- la malla curricular visual (30/11) ---------------------------------------------------------------
// Llega de main.js cuando Tami responde algo de la malla (src/main/malla.js decide QUÉ encender):
//   vista 'semestre' → mapa de los 9 arriba + las materias de ese semestre en grande
//   vista 'todo'     → los 9 semestres en columnas; las materias de la respuesta brillan
const MALLA_DURA = 75_000;
const ORD = ['', '1.er', '2.º', '3.er', '4.º', '5.º', '6.º', '7.º', '8.º', '9.º'];
let cerrarMallaLuego = null;
const nivelDe = (niveles, n) => niveles.find((x) => x.semestres.includes(n))?.nombre ?? '';

function tarjeta(m, menciones) {
  const el = document.createElement('div');
  el.className = 'm-card';
  const electiva = m.nombre.match(/^Electiva ([IVX]+) \((.+)\)$/);
  el.textContent = electiva ? electiva[2] : m.nombre;
  if (electiva) el.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: `Electiva ${electiva[1]}` }));
  if (/^PI[NF]-/.test(m.codigo)) el.classList.add('integrador');
  if (m.mencion === 'IA') el.classList.add('ia');
  if (m.mencion === 'CIBER') el.classList.add('ciber');
  el.dataset.codigo = m.codigo;
  el.title = menciones[m.mencion] || '';
  return el;
}

function mostrarMalla(d) {
  if (explicando) return; // en medio de una presentación no se cruza
  demo.ocultar();
  cerrarFicha();
  const panel = $('malla');
  const cuerpo = $('malla-cuerpo');
  $('malla-qr').innerHTML = d.qr; // SVG armado en main.js (librería qrcode), no viene del estudiante
  panel.classList.toggle('vista-todo', d.vista === 'todo');
  panel.classList.toggle('vista-semestre', d.vista === 'semestre');
  const resaltar = new Set(d.resaltar || []);
  panel.classList.toggle('resaltando', d.vista === 'todo' && resaltar.size > 0);

  if (d.vista === 'semestre') {
    const n = d.semestre;
    $('malla-paso').textContent = `Malla curricular 2026 · nivel ${nivelDe(d.niveles, n)}`;
    $('malla-titulo').textContent = `${ORD[n]} semestre`;
    $('malla-mapa').replaceChildren(...Array.from({ length: 9 }, (_, i) => {
      const b = document.createElement('div');
      b.className = `m-mapa${i + 1 === n ? ' actual' : ''}`;
      b.textContent = i + 1;
      b.append(Object.assign(document.createElement('small'), { textContent: nivelDe(d.niveles, i + 1) }));
      return b;
    }));
    const del = d.materias.filter((m) => m.semestre === n);
    const grupos = [
      ['Materias', del.filter((m) => !m.mencion)],
      [`Mención ${d.menciones.IA}`, del.filter((m) => m.mencion === 'IA')],
      [`Mención ${d.menciones.CIBER}`, del.filter((m) => m.mencion === 'CIBER')],
    ].filter(([, lista]) => lista.length);
    let k = 0;
    cuerpo.replaceChildren(...grupos.map(([titulo, lista]) => {
      const g = document.createElement('div');
      g.className = 'm-grupo';
      if (grupos.length > 1) g.append(Object.assign(document.createElement('h4'), { textContent: titulo }));
      const cont = Object.assign(document.createElement('div'), { className: 'm-lista' });
      cont.append(...lista.map((m) => { const t = tarjeta(m, d.menciones); t.style.animationDelay = `${(k++) * 0.12}s`; return t; }));
      g.append(cont);
      return g;
    }));
  } else {
    $('malla-paso').textContent = 'Malla curricular 2026 · 9 semestres';
    $('malla-titulo').textContent = 'Ingeniería de Sistemas e Innovación Digital';
    cuerpo.replaceChildren(...Array.from({ length: 9 }, (_, i) => {
      const n = i + 1;
      const col = document.createElement('div');
      col.className = 'm-col';
      col.style.animationDelay = `${i * 0.08}s`;
      const h = document.createElement('h3');
      h.textContent = n;
      h.append(Object.assign(document.createElement('small'), { textContent: nivelDe(d.niveles, n) }));
      // orden: comunes → mención IA → mención Ciber → Proyecto Integrador (siempre al pie de la columna)
      const peso = (m) => (/^PI[NF]-/.test(m.codigo) ? 3 : m.mencion === 'CIBER' ? 2 : m.mencion === 'IA' ? 1 : 0);
      const delSem = d.materias.filter((m) => m.semestre === n).sort((a, b) => peso(a) - peso(b));
      col.append(h, ...delSem.map((m) => {
        const t = tarjeta(m, d.menciones);
        if (resaltar.has(m.codigo)) t.classList.add('brilla');
        return t;
      }));
      return col;
    }));
  }
  document.body.classList.add('con-malla');
  avatar.mirar(-0.35, -0.1); // la mira de reojo, como quien la presenta
  avatar.gesto('presentar');
  setTimeout(() => avatar.mirar(0, 0), 1800);
  clearTimeout(cerrarMallaLuego);
  cerrarMallaLuego = setTimeout(cerrarMalla, MALLA_DURA);
}

function cerrarMalla() {
  clearTimeout(cerrarMallaLuego);
  document.body.classList.remove('con-malla');
}

window.cerebro.alMalla?.((d) => mostrarMalla(d));
$('ficha-cerrar').addEventListener('click', cerrarFicha);
let yaInvito = false;
function alEstado({ listo, error }) {
  estado.textContent = listo ? '' : error;
  if (listo && !yaInvito) { yaInvito = true; setTimeout(invitar, 1500); }
}
window.cerebro.alEstado(alEstado);          // si el cerebro termina de calentar después
window.cerebro.estado().then(alEstado);     // si ya estaba listo antes de que cargara la página

async function preguntar(texto) {
  texto = texto.trim();
  if (!texto || pensando) return;
  if (explicando) pararExplicacion(); // le hablan en medio de la presentación: atiende al estudiante
  voz.callar(); // si estaba hablando, se calla para escuchar
  enCharla = true;
  pensando = true;
  ultimaActividad = Date.now();
  // lo que dijo (o lo que Whisper entendió) + los puntitos de «pensando», hasta que ella empiece a responder
  mostrarBurbuja(`${escaparHtml(texto)} ${PENSANDO}`, { estudiante: true, html: true });
  avatar.emocion('relaxed', 0.2);
  avatar.mirar(0.25, 0.35); // mira hacia arriba, como quien piensa
  yaRespondio = false;
  dicho = '';
  // si tarda (más de 0,7 s), se lleva la mano al mentón; si responde rápido, no (sería un movimiento nervioso)
  const manoAlMenton = setTimeout(() => { if (pensando && !yaRespondio) avatar.gesto('pensar'); }, 700);
  try {
    await window.cerebro.preguntar(texto);
  } finally {
    clearTimeout(manoAlMenton);
    if (!yaRespondio) avatar.soltarGesto();
    pensando = false;
    avatar.mirar(0, 0);
    ultimaActividad = Date.now();
    ocultarLuego();
  }
}

async function invitar() {
  if (voz.hablando || pensando) return;
  ultimaInvitacion = Date.now();
  const frase = await window.cerebro.invitar();
  dicho = '';
  voz.decir(frase, alSonarFrase(frase));
  avatar.emocion('happy', 0.5);
  // el gesto según la frase: ofrece la presentación → abre la mano · dato curioso → explica · si no → saluda
  avatar.gesto(/c[oó]mo funciono|c[oó]mo funcionas/i.test(frase) ? 'presentar'
    : /^dato curioso|^funciono sin internet/i.test(frase) ? 'explicar' : 'saludar');
  ocultarLuego(10_000);
}

async function despedirse() {
  enCharla = false;
  cerrarFicha(); cerrarMalla(); // el siguiente estudiante empieza sin la ficha del anterior
  const frase = await window.cerebro.reiniciar();
  dicho = '';
  voz.decir(frase, alSonarFrase(frase));
  avatar.emocion('happy', 0.6);
  avatar.gesto('saludar'); // chau
  ocultarLuego(8_000);
  ultimaActividad = ultimaInvitacion = Date.now();
}

// --- «Así funciona Tami»: la presentación guiada -------------------------------------------------------
// Se abre la ventana con la animación y Tami narra cada escena con un guion FIJO (no lo inventa el modelo: así
// lo que dice del proyecto siempre es exacto). Se activa si le preguntan «¿cómo funcionas?» o con F8 (para
// cuando llega el jurado). Si un estudiante le habla en medio, se detiene y lo atiende.
const GUION = [
  // {EQUIPO} se cambia por los nombres de src/main/equipo.js (+ equipo_local.json, que no va a GitHub)
  [0, 'Soy Tami, la orientadora virtual de Ingeniería de Sistemas e Innovación Digital. Me crearon {EQUIPO}, estudiantes de Unifranz, para contarte todo sobre la carrera y resolver tus dudas, con voz y sin internet.'],
  [1, 'Primero tuve que aprender sobre Unifranz. Un programa recolector recorrió la página web de la universidad, página por página, y fue guardando todo su texto: 95 páginas y 440 noticias.'],
  [2, 'Pero una página web trae mucha basura: menús, avisos de cookies y código. Así que limpiamos el texto y nos quedamos solo con lo que sirve.'],
  [3, 'Después partimos todo en pedacitos, como fichas de estudio. En total, 8093 pedazos.'],
  [4, 'Cada pedazo pasa por un modelo que lo convierte en 384 números: un vector que representa su significado. Los pedazos que hablan de lo mismo quedan cerca, como estrellas de una misma constelación. Esa galaxia es mi memoria.'],
  [5, 'Cuando me preguntas algo, por ejemplo si hay becas, convierto tu pregunta en vector y busco los pedazos más cercanos. Por eso te respondo con datos reales de Unifranz, y no invento.'],
  [6, 'Con esos pedazos, mi cerebro, un modelo de lenguaje llamado Qwen, escribe la respuesta aquí mismo, sin internet. Whisper me permite escucharte, Kokoro me da la voz, y este cuerpo mueve la boca y las manos mientras hablo.'],
  [7, 'Este proyecto es el resultado de lo que aprendimos en clases: redes neuronales con imágenes, limpieza de datos y Google Colab. Los modelos de lenguaje y de voz ya venían entrenados; nuestro trabajo fue elegirlos, unirlos y darles el conocimiento de Unifranz.'],
  // (25/11: antes decía «pasé un examen con 46 estudiantes de prueba» y no se entendía: es scripts/examen-feria.js)
  [8, 'Y estos son mis resultados: empiezo a responder en unos tres segundos. Antes de la feria, me pusieron a prueba con 46 preguntas de visitantes imaginarios, incluso preguntas trampa, para revisar que no invente nada. Y funciono sin internet. ¿Quieres probarme? ¡Pregúntame lo que quieras!'],
];
let explicando = false;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// dice un texto frase por frase (con sus gestos) y espera a que termine de sonar
async function decirYEsperar(texto) {
  const frases = texto.match(/[^.!?¿¡]*[¡¿]?[^.!?]*[.!?]+/g) || [texto];
  for (const f of frases.map((x) => x.trim()).filter(Boolean)) {
    const g = gestoPara(f);
    voz.decir(f, alSonarFrase(f, g));
  }
  await pausa(300);
  while (explicando && voz.hablando) await pausa(150);
}

async function explicarme() {
  if (explicando) return;
  explicando = true;
  enCharla = true;
  cerrarFicha(); cerrarMalla();
  demo.ocultar();
  document.body.classList.add('con-explica'); // en vertical la presentación va abajo: los subtítulos suben (tami.css)
  avatar.gesto('presentar');
  const nombres = await window.cerebro.equipo().catch(() => null) || ['Juan Cristian Yujra', 'Brayan Quispe Mamani'];
  const equipo = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
  try {
    for (const [n, guion] of GUION) {
      const texto = guion.replace('{EQUIPO}', equipo);
      if (!explicando) break;
      await window.cerebro.explica({ accion: 'escena', n, pregunta: '¿hay becas?' });
      dicho = ''; // el subtítulo de la escena aparece frase por frase, al ritmo de la voz
      ultimaActividad = Date.now();
      await decirYEsperar(texto);
      if (!explicando) break;
      await pausa(n === 4 || n === 5 ? 1800 : 700); // un respiro para mirar la galaxia y la búsqueda
    }
  } finally {
    const termino = explicando;
    explicando = false;
    ultimaActividad = Date.now();
    // al terminar el discurso se cierra sola (25/11: antes esperaba 25 s y parecía que se había quedado colgada)
    if (termino) setTimeout(() => !explicando && window.cerebro.explica({ accion: 'cerrar' }), 4_000);
  }
}

function pararExplicacion() {
  explicando = false;
  voz.callar();
  window.cerebro.explica({ accion: 'cerrar' });
}

window.cerebro.alExplicar(() => explicarme());

// --- PRESENTACIÓN PARA EL PÚBLICO (F7 · «preséntate al público», «explica el proyecto…»; 25/11, reescrita 30/11) ---
// Unos 2 minutos: saludo → cómo aprendió → cómo responde → equipo → la carrera → menciones → microcredenciales → preguntas.
// (Las funciones se siguen llamando «jurado» por dentro: era su primer público, en la feria del 25/11.)
// Todo en SU pantalla: láminas en el panel de al lado (#jurado) y, en las técnicas, las demos animadas.
// Los números son los mismos del guion de «Así funciona Tami»: nada inventado. Comparte el estado «explicando»
// con la otra presentación: si alguien le habla en medio, se detiene y lo atiende (pararExplicacion).
const lamina = (paso, titulo, puntos) => {
  $('jurado-paso').textContent = paso;
  $('jurado-titulo').textContent = titulo;
  $('jurado-puntos').replaceChildren(...puntos.map((p) => Object.assign(document.createElement('li'), { textContent: p })));
  document.body.classList.add('con-lamina');
};
async function presentarJurado() {
  if (explicando || fotoActiva) return;
  explicando = true;
  enCharla = true;
  voz.callar();
  cerrarFicha(); cerrarMalla();
  demo.ocultar();
  document.body.classList.add('con-jurado', 'con-explica'); // con-explica: en vertical la burbuja sube (tami.css)
  const { equipo = [] } = await window.cerebro.juradoDatos().catch(() => ({}));
  const nombres = equipo.map(({ nombre }) => nombre);
  const enFrase = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}, ` : (nombres[0] ? `${nombres[0]}, ` : '');
  const h = new Date().getHours();
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  // 30/11: PÚBLICO ABIERTO (antes era para el jurado de la feria). Mitad Tami (en simple, sin tanto número técnico),
  // mitad la carrera (malla 2026: cerebro/malla_sistemas.json). Equipo solo con nombres. Todo verificado: nada inventado.
  const LAMINAS = [
    { titulo: 'Hola, soy Tami', puntos: ['Orientadora virtual de Ingeniería de Sistemas e Innovación Digital', 'Converso con voz y tengo un avatar en 3D', 'Funciono sin internet'],
      voz: `${saludo} a todos. Soy Tami, la orientadora virtual de Ingeniería de Sistemas e Innovación Digital de Unifranz. Converso con voz, tengo un avatar en tres dimensiones y funciono sin internet. En un par de minutos les cuento cómo funciono y qué se aprende en esta carrera.` },
    { demo: 'memoria',
      voz: 'Para aprender, leí la página web oficial de Unifranz y la guardé en mi memoria, partida en miles de pedacitos. Por eso respondo con información oficial, y no invento.' },
    { demo: 'camino',
      voz: 'Cuando me hablas, un modelo convierte tu voz en texto. Busco en mi memoria lo que tiene que ver con tu pregunta, y mi cerebro, un modelo de lenguaje, escribe la respuesta. Otro modelo me da la voz. Todo pasa aquí mismo, en esta computadora.' },
    { titulo: 'Me crearon', puntos: [...nombres, 'Estudiantes de Ingeniería de Sistemas e Innovación Digital'],
      voz: `Me crearon ${enFrase}estudiantes de Ingeniería de Sistemas e Innovación Digital. Yo soy un ejemplo de lo que tú también puedes crear en esta carrera.` },
    { titulo: 'Ingeniería de Sistemas e Innovación Digital', puntos: ['4 años y medio · 9 semestres', 'Un Proyecto Integrador en cada semestre', 'Doble titulación con la Universidad de Mondragón México'],
      voz: 'Ahora, la carrera. Ingeniería de Sistemas e Innovación Digital dura cuatro años y medio, en nueve semestres. Desde el primer semestre aprendes haciendo, con un Proyecto Integrador en cada semestre. Y tiene doble titulación con la Universidad de Mondragón, de México.' },
    { titulo: 'Dos menciones para especializarte', puntos: ['Inteligencia Artificial y Ciencia de Datos', 'Ciberseguridad y Blockchain', 'En octavo y noveno semestre'],
      voz: 'En octavo y noveno semestre eliges una mención. Inteligencia Artificial y Ciencia de Datos, con materias como Aprendizaje Profundo y Procesamiento del Lenguaje Natural, que es justo lo que me hace funcionar a mí. O Ciberseguridad y Blockchain, con materias como Smart Contracts y Forense Digital.' },
    { titulo: 'Te gradúas con experiencia', puntos: ['6 microcredenciales: medallas digitales de habilidades', 'Videojuegos, Animación 3D y Realidad Aumentada', 'Práctica Profesional en octavo semestre'],
      voz: 'Durante la carrera ganas seis microcredenciales, medallas digitales que certifican tus habilidades antes de graduarte. Llevas materias como Videojuegos, Animación 3D y Realidad Aumentada. Y en octavo semestre haces tu Práctica Profesional.' },
    { titulo: '¡Pregúntame!', puntos: ['¿Qué llevo en primer semestre?', '¿Hay videojuegos en la carrera?', '¿Tiene doble titulación?'],
      voz: 'Muchas gracias por escucharme. Ahora es tu turno: pregúntame lo que quieras, por ejemplo, qué materias llevas en primer semestre. Puedes hablarme por el micrófono o escribirme.' },
  ];
  try {
    for (const [i, l] of LAMINAS.entries()) {
      if (!explicando) break;
      if (l.demo) { document.body.classList.remove('con-lamina'); demo.mostrar(l.demo, 120_000); }
      else { demo.ocultar(); lamina(`Tami · ${i + 1}/${LAMINAS.length}`, l.titulo, l.puntos); }
      avatar.mirar(-0.35, -0.1); // mira la lámina, como quien la presenta…
      avatar.gesto('presentar');
      setTimeout(() => avatar.mirar(0, 0), 1600); // …y vuelve al público
      dicho = ''; // subtítulos frase por frase, al ritmo de la voz
      ultimaActividad = Date.now();
      await decirYEsperar(l.voz);
      if (!explicando) break;
      await pausa(900);
    }
  } finally {
    explicando = false;
    ultimaActividad = Date.now();
    demo.ocultar();
    document.body.classList.remove('con-lamina', 'con-jurado', 'con-explica');
    avatar.soltarGesto();
    avatar.mirar(0, 0);
  }
}
window.cerebro.alJurado?.(() => presentarJurado());

// --- MODO FOTO: «Tami, te voy a tomar una foto» (o F9) ---------------------------------------------------
// El entorno cambia a «estudio de fotos» (marco, luz detrás de ella, cartelito «Soy Tami»), cuenta 3-2-1 en
// grande para que quien saca la foto sepa cuándo, y ella mantiene una pose 4 s (al azar: ✌️ o manos juntas).
let fotoActiva = false;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function modoFoto() {
  if (fotoActiva || explicando) return;
  fotoActiva = true;
  for (let i = 0; i < 40 && voz.hablando; i++) await espera(150); // que termine de decir «¡a la cuenta de tres!»
  demo.ocultar();
  cerrarFicha(); cerrarMalla();
  document.body.classList.add("con-foto");
  avatar.mirar(0, 0);                 // mira a la cámara
  avatar.emocion("happy", 0.18);      // sonrisa (más alto, en este modelo cierra los ojos)
  avatar.gesto(Math.random() < 0.5 ? "fotoPaz" : "fotoManos");
  const cuenta = $("foto-cuenta");
  for (const n of ["3", "2", "1"]) {
    cuenta.className = ""; cuenta.textContent = n;
    void cuenta.offsetWidth; cuenta.className = "late"; // reinicia la animación
    await espera(1000);
  }
  cuenta.className = "listo"; cuenta.textContent = "¡Ahora!";
  await espera(4000);                 // 4 s quieta para la foto
  cuenta.textContent = "";
  document.body.classList.remove("con-foto");
  avatar.soltarGesto();
  avatar.emocion("relaxed", 0.3);
  ultimaActividad = Date.now();
  fotoActiva = false;
}
window.cerebro.alFoto?.(() => modoFoto());
window.cerebro.alExplicaCerrada(() => {
  document.body.classList.remove('con-explica');
  if (explicando) { explicando = false; voz.callar(); }
  avatar.soltarGesto(); // que no se quede con el brazo levantado
  avatar.mirar(0, 0);
});

setInterval(() => {
  if (minimizada || voz.hablando || pensando || entrada.value || escuchando || explicando || fotoActiva) return;
  const ahora = Date.now();
  if (enCharla && ahora - ultimaActividad > DESPEDIRSE_TRAS) despedirse();
  else if (!enCharla && ahora - Math.max(ultimaActividad, ultimaInvitacion) > INVITAR_CADA) invitar();
}, 2000);

// --- ocio: si nadie le habla, no se queda quieta como estatua (escena D del SKILL de Brayan) --------
// Pasados 15 s sin nadie, cada 6 a 10 s hace una pose distinta (nunca la misma dos veces seguidas).
// Cualquier cosa de verdad (alguien escribe, habla, ella invita) la reemplaza: gesto() suelta la anterior.
const OCIO = ['visera', 'mirarIzquierda', 'mirarDerecha', 'ladear', 'estirarse', 'suspirar', 'atenta']; // (nunca la misma dos veces seguidas)
const OCIO_TRAS = 15_000;
let proximoOcio = 0;
let ultimoOcio = null;
const DEMO_CADA = 40_000;
let ultimaDemo = 0;
let proximaDemo = 0;
setInterval(() => {
  if (minimizada || enCharla || voz.hablando || pensando || entrada.value || escuchando || explicando || fotoActiva) return;
  const ahora = Date.now();
  if (ahora - Math.max(ultimaActividad, ultimaInvitacion) < OCIO_TRAS || ahora < proximoOcio || avatar.ocupada() || demo.activa()) return;
  // en el stand, a veces (1 de cada ~3, y no más de una cada 40 s) en vez de una pose muestra una DEMO:
  // abre la mano hacia la izquierda y aparece la animación (red neuronal, memoria o el camino)
  if (STAND && !document.body.classList.contains('con-ficha') && ahora - ultimaDemo > DEMO_CADA && Math.random() < 0.35) {
    ultimaDemo = ahora;
    const nombre = demo.nombres[proximaDemo++ % demo.nombres.length]; // de a una, en orden
    avatar.mirar(-0.35, -0.1); // la mira de reojo, como quien la presenta
    avatar.gesto('presentar');
    demo.mostrar(nombre, 8000).then(() => avatar.mirar(0, 0));
    proximoOcio = ahora + 10_000;
    return;
  }
  const opciones = OCIO.filter((g) => g !== ultimoOcio);
  ultimoOcio = opciones[Math.floor(Math.random() * opciones.length)];
  if (ultimoOcio === 'ladear') { // sonrisita tierna (poca: en este modelo 'happy' alto cierra los ojos)
    avatar.emocion('happy', 0.2);
    setTimeout(() => { if (!voz.hablando) avatar.emocion('relaxed', 0.3); }, 3000);
  }
  if (ultimoOcio === 'suspirar') { // cara tranquila mientras suspira (sin sonido: el auditorio ya es ruidoso)
    avatar.emocion('relaxed', 0.55);
    setTimeout(() => { if (!voz.hablando) avatar.emocion('relaxed', 0.3); }, 3000);
  }
  avatar.gesto(ultimoOcio);
  proximoOcio = ahora + 6000 + Math.random() * 4000;
}, 1000);

// --- teclado -------------------------------------------------------------------------------------
$('barra').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = entrada.value;
  entrada.value = '';
  preguntar(texto);
});
entrada.addEventListener('input', () => {
  ultimaActividad = Date.now();
  if (fotoActiva) return; // está posando: que escriba tranquilo, la pose termina sola en unos segundos
  if (demo.activa()) { demo.ocultar(); avatar.mirar(0, 0); } // llegó alguien: la demo se va y lo mira
  if (!pensando && !voz.hablando) avatar.soltarGesto(); // si estaba estirándose, deja la pose y atiende
});

// --- micrófono -----------------------------------------------------------------------------------
// Dos formas de usarlo: MANTENER presionado y soltar al terminar, o TOCAR una vez y tocar otra vez para terminar
// (más fácil para quien está nervioso). F2 hace lo mismo desde el teclado.
const microfono = $('microfono');
const oido = new Oido({
  alNivel: (v) => microfono.style.setProperty('--nivel', v.toFixed(2)),
  pedido: new URLSearchParams(location.search).get('mic') || '', // INICIAR_TAMI.bat --mic "Realtek"
});
let escuchando = false;
let apretadoEn = 0;

async function empezarAEscuchar() {
  if (escuchando || pensando) return;
  if (explicando) pararExplicacion();
  voz.callar(); // si estaba hablando, se calla para escuchar
  try {
    await oido.empezar();
  } catch (err) {
    estado.textContent = 'No encuentro el micrófono: escríbeme.';
    console.log('[oido] micrófono:', err.message);
    return;
  }
  escuchando = true;
  ultimaActividad = Date.now();
  microfono.classList.add('escuchando');
  mostrarBurbuja('Te escucho… <span class="pensando"><span></span><span></span><span></span></span>', { html: true, estudiante: true });
  avatar.mirar(0, 0);
  avatar.emocion('surprised', 0.15); // cejas un poco arriba: atenta
  avatar.gesto('asentir');           // «sí, te escucho»
}

async function terminarDeEscuchar() {
  if (!escuchando) return;
  escuchando = false;
  microfono.classList.remove('escuchando');
  avatar.emocion('relaxed', 0.2);
  // Whisper tarda ~2,5 s en pasar la voz a texto: que se note YA que la escuchó y está pensando
  // (antes se quedaba quieta esos segundos y parecía que no había oído nada)
  mostrarBurbuja(`Te escuché… ${PENSANDO}`, { html: true, estudiante: true });
  avatar.mirar(0.25, 0.35); // mira hacia arriba, como quien piensa
  avatar.gesto('pensar');   // índice al mentón (preguntar() lo mantiene: gesto() no repite uno en curso)
  try {
    const texto = await oido.terminar();
    if (texto) preguntar(texto);
    else { avatar.soltarGesto(); avatar.mirar(0, 0); mostrarBurbuja('No te escuché bien. ¿Me lo repites o me lo escribes?'); }
  } catch (err) {
    avatar.soltarGesto(); avatar.mirar(0, 0);
    console.log('[oido]', err.message);
    // micrófono mudo: casi siempre es que Windows eligió uno virtual o el micrófono está apagado
    mostrarBurbuja(err.mudo ? 'Mi micrófono no recibe sonido. ¿Me lo escribes mientras lo revisan?' : 'Uy, mi oído falló. ¿Me lo escribes?');
  }
  ocultarLuego();
}
oido.alLimite = terminarDeEscuchar; // 15 s como máximo

microfono.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  apretadoEn = Date.now();
  if (escuchando) terminarDeEscuchar(); else empezarAEscuchar();
});
microfono.addEventListener('pointerup', () => {
  // si lo mantuvo apretado más de medio segundo, soltar = terminar (modo «mantener»)
  if (escuchando && Date.now() - apretadoEn > 500) terminarDeEscuchar();
});
window.addEventListener('keydown', (e) => {
  // F2 = el botón del micrófono sin ratón: MANTENER y soltar al terminar de hablar, o tocar / tocar otra vez
  if (e.key === 'F2' && !e.repeat) {
    e.preventDefault();
    f2ApretadoEn = Date.now();
    escuchando ? terminarDeEscuchar() : empezarAEscuchar();
  }
  // F8: la presentación «Así funciona Tami» (para cuando se acerca el jurado); otra vez F8 la detiene
  if (e.key === 'F8' && !e.repeat) { e.preventDefault(); explicando ? pararExplicacion() : explicarme(); }
  // F7: la presentación para el JURADO (láminas al lado de Tami); otra vez F7 la detiene
  if (e.key === 'F7' && !e.repeat) { e.preventDefault(); explicando ? pararExplicacion() : presentarJurado(); }
  // F9: modo foto al instante (para Juan o Ximena, sin escribir nada)
  if (e.key === 'F9' && !e.repeat) { e.preventDefault(); modoFoto(); }
});
// soltar F2 después de mantenerla más de medio segundo = «ya terminé de hablar» → contesta (25/11)
let f2ApretadoEn = 0;
window.addEventListener('keyup', (e) => {
  if (e.key === 'F2' && escuchando && Date.now() - f2ApretadoEn > 500) { e.preventDefault(); terminarDeEscuchar(); }
});
// se habilita cuando el servidor de voz dice que el oído (Whisper) cargó
(async function esperarOido() {
  try {
    const r = await fetch('http://127.0.0.1:8767/estado');
    if ((await r.json()).oido) { microfono.disabled = false; return; }
  } catch { /* la voz aún no enciende */ }
  setTimeout(esperarOido, 3000);
})();
$('cerrar').addEventListener('click', () => window.cerebro.cerrar());

// --- minimizar (modo feria) ---------------------------------------------------------------------------
// Hay que MANTENER el botón 1 segundo (se va llenando de naranja): así un visitante que lo toca de pasada no
// esconde a Tami, pero Juan puede ir a otra ventana. Para volver: clic en Tami en la barra de tareas.
const botonMin = $('minimizar');
let cargaMin = null;
function soltarMin() {
  clearInterval(cargaMin); cargaMin = null;
  botonMin.classList.remove('apretando');
  botonMin.style.setProperty('--carga', '0%');
}
botonMin.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (cargaMin) return;
  const inicio = performance.now();
  botonMin.classList.add('apretando');
  // setInterval y no requestAnimationFrame: rAF se pausa si Windows cree que la ventana está tapada
  cargaMin = setInterval(() => {
    const p = Math.min(1, (performance.now() - inicio) / 1000);
    botonMin.style.setProperty('--carga', `${p * 100}%`);
    if (p >= 1) { soltarMin(); window.cerebro.minimizar(); }
  }, 30);
});
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) botonMin.addEventListener(ev, soltarMin);
window.cerebro.alMinimizar((si) => {
  minimizada = si;
  if (si) {
    voz.callar();
    if (explicando) pararExplicacion();
    if (escuchando) terminarDeEscuchar();
  } else {
    ultimaActividad = Date.now(); // al volver no invita de golpe
  }
});
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'q') window.cerebro.cerrar();
});
entrada.focus();
// En la feria casi todos ESCRIBEN. Si alguien tocó a Tami o cerró la ficha, el campo pierde el foco y lo que
// tecleaba el siguiente no aparecía en ningún lado (parecía rota). Ahora cualquier letra, número o Enter vuelve
// a poner el foco en el campo y la tecla cae ahí (el foco cambia ANTES de que el navegador escriba la letra).
window.addEventListener('keydown', (e) => {
  if (document.activeElement === entrada || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace') entrada.focus();
}, true);

// para la autoprueba (main.js --autoprueba): preguntar sin teclado y saber qué está pasando
window.tamiPrueba = {
  preguntar,
  explicarme,
  explicando: () => explicando,
  demo: (nombre, ms = 60_000) => demo.mostrar(nombre, ms), // para fotos: tamiPrueba.demo('red')
  foto: () => { modoFoto(); return 0; },
  gesto: (nombre) => { avatar.gesto(nombre); return 0; }, // para fotos de gestos en el stand
  jurado: () => { presentarJurado(); return 0; },
  malla: (d) => { mostrarMalla(d); return 0; }, // para fotos: tamiPrueba.malla({ vista, semestre, resaltar, … })
  escuchar: async (ms) => { await empezarAEscuchar(); await new Promise((r) => setTimeout(r, ms)); await terminarDeEscuchar(); },
  estado: () => ({ hablando: voz.hablando, pensando, burbuja: burbujaTexto.textContent.slice(0, 60), gesto: avatar.haciendo().join(",") }),
};
