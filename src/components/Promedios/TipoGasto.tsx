import { useMemo } from 'react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend,
} from 'recharts'
import type { Gasto, UsdRates } from '@/types'
import { useUserSettings } from '@/contexts'
import { toARS } from '@/utils/currency'
import { tipoDeGasto, TIPO_GASTO_LABEL, TIPO_GASTO_COLOR, type TipoGasto } from '@/utils/gastos'
import { MONTH_FULL, fmt, fmtShort, fmtUSD, fmtShortUSD, getRateForMonth } from './utils'
import type { Currency } from './utils'

const TIPOS: TipoGasto[] = ['fijo', 'necesario', 'prescindible']

interface Props {
  gastosAno: Gasto[]
  selectedYear: number
  usdRates: UsdRates
  currency: Currency
}

export default function TipoGastoTab({ gastosAno, selectedYear, usdRates, currency }: Props) {
  const { settings } = useUserSettings()
  const isUSD = currency === 'USD'
  const money = isUSD ? fmtUSD : fmt
  const short = isUSD ? fmtShortUSD : fmtShort

  // Valor del gasto en la moneda elegida, usando el dólar de su mes
  const valor = (g: Gasto) => {
    const ars = toARS(g, usdRates)
    if (!isUSD) return ars
    const rate = getRateForMonth(usdRates, selectedYear, new Date(g.fecha + 'T12:00:00').getMonth())
    return ars / (rate > 0 ? rate : 1)
  }

  const { meses, totales, porCategoria, topPrescindibles } = useMemo(() => {
    const meses = MONTH_FULL.map((name, idx) => ({
      name, short: name.slice(0, 3), idx,
      fijo: 0, necesario: 0, prescindible: 0, total: 0,
    }))
    const totales: Record<TipoGasto, number> = { fijo: 0, necesario: 0, prescindible: 0 }
    const cat: Record<string, number> = {}
    const prescindibles: { g: Gasto; v: number }[] = []
    for (const g of gastosAno) {
      const t = tipoDeGasto(g, settings.necesidadPorConcepto)
      const v = valor(g)
      const m = meses[new Date(g.fecha + 'T12:00:00').getMonth()]
      m[t] += v
      m.total += v
      totales[t] += v
      if (t === 'prescindible') {
        cat[g.concepto] = (cat[g.concepto] ?? 0) + v
        prescindibles.push({ g, v })
      }
    }
    return {
      meses,
      totales,
      porCategoria: Object.entries(cat).sort((a, b) => b[1] - a[1]).slice(0, 8),
      topPrescindibles: prescindibles.sort((a, b) => b.v - a.v).slice(0, 10),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gastosAno, usdRates, isUSD, selectedYear, settings.necesidadPorConcepto])

  const totalAno = TIPOS.reduce((a, t) => a + totales[t], 0)
  const mesesConDatos = meses.filter((m) => m.total > 0).length
  const pct = (n: number) => (totalAno > 0 ? (n / totalAno) * 100 : 0)
  const esenciales = totales.fijo + totales.necesario

  const card: React.CSSProperties = {
    background: 'var(--surface)',
    border: '1px solid var(--line)',
    borderRadius: 16,
    overflow: 'hidden',
  }
  const head = (txt: string) => (
    <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--line)' }}>
      <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-3)' }}>{txt}</h3>
    </div>
  )

  if (totalAno === 0) {
    return (
      <div className="py-16 text-center" style={{ color: 'var(--ink-3)' }}>
        <p className="text-sm">No hay datos para {selectedYear}</p>
      </div>
    )
  }

  const chartData = meses.map((m) => ({ ...m }))

  return (
    <div className="space-y-4">
      {/* KPIs por tipo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {TIPOS.map((t) => (
          <div key={t} style={{ ...card, padding: '16px 20px' }}>
            <div className="flex items-center gap-2" style={{ marginBottom: 8 }}>
              <span className="w-2 h-2 rounded-full" style={{ background: TIPO_GASTO_COLOR[t] }} />
              <span className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--ink-3)' }}>
                {TIPO_GASTO_LABEL[t]}
              </span>
            </div>
            <p className="num font-semibold" style={{ fontSize: 22, letterSpacing: '-0.03em', color: 'var(--ink)' }}>
              {money(totales[t])}
            </p>
            <p className="num text-[11px]" style={{ color: 'var(--ink-3)', marginTop: 4 }}>
              {pct(totales[t]).toFixed(0)}% del año · {money(totales[t] / Math.max(mesesConDatos, 1))} / mes
            </p>
          </div>
        ))}
      </div>

      <div style={{ ...card, padding: '14px 20px' }} className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm" style={{ color: 'var(--ink-2)' }}>
          Fijos + necesarios:{' '}
          <span className="num font-semibold" style={{ color: 'var(--ink)' }}>
            {money(esenciales)} · {pct(esenciales).toFixed(0)}%
          </span>
        </span>
        <span className="text-sm" style={{ color: 'var(--ink-2)' }}>
          Si bajás prescindibles un 25% ahorrás{' '}
          <span className="num font-semibold" style={{ color: 'var(--positive)' }}>
            {money((totales.prescindible * 0.25) / Math.max(mesesConDatos, 1))} / mes
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Gráfico apilado */}
        <div className="lg:col-span-2" style={card}>
          {head(`Por mes ${selectedYear}`)}
          <div className="px-4 pt-4 pb-2" style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="short" tick={{ fill: 'var(--ink-3)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--ink-3)', fontSize: 10 }} tickFormatter={short} width={68} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v: number, name: string) => [money(v), TIPO_GASTO_LABEL[name as TipoGasto] ?? name]}
                  contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 12 }}
                  cursor={{ fill: 'var(--surface-alt)' }}
                />
                <Legend formatter={(v: string) => TIPO_GASTO_LABEL[v as TipoGasto] ?? v} wrapperStyle={{ fontSize: 11 }} />
                {TIPOS.map((t) => (
                  <Bar key={t} dataKey={t} stackId="a" fill={TIPO_GASTO_COLOR[t]} radius={t === 'prescindible' ? [4, 4, 0, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Dónde recortar: categorías prescindibles */}
        <div style={card}>
          {head('Prescindibles por categoría')}
          {porCategoria.map(([name, v]) => (
            <div key={name} className="flex items-center gap-3 px-5 py-2.5" style={{ borderBottom: '1px solid var(--line)' }}>
              <span className="text-sm flex-1 truncate" style={{ color: 'var(--ink-2)' }}>{name}</span>
              <span className="num text-[11px]" style={{ color: 'var(--ink-3)' }}>
                {totales.prescindible > 0 ? ((v / totales.prescindible) * 100).toFixed(0) : 0}%
              </span>
              <span className="num text-sm font-semibold" style={{ color: 'var(--ink)' }}>{money(v)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Tabla mensual */}
        <div style={card}>
          {head('Detalle mensual')}
          <div
            className="grid text-[10px] uppercase tracking-widest font-medium px-5 py-2"
            style={{ color: 'var(--ink-3)', borderBottom: '1px solid var(--line)', gridTemplateColumns: '56px 1fr 1fr 1fr 48px' }}
          >
            <span>Mes</span>
            <span className="text-right">Fijos</span>
            <span className="text-right">Necesarios</span>
            <span className="text-right">Prescind.</span>
            <span className="text-right">% presc.</span>
          </div>
          {meses.map((m) => (
            <div
              key={m.idx}
              className="grid items-center px-5 py-2"
              style={{ gridTemplateColumns: '56px 1fr 1fr 1fr 48px', borderBottom: '1px solid var(--line)', opacity: m.total > 0 ? 1 : 0.35 }}
            >
              <span className="text-sm" style={{ color: 'var(--ink-2)' }}>{m.short}</span>
              <span className="num text-xs text-right" style={{ color: 'var(--ink)' }}>{m.total > 0 ? short(m.fijo) : '—'}</span>
              <span className="num text-xs text-right" style={{ color: 'var(--ink)' }}>{m.total > 0 ? short(m.necesario) : '—'}</span>
              <span className="num text-xs text-right" style={{ color: 'var(--ink)' }}>{m.total > 0 ? short(m.prescindible) : '—'}</span>
              <span className="num text-[11px] text-right" style={{ color: 'var(--ink-3)' }}>
                {m.total > 0 ? `${((m.prescindible / m.total) * 100).toFixed(0)}%` : ''}
              </span>
            </div>
          ))}
        </div>

        {/* Mayores prescindibles */}
        <div style={card}>
          {head('Los 10 prescindibles más grandes')}
          {topPrescindibles.map(({ g, v }) => (
            <div key={g.id} className="flex items-center gap-3 px-5 py-2.5" style={{ borderBottom: '1px solid var(--line)' }}>
              <span className="num text-[11px]" style={{ color: 'var(--ink-3)', width: 42 }}>
                {g.fecha.slice(8, 10)}/{g.fecha.slice(5, 7)}
              </span>
              <span className="text-sm flex-1 truncate" style={{ color: 'var(--ink-2)' }}>
                {g.nota || g.concepto}
                {g.nota && <span style={{ color: 'var(--ink-3)' }}> · {g.concepto}</span>}
              </span>
              <span className="num text-sm font-semibold" style={{ color: 'var(--ink)' }}>{money(v)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
