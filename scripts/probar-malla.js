// probar-malla.js — revisa src/main/malla.js SIN el modelo (no necesita nada encendido).
// Uso: node scripts/probar-malla.js            (✔/✘ por caso y las respuestas, para leerlas)
//
// Cada caso: una charla (lista de turnos) y, para el ÚLTIMO turno, lo que debe contener la respuesta
// (o null: NO es una pregunta de la malla y debe ir al modelo).

const { responderMalla } = require('../src/main/malla');

const CASOS = [
  // semestres
  [['¿qué materias llevo en primer semestre?'], /primer semestre llevas .*Programación Fundamental.*Proyecto Integrador uno/],
  [['que se lleva en el semestre 3'], /tercer semestre llevas .*Inteligencia Artificial Aplicada/],
  [['Qué se ve en 2do semestre'], /segundo semestre llevas .*Programación en la Web/],
  [['dime las materias del quinto semestre'], /quinto semestre llevas .*Animación 3D/],
  [['¿qué llevo en el último semestre?'], /noveno semestre .*Taller de Grado.*Procesamiento del Lenguaje Natural.*Respuesta a Incidentes/],
  [['materias del octavo semestre'], /octavo semestre .*Práctica Profesional.*Aprendizaje Profundo.*Smart Contracts/],
  [['qué se lleva en el primer año'], /primer año son los semestres primero y segundo\. En primer semestre/],
  // continuar la charla
  [['qué materias llevo en primer semestre', 'sí'], /segundo semestre llevas/],
  [['qué materias llevo en primer semestre', '¿y el quinto?'], /quinto semestre llevas/],
  [['qué materias llevo en el tercer semestre', 'y el siguiente?'], /cuarto semestre llevas/],
  [['me muestras la malla?', 'el tercero'], /tercer semestre llevas/],
  // temas
  [['¿en qué semestre veo inteligencia artificial?'], /Inteligencia Artificial Aplicada en tercer semestre.*mención de Inteligencia Artificial/],
  [['hay materias de videojuegos?'], /Programación de Entornos Interactivos y Videojuegos en sexto/],
  [['se lleva matemáticas?'], /Matemática para Ingeniería en primer semestre/],
  [['¿aprenderé a hacer apps para celular?'], /Programación de Dispositivos Móviles en cuarto/],
  [['¿hay prácticas?'], /Práctica Profesional en octavo/],
  [['se ve blockchain?'], /mención de Ciberseguridad y Blockchain/],
  [['en que semestre se ve hacking'], /Ethical Hacking y Pen Testing y Seguridad Avanzada en Redes y Sistemas en séptimo/],
  // menciones, microcredenciales, doble titulación, malla
  [['¿qué materias tiene la mención de ciberseguridad?'], /Ciberseguridad y Blockchain tiene .*Forense Digital/],
  [['que se lleva en las menciones'], /Inteligencia Artificial y Ciencia de Datos tiene .*Ciberseguridad y Blockchain tiene/],
  [['qué son las microcredenciales'], /seis: Desarrollo de Software y Gestión de Datos/],
  [['¿tiene doble titulación?'], /Mondragón México/],
  [['muéstrame la malla curricular'], /nueve semestres en tres niveles/],
  [['cuáles son las materias?'], /nueve semestres/],
  // no figuran en la malla → honesta, sin inventar
  [['hay robotica en la carrera?'], /no figura una materia de robótica\. Lo más cercano es Fundamentos de Internet de las Cosas/],
  [['¿se lleva inglés?'], /no figura una materia de inglés\. Si es importante/],
  [['¿se ve física?'], /no figura una materia de física/],
  // NO son de la malla → al modelo
  [['¿cuánto cuesta el primer semestre?'], null],
  [['¿qué menciones tiene la carrera?'], null],
  [['¿hay becas?'], null],
  [['me gustan los videojuegos'], null],
  [['¿qué es la inteligencia artificial?'], null],
  [['hola tami'], null],
  [['sí'], null],
  [['¿cuánto dura la carrera?'], null],
  [['qué materias llevo en primer semestre', 'sí, pero cuánto cuesta?'], null],
];

let bien = 0;
for (const [turnos, espera] of CASOS) {
  const estado = {};
  let r = null;
  for (const t of turnos) r = responderMalla(t, estado);
  const ok = espera === null ? r === null : Boolean(r && espera.test(r.texto));
  if (ok) bien++;
  console.log(`${ok ? '✔' : '✘'} ${turnos.join(' → ')}`);
  if (r) console.log(`    ${r.texto}${r.visual ? `  [MALLA ${JSON.stringify(r.visual)}]` : ''}`);
}
console.log(`\n${bien}/${CASOS.length} bien`);
process.exit(bien === CASOS.length ? 0 : 1);
