import type { ActivoCuenta, ActivoSnapshot } from '@/types'

/** Valor total en USD de una foto de Activos (las cuentas 'inversion' están en ARS). */
export function patrimonioUsd(snap: ActivoSnapshot, cuentas: ActivoCuenta[]): number {
  const byId = new Map(cuentas.map((c) => [c.id, c]))
  return (snap.activos_items ?? []).reduce((acc, item) => {
    const cuenta = byId.get(item.cuenta_id)
    if (!cuenta) return acc
    if (cuenta.tipo === 'inversion') return acc + (snap.usd_rate > 0 ? item.valor / snap.usd_rate : 0)
    return acc + Number(item.valor)
  }, 0)
}
