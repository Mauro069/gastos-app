import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Loader2, Search, X } from 'lucide-react'
import { fetchTodosLosGastos } from '@/api'
import { useAuth, useUserSettings } from '@/contexts'
import { getChipHex } from '@/utils/chipColor'
import { toARS } from '@/utils/currency'
import { esInversion, tipoDeGasto, TIPO_GASTO_LABEL, type TipoGasto } from '@/utils/gastos'
import type { Gasto, UsdRates } from '@/types'
import { MONTH_FULL, fmt, fmtShort, fmtUSD, fmtShortUSD, getRateForMonth } from './utils'
import type { Currency } from './utils'

type Periodo = 'anio' | 'mes' | 'historico'
type Vista = 'tabla' | 'matriz'
type SortKey = 'nombre' | 'total' | 'pct' | 'promedio' | 'cantidad' | 'ticket' | 'variacion'

interface Props {
  selectedYear: number
  usdRates: UsdRates
  currency: Currency
}

interface Item {
  g: Gasto
  year: number
  month: number
  value: number
}

const card: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 16,
  overflow: 'hidden',
}

const seg = (active: boolean): React.CSSProperties => ({
  background: active ? 'var(--surface)' : 'transparent',
  color: active ? 'var(--ink)' : 'var(--ink-3)',
  border: 'none',
  cursor: 'pointer',
  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.2)' : 'none',
})

