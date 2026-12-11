import type { Gasto } from '@/types'

export interface PlanCuotas {
  clave: string
  nombre: string
  total: number          // cuotas totales del plan
  pagadas: number        // número de la última cuota registrada
  montoCuota: number     // monto de la última cuota (en ARS)
  ultimaFecha: string    // fecha de la última cuota registrada
  pagos: { n: number; fecha: string; monto: number; concepto: string }[]
  /** Cuotas que todavía no vencieron (cargadas con fecha futura o proyectadas). */
  futuras: { n: number; fecha: string; monto: number }[]
  restantes: number
  faltaPagar: number
  terminado: boolean
}

const RE_CUOTA = /cuota\s+(\d+)\s*\/\s*(\d+)\s*\|\s*(.+)$/i

function claveDe(nombre: string): string {
  return nombre.toLowerCase().trim().replace(/^x\d+\s+/, '').replace(/\s+/g, ' ')
}

/**
 * Agrupa los gastos con nota "Cuota N/M | Compra" en planes de cuotas.
 * `valor` devuelve el monto en ARS de cada gasto.
 */
export function planesDeCuotas(
  gastos: Gasto[],
  valor: (g: Gasto) => number,
  hoy: string = new Date().toISOString().slice(0, 10),
): PlanCuotas[] {
  const mapa = new Map<string, PlanCuotas>()
  for (const g of gastos) {
    const m = RE_CUOTA.exec(g.nota ?? '')
    if (!m) continue
    const n = Number(m[1])
    const total = Number(m[2])
    const nombre = m[3].trim()
    const clave = claveDe(nombre)
    let plan = mapa.get(clave)
    if (!plan) {
      plan = {
        clave, nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1), total, pagadas: 0,
        montoCuota: 0, ultimaFecha: '', pagos: [], futuras: [], restantes: 0, faltaPagar: 0, terminado: false,
      }
      mapa.set(clave, plan)
    }
    plan.total = Math.max(plan.total, total)
    plan.pagos.push({ n, fecha: g.fecha, monto: valor(g), concepto: g.concepto })
  }
  const planes = [...mapa.values()]
  for (const p of planes) {
    p.pagos.sort((a, b) => a.n - b.n || a.fecha.localeCompare(b.fecha))
    const vencidos = p.pagos.filter(x => x.fecha <= hoy)
    p.pagadas = vencidos.length ? Math.max(...vencidos.map(x => x.n)) : 0
    const base = vencidos.length ? vencidos[vencidos.length - 1] : p.pagos[0]
    p.montoCuota = base.monto
    p.ultimaFecha = vencidos.length ? vencidos.reduce((a, x) => (x.fecha > a ? x.fecha : a), '') : ''
    p.restantes = Math.max(p.total - p.pagadas, 0)
    p.terminado = p.restantes === 0
    // Cuotas que faltan: la fecha y monto cargados, o una proyección mes a mes
    const ref = base
    for (let k = p.pagadas + 1; k <= p.total; k++) {
      const cargada = p.pagos.find(x => x.n === k)
      if (cargada) { p.futuras.push({ n: k, fecha: cargada.fecha, monto: cargada.monto }); continue }
      const [y, m, d] = ref.fecha.split('-').map(Number)
      const f = new Date(y, m - 1 + (k - ref.n), 1)
      const dia = Math.min(d, new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate())
      const fecha = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
      p.futuras.push({ n: k, fecha, monto: p.montoCuota })
    }
    p.faltaPagar = p.futuras.reduce((a, x) => a + x.monto, 0)
    if (!p.ultimaFecha) p.ultimaFecha = p.pagos[p.pagos.length - 1].fecha
  }
  return planes.sort((a, b) => b.ultimaFecha.localeCompare(a.ultimaFecha))
}
