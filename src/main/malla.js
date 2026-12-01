'use strict';
// La malla curricular de Ingeniería de Sistemas e Innovación Digital → respuestas EXACTAS, sin el modelo.
//
// Por qué sin el modelo: son ~60 materias. Con el cerebro chico (3B) una lista tan larga en la personalidad
// lo confunde: mezcla semestres o inventa materias que suenan bien. Aquí el código busca en
// cerebro/malla_sistemas.json y arma la frase; el modelo nunca ve la lista completa.
//
// responderMalla(texto, estado) devuelve { texto, visual? } o null (no era una pregunta de la malla).
//   visual = lo que se enciende en el panel de la malla (app.js · mostrarMalla):
//     { vista: 'semestre', semestre: n }        → ese semestre en grande (y el mapa de los 9 arriba)
//     { vista: 'todo', resaltar: [códigos] }    → los 9 semestres; las materias de la respuesta brillan
//   estado = un objeto de la conversación (conv.malla) para entender «¿y el siguiente?» o «sí» después de
//   «¿Te cuento el segundo?».
//
// Lo que entiende:
//   «¿qué llevo en primer semestre?», «materias del semestre 3», «¿y el quinto?»   → lista del semestre
//   «¿qué se lleva en el primer año?»                                              → semestres 1 (+ ofrece el 2)
//   «¿en qué semestre veo inteligencia artificial?», «¿hay matemáticas?»           → dónde está ese tema
//   «¿qué materias tiene la mención de ciberseguridad?»                            → materias de la mención
//   «¿qué son las microcredenciales?»                                              → las 6 medallas
//   «¿tiene doble titulación?»                                                     → Mondragón México
//   «¿me muestras la malla?», «¿qué materias hay?»                                 → resumen + ficha con QR

const MALLA = require('../../cerebro/malla_sistemas.json');

const sinTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const ORDINAL = ['', 'primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno'];
const ORDINAL_SOLO = ['', 'primero', 'segundo', 'tercero', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno'];
const ROMANOS = { I: 'uno', II: 'dos', III: 'tres', IV: 'cuatro', V: 'cinco', VI: 'seis', VII: 'siete', VIII: 'ocho' };

// palabra (sin tildes) → número de semestre
const NUMERO = {
  primer: 1, primero: 1, primera: 1, '1': 1, '1er': 1, '1ro': 1, '1o': 1, uno: 1,
  segundo: 2, '2': 2, '2do': 2, dos: 2,
  tercer: 3, tercero: 3, '3': 3, '3er': 3, '3ro': 3, tres: 3,
  cuarto: 4, '4': 4, '4to': 4, cuatro: 4,
  quinto: 5, '5': 5, '5to': 5, cinco: 5,
  sexto: 6, '6': 6, '6to': 6, seis: 6,
  septimo: 7, setimo: 7, '7': 7, '7mo': 7, siete: 7,
  octavo: 8, '8': 8, '8vo': 8, ocho: 8,
  noveno: 9, '9': 9, '9no': 9, nueve: 9,
  ultimo: 9,
};
const PALABRA_NUM = String.raw`(primer[oa]?|segundo|tercer[oa]?|cuarto|quinto|sexto|s[eé]p?timo|octavo|noveno|[uú]ltimo|[1-9](?:er|ro|do|to|mo|vo|no|o|°|º)?|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)`;
const NUM_SEMESTRE = new RegExp(String.raw`\b${PALABRA_NUM}\s+semestre|\bsemestre\s+(?:n[uú]mero\s+)?${PALABRA_NUM}\b`, 'i');
const NUM_ANIO = new RegExp(String.raw`\b(primer|segundo|tercer|cuarto|[uú]ltimo|[1-4](?:er|ro|do|to)?)\s+a[nñ]o\b`, 'i');
// «¿y el tercero?», «el 5», «quinto», «del sexto» (solo cuando ya se está hablando de semestres)
const SOLO_NUMERO = new RegExp(String.raw`^(?:y\s+)?(?:(?:el|del|en el|en)\s+)?${PALABRA_NUM}(?:\s+semestre)?\s*[?!.]*$`, 'i');
const SIGUIENTE = /^(?:y\s+)?(?:el\s+)?(siguiente|que sigue|pr[oó]ximo|despu[eé]s|luego)(?:\s+semestre)?\s*[?!.]*$|^(?:y\s+)?(?:qu[eé] (?:hay|viene|sigue|llevo)\s+)?despu[eé]s\s*[?!.]*$/i;
const DICE_SI = /^(s[ií]+|sip|dale|claro|ok|okey|bueno|ya|va|por favor|a ver|cu[eé]ntame|me interesa|quiero)\b/i;

const NUMERO_DE = (palabra) => NUMERO[sinTildes(palabra).replace(/[°º]/g, '')] || null;

// que no sea otra cosa: «¿cuánto cuesta el primer semestre?» va a Admisiones, no a la malla
const OTRO_TEMA = /cost|cuest|cu[aá]nto (vale|sale|cobran)|precio|pag(o|ar)|cuota|mensualidad|beca|descuento|inscri|matr[ií]cul|horario|turno|cu[aá]ndo (empieza|inicia|comienza)|fecha|requisito|aprobar|reprob|notas?\b|promedio/i;
const QUIERE_SABER = /materia|llev|lleva|\bve[sno]?\b|se ve|veo|estudi|aprend|curs|toca|pasa|clase|malla|ense[nñ]|\bhay\b|tiene|contenido|qu[eé] (es|son)|cu[eé]ntame|dime|habla|y (el|en)/i;

const MENCION_IA = /intelig|\bia\b|datos|data|predict|neuronal|machine|aprendizaje/i;
const MENCION_CIBER = /ciber|seguridad|blockchain|hack|forense|cripto/i;

// palabras de la pregunta → códigos de materias (lo que un postulante pregunta de verdad)
const TEMAS = [
  [/videojuego|juegos?\b|gam(er|ing|e)/, ['PEI-611', 'ANI-511', 'DPI-711']],
  [/animaci|\b3d\b|modelado 3d|blender/, ['ANI-511']],
  [/realidad (aumentada|virtual|mixta)|inmersiv|metaverso|\bvr\b/, ['DPI-711']],
  [/redes neuronales|deep learning|aprendizaje profundo/, ['APR-811']],
  [/lenguaje natural|chatbot|\bnlp\b|\bpln\b|sentimiento/, ['PLN-911']],
  [/inteligencia artificial|\bia\b|\bai\b|machine learning|aprendizaje automatico/, ['IAA-311', 'OPI-611', '@IA']],
  [/big data|ciencia de datos|mineria de datos|analitica|data science|predictiv/, ['@IA']],
  [/blockchain|cripto|bitcoin|smart contract|contratos inteligentes|descentraliz/, ['@CIBER']],
  [/hack|pentest|pen ?testing|vulnerabilidad/, ['EHP-711', 'SAR-711']],
  [/ciberseguridad|seguridad (informatica|digital)|seguridad/, ['SRE-411', 'EHP-711', 'SAR-711', '@CIBER']],
  [/forense|incidente/, ['RIF-911']],
  [/base(s)? de datos|\bsql\b/, ['FBD-111', 'GBD-211']],
  [/estructuras? de datos|algoritmo/, ['EDA-311']],
  [/movil|celular|android|\bapps?\b|aplicaciones? (para|de) (celular|telefono)/, ['PDM-411', 'AMT-511']],
  [/paginas? web|\bweb\b|sitios? web|frontend|backend/, ['PWE-211', 'IAW-611']],
  [/programa|codigo|\bcodear\b|\bcodificar\b|software/, ['PFU-111', 'PWE-211', 'PAV-311', 'ISO-411']],
  [/matematica|\bmate\b|calculo|algebra|numeros|simulaci/, ['MIN-111', 'MMS-211', 'MCS-411']],
  [/\biot\b|internet de las cosas|arduino|sensores/, ['FIO-511']],
  [/\bredes\b|internet|servidor|wifi|telecomunicaci/, ['FRE-311', 'SRE-411', 'GIR-711']],
  [/sistemas operativos|linux|windows/, ['SOP-211']],
  [/sistemas distribuidos|la nube|\bcloud\b/, ['SDI-511', 'SDB-911']],
  [/emprend|negocio|startup|empresa propia|lean/, ['FEI-111', 'LSM-311', 'TDE-211']],
  [/diseno|interfa(z|ces)|\bui\b|\bux\b/, ['UDS-611']],
  [/testing|calidad|\bqa\b|pruebas de software/, ['TQA-711']],
  [/auditor/, ['AIN-811']],
  [/liderazgo|gestion de proyectos|agil|scrum/, ['LGP-311', 'GPT-711', 'LED-511']],
  [/etica/, ['ESE-111', 'LED-511', 'EGC-911']],
  [/comunicaci/, ['ECC-311']],
  [/investigaci|tesis/, ['MIA-611', 'TGR-911']],
  [/practicas?( profesional(es)?)?\b|pasantia/, ['PPR-811']],
  [/taller de grado|graduar|titulaci/, ['TGR-911']],
  [/proyectos? integrador|proyectos? reales?/, ['PIN-111', 'PIF-911']],
];
// Lo que los postulantes preguntan y NO figura en la malla. El 3B, si no, inventaba («tiene enfoque en robótica»).
// [tema, cómo decirlo, lo más cercano que sí hay (o null)]
const NO_EN_MALLA = [
  [/robot/, 'robótica', ['FIO-511']],
  [/ingles|idioma/, 'inglés', null],
  [/\bfisica\b/, 'física', ['MIN-111']],
  [/estadistica|probabilidad/, 'estadística', ['MMS-211', 'MPM-811']],
  [/electronica|circuito/, 'electrónica', ['FIO-511']],
  [/hardware|armar computadoras|ensambl/, 'hardware', ['SOP-211', 'FIO-511']],
];

// preguntas de «dónde/cuándo se ve un tema»
const PREGUNTA_TEMA = /en (qu[eé]|cu[aá]l) semestre|cu[aá]ndo (se )?(ve|lleva|llevo|aprend|estudi|pas|toca)|se (ve|ven|lleva|llevan|ense[nñ]a|aprende|estudia|toca)\b|\b(hay|tienen|llevan?|llevo|veo|vemos|aprendo|aprendemos|ense[nñ]an|estudio|toca|tocan)\s+(materias?\s+(de|sobre)\s+|clases?\s+(de|sobre)\s+|algo de\s+|cursos? de\s+)?|materias? (de|sobre)|aprender[eé]? (a |sobre )?/i;

const MATERIA = new Map(MALLA.materias.map((m) => [m.codigo, m]));
const delSemestre = (n) => MALLA.materias.filter((m) => m.semestre === n);
const deMencion = (clave) => MALLA.materias.filter((m) => m.mencion === clave);

// «Electiva II (Estructuras de Datos)» → «Estructuras de Datos»; «Proyecto Integrador IV» → «Proyecto Integrador cuatro»
function paraDecir(m) {
  let n = m.nombre;
  const electiva = n.match(/^Electiva [IVX]+ \((.+)\)$/);
  if (electiva) n = electiva[1];
  n = n.replace(/ (I|II|III|IV|V|VI|VII|VIII)$/, (_, r) => ` ${ROMANOS[r]}`)
    .replace('Fundamentos IoT', 'Fundamentos de Internet de las Cosas')
    .replace('Testing, Quality Assurance', 'Testing y Quality Assurance');
  return n;
}

function enLista(nombres) {
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

const esIntegrador = (m) => m.codigo.startsWith('PIN-') || m.codigo === 'PIF-911';

function semestre(n, estado) {
  const todas = delSemestre(n);
  const comunes = todas.filter((m) => !m.mencion);
  // el Proyecto Integrador al final de la lista: así se le puede dar su frase propia
  const orden = [...comunes.filter((m) => !esIntegrador(m)), ...comunes.filter(esIntegrador)];
  const nombres = orden.map((m) => (esIntegrador(m) ? `el ${paraDecir(m)}` : paraDecir(m)));
  // listas largas en DOS frases: se escuchan mejor y el subtítulo (una frase a la vez) cabe en la franja
  let texto = nombres.length > 4
    ? `En ${ORDINAL[n]} semestre llevas ${enLista(nombres.slice(0, 3))}. También llevas ${enLista(nombres.slice(3))}.`
    : `En ${ORDINAL[n]} semestre llevas ${enLista(nombres)}.`;
  const ia = todas.filter((m) => m.mencion === 'IA');
  const ciber = todas.filter((m) => m.mencion === 'CIBER');
  if (ia.length) {
    texto += ` Y según la mención que elijas, en ${MALLA.menciones.IA} llevas ${enLista(ia.map(paraDecir))}.` +
      ` En ${MALLA.menciones.CIBER}, ${enLista(ciber.map(paraDecir))}.`;
  }
  if (n === 1) texto += ' Desde el primer semestre ya trabajas en un proyecto integrador, con desafíos reales.';
  if (n === 8) texto += ' La Práctica Profesional se hace con todo el séptimo semestre aprobado.';
  if (n === 9) texto += ' Es el último semestre: con él terminas la carrera.';
  estado.ultimo = n;
  estado.ofrece = n < 9 ? n + 1 : null;
  if (estado.ofrece) texto += ` ¿Te cuento el ${ORDINAL_SOLO[n + 1]}?`;
  return { texto, visual: { vista: 'semestre', semestre: n } };
}

function temas(s) {
  const codigos = [];
  let mencion = null;
  for (const [re, lista] of TEMAS) {
    if (!re.test(s)) continue;
    for (const c of lista) {
      if (c.startsWith('@')) mencion = mencion || c.slice(1);
      else if (!codigos.includes(c)) codigos.push(c);
    }
    if (codigos.length || mencion) break; // el primer tema que calza es el más específico (van en ese orden)
  }
  return { codigos, mencion };
}

function dondeTema(s) {
  const { codigos, mencion } = temas(s);
  if (!codigos.length && !mencion) return null;
  const materias = codigos.map((c) => MATERIA.get(c)).sort((a, b) => a.semestre - b.semestre).slice(0, 4);
  // las del mismo semestre juntas: «A y B en séptimo semestre» (no «A en séptimo y B en séptimo»)
  const porSemestre = new Map();
  for (const m of materias) porSemestre.set(m.semestre, [...(porSemestre.get(m.semestre) || []), paraDecir(m)]);
  const partes = [...porSemestre].map(([n, nombres]) => `${enLista(nombres)} en ${ORDINAL[n]} semestre`);
  let texto = partes.length ? `Sí. Llevas ${enLista(partes)}.` : '';
  if (mencion) {
    const ejemplos = deMencion(mencion).slice(0, 2).map(paraDecir);
    texto += `${texto ? ' Y si' : 'Sí: si'} eliges la mención de ${MALLA.menciones[mencion]}, en octavo y noveno ` +
      `semestre profundizas con materias como ${enLista(ejemplos)}.`;
  }
  const resaltar = [...codigos, ...(mencion ? deMencion(mencion).map((x) => x.codigo) : [])];
  return { texto, visual: { vista: 'todo', resaltar } };
}

function mencion(s) {
  const quiereIA = MENCION_IA.test(s);
  const quiereCiber = MENCION_CIBER.test(s);
  const claves = quiereIA && !quiereCiber ? ['IA'] : (quiereCiber && !quiereIA ? ['CIBER'] : ['IA', 'CIBER']);
  // las dos juntas serían 12 materias (~40 s de voz): ahí van 3 ejemplos de cada una
  const partes = claves.map((k) => {
    const nombres = deMencion(k).map(paraDecir);
    return claves.length === 1
      ? `la mención de ${MALLA.menciones[k]} tiene ${enLista(nombres)}`
      : `la mención de ${MALLA.menciones[k]} tiene materias como ${enLista(nombres.slice(0, 3))}`;
  });
  let texto = `En octavo y noveno semestre, ${partes.join('; y ')}.`; // «;» separa las menciones (sus nombres ya llevan «y»)
  if (claves.length === 2) texto += ' Eliges una, sin cerrarte a la otra.';
  const resaltar = claves.flatMap((k) => deMencion(k).map((x) => x.codigo));
  return { texto: texto[0].toUpperCase() + texto.slice(1), visual: { vista: 'todo', resaltar } };
}

const MICROCREDENCIALES = () => `Las microcredenciales son medallas digitales que certifican habilidades reales ` +
  `antes de que te gradúes: como ir desbloqueando logros durante la carrera. Son seis: ` +
  `${enLista(MALLA.microcredenciales.map((m) => m.nombre))}.`;
const DOBLE_TITULACION = () => 'Sí: la carrera tiene doble titulación con la Universidad de Mondragón México, ' +
  'con su Licenciatura en Ingeniería de Sistemas e Innovación Digital. Los requisitos te los explican en Admisiones.';
const RESUMEN = () => 'La malla tiene nueve semestres en tres niveles: el básico, del primero al tercero; el ' +
  'intermedio, cuarto y quinto; y el avanzado, del sexto al noveno. En cada semestre haces un Proyecto Integrador ' +
  'con desafíos reales, en octavo la Práctica Profesional y en noveno el Taller de Grado. En primer semestre, por ' +
  'ejemplo, arrancas con Programación Fundamental y Fundamentos de Bases de Datos. Mírala aquí, a mi lado: con el ' +
  'código QR te la llevas en tu celular. ¿De qué semestre quieres que te cuente?';

const PIDE_MICRO = /micro ?credencial|medallas? digital|insignias?|certificaci[oó]n(es)? (de habilidades|intermedias?)|certificados? (antes de|durante)/i;
const PIDE_DOBLE = /doble titula|mondrag[oó]n|dos t[ií]tulos|t[ií]tulo (de|en) m[eé]xico|t[ií]tulo internacional/i;
const PIDE_MALLA = /\bmalla\b|plan de estudios?|\bpensum\b|todas las materias|lista de (las )?materias|qu[eé] materias (hay|tiene|llevan?|se llevan|ves|veo|tengo)|cu[aá]les son las materias|cu[aá]ntas materias/i;
const PIDE_MENCION = /menci[oó]n|especialidad|especializa/i;
const MATERIAS_DE = /materia|qu[eé] (se )?(lleva|llevo|ve|veo|aprend|estudi)|qu[eé] (tiene|incluye)|cu[aá]les/i;

function responderMalla(texto, estado = {}) {
  // OJO: todo se compara SIN tildes. En JavaScript \b no considera letras a «ú» o «í»: «\búltimo» y «sí\b»
  // nunca calzaban con el texto original.
  const s = sinTildes(String(texto || '').trim()).replace(/^[¿¡]+/, '');
  if (OTRO_TEMA.test(s)) return null;

  // continuar la charla de semestres: «sí» (a «¿te cuento el segundo?»), «¿y el quinto?», «¿y el siguiente?»
  if (estado.ultimo || estado.ofrece || estado.esperaSemestre) {
    const solo = s.match(SOLO_NUMERO);
    if (solo) {
      const n = NUMERO_DE(solo[1]);
      if (n) return semestre(n, estado);
    }
    if (estado.ultimo && estado.ultimo < 9 && SIGUIENTE.test(s)) return semestre(estado.ultimo + 1, estado);
    if (estado.ofrece && DICE_SI.test(s) && s.split(/\s+/).length <= 4) return semestre(estado.ofrece, estado);
  }

  if (PIDE_DOBLE.test(s)) return { texto: DOBLE_TITULACION() };
  if (PIDE_MICRO.test(s)) return { texto: MICROCREDENCIALES() };

  const sem = s.match(NUM_SEMESTRE);
  if (sem && QUIERE_SABER.test(s)) {
    const n = NUMERO_DE(sem[1] || sem[2]);
    if (n) return semestre(n, estado);
  }
  const anio = s.match(NUM_ANIO);
  if (anio && QUIERE_SABER.test(s) && /materia|llev|\bve\b|se ve|estudi|aprend|curs|toca|clase/i.test(s)) {
    const a = { primer: 1, segundo: 2, tercer: 3, cuarto: 4, ultimo: 5, '1': 1, '2': 2, '3': 3, '4': 4 }[sinTildes(anio[1]).replace(/\D+$/, '')] || 1;
    const primero = a === 5 ? 8 : a * 2 - 1; // el último año: octavo y noveno (son 9 semestres)
    const r = semestre(primero, estado);
    const nombreAnio = a === 5 ? 'último' : ORDINAL[a];
    return { texto: `El ${nombreAnio} año son los semestres ${ORDINAL_SOLO[primero]} y ${ORDINAL_SOLO[primero + 1]}. ${r.texto}`, visual: r.visual };
  }

  if (PIDE_MENCION.test(s) && MATERIAS_DE.test(s)) return mencion(s);
  // «¿se lleva inglés?», «¿hay robótica?» → honesta: no figura (y lo más cercano que sí hay)
  const falta = NO_EN_MALLA.find(([re]) => re.test(s));
  if (falta && (PREGUNTA_TEMA.test(s) || /\?|^(hay|se|tiene|en la carrera)/.test(s))) {
    const [, nombre, cercanas] = falta;
    let texto = `En la malla no figura una materia de ${nombre}.`;
    if (cercanas) {
      const ms = cercanas.map((c) => MATERIA.get(c));
      texto += ` Lo más cercano es ${enLista(ms.map((m) => `${paraDecir(m)}, en ${ORDINAL[m.semestre]} semestre`))}.`;
    }
    return { texto: `${texto} Si es importante para ti, en Admisiones te lo confirman.`,
      visual: cercanas ? { vista: 'todo', resaltar: cercanas } : null };
  }
  if (PREGUNTA_TEMA.test(s) && !PIDE_MALLA.test(s)) {
    const r = dondeTema(s);
    if (r) return r;
  }
  if (PIDE_MALLA.test(s)) {
    estado.esperaSemestre = true;
    estado.ofrece = 1;
    return { texto: RESUMEN(), visual: { vista: 'todo', resaltar: [] } };
  }
  return null;
}

// «me encantan los videojuegos, ¿sistemas va conmigo?» NO es una pregunta de la malla (es orientación: la
// responde el modelo, con su calidez), pero el 3B no sacaba las materias de la ficha. Aquí se le PASAN las materias
// reales que tienen que ver con lo que contó, para que las nombre sin inventar.
function pistaMalla(texto) {
  const s = sinTildes(String(texto || ''));
  if (/especial|diferente|distint|destaca|ventaja|por que (estudiar|elegir|unifranz)|que la hace/.test(s)) {
    return 'LO QUE HACE ESPECIAL A LA CARRERA (cuenta dos o tres de estas cosas, con entusiasmo): un Proyecto ' +
      'Integrador en CADA semestre, desde el primero (aprendes haciendo, con desafíos reales); doble titulación con la ' +
      'Universidad de Mondragón México; seis microcredenciales (medallas digitales que certifican habilidades antes de ' +
      'graduarte); dos menciones: Inteligencia Artificial y Ciencia de Datos, o Ciberseguridad y Blockchain.';
  }
  const { codigos, mencion: m } = temas(s);
  if (!codigos.length && !m) return '';
  const nombres = codigos.map((c) => MATERIA.get(c)).map((x) => `${paraDecir(x)} (${ORDINAL[x.semestre]} semestre)`);
  if (m) nombres.push(`la mención de ${MALLA.menciones[m]} (octavo y noveno semestre)`);
  return `MATERIAS REALES relacionadas con lo que dijo (nombra una o dos con su semestre, NO inventes otras): ${nombres.join('; ')}.`;
}

// Una línea para la personalidad (FICHA): el modelo sabe que la malla existe y qué tiene de especial,
// sin la lista entera (esa la responde este archivo).
const RESUMEN_FICHA = `- Malla: ${MALLA.duracion}, en tres niveles (básico 1-3, intermedio 4-5, avanzado 6-9). ` +
  'En CADA semestre hay un Proyecto Integrador (aprender haciendo, con desafíos reales). Práctica Profesional en ' +
  'octavo, Taller de Grado en noveno. Las materias de la mención van en octavo y noveno. Materias que suelen ' +
  'entusiasmar: Inteligencia Artificial Aplicada (3.º), Animación 3D (5.º), Programación de Entornos Interactivos y ' +
  'Videojuegos (6.º), Realidad Aumentada (7.º), Ethical Hacking (7.º). Si preguntan por una materia que no está ' +
  'aquí, NO digas que existe: di que en la malla no figura con ese nombre y que en Admisiones lo confirman.\n' +
  `- ${MALLA.doble_titulacion}.\n` +
  '- 6 microcredenciales: medallas digitales que certifican habilidades antes de graduarse ' +
  `(${MALLA.microcredenciales.map((m) => m.nombre).join('; ')}).`;

module.exports = { responderMalla, pistaMalla, RESUMEN_FICHA, MALLA };
