import type { Gasto } from '@/types'

export interface PlanCuotas {
  clave: string
  nombre: string
  total: number          // cuotas totales del plan
  pagadas: number        // número de la última cuota registrada
  montoCuota: number     // monto de la última cuota (en ARS)
  ultimaFecha: string    // fecha de la última cuota registrada
  pagos: { n: number; fecha: string; monto: number; concepto: string }[]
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
export function planesDeCuotas(gastos: Gasto[], valor: (g: Gasto) => number): PlanCuotas[] {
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
        montoCuota: 0, ultimaFecha: '', pagos: [], restantes: 0, faltaPagar: 0, terminado: false,
      }
      mapa.set(clave, plan)
    }
    plan.total = Math.max(plan.total, total)
    plan.pagos.push({ n, fecha: g.fecha, monto: valor(g), concepto: g.concepto })
  }
  const planes = [...mapa.values()]
  for (const p of planes) {
    p.pagos.sort((a, b) => a.n - b.n || a.fecha.localeCompare(b.fecha))
    const ultimo = p.pagos[p.pagos.length - 1]
    p.pagadas = Math.max(...p.pagos.map(x => x.n))
    p.montoCuota = ultimo.monto
    p.ultimaFecha = p.pagos.reduce((a, x) => (x.fecha > a ? x.fecha : a), '')
    p.restantes = Math.max(p.total - p.pagadas, 0)
    p.faltaPagar = p.restantes * p.montoCuota
    p.terminado = p.restantes === 0
  }
  return planes.sort((a, b) => b.ultimaFecha.localeCompare(a.ultimaFecha))
}
