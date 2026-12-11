// Lector de resúmenes de tarjeta de crédito de Ualá (texto del PDF con posiciones).
// Es una función pura: recibe los textos del PDF con su posición y devuelve los movimientos.

export interface PdfItem {
  str: string
  x: number
  /** Distancia desde el borde superior de la página. */
  y: number
  page: number
}

export interface ConsumoResumen {
  fecha: string // YYYY-MM-DD
  descripcion: string
  detalle: string
  cupon: string
  monto: number
  moneda: 'ARS' | 'USD'
  /** Cuota detectada en la descripción, por ejemplo C.02/03 */
  cuota?: { n: number; total: number }
}

export interface ResumenParseado {
  cierre?: string
  vencimiento?: string
  consumos: ConsumoResumen[]
  /** Suma de impuestos, intereses y comisiones del resumen (ARS). */
  impuestos: number
  fechaImpuestos?: string
  totalConsumosArs?: number
  totalConsumosUsd?: number
}

const MESES: Record<string, string> = {
  ENE: '01', FEB: '02', MAR: '03', ABR: '04', MAY: '05', JUN: '06',
  JUL: '07', AGO: '08', SEP: '09', SET: '09', OCT: '10', NOV: '11', DIC: '12',
}

const RE_FECHA_FILA = /^(\d{2})\s+([A-Za-zÁÉ]{3})\s+(\d{2})\b/
const RE_MONTO = /^-?\$?\s*\d{1,3}(?:\.\d{3})*,\d{2}$|^-?\$?\s*\d+,\d{2}$/
const RE_FECHA_LARGA = /^(\d{2})\s+([A-Za-zé]{3})\s+(\d{4})$/

export function montoDeTexto(t: string): number {
  const neg = t.trim().startsWith('-')
  const n = Number(t.replace(/[^0-9,]/g, '').replace(',', '.'))
  return neg ? -n : n
}

function fechaDeFila(d: string, m: string, a: string): string | undefined {
  const mes = MESES[m.toUpperCase().replace('É', 'E')]
  return mes ? `20${a}-${mes}-${d}` : undefined
}

interface Fila {
  page: number
  y: number
  items: PdfItem[]
}

function armarFilas(items: PdfItem[]): Fila[] {
  const orden = [...items].filter(i => i.str.trim()).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
  const filas: Fila[] = []
  for (const it of orden) {
    const f = filas[filas.length - 1]
    if (f && f.page === it.page && Math.abs(f.y - it.y) <= 2.5) f.items.push(it)
    else filas.push({ page: it.page, y: it.y, items: [it] })
  }
  for (const f of filas) f.items.sort((a, b) => a.x - b.x)
  return filas
}

const textoFila = (f: Fila) => f.items.map(i => i.str.trim()).join(' ').replace(/\s+/g, ' ')

function buscarFechaDebajo(items: PdfItem[], etiqueta: RegExp): string | undefined {
  const lab = items.find(i => etiqueta.test(i.str.trim()))
  if (!lab) return undefined
  const cands = items
    .filter(i => i.page === lab.page && i.y > lab.y && i.y - lab.y < 30 && Math.abs(i.x - lab.x) < 25)
    .sort((a, b) => a.y - b.y)
  for (const c of cands) {
    const m = RE_FECHA_LARGA.exec(c.str.trim())
    if (m) {
      const mes = MESES[m[2].toUpperCase().replace('É', 'E')]
      if (mes) return `${m[3]}-${mes}-${m[1]}`
    }
  }
  return undefined
}