function Segmented<T extends string>({
  value, onChange, options,
}: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="flex rounded-lg" style={{ border: '1px solid var(--line)', background: 'var(--surface-alt)', padding: 2, gap: 2 }}>
      {options.map(o => (
        <button key={o.id} onClick={() => onChange(o.id)} className="px-2.5 py-1 text-xs font-semibold rounded-md" style={seg(value === o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function CategoriasTab({ selectedYear, usdRates, currency }: Props) {
  const { user } = useAuth()
  const { settings } = useUserSettings()
  const isUSD = currency === 'USD'
  const money = isUSD ? fmtUSD : fmt
  const short = isUSD ? fmtShortUSD : fmtShort

  const [periodo, setPeriodo] = useState<Periodo>('anio')
  const [mes, setMes] = useState<number>(Math.min(new Date().getMonth(), 11))
  const [vista, setVista] = useState<Vista>('tabla')
  const [tipo, setTipo] = useState<'todos' | TipoGasto>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [incluidas, setIncluidas] = useState<Set<string>>(new Set())
  const [sortKey, setSortKey] = useState<SortKey>('total')
  const [sortDesc, setSortDesc] = useState(true)
  const [abierta, setAbierta] = useState<string | null>(null)

  const { data: todos = [], isLoading } = useQuery({
    queryKey: ['gastos', user?.id, 'all'],
    queryFn: fetchTodosLosGastos,
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  })

  // Todos los gastos reales (sin inversiones) con su valor en la moneda elegida
  const items: Item[] = useMemo(
    () =>
      todos
        .filter(g => !esInversion(g))
        .map(g => {
          const d = new Date(g.fecha + 'T12:00:00')
          const year = d.getFullYear()
          const month = d.getMonth()
          const ars = toARS(g, usdRates)
          const rate = getRateForMonth(usdRates, year, month)
          return { g, year, month, value: isUSD ? ars / (rate > 0 ? rate : 1) : ars }
        }),
    [todos, usdRates, isUSD],
  )

  const pasaFiltros = (it: Item) =>
    (tipo === 'todos' || tipoDeGasto(it.g, settings.necesidadPorConcepto) === tipo) &&
    (incluidas.size === 0 || incluidas.has(it.g.concepto))

  const enPeriodo = (it: Item) =>
    periodo === 'historico' ? true : periodo === 'anio' ? it.year === selectedYear : it.year === selectedYear && it.month === mes

  // Período anterior para comparar (año anterior, o mes anterior)
  const enAnterior = (it: Item) => {
    if (periodo === 'anio') return it.year === selectedYear - 1
    if (periodo === 'mes') {
      const py = mes === 0 ? selectedYear - 1 : selectedYear
      const pm = mes === 0 ? 11 : mes - 1
      return it.year === py && it.month === pm
    }
    return false
  }

  const actuales = useMemo(() => items.filter(it => enPeriodo(it) && pasaFiltros(it)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, periodo, mes, selectedYear, tipo, incluidas, settings.necesidadPorConcepto])
  const anteriores = useMemo(() => items.filter(it => enAnterior(it) && pasaFiltros(it)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, periodo, mes, selectedYear, tipo, incluidas, settings.necesidadPorConcepto])

  // Columnas del tiempo: meses del año, o años del histórico
  const anios = useMemo(() => {
    const ys = [...new Set(items.map(i => i.year))].sort()
    return ys.length ? ys : [selectedYear]
  }, [items, selectedYear])
  const columnas = periodo === 'historico'
    ? anios.map(y => ({ key: String(y), label: String(y), match: (it: Item) => it.year === y }))
    : MONTH_FULL.map((m, i) => ({ key: String(i), label: m.slice(0, 3), match: (it: Item) => it.year === selectedYear && it.month === i }))

  const mesesActivos = useMemo(() => {
    const set = new Set(actuales.map(i => `${i.year}-${i.month}`))
    return Math.max(set.size, 1)
  }, [actuales])

  const totalPeriodo = actuales.reduce((a, i) => a + i.value, 0)

  const filas = useMemo(() => {
    const porCat = new Map<string, Item[]>()
    for (const it of actuales) {
      const arr = porCat.get(it.g.concepto) ?? []
      arr.push(it)
      porCat.set(it.g.concepto, arr)
    }
    const prevPorCat = new Map<string, number>()
    for (const it of anteriores) prevPorCat.set(it.g.concepto, (prevPorCat.get(it.g.concepto) ?? 0) + it.value)

    const rows = [...porCat.entries()].map(([name, its]) => {
      const total = its.reduce((a, i) => a + i.value, 0)
      const prev = prevPorCat.get(name) ?? 0
      return {
        name,
        items: its,
        total,
        pct: totalPeriodo > 0 ? (total / totalPeriodo) * 100 : 0,
        promedio: total / mesesActivos,
        cantidad: its.length,
        ticket: total / its.length,
        prev,
        variacion: prev > 0 ? ((total - prev) / prev) * 100 : null,
        porColumna: columnas.map(c => its.filter(c.match).reduce((a, i) => a + i.value, 0)),
      }
    })
    const dir = sortDesc ? -1 : 1
    rows.sort((a, b) => {
      if (sortKey === 'nombre') return a.name.localeCompare(b.name) * dir
      if (sortKey === 'variacion') return ((a.variacion ?? -Infinity) - (b.variacion ?? -Infinity)) * dir
      return (a[sortKey] - b[sortKey]) * dir
    })
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actuales, anteriores, totalPeriodo, mesesActivos, sortKey, sortDesc, periodo, selectedYear, mes, anios])

  const maxCelda = Math.max(1, ...filas.flatMap(f => f.porColumna))

  // Gráfico apilado: top 8 categorías + "Otras"
  const TOP = 8
  const topNombres = filas.slice().sort((a, b) => b.total - a.total).slice(0, TOP).map(f => f.name)
  const hayOtras = filas.length > TOP
  const chartData = columnas.map((c, ci) => {
    const row: Record<string, number | string> = { label: c.label }
    let otras = 0
    for (const f of filas) {
      if (topNombres.includes(f.name)) row[f.name] = f.porColumna[ci]
      else otras += f.porColumna[ci]
    }
    if (hayOtras) row['Otras'] = otras
    return row
  })

  const todasCategorias = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) set.add(it.g.concepto)
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [items])

  const filasVisibles = filas.filter(f => !busqueda.trim() || f.name.toLowerCase().includes(busqueda.trim().toLowerCase()))

  const ordenarPor = (k: SortKey) => {
    if (sortKey === k) setSortDesc(!sortDesc)
    else { setSortKey(k); setSortDesc(k !== 'nombre') }
  }

  const periodoLabel = periodo === 'historico' ? 'Histórico' : periodo === 'anio' ? String(selectedYear) : `${MONTH_FULL[mes]} ${selectedYear}`
  const compLabel = periodo === 'anio' ? `vs ${selectedYear - 1}` : periodo === 'mes' ? `vs ${MONTH_FULL[mes === 0 ? 11 : mes - 1].slice(0, 3).toLowerCase()}` : ''

  const Th = ({ k, label, align = 'right' }: { k: SortKey; label: string; align?: 'left' | 'right' }) => (
    <button
      onClick={() => ordenarPor(k)}
      className="flex items-center gap-1 text-[10px] uppercase tracking-widest font-medium"
      style={{ color: sortKey === k ? 'var(--ink)' : 'var(--ink-3)', justifyContent: align === 'right' ? 'flex-end' : 'flex-start', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
    >
      {label}
      {sortKey === k && (sortDesc ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
    </button>
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-48 gap-3" style={{ color: 'var(--ink-2)' }}>
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent)' }} />
        <span className="text-sm">Cargando historial…</span>
      </div>
    )
  }

  const cols = '1fr 110px 60px 110px 64px 100px 90px'
  const topCat = filas[0]

  return (
    <div className="space-y-4">
      {/* Controles */}
      <div style={card} className="px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={periodo}
            onChange={setPeriodo}
            options={[{ id: 'anio', label: `Año ${selectedYear}` }, { id: 'mes', label: 'Mes' }, { id: 'historico', label: 'Histórico' }]}
          />
          {periodo === 'mes' && (
            <select
              value={mes}
              onChange={e => setMes(Number(e.target.value))}
              className="text-xs px-2 py-1.5 rounded-lg"
              style={{ background: 'var(--surface-alt)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            >
              {MONTH_FULL.map((m, i) => <option key={i} value={i}>{m}</option>)}
            </select>
          )}
          <Segmented
            value={tipo}
            onChange={setTipo}
            options={[
              { id: 'todos', label: 'Todos' },
              { id: 'fijo', label: TIPO_GASTO_LABEL.fijo },
              { id: 'necesario', label: TIPO_GASTO_LABEL.necesario },
              { id: 'prescindible', label: TIPO_GASTO_LABEL.prescindible },
            ]}
          />
          <Segmented value={vista} onChange={setVista} options={[{ id: 'tabla', label: 'Resumen' }, { id: 'matriz', label: periodo === 'historico' ? 'Por año' : 'Por mes' }]} />
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg flex-1 min-w-[140px] max-w-[240px]" style={{ background: 'var(--surface-alt)', border: '1px solid var(--line)' }}>
            <Search className="w-3.5 h-3.5" style={{ color: 'var(--ink-3)' }} />
            <input
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              placeholder="Buscar categoría"
              className="text-xs flex-1 min-w-0 bg-transparent outline-none"
              style={{ color: 'var(--ink)' }}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-widest mr-1" style={{ color: 'var(--ink-3)' }}>Incluir</span>
          {todasCategorias.map(c => {
            const on = incluidas.has(c)
            return (
              <button
                key={c}
                onClick={() => { const n = new Set(incluidas); if (on) n.delete(c); else n.add(c); setIncluidas(n) }}
                className="text-[11px] px-2 py-0.5 rounded-full"
                style={{
                  border: `1px solid ${on ? getChipHex(c, 'concepto', settings) : 'var(--line)'}`,
                  color: on ? 'var(--ink)' : 'var(--ink-3)',
                  background: on ? 'var(--surface-alt)' : 'transparent',
                  cursor: 'pointer',
                }}
              >
                {c}
              </button>
            )
          })}
          {incluidas.size > 0 && (
            <button onClick={() => setIncluidas(new Set())} className="flex items-center gap-0.5 text-[11px] px-2 py-0.5" style={{ color: 'var(--ink-3)', background: 'none', border: 'none', cursor: 'pointer' }}>
              <X className="w-3 h-3" /> Limpiar
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4" style={{ ...card, gap: 1, background: 'var(--line)' }}>
        {[
          { label: `Total · ${periodoLabel}`, value: money(totalPeriodo), sub: `${actuales.length} gastos` },
          { label: 'Promedio por mes', value: money(totalPeriodo / mesesActivos), sub: `${mesesActivos} mes${mesesActivos !== 1 ? 'es' : ''} con gastos` },
          { label: 'Categoría que más pesa', value: topCat ? topCat.name : '—', sub: topCat ? `${money(topCat.total)} · ${topCat.pct.toFixed(0)}%` : '' },
          { label: 'Categorías', value: String(filas.length), sub: 'con gastos en el período' },
        ].map((k, i) => (
          <div key={i} style={{ background: 'var(--surface)', padding: '14px 18px' }}>
            <p className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--ink-3)', marginBottom: 6 }}>{k.label}</p>
            <p className="num font-semibold leading-none truncate" style={{ fontSize: 20, letterSpacing: '-0.03em', color: 'var(--ink)', marginBottom: 4 }}>{k.value}</p>
            <p className="text-[11px] num" style={{ color: 'var(--ink-3)' }}>{k.sub}</p>
          </div>
        ))}
      </div>

      {filas.length === 0 ? (
        <div className="py-16 text-center" style={{ color: 'var(--ink-3)' }}>
          <p className="text-sm">Sin gastos para esos filtros en {periodoLabel}</p>
        </div>
      ) : (
        <>
          {/* Gráfico apilado */}
          <div style={card}>
            <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--line)' }}>
              <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-3)' }}>
                {periodo === 'historico' ? 'Categorías por año' : `Categorías por mes · ${selectedYear}`}
              </h3>
            </div>
            <div className="px-4 pt-4 pb-2" style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--ink-3)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--ink-3)', fontSize: 10 }} tickFormatter={short} width={68} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v: number, n: string) => [money(v), n]}
                    contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 12 }}
                    cursor={{ fill: 'var(--surface-alt)' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {topNombres.map(n => <Bar key={n} dataKey={n} stackId="a" fill={getChipHex(n, 'concepto', settings)} />)}
                  {hayOtras && <Bar dataKey="Otras" stackId="a" fill="#6B7280" />}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tabla */}
          <div style={card}>
            <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--line)' }}>
              <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-3)' }}>
                Detalle por categoría · {periodoLabel}
              </h3>
              <span className="text-[11px]" style={{ color: 'var(--ink-3)' }}>Tocá una columna para ordenar</span>
            </div>

            <div className="overflow-x-auto">
              {vista === 'tabla' ? (
                <div style={{ minWidth: 720 }}>
                  <div className="grid px-5 py-2 gap-3" style={{ gridTemplateColumns: cols, borderBottom: '1px solid var(--line)' }}>
                    <Th k="nombre" label="Categoría" align="left" />
                    <Th k="total" label="Total" />
                    <Th k="pct" label="%" />
                    <Th k="promedio" label="Prom/mes" />
                    <Th k="cantidad" label="Gastos" />
                    <Th k="ticket" label="Ticket prom." />
                    <Th k="variacion" label={compLabel || 'Variación'} />
                  </div>
                  {filasVisibles.map(f => {
                    const color = getChipHex(f.name, 'concepto', settings)
                    const open = abierta === f.name
                    const top = [...f.items].sort((a, b) => b.value - a.value).slice(0, 5)
                    return (
                      <div key={f.name} style={{ borderBottom: '1px solid var(--line)' }}>
                        <div
                          className="grid items-center px-5 py-2.5 gap-3 cursor-pointer"
                          style={{ gridTemplateColumns: cols }}
                          onClick={() => setAbierta(open ? null : f.name)}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-alt)')}
                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                        >
                          <span className="flex items-center gap-2 text-sm min-w-0" style={{ color: 'var(--ink-2)' }}>
                            {open ? <ChevronDown className="w-3.5 h-3.5 flex-shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 flex-shrink-0" />}
                            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                            <span className="truncate">{f.name}</span>
                          </span>
                          <span className="num text-sm font-semibold text-right" style={{ color: 'var(--ink)' }}>{money(f.total)}</span>
                          <span className="num text-xs text-right" style={{ color: 'var(--ink-3)' }}>{f.pct.toFixed(0)}%</span>
                          <span className="num text-xs text-right" style={{ color: 'var(--ink-2)' }}>{money(f.promedio)}</span>
                          <span className="num text-xs text-right" style={{ color: 'var(--ink-3)' }}>{f.cantidad}</span>
                          <span className="num text-xs text-right" style={{ color: 'var(--ink-2)' }}>{money(f.ticket)}</span>
                          <span
                            className="num text-xs text-right"
                            style={{ color: f.variacion === null ? 'var(--ink-3)' : f.variacion > 0 ? 'var(--negative)' : 'var(--positive)' }}
                          >
                            {f.variacion === null ? '—' : `${f.variacion > 0 ? '+' : ''}${f.variacion.toFixed(0)}%`}
                          </span>
                        </div>
                        {open && (
                          <div className="px-5 pb-4 pt-1 grid grid-cols-1 md:grid-cols-2 gap-4" style={{ background: 'var(--surface-alt)' }}>
                            <div>
                              <p className="text-[10px] uppercase tracking-widest mb-2 mt-2" style={{ color: 'var(--ink-3)' }}>
                                {periodo === 'historico' ? 'Por año' : 'Por mes'}
                              </p>
                              <div className="flex items-end gap-1" style={{ height: 64 }}>
                                {f.porColumna.map((v, i) => {
                                  const mx = Math.max(1, ...f.porColumna)
                                  return (
                                    <div key={i} className="flex-1 flex flex-col items-center justify-end h-full" title={`${columnas[i].label}: ${money(v)}`}>
                                      <div style={{ width: '100%', height: `${(v / mx) * 100}%`, minHeight: v > 0 ? 2 : 0, background: color, borderRadius: 2, opacity: v > 0 ? 1 : 0.15 }} />
                                    </div>
                                  )
                                })}
                              </div>
                              <div className="flex gap-1 mt-1">
                                {columnas.map(c => (
                                  <span key={c.key} className="flex-1 text-center text-[9px]" style={{ color: 'var(--ink-3)' }}>{c.label.slice(0, periodo === 'historico' ? 4 : 1)}</span>
                                ))}
                              </div>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase tracking-widest mb-2 mt-2" style={{ color: 'var(--ink-3)' }}>Los más grandes</p>
                              {top.map(it => (
                                <div key={it.g.id} className="flex items-center gap-2 py-1 text-xs">
                                  <span className="num" style={{ color: 'var(--ink-3)', width: 62 }}>
                                    {new Date(it.g.fecha + 'T12:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                                  </span>
                                  <span className="flex-1 truncate" style={{ color: 'var(--ink-2)' }}>{it.g.nota || '—'}</span>
                                  <span className="num font-semibold" style={{ color: 'var(--ink)' }}>{money(it.value)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                  <div className="grid items-center px-5 py-3 gap-3" style={{ gridTemplateColumns: cols, background: 'var(--surface-alt)' }}>
                    <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-3)' }}>Total</span>
                    <span className="num text-sm font-bold text-right" style={{ color: 'var(--accent)' }}>{money(filasVisibles.reduce((a, f) => a + f.total, 0))}</span>
                    <span /><span className="num text-xs text-right" style={{ color: 'var(--ink-2)' }}>{money(filasVisibles.reduce((a, f) => a + f.promedio, 0))}</span>
                    <span className="num text-xs text-right" style={{ color: 'var(--ink-3)' }}>{filasVisibles.reduce((a, f) => a + f.cantidad, 0)}</span>
                    <span /><span />
                  </div>
                </div>
              ) : (
                <div style={{ minWidth: 160 + columnas.length * 68 }}>
                  <div className="grid px-5 py-2 gap-1" style={{ gridTemplateColumns: `140px repeat(${columnas.length}, minmax(60px, ${columnas.length <= 4 ? 130 : 1000}px)) 90px`, borderBottom: '1px solid var(--line)' }}>
                    <Th k="nombre" label="Categoría" align="left" />
                    {columnas.map(c => (
                      <span key={c.key} className="text-[10px] uppercase tracking-widest text-right" style={{ color: 'var(--ink-3)' }}>{c.label}</span>
                    ))}
                    <Th k="total" label="Total" />
                  </div>
                  {filasVisibles.map(f => {
                    const color = getChipHex(f.name, 'concepto', settings)
                    return (
                      <div key={f.name} className="grid items-center px-5 py-1.5 gap-1" style={{ gridTemplateColumns: `140px repeat(${columnas.length}, minmax(60px, ${columnas.length <= 4 ? 130 : 1000}px)) 90px`, borderBottom: '1px solid var(--line)' }}>
                        <span className="flex items-center gap-2 text-sm min-w-0" style={{ color: 'var(--ink-2)' }}>
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                          <span className="truncate">{f.name}</span>
                        </span>
                        {f.porColumna.map((v, i) => (
                          <span
                            key={i}
                            className="num text-[11px] text-right rounded px-1 py-1"
                            style={{
                              color: v > 0 ? 'var(--ink)' : 'var(--ink-3)',
                              background: v > 0 ? `color-mix(in srgb, ${color} ${Math.round(8 + (v / maxCelda) * 45)}%, transparent)` : 'transparent',
                            }}
                          >
                            {v > 0 ? short(v) : '·'}
                          </span>
                        ))}
                        <span className="num text-sm font-semibold text-right" style={{ color: 'var(--ink)' }}>{money(f.total)}</span>
                      </div>
                    )
                  })}
                  <div className="grid items-center px-5 py-2.5 gap-1" style={{ gridTemplateColumns: `140px repeat(${columnas.length}, minmax(60px, ${columnas.length <= 4 ? 130 : 1000}px)) 90px`, background: 'var(--surface-alt)' }}>
                    <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--ink-3)' }}>Total</span>
                    {columnas.map((c, i) => {
                      const t = filasVisibles.reduce((a, f) => a + f.porColumna[i], 0)
                      return <span key={c.key} className="num text-[11px] font-semibold text-right" style={{ color: 'var(--ink-2)' }}>{t > 0 ? short(t) : '·'}</span>
                    })}
                    <span className="num text-sm font-bold text-right" style={{ color: 'var(--accent)' }}>{money(filasVisibles.reduce((a, f) => a + f.total, 0))}</span>
                  </div>
                </div>
              )}
            </div>
            <p className="px-5 py-3 text-[10px]" style={{ color: 'var(--ink-3)' }}>
              Sin inversiones. {isUSD ? 'En USD, cada gasto usa el dólar de su mes.' : 'Los gastos en USD se pasan a pesos con el dólar de su mes.'} El promedio mensual divide por los meses que tuvieron gastos en el período.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
