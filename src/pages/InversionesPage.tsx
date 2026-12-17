import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, Cell, ReferenceLine,
} from "recharts";
import { Loader2, LineChart as LineChartIcon, Settings2, Plus, Trash2, RotateCcw } from "lucide-react";
import { AppShell, YearPicker, GastoModal } from "@/components";
import { fetchAportesInversion, fetchActivoCuentas, fetchActivoSnapshots, fetchUsdRates, createGasto } from "@/api";
import { useAuth, useUserSettings } from "@/contexts";
import { useYearParam } from "@/hooks";
import { toARS } from "@/utils/currency";
import { tiposInversion, tipoDeInversion, TIPO_INVERSION_OTRO, TIPOS_INVERSION_SUGERIDOS, type TipoInversion } from "@/utils/inversiones";
import { MONTH_FULL, fmtUSD, fmtShortUSD, getRateForMonth } from "@/components/Promedios/utils";
import type { UsdRates, ActivoCuenta, ActivoItem, CreateGastoData } from "@/types";

const PALETA = ["#60A5FA", "#B8D06B", "#E0B464", "#C084FC", "#F87171", "#34D399", "#94A3B8"];

const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
const fmtSigned = (n: number) => `${n >= 0 ? "+" : "−"}${fmtUSD(Math.abs(n))}`;

function itemToUsd(item: ActivoItem, cuenta: ActivoCuenta, rate: number): number {
  if (cuenta.tipo === "inversion") return rate > 0 ? item.valor / rate : 0; // ARS → USD
  return item.valor;
}

const card: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 16,
  overflow: "hidden",
};

function CardHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-5 py-4" style={{ borderBottom: "1px solid var(--line)" }}>
      <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--ink-3)" }}>
        {children}
      </h3>
    </div>
  );
}

