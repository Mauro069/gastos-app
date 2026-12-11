import { useMemo, useRef, useState } from 'react'
import { FileText, Loader2, X } from 'lucide-react'
import { createGasto } from '@/api'
import { useUserSettings } from '@/contexts'
import { parsearResumen, type ResumenParseado } from '@/utils/resumenUala'
import { extraerItems } from '@/utils/pdfText'
import { claveComercio, sugerirConcepto } from '@/utils/comercios'
import type { Gasto, Concepto, Moneda } from '@/types'

interface Props {
  existentes: Gasto[]
  onClose: () => void
  onImported: () => void
}

interface Fila {
  id: string
  archivo: string
  fechaConsumo: string
  fechaPago: string
  nota: string
  clave: string
  concepto: string
  monto: number
  moneda: Moneda
  incluir: boolean
  repetido: boolean
  esImpuesto: boolean
  /** Las cuotas se cargan con la fecha de pago: la fecha del consumo es la de la compra original. */
  esCuota: boolean
}

const fmtMonto = (n: number, m: Moneda) =>
  m === 'USD'
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
    : new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(n)

const fechaCorta = (f: string) =>
  new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })

const titulo = (s: string) => s.toLowerCase().replace(/(^|[\s/.])([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase())

function sumarDias(f: string, d: number) {
  const x = new Date(f + 'T12:00:00')
  x.setDate(x.getDate() + d)
  return x.toISOString().slice(0, 10)
}

function esRepetido(existentes: Gasto[], fecha: string, monto: number, moneda: Moneda) {
  const tol = moneda === 'USD' ? 0.02 : 1
  const desde = sumarDias(fecha, -45)
  const hasta = sumarDias(fecha, 45)
  return existentes.some(
    (g) => (g.moneda ?? 'ARS') === moneda && Math.abs(Number(g.cantidad) - monto) <= tol && g.fecha >= desde && g.fecha <= hasta,
  )
}

/** Si la misma compra en cuotas ya está cargada con otro nombre (mismo total de cuotas y monto), reutiliza ese nombre. */
function nombreDePlan(existentes: Gasto[], n: number, total: number, monto: number): string | undefined {
  const re = /cuota\s+(\d{1,2})\s*\/\s*(\d{1,2})\s*\|\s*(.+)$/i
  for (const g of existentes) {
    const m = re.exec(g.nota ?? '')
    if (m && Number(m[2]) === total && Number(m[1]) !== n && Math.abs(Number(g.cantidad) - monto) <= Math.max(1, monto * 0.005)) return m[3].trim()
  }
  return undefined
}

export default function ImportResumenModal({ existentes, onClose, onImported }: Props) {
  const { settings, updateMapeoComercios } = useUserSettings()
  const inputRef = useRef<HTMLInputElement>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [filas, setFilas] = useState<Fila[]>([])
  const [avisos, setAvisos] = useState<string[]>([])
  const [usarFechaPago, setUsarFechaPago] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [progreso, setProgreso] = useState(0)

  const conceptos = settings.conceptos.filter((c) => c !== 'Inversiones')

  const leer = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setLeyendo(true)
    setError('')
    const todas: Fila[] = []
    const msgs: string[] = []
    try {
      for (const file of Array.from(files)) {
        const items = await extraerItems(file)
        const r: ResumenParseado = parsearResumen(items)
        if (r.consumos.length === 0 && r.impuestos === 0) {
          msgs.push(`${file.name}: no encontré movimientos (¿es un resumen de tarjeta de Ualá?)`)
          continue
        }
        const ultimaFecha = r.consumos.reduce((a, c) => (c.fecha > a ? c.fecha : a), r.cierre ?? '')
        const fechaPago = r.vencimiento ?? r.cierre ?? ultimaFecha
        if (!r.vencimiento) msgs.push(`${file.name}: no encontré la fecha de vencimiento, usé la de cierre.`)
        const sumaArs = r.consumos.filter((c) => c.moneda === 'ARS').reduce((a, c) => a + c.monto, 0)
        const sumaUsd = r.consumos.filter((c) => c.moneda === 'USD').reduce((a, c) => a + c.monto, 0)
        if (r.totalConsumosArs !== undefined && Math.abs(sumaArs - r.totalConsumosArs) > 1)
          msgs.push(`${file.name}: la suma de consumos en pesos no coincide con el total del resumen. Revisá las filas.`)
        if (r.totalConsumosUsd !== undefined && Math.abs(sumaUsd - r.totalConsumosUsd) > 0.02)
          msgs.push(`${file.name}: la suma de consumos en dólares no coincide con el total del resumen. Revisá las filas.`)

        r.consumos.forEach((c, i) => {
          const base = titulo(c.descripcion)
          const nombreCuota = c.cuota ? nombreDePlan(existentes, c.cuota.n, c.cuota.total, c.monto) ?? base : base
          const nota = c.cuota ? `Cuota ${c.cuota.n}/${c.cuota.total} | ${nombreCuota}` : base
          const fechaRef = fechaPago
          const rep = esRepetido(existentes, fechaRef, c.monto, c.moneda) || esRepetido(existentes, c.fecha, c.monto, c.moneda)
          todas.push({
            id: `${file.name}-${i}`,
            archivo: file.name,
            fechaConsumo: c.fecha,
            fechaPago,
            nota,
            clave: claveComercio(c.descripcion),
            concepto: sugerirConcepto(c.descripcion, settings.mapeoComercios, conceptos),
            monto: c.monto,
            moneda: c.moneda,
            incluir: !rep,
            repetido: rep,
            esImpuesto: false,
            esCuota: !!c.cuota,
          })
        })
        if (r.impuestos > 0) {
          const fechaImp = r.fechaImpuestos ?? r.cierre ?? ultimaFecha
          const rep = esRepetido(existentes, fechaPago, r.impuestos, 'ARS') || esRepetido(existentes, fechaImp, r.impuestos, 'ARS')
          todas.push({
            id: `${file.name}-imp`,
            archivo: file.name,
            fechaConsumo: fechaImp,
            fechaPago,
            nota: 'Intereses',
            clave: 'IMPUESTOS E INTERESES TARJETA',
            concepto: sugerirConcepto('IMPUESTOS E INTERESES TARJETA', settings.mapeoComercios, conceptos).replace(/^Otros$/, conceptos.includes('Creditos') ? 'Creditos' : 'Otros'),
            monto: r.impuestos,
            moneda: 'ARS',
            incluir: !rep,
            repetido: rep,
            esImpuesto: true,
            esCuota: false,
          })
        }
      }
      setFilas((prev) => [...prev, ...todas])
      setAvisos((prev) => [...prev, ...msgs])
    } catch (e) {
      console.error(e)
      setError('No pude leer el PDF. Probá con el resumen original descargado de la app.')
    } finally {
      setLeyendo(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const fechaDe = (f: Fila) => (usarFechaPago || f.esImpuesto || f.esCuota ? f.fechaPago : f.fechaConsumo)
  const seleccionadas = filas.filter((f) => f.incluir)
  const totales = useMemo(() => {
    let ars = 0
    let usd = 0
    for (const f of seleccionadas) {
      if (f.moneda === 'USD') usd += f.monto
      else ars += f.monto
    }
    return { ars, usd }
  }, [seleccionadas])

  const cambiar = (id: string, patch: Partial<Fila>) =>
    setFilas((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)))

  const importar = async () => {
    if (seleccionadas.length === 0) return
    setGuardando(true)
    setError('')
    setProgreso(0)
    let ok = 0
    try {
      for (const f of seleccionadas) {
        await createGasto({
          fecha: fechaDe(f),
          cantidad: f.monto,
          forma: 'Credito',
          concepto: f.concepto as Concepto,
          nota: f.nota,
          moneda: f.moneda,
        })
        ok++
        setProgreso(ok)
      }
      // Recordar la categoría elegida para cada comercio
      const nuevos: Record<string, string> = {}
      for (const f of seleccionadas) if (!f.esImpuesto && settings.mapeoComercios?.[f.clave] !== f.concepto) nuevos[f.clave] = f.concepto
      if (Object.keys(nuevos).length > 0) await updateMapeoComercios(nuevos)
      onImported()
      onClose()
    } catch (e) {
      console.error(e)
      setError(`Se guardaron ${ok} de ${seleccionadas.length}. Revisá en Gastos cuáles quedaron cargados antes de reintentar.`)
      onImported()
    } finally {
      setGuardando(false)
    }
  }

  const inp: React.CSSProperties = {
    background: 'var(--surface-alt)', border: '1px solid var(--line)', color: 'var(--ink)',
    borderRadius: 6, padding: '4px 6px', fontSize: 12, width: '100%',
  }

  return (
    <div className="fixed inset-0 backdrop-blur-sm z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }}>
      <div className="w-full max-w-4xl shadow-2xl max-h-[90vh] flex flex-col rounded-2xl" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--line)' }}>
          <h2 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>Importar resumen de tarjeta (Ualá)</h2>
          <button onClick={onClose} style={{ color: 'var(--ink-3)', background: 'none', border: 'none', cursor: 'pointer' }}><X className="w-4 h-4" /></button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input ref={inputRef} type="file" accept="application/pdf" multiple className="hidden" onChange={(e) => leer(e.target.files)} />
            <button
              onClick={() => inputRef.current?.click()}
              disabled={leyendo}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', cursor: 'pointer' }}
            >
              {leyendo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              {filas.length === 0 ? 'Elegir PDF (podés elegir varios)' : 'Agregar otro PDF'}
            </button>
            <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>El PDF se lee en tu navegador, no se sube a ningún lado.</p>
          </div>

          {error && <p className="text-xs" style={{ color: 'var(--negative)' }}>{error}</p>}
          {avisos.map((a, i) => <p key={i} className="text-xs" style={{ color: 'var(--warn)' }}>{a}</p>)}

          {filas.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--ink-2)' }}>
                <span>Fecha con la que se carga:</span>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={usarFechaPago} onChange={() => setUsarFechaPago(true)} /> vencimiento del resumen (como venís cargando)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="radio" checked={!usarFechaPago} onChange={() => setUsarFechaPago(false)} /> fecha del consumo
                </label>
              </div>

              <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--line)' }}>
                <div style={{ minWidth: 720 }}>
                  <div className="grid text-[10px] uppercase tracking-widest px-3 py-2 gap-2" style={{ gridTemplateColumns: '24px 70px 1fr 150px 110px 90px', color: 'var(--ink-3)', borderBottom: '1px solid var(--line)' }}>
                    <span /><span>Fecha</span><span>Nota</span><span>Categoría</span><span className="text-right">Monto</span><span>Estado</span>
                  </div>
                  {filas.map((f) => (
                    <div key={f.id} className="grid items-center px-3 py-1.5 gap-2" style={{ gridTemplateColumns: '24px 70px 1fr 150px 110px 90px', borderBottom: '1px solid var(--line)', opacity: f.incluir ? 1 : 0.5 }}>
                      <input type="checkbox" checked={f.incluir} onChange={(e) => cambiar(f.id, { incluir: e.target.checked })} />
                      <span className="num text-xs" style={{ color: 'var(--ink-3)' }}>{fechaCorta(fechaDe(f))}</span>
                      <input value={f.nota} onChange={(e) => cambiar(f.id, { nota: e.target.value })} style={inp} />
                      <select value={f.concepto} onChange={(e) => cambiar(f.id, { concepto: e.target.value })} style={inp}>
                        {conceptos.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <span className="num text-xs text-right font-semibold" style={{ color: 'var(--ink)' }}>{fmtMonto(f.monto, f.moneda)}</span>
                      <span className="text-[10px]" style={{ color: f.repetido ? 'var(--warn)' : 'var(--ink-3)' }}>{f.repetido ? 'Ya cargado' : f.esImpuesto ? 'Impuestos' : 'Nuevo'}</span>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
                Los "Ya cargado" son movimientos con el mismo monto en fechas cercanas y quedan sin tildar. Los pagos del resumen anterior no se cargan. La categoría que elijas para cada comercio se recuerda para el próximo resumen.
              </p>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4" style={{ borderTop: '1px solid var(--line)' }}>
          <span className="text-xs num" style={{ color: 'var(--ink-3)' }}>
            {seleccionadas.length} para cargar{seleccionadas.length > 0 && ` · ${fmtMonto(totales.ars, 'ARS')}${totales.usd > 0 ? ` + ${fmtMonto(totales.usd, 'USD')}` : ''}`}
            {guardando && ` · guardando ${progreso}/${seleccionadas.length}`}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="text-xs px-3 py-1.5 rounded-lg" style={{ color: 'var(--ink-3)', background: 'none', border: 'none', cursor: 'pointer' }}>Cancelar</button>
            <button
              onClick={importar}
              disabled={guardando || seleccionadas.length === 0}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', cursor: 'pointer', opacity: guardando || seleccionadas.length === 0 ? 0.5 : 1 }}
            >
              {guardando ? 'Guardando…' : 'Cargar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
