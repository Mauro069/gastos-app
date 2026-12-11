import type { Gasto, Necesidad } from '@/types'

/** Concepto usado para registrar aportes a inversiones (no es un gasto). */
export const CONCEPTO_INVERSION = 'Inversiones'

/** Un movimiento a inversiones: la plata sigue siendo tuya, solo cambia de cuenta. */
export const esInversion = (g: Pick<Gasto, 'concepto'>): boolean =>
  g.concepto === CONCEPTO_INVERSION

/** Gasto "real": plata que sale y no vuelve. */
export const esGastoReal = (g: Pick<Gasto, 'concepto'>): boolean => !esInversion(g)

/**
 * Necesidad por defecto según la categoría. Se usa cuando el gasto no tiene
 * `necesidad` cargada y como valor inicial al crear un gasto nuevo.
 */
const NECESIDAD_POR_CONCEPTO: Record<string, Necesidad> = {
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
}

export function necesidadPorDefecto(concepto: string): Necesidad {
  if (NECESIDAD_POR_CONCEPTO[concepto]) return NECESIDAD_POR_CONCEPTO[concepto]
  if (concepto.toLowerCase().startsWith('viaje')) return 'prescindible'
  return 'prescindible'
}

export function necesidadDe(g: Pick<Gasto, 'concepto' | 'necesidad'>): Necesidad {
  return g.necesidad ?? necesidadPorDefecto(g.concepto)
}

export type TipoGasto = 'fijo' | 'necesario' | 'prescindible'

/** Fijo tiene prioridad: si se repite todos los meses cuenta como fijo. */
export function tipoDeGasto(g: Pick<Gasto, 'concepto' | 'necesidad' | 'fijo'>): TipoGasto {
  if (g.fijo) return 'fijo'
  return necesidadDe(g)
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

/** Objetivo mensual por tipo en USD (el "mes ideal"): 300 fijos, 250 necesarios, 250 prescindibles. */
export const OBJETIVO_TIPO_USD: Record<TipoGasto, number> = {
  fijo: 300,
  necesario: 250,
  prescindible: 250,
}