export function parsearResumen(items: PdfItem[]): ResumenParseado {
  const filas = armarFilas(items)
  const res: ResumenParseado = { consumos: [], impuestos: 0 }
  res.cierre = buscarFechaDebajo(items, /^Fecha de cierre$/i)
  res.vencimiento = buscarFechaDebajo(items, /^Fecha de vencimiento$/i)

  type Seccion = 'otra' | 'pagos' | 'consumos' | 'impuestos' | 'desconocimiento'
  let seccion: Seccion = 'otra'
  let dolaresX = Infinity
  let consumoFilas: Fila[] = []

  const cerrarConsumos = () => {
    const anclas = consumoFilas.filter(f => f.items.some(i => i.x < 140 && RE_FECHA_FILA.test(i.str.trim()) ) || RE_FECHA_FILA.test(f.items.filter(i => i.x < 140).map(i => i.str.trim()).join(' ')))
    const sueltas = consumoFilas.filter(f => !anclas.includes(f))
    const recs = anclas.map(a => ({ ancla: a, extra: [] as Fila[] }))
    for (const s of sueltas) {
      let mejor = -1
      let dist = Infinity
      recs.forEach((r, idx) => {
        const d = Math.abs(r.ancla.y - s.y)
        if (r.ancla.page === s.page && d < dist) { dist = d; mejor = idx }
      })
      if (mejor >= 0 && dist <= 10) recs[mejor].extra.push(s)
    }
    for (const r of recs) {
      const izq = r.ancla.items.filter(i => i.x < 140).map(i => i.str.trim()).join(' ')
      const m = RE_FECHA_FILA.exec(izq)
      if (!m) continue
      const fecha = fechaDeFila(m[1], m[2], m[3])
      if (!fecha) continue
      const todas = [r.ancla, ...r.extra].sort((a, b) => a.y - b.y)
      const lineasDesc: string[] = []
      for (const f of todas) {
        const t = f.items.filter(i => i.x >= 140 && i.x < 250).map(i => i.str.trim()).join(' ')
        // El texto de descripción también puede venir pegado en la fila de la fecha
        if (t) lineasDesc.push(t)
      }
      const cuponItem = r.ancla.items.find(i => i.x >= 250 && i.x < 335 && !RE_MONTO.test(i.str.trim()))
      const montos = r.ancla.items.filter(i => i.x >= 335 && RE_MONTO.test(i.str.trim()))
      if (montos.length === 0) continue
      for (const mi of montos) {
        const esUsd = mi.x >= dolaresX - 25
        const desc = lineasDesc[0] ?? ''
        // Ualá escribe la cuota entre paréntesis, por ejemplo "CAPITAL FEDE ARG(05/06)", en alguna de las líneas
        const textoCuota = lineasDesc.join(' ')
        const cuota =
          /\((\d{1,2})\/(\d{1,2})\)/.exec(textoCuota) ??
          /\bC\.?\s?(\d{1,2})\/(\d{1,2})\b/i.exec(textoCuota) ??
          /cuota\s+(\d{1,2})\s*\/\s*(\d{1,2})/i.exec(textoCuota)
        res.consumos.push({
          fecha,
          descripcion: desc,
          detalle: lineasDesc.slice(1).join(' '),
          cupon: cuponItem?.str.trim() ?? '',
          monto: Math.abs(montoDeTexto(mi.str)),
          moneda: esUsd ? 'USD' : 'ARS',
          cuota: cuota ? { n: Number(cuota[1]), total: Number(cuota[2]) } : undefined,
        })
      }
    }
    consumoFilas = []
  }

  for (const f of filas) {
    const t = textoFila(f)
    if (/^Pagos y ajustes$/i.test(t)) { seccion = 'pagos'; continue }
    if (/^Consumos$/i.test(t)) { seccion = 'consumos'; consumoFilas = []; continue }
    if (/^Impuestos,?\s+Intereses y Comisiones$/i.test(t)) {
      if (seccion === 'consumos') cerrarConsumos()
      seccion = 'impuestos'
      continue
    }
    if (/^Desconocimiento de compra$/i.test(t)) {
      if (seccion === 'consumos') cerrarConsumos()
      seccion = 'desconocimiento'
      continue
    }
    if (/^Legales$/i.test(t)) {
      if (seccion === 'consumos') cerrarConsumos()
      seccion = 'otra'
      continue
    }

    if (seccion === 'consumos') {
      const hdr = f.items.find(i => /^D[oó]lares$/i.test(i.str.trim()))
      if (hdr && /Fecha/i.test(t)) { dolaresX = hdr.x; continue }
      if (/^Total\b/i.test(t)) {
        const montos = f.items.map(i => i.str.trim()).join(' ').match(/-?\d{1,3}(?:\.\d{3})*,\d{2}/g) ?? []
        if (montos[0]) res.totalConsumosArs = montoDeTexto(montos[0])
        if (montos[1]) res.totalConsumosUsd = montoDeTexto(montos[1])
        cerrarConsumos()
        continue
      }
      consumoFilas.push(f)
    } else if (seccion === 'impuestos') {
      const izq = f.items.filter(i => i.x < 140).map(i => i.str.trim()).join(' ')
      const m = RE_FECHA_FILA.exec(izq)
      if (m) res.fechaImpuestos = fechaDeFila(m[1], m[2], m[3]) ?? res.fechaImpuestos
      if (/^Total\b/i.test(t)) {
        const montos = t.match(/-?\d{1,3}(?:\.\d{3})*,\d{2}/g) ?? []
        if (montos[0]) res.impuestos = montoDeTexto(montos[0])
      }
    }
  }
  if (seccion === 'consumos') cerrarConsumos()
  return res
}
