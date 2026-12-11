import type { Gasto, Necesidad } from '@/types'

/** Concepto usado para registrar aportes a inversiones (no es un gasto). */
export const CONCEPTO_INVERSION = 'Inversiones'

/** Un movimiento a inversiones: la plata sigue siendo tuya, solo cambia de cuenta. */
export const esInversion = (g: Pick<Gasto, 'concepto'>): boolean =>
  g.concepto === CONCEPTO_INVERSION

/** Gasto "real": plata que sale y no vuelve. */
export const esGastoReal = (g: Pick<Gasto, 'concepto'>): boolean => !esInversion(g)

/** Clasificación de necesidad por concepto: lo que el usuario definió en su configuración. */
export type NecesidadMap = Record<string, Necesidad>

/**
 * Valores iniciales sugeridos para conceptos comunes. Se usan solo mientras el
 * usuario no definió el suyo (settings.necesidadPorConcepto) para ese concepto.
 */
export const NECESIDAD_SUGERIDA: NecesidadMap = {
  Casa: 'necesario',
  Salud: 'necesario',
  Transporte: 'necesario',
  Movistar: 'necesario',
  Gym: 'necesario',
  IA: 'necesario',
  Fijos: 'necesario',
  Educacion: 'necesario',
  Alquiler: 'necesario',
  Creditos: 'necesario',
  'Peluquería': 'necesario',
  Comida: 'prescindible',
  Salidas: 'prescindible',
  Ropa: 'prescindible',
  Regalos: 'prescindible',
  Otros: 'prescindible',
  Suscripciones: 'prescindible',
}

export function necesidadPorDefecto(concepto: string, map?: NecesidadMap): Necesidad {
  return map?.[concepto] ?? NECESIDAD_SUGERIDA[concepto] ?? 'prescindible'
}

export function necesidadDe(
  g: Pick<Gasto, 'concepto' | 'necesidad'>,
  map?: NecesidadMap,
): Necesidad {
  return g.necesidad ?? necesidadPorDefecto(g.concepto, map)
}

export type TipoGasto = 'fijo' | 'necesario' | 'prescindible'

/** Fijo tiene prioridad: si se repite todos los meses cuenta como fijo. */
export function tipoDeGasto(
  g: Pick<Gasto, 'concepto' | 'necesidad' | 'fijo'>,
  map?: NecesidadMap,
): TipoGasto {
  if (g.fijo) return 'fijo'
  return necesidadDe(g, map)
}

export const TIPO_GASTO_LABEL: Record<TipoGasto, string> = {
  fijo: 'Fijos',
  necesario: 'Necesarios',
  prescindible: 'Prescindibles',
}

export const TIPO_GASTO_COLOR: Record<TipoGasto, string> = {
  fijo: 'var(--accent)',
  necesario: '#60A5FA',
  prescindible: 'var(--warn)',
}

