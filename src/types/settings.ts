export interface UserSettings {
  formas: string[]
  conceptos: string[]
  formaColors?: Record<string, string>    // hex e.g. "#3B82F6"
  conceptoColors?: Record<string, string> // hex e.g. "#22C55E"
  /** Objetivo mensual en USD por tipo de gasto. Cada usuario define los suyos. */
  /** Necesario o prescindible por concepto. Lo que no esté acá usa un valor sugerido. */
  necesidadPorConcepto?: Record<string, 'necesario' | 'prescindible'>
  /** Tipos de inversión y las palabras de la nota que los identifican. */
  /** Categoría que se sugiere para cada comercio de los resúmenes de tarjeta importados. */
  mapeoComercios?: Record<string, string>
  tiposInversion?: { nombre: string; palabras: string[] }[]
  objetivosTipo?: Partial<Record<'fijo' | 'necesario' | 'prescindible', number>>
}

export interface UserSettingsContextValue {
  settings: UserSettings
  updateFormas: (formas: string[]) => Promise<void>
  updateConceptos: (conceptos: string[]) => Promise<void>
  renameForma: (oldName: string, newName: string) => Promise<void>
  renameConcepto: (oldName: string, newName: string) => Promise<void>
  deleteForma: (name: string) => Promise<void>
  deleteConcepto: (name: string) => Promise<void>
  updateFormaColor: (name: string, color: string) => Promise<void>
  updateConceptoColor: (name: string, color: string) => Promise<void>
  updateNecesidadConcepto: (concepto: string, necesidad: 'necesario' | 'prescindible') => Promise<void>
  updateObjetivoTipo: (tipo: 'fijo' | 'necesario' | 'prescindible', usd: number | null) => Promise<void>
  updateTiposInversion: (tipos: { nombre: string; palabras: string[] }[] | null) => Promise<void>
  updateMapeoComercios: (entradas: Record<string, string>) => Promise<void>
  loading: boolean
}