export default function InversionesPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { settings, updateTiposInversion } = useUserSettings();
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState<{ nombre: string; palabras: string }[]>([]);
  const [guardando, setGuardando] = useState(false);
  const { selectedYear, setYear } = useYearParam();
  const queryClient = useQueryClient();
  const [nuevoAporte, setNuevoAporte] = useState(false);
  const crearAporte = useMutation({
    mutationFn: (data: CreateGastoData) => createGasto(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["aportes_inversion"] });
      queryClient.invalidateQueries({ queryKey: ["gastos"] });
    },
  });

  const { data: aportes = [], isLoading: l1 } = useQuery({
    queryKey: ["aportes_inversion", user?.id],
    queryFn: fetchAportesInversion,
    enabled: !!user,
  });
  const { data: cuentas = [], isLoading: l2 } = useQuery({
    queryKey: ["activos_cuentas", user?.id],
    queryFn: fetchActivoCuentas,
    enabled: !!user,
  });
  const { data: snapshots = [], isLoading: l3 } = useQuery({
    queryKey: ["activos_snapshots", user?.id],
    queryFn: fetchActivoSnapshots,
    enabled: !!user,
  });
  const { data: usdRates = {} as UsdRates, isLoading: l4 } = useQuery({
    queryKey: ["usd_rates", user?.id],
    queryFn: fetchUsdRates,
    enabled: !!user,
    staleTime: 1000 * 60 * 10,
  });

  const tipos = useMemo(() => tiposInversion(settings), [settings]);
  const nombresTipo = useMemo(() => [...tipos.map((t) => t.nombre), TIPO_INVERSION_OTRO], [tipos]);
  const colorTipo = (n: string) => PALETA[Math.max(nombresTipo.indexOf(n), 0) % PALETA.length];

  // ── Aportes (gastos con concepto Inversiones) en USD ─────────────────────
  const aportesUsd = useMemo(
    () =>
      aportes.map((g) => {
        const d = new Date(g.fecha + "T12:00:00");
        const rate = getRateForMonth(usdRates, d.getFullYear(), d.getMonth());
        const usd = g.moneda === "USD" ? Number(g.cantidad) : toARS(g, usdRates) / (rate > 0 ? rate : 1);
        return { g, usd, year: d.getFullYear(), month: d.getMonth(), tipo: tipoDeInversion(g, tipos) };
      }),
    [aportes, usdRates, tipos],
  );

  const delAno = useMemo(() => aportesUsd.filter((a) => a.year === selectedYear), [aportesUsd, selectedYear]);
  const totalAno = delAno.reduce((s, a) => s + a.usd, 0);
  const totalHistorico = aportesUsd.reduce((s, a) => s + a.usd, 0);
  const mesesConAporte = new Set(delAno.map((a) => a.month)).size;

  const porMes = useMemo(
    () =>
      MONTH_FULL.map((name, idx) => {
        const row: Record<string, number | string> = { short: name.slice(0, 3), total: 0 };
        for (const n of nombresTipo) row[n] = 0;
        for (const a of delAno) {
          if (a.month !== idx) continue;
          row[a.tipo] = (row[a.tipo] as number) + a.usd;
          row.total = (row.total as number) + a.usd;
        }
        return row;
      }),
    [delAno, nombresTipo],
  );

  const porTipo = useMemo(
    () =>
      nombresTipo
        .map((n) => ({
          nombre: n,
          ano: delAno.filter((a) => a.tipo === n).reduce((s, a) => s + a.usd, 0),
          historico: aportesUsd.filter((a) => a.tipo === n).reduce((s, a) => s + a.usd, 0),
        }))
        .filter((t) => t.historico > 0),
    [nombresTipo, delAno, aportesUsd],
  );

  // ── Valor de las cuentas de inversión en el tiempo ───────────────────────
  const cuentasInv = useMemo(() => cuentas.filter((c) => c.tipo !== "disponible"), [cuentas]);

  const serie = useMemo(() => {
    const ordenados = [...snapshots].sort((a, b) => a.fecha.localeCompare(b.fecha));
    return ordenados.map((snap, idx) => {
      const porCuenta: Record<string, number> = {};
      let total = 0;
      for (const c of cuentasInv) {
        const item = snap.activos_items.find((i) => i.cuenta_id === c.id);
        const v = item ? itemToUsd(item, c, snap.usd_rate) : 0;
        porCuenta[c.nombre] = v;
        total += v;
      }
      const prev = idx > 0 ? ordenados[idx - 1] : null;
      return { snap, total, porCuenta, prevFecha: prev?.fecha ?? null };
    });
  }, [snapshots, cuentasInv]);

  const filas = useMemo(
    () =>
      serie.map((s, idx) => {
        const prev = idx > 0 ? serie[idx - 1] : null;
        const variacion = prev ? s.total - prev.total : 0;
        const variacionPct = prev && prev.total > 0 ? (variacion / prev.total) * 100 : 0;
        const aportesPeriodo = prev
          ? aportesUsd
              .filter((a) => a.g.fecha > prev.snap.fecha && a.g.fecha <= s.snap.fecha)
              .reduce((acc, a) => acc + a.usd, 0)
          : 0;
        const rendimiento = prev ? variacion - aportesPeriodo : 0;
        const rendimientoPct = prev && prev.total > 0 ? (rendimiento / prev.total) * 100 : 0;
        return { ...s, prev, variacion, variacionPct, aportesPeriodo, rendimiento, rendimientoPct };
      }),
    [serie, aportesUsd],
  );

  const ultima = filas[filas.length - 1];
  const primera = filas[0];
  const rendimientoAcumulado = filas.reduce((acc, f) => acc + f.rendimiento, 0);

  const nombresCuentas = cuentasInv.map((c) => c.nombre);
  const chartValor = filas.map((f) => ({
    label: new Date(f.snap.fecha + "T12:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" }),
    Total: Number(f.total.toFixed(2)),
    ...Object.fromEntries(nombresCuentas.map((n) => [n, Number((f.porCuenta[n] ?? 0).toFixed(2))])),
  }));
  const chartRend = filas.slice(1).map((f) => ({
    label: new Date(f.snap.fecha + "T12:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }),
    rendimiento: Number(f.rendimiento.toFixed(2)),
  }));

  const abrirEditor = () => {
    setBorrador(tipos.map((t: TipoInversion) => ({ nombre: t.nombre, palabras: t.palabras.join(", ") })));
    setEditando(true);
  };
  const guardarEditor = async () => {
    setGuardando(true);
    try {
      await updateTiposInversion(
        borrador.map((b) => ({ nombre: b.nombre, palabras: b.palabras.split(",") })),
      );
      setEditando(false);
    } finally {
      setGuardando(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--bg)" }}>
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: "var(--accent)" }} />
      </div>
    );
  }
  if (!user) { navigate("/", { replace: true }); return null; }

  const loading = l1 || l2 || l3 || l4;

  const kpis = [
    {
      label: "Valor actual",
      value: ultima ? fmtUSD(ultima.total) : "—",
      sub: ultima ? `al ${new Date(ultima.snap.fecha + "T12:00:00").toLocaleDateString("es-AR")}` : "sin registros en Activos",
      color: "var(--ink)",
    },
    {
      label: `Aportado ${selectedYear}`,
      value: fmtUSD(totalAno),
      sub: `${mesesConAporte} mes${mesesConAporte !== 1 ? "es" : ""} con aportes`,
      color: "var(--accent)",
    },
    {
      label: "Aportado en total",
      value: fmtUSD(totalHistorico),
      sub: `${aportes.length} aportes registrados`,
      color: "var(--ink)",
    },
    {
      label: "Rendimiento registrado",
      value: primera && ultima && primera !== ultima ? fmtSigned(rendimientoAcumulado) : "—",
      sub: primera && ultima && primera !== ultima ? "variación sin contar aportes registrados" : "faltan registros",
      color: rendimientoAcumulado < 0 ? "var(--negative)" : "var(--positive)",
    },
  ];

  const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 };

  return (
    <AppShell user={user}>
      <header
        className="flex-shrink-0 flex items-center gap-3 px-5"
        style={{ height: 56, borderBottom: "1px solid var(--line)", background: "var(--surface)" }}
      >
        <LineChartIcon className="w-4 h-4 hidden sm:block" style={{ color: "var(--accent)" }} />
        <h1 className="text-sm font-semibold hidden sm:block" style={{ color: "var(--ink)" }}>Inversiones</h1>
        <div className="flex-1" />
        <button
          onClick={abrirEditor}
          className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg"
          style={{ color: "var(--ink-2)", border: "1px solid var(--line)" }}
        >
          <Settings2 className="w-3.5 h-3.5" /> Tipos
        </button>
        <YearPicker year={selectedYear} onChange={setYear} />
        <button
          onClick={() => setNuevoAporte(true)}
          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          <Plus className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Nuevo aporte</span>
        </button>
      </header>

      <div
        className="grid grid-cols-2 lg:grid-cols-4 flex-shrink-0"
        style={{ gap: 1, background: "var(--line)", borderBottom: "1px solid var(--line)" }}
      >
        {kpis.map((k, i) => (
          <div key={i} style={{ background: "var(--surface)", padding: "18px 20px" }}>
            <p className="text-[10px] uppercase tracking-widest" style={{ color: "var(--ink-3)", marginBottom: 8 }}>{k.label}</p>
            <p className="num font-semibold leading-none" style={{ fontSize: 22, letterSpacing: "-0.03em", color: k.color, marginBottom: 6 }}>{k.value}</p>
            <p className="text-[11px] num" style={{ color: "var(--ink-3)" }}>{k.sub}</p>
          </div>
        ))}
      </div>

      <main className="flex-1 overflow-y-auto min-h-0">
        {loading ? (
          <div className="flex items-center justify-center h-64 gap-3" style={{ color: "var(--ink-2)" }}>
            <Loader2 className="w-6 h-6 animate-spin" style={{ color: "var(--accent)" }} />
            <span className="text-sm">Cargando…</span>
          </div>
        ) : (
          <div className="p-4 lg:p-5 space-y-4">
            {editando && (
              <div style={card}>
                <CardHead>Tipos de inversión y palabras clave</CardHead>
                <div className="px-5 py-4 space-y-2">
                  <p className="text-xs" style={{ color: "var(--ink-3)" }}>
                    Cada aporte se clasifica según las palabras que aparecen en su nota (separadas por coma). Gana el primer tipo de la lista que coincida; lo que no coincide va a "{TIPO_INVERSION_OTRO}".
                  </p>
                  {borrador.map((b, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={b.nombre}
                        onChange={(e) => setBorrador(borrador.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))}
                        placeholder="Nombre"
                        className="text-sm px-2.5 py-1.5 rounded-lg w-32 flex-shrink-0"
                        style={{ background: "var(--surface-alt)", border: "1px solid var(--line)", color: "var(--ink)" }}
                      />
                      <input
                        value={b.palabras}
                        onChange={(e) => setBorrador(borrador.map((x, j) => (j === i ? { ...x, palabras: e.target.value } : x)))}
                        placeholder="etf, spy, qqq"
                        className="text-sm px-2.5 py-1.5 rounded-lg flex-1 min-w-0"
                        style={{ background: "var(--surface-alt)", border: "1px solid var(--line)", color: "var(--ink)" }}
                      />
                      <button
                        onClick={() => setBorrador(borrador.filter((_, j) => j !== i))}
                        className="p-1.5 rounded-lg"
                        style={{ color: "var(--ink-3)" }}
                        aria-label="Quitar tipo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      onClick={() => setBorrador([...borrador, { nombre: "", palabras: "" }])}
                      className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg"
                      style={{ color: "var(--ink-2)", border: "1px solid var(--line)" }}
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar tipo
                    </button>
                    <button
                      onClick={() => setBorrador(TIPOS_INVERSION_SUGERIDOS.map((t) => ({ nombre: t.nombre, palabras: t.palabras.join(", ") })))}
                      className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg"
                      style={{ color: "var(--ink-3)" }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restaurar sugeridos
                    </button>
                    <div className="flex-1" />
                    <button onClick={() => setEditando(false)} className="text-xs px-3 py-1.5 rounded-lg" style={{ color: "var(--ink-3)" }}>
                      Cancelar
                    </button>
                    <button
                      onClick={guardarEditor}
                      disabled={guardando}
                      className="text-xs px-3 py-1.5 rounded-lg font-semibold"
                      style={{ background: "var(--accent)", color: "var(--bg)", opacity: guardando ? 0.6 : 1 }}
                    >
                      {guardando ? "Guardando…" : "Guardar"}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {/* Aportes por mes y por tipo */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2" style={card}>
                <CardHead>Aportes por mes {selectedYear}</CardHead>
                <div className="px-4 pt-4 pb-2" style={{ height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={porMes} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="short" tick={{ fill: "var(--ink-3)", fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "var(--ink-3)", fontSize: 10 }} tickFormatter={fmtShortUSD} width={52} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: number, n: string) => [fmtUSD(v), n]} contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-alt)" }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {nombresTipo.map((n) => (
                        <Bar key={n} dataKey={n} stackId="a" fill={colorTipo(n)} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div style={card}>
                <CardHead>Por tipo de inversión</CardHead>
                <div
                  className="grid text-[10px] uppercase tracking-widest font-medium px-5 py-2"
                  style={{ color: "var(--ink-3)", borderBottom: "1px solid var(--line)", gridTemplateColumns: "1fr 70px 80px" }}
                >
                  <span>Tipo</span>
                  <span className="text-right">{selectedYear}</span>
                  <span className="text-right">Total</span>
                </div>
                {porTipo.length === 0 ? (
                  <p className="px-5 py-6 text-sm" style={{ color: "var(--ink-3)" }}>Todavía no hay aportes registrados.</p>
                ) : (
                  porTipo.map((t) => (
                    <div key={t.nombre} className="grid items-center px-5 py-2.5" style={{ gridTemplateColumns: "1fr 70px 80px", borderBottom: "1px solid var(--line)" }}>
                      <span className="flex items-center gap-2 text-sm" style={{ color: "var(--ink-2)" }}>
                        <span className="w-2 h-2 rounded-full" style={{ background: colorTipo(t.nombre) }} />
                        {t.nombre}
                      </span>
                      <span className="num text-xs text-right" style={{ color: "var(--ink)" }}>{t.ano > 0 ? fmtUSD(t.ano) : "—"}</span>
                      <span className="num text-xs text-right" style={{ color: "var(--ink)" }}>
                        {fmtUSD(t.historico)}
                        <span style={{ color: "var(--ink-3)" }}> · {totalHistorico > 0 ? Math.round((t.historico / totalHistorico) * 100) : 0}%</span>
                      </span>
                    </div>
                  ))
                )}
                <p className="px-5 py-3 text-[10px]" style={{ color: "var(--ink-3)" }}>
                  El tipo sale de la nota de cada aporte. Podés cambiar las reglas con el botón "Tipos".
                </p>
              </div>
            </div>

            {/* Evolución del valor */}
            {chartValor.length > 1 && (
              <div style={card}>
                <CardHead>Valor de tus inversiones (USD)</CardHead>
                <div className="px-4 pt-4 pb-2" style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartValor} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "var(--ink-3)", fontSize: 10 }} tickFormatter={fmtShortUSD} width={52} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: number, n: string) => [fmtUSD(v), n]} contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="Total" stroke="var(--positive)" strokeWidth={2.5} dot={{ r: 2 }} />
                      {nombresCuentas.map((n, i) => (
                        <Line key={n} type="monotone" dataKey={n} stroke={PALETA[i % PALETA.length]} strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Cuánto sube y baja */}
            {chartRend.length > 0 && (
              <div style={card}>
                <CardHead>Cuánto subió o bajó en cada registro (sin contar tus aportes)</CardHead>
                <div className="px-4 pt-4 pb-2" style={{ height: 220 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRend} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "var(--ink-3)", fontSize: 10 }} tickFormatter={fmtShortUSD} width={52} axisLine={false} tickLine={false} />
                      <ReferenceLine y={0} stroke="var(--line)" />
                      <Tooltip formatter={(v: number) => [fmtSigned(v), "Rendimiento"]} contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-alt)" }} />
                      <Bar dataKey="rendimiento" radius={[3, 3, 0, 0]}>
                        {chartRend.map((d, i) => (
                          <Cell key={i} fill={d.rendimiento >= 0 ? "var(--positive)" : "var(--negative)"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Tabla de registros */}
            {filas.length > 0 && (
              <div style={card}>
                <CardHead>Registro por registro</CardHead>
                <div
                  className="grid text-[10px] uppercase tracking-widest font-medium px-5 py-2"
                  style={{ color: "var(--ink-3)", borderBottom: "1px solid var(--line)", gridTemplateColumns: "84px repeat(4, 1fr)" }}
                >
                  <span>Fecha</span>
                  <span className="text-right">Valor</span>
                  <span className="text-right">Variación</span>
                  <span className="text-right">Aportes</span>
                  <span className="text-right">Rendimiento</span>
                </div>
                {[...filas].reverse().slice(0, 40).map((f) => (
                  <div
                    key={f.snap.id}
                    className="grid items-center px-5 py-2.5"
                    style={{ gridTemplateColumns: "84px repeat(4, 1fr)", borderBottom: "1px solid var(--line)" }}
                  >
                    <span className="num text-xs" style={{ color: "var(--ink-3)" }}>
                      {new Date(f.snap.fecha + "T12:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" })}
                    </span>
                    <span className="num text-sm text-right font-semibold" style={{ color: "var(--ink)" }}>{fmtUSD(f.total)}</span>
                    <span className="num text-xs text-right" style={{ color: f.prev ? (f.variacion >= 0 ? "var(--positive)" : "var(--negative)") : "var(--ink-3)" }}>
                      {f.prev ? `${fmtSigned(f.variacion)} · ${fmtPct(f.variacionPct)}` : "—"}
                    </span>
                    <span className="num text-xs text-right" style={{ color: "var(--ink-3)" }}>
                      {f.prev && f.aportesPeriodo > 0 ? fmtUSD(f.aportesPeriodo) : "—"}
                    </span>
                    <span className="num text-xs text-right" style={{ color: f.prev ? (f.rendimiento >= 0 ? "var(--positive)" : "var(--negative)") : "var(--ink-3)" }}>
                      {f.prev ? `${fmtSigned(f.rendimiento)} · ${fmtPct(f.rendimientoPct)}` : "—"}
                    </span>
                  </div>
                ))}
                <p className="px-5 py-3 text-[10px]" style={{ color: "var(--ink-3)" }}>
                  Rendimiento = lo que cambió el valor menos los aportes que registraste en ese período. Si pasás plata a una cuenta de inversión sin registrarla como aporte, aparece como si hubiera subido.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {nuevoAporte && (
        <GastoModal
          gasto={null}
          modo="inversion"
          onClose={() => setNuevoAporte(false)}
          onSave={async (data) => {
            await crearAporte.mutateAsync(data as CreateGastoData);
          }}
        />
      )}
    </AppShell>
  );
}
