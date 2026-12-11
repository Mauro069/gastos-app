export type Forma =
  | 'Lemon'
  | 'Credito'
  | 'Wise'
  | 'Uala'
  | 'Mercado Pago'
  | 'Efectivo'
  | 'Transferencia'

export type Concepto =
  | 'Creditos'
  | 'Suscripciones'
  | 'Fijos'
  | 'Comida'
  | 'Regalos'
  | 'Ropa'
  | 'Salidas'
  | 'Transporte'
  | 'Otros'
  | 'Inversiones'
  | 'Peluquería'
  | 'Educacion'
  | 'Salud'
  | 'Casa'
  | 'Viaje España'

export type Moneda = 'ARS' | 'USD'

/** Si el gasto se podía evitar o no. Independiente de `fijo` (si se repite). */
export type Necesidad = 'necesario' | 'prescindible'

export interface Gasto {
  id: string
  fecha: string
  cantidad: number
  forma: Forma
  concepto: Concepto
  nota?: string
  fijo?: boolean
  necesidad?: Necesidad | null
  moneda?: Moneda
  user_id?: string
  created_at?: string
  createdAt?: string
}

export type UsdRates = Record<string, number>

/** Form state for GastoModal (cantidad can be string while editing) */
export interface GastoFormState {
  fecha: string
  cantidad: number | string
  forma: Forma
  concepto: Concepto
  nota: string
  fijo: boolean
  necesidad: Necesidad
  moneda: Moneda
}
