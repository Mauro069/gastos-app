/** Clave estable de un comercio a partir de la descripción del resumen. */
export function claveComercio(descripcion: string): string {
  return descripcion.toUpperCase().replace(/[0-9*#]+/g, ' ').replace(/\s+/g, ' ').trim()
}

// Sugerencias iniciales. Lo que el usuario elige se guarda y tiene prioridad.
const REGLAS: { patron: RegExp; concepto: string }[] = [
  { patron: /APPLE\.COM|SPOTIFY|NETFLIX|DISNEY|HBO|PRIME VIDEO|YOUTUBE|CAPCUT|LINKEDIN|DUOLINGO|MONGODB|RENDER\.COM/, concepto: 'Suscripciones' },
  { patron: /OPENAI|CHATGPT|ANTHROPIC|CLAUDE|CURSOR|GITHUB/, concepto: 'IA' },
  { patron: /UBER|CABIFY|DIDI|YPF|SHELL|AXION|PUMA|SUBE|TRENLINEA|FLYBONDI|AEROLINEAS|JETSMART/, concepto: 'Transporte' },
  { patron: /PEDIDOSYA|PEDIDOS YA|RAPPI|MCDONALD|BURGER|STARBUCKS|KFC|MOSTAZA/, concepto: 'Comida' },
  { patron: /CARREFOUR|COTO|DISCO|JUMBO|VEA\b|DIA\b|SUPERMERC|VERDULER|CARNICER|PANADER|LA ANONIMA|CHANGOMAS/, concepto: 'Comida' },
  { patron: /FARMACIA|FARMACITY|MEDICINA|OSDE|SWISS|GALENO|MEDIFE|SANATORIO|HOSPITAL|CLINICA|ODONTO/, concepto: 'Salud' },
  { patron: /GYM|GIMNASIO|SMARTFIT|MEGATLON/, concepto: 'Gym' },
  { patron: /MOVISTAR|CLARO|PERSONAL FLOW|TELECENTRO/, concepto: 'Movistar' },
  { patron: /EPE|LITORAL GAS|ASSA|AGUAS|EDESUR|EDENOR|METROGAS/, concepto: 'Casa' },
]

export function sugerirConcepto(
  descripcion: string,
  mapeo: Record<string, string> | undefined,
  conceptos: string[],
): string {
  const clave = claveComercio(descripcion)
  const guardado = mapeo?.[clave]
  if (guardado && conceptos.includes(guardado)) return guardado
  for (const r of REGLAS) {
    if (r.patron.test(clave) && conceptos.includes(r.concepto)) return r.concepto
  }
  return conceptos.includes('Otros') ? 'Otros' : conceptos[0] ?? 'Otros'
}
