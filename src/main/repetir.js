'use strict';
// «Tami, di: innovación digital y carreras nuevas» → Tami lo dice TAL CUAL, sin pasar por el modelo.
//
// Por qué sin el modelo: un LLM está entrenado para conversar. Si le pides «repite X», primero comenta
// («¡Claro, me encanta esa frase!») y después completa la frase con palabras suyas. Para publicidad hace
// falta la frase exacta, así que aquí se SACA la frase con expresiones regulares y va directo a la voz.
//
// frasePedida(texto, ultima) devuelve:
//   { frase }          lo que Tami debe decir, exacto
//   { bloqueada:true } pidieron algo feo (insultos, hablar mal de Unifranz): no lo repite
//   null               no es un pedido de repetir → sigue la charla normal con el modelo

// Al principio pueden venir saludos, el nombre de Tami y cortesías: «Oye Tami, por favor, repite…»
const INICIO = String.raw`^(?:(?:oye|hola|a ver|ya|ahora|bueno|ok|okey|ey)[\s,.!]+)*(?:tam[iíy]+|tammy)?[\s,.!]*(?:por favor[\s,]+)?`;
// El verbo. «di» va solo (con \b): así «dime qué carreras hay» NO cuenta, eso es una pregunta.
const VERBO = String.raw`(?:(?:puedes|podr[ií]as|pod[eé]s)\s+)?(?:rep[ií]te(?:lo|me|nos)?|repet[ií](?:lo)?|repita|repetir|di|d[ií]|dec[ií]|decir|dilo|diga|digas|pronuncia|pronunciar|anuncia|grita)(?![\wáéíóúñ])`; // (\b no entiende tildes)
// Palabras de relleno entre el verbo y la frase: «repite conmigo», «di en voz alta», «repite esto: …»
const RELLENO = String.raw`(?:(?:conmigo|despu[eé]s de m[ií]|en voz alta|fuerte|exactamente|tal cual|textualmente|la frase|esta frase|la palabra|esta palabra|las palabras|por favor)[\s,:.]*|(?:esto|lo siguiente|eso)\s*[:,.]\s*)*`;

const PEDIDO_INICIO = new RegExp(`${INICIO}${VERBO}[\\s,:.]*${RELLENO}(.*)$`, 'is');
// «Queremos que Tami diga innovación digital» (el pedido puede estar en medio de la oración)
const PEDIDO_QUE = new RegExp(String.raw`\b(?:quiero|queremos|quisiera|quisi[eé]ramos|me gustar[ií]a|nos gustar[ií]a|necesito|necesitamos)\s+que\s+(?:tami\s+|t[uú]\s+)?(?:digas|diga|repitas|repita|pronuncies|pronuncie)(?![\wáéíóúñ])[\s,:.]*${RELLENO}(.*)$`, 'is');

// Si lo que sigue es una pregunta («¿puedes decir cuánto cuesta?»), no es repetir: es preguntar.
const ES_PREGUNTA = /^(?:¿|qu[eé]\b|cu[aá]nt|cu[aá]l|c[oó]mo\b|d[oó]nde|cu[aá]ndo|qui[eé]n|por ?qu[eé]|si\s+(?:hay|tienen|puedo|es|se))/i;
// «repite», «repítelo», «otra vez» → repite lo último que ella dijo
const SOLO_OTRA_VEZ = /^(?:otra vez|de nuevo|nuevamente|lo|eso|lo que dijiste|lo [uú]ltimo)?[\s.!?]*$/i;
const OTRA_VEZ = /^(?:tam[iíy]+[\s,]*)?(?:otra vez|de nuevo)[\s,.!]*(?:por favor)?[\s.!?]*$/i;

// Lo que nunca repite en un stand con la marca de Unifranz (cualquiera puede acercarse y pedírselo)
const FEO = /\b(mierd|put[ao]s?\b|carajo|cojud|pendej|idiot|imb[eé]cil|est[uú]pid|huev[oó]n|maric|verga|joder|culo\b|concha|cabr[oó]n|estafa|basura|porquer[ií]a|odio|peor|asco|chafa|no sirve|no vale|mala universidad|malísim|tonta|tonto|matar|muer[ae]|droga|nazi|sexo|porno|desnud)/i;

const RESPUESTA_BLOQUEADA = 'Uy, esa frase mejor no la digo. ¿Quieres que diga algo bonito sobre Unifranz?';
const MAXIMO = 300; // letras; una frase de publicidad no necesita más

function limpiar(frase) {
  let f = frase.trim()
    .replace(/[\s,]*\bpor favor[\s.!]*$/i, '')       // «… por favor» al final
    .replace(/^que\s+/i, '')                         // «di que somos…» → «somos…»
    .trim()
    .replace(/^["'«“‘]+|["'»”’]+$/g, '')             // comillas de cualquier tipo
    .trim();
  if (!f) return '';
  f = f[0].toUpperCase() + f.slice(1);
  if (!/[.!?…]$/.test(f)) f += '.';                  // el punto final le da entonación de cierre a la voz
  return f;
}

function frasePedida(texto, ultima = '') {
  const original = String(texto || '').trim();
  const t = original.replace(/^[¿¡]+/, '');          // «¿Puedes decir…?» empieza con ¿
  if (OTRA_VEZ.test(t)) return ultima ? { frase: ultima, otraVez: true } : null;

  const m = t.match(PEDIDO_QUE) || t.match(PEDIDO_INICIO);
  if (!m) return null;
  let resto = m[1].trim().replace(/^que\s+/i, '');   // «di que…»: ese «que» (sin tilde) no es pregunta
  // «¿Puedes decir bienvenidos?»: los signos eran del pedido, no de la frase
  if (/^¿/.test(original) && !/¿/.test(resto)) resto = resto.replace(/\?+$/, '').trim();

  if (SOLO_OTRA_VEZ.test(resto)) return ultima ? { frase: ultima, otraVez: true } : null;
  if (ES_PREGUNTA.test(resto)) return null;
  if (resto.length > MAXIMO) return null;

  const frase = limpiar(resto);
  if (!frase) return null;
  if (FEO.test(frase)) return { bloqueada: true, frase: RESPUESTA_BLOQUEADA };
  return { frase };
}

module.exports = { frasePedida, RESPUESTA_BLOQUEADA };
