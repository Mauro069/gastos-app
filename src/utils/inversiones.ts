import type { Gasto, UserSettings } from '@/types'

export interface TipoInversion {
  nombre: string
  /** Palabras que, si aparecen en la nota del aporte, lo clasifican en este tipo. */
  palabras: string[]
}

/** Clasificación inicial sugerida. Cada usuario puede definir la suya en settings.tiposInversion. */
export const TIPOS_INVERSION_SUGERIDOS: TipoInversion[] = [
  { nombre: 'ETFs', palabras: ['etf', 'spy', 'qqq', 'voo', 'vti'] },
  { nombre: 'CEDEARs', palabras: ['cedear'] },
  { nombre: 'Bonos', palabras: ['bono', 'al30', 'gd30', 'letra'] },
  { nombre: 'Cripto', palabras: ['btc', 'bitcoin', 'eth', 'usdt', 'cripto', 'crypto'] },
]

export const TIPO_INVERSION_OTRO = 'Otros'

export function tiposInversion(settings: Pick<UserSettings, 'tiposInversion'>): TipoInversion[] {
  return settings.tiposInversion && settings.tiposInversion.length > 0
    ? settings.tiposInversion
    : TIPOS_INVERSION_SUGERIDOS
}

/** Tipo de inversión de un aporte, deducido de su nota. */
export function tipoDeInversion(g: Pick<Gasto, 'nota'>, tipos: TipoInversion[]): string {
  const nota = (g.nota ?? '').toLowerCase()
  for (const t of tipos) {
    if (t.palabras.some((p) => p && nota.includes(p.toLowerCase()))) return t.nombre
  }
  return TIPO_INVERSION_OTRO
}
