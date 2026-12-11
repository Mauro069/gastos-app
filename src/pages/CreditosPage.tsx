import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import { Loader2, CreditCard, Plus, X, FileUp } from "lucide-react";
import ImportResumenModal from "@/components/ImportResumenModal";
import { AppShell, YearPicker } from "@/components";
import { fetchTodosLosGastos, fetchUsdRates, createGasto } from "@/api";
import { useAuth, useUserSettings } from "@/contexts";
import { useYearParam, useNumericInput } from "@/hooks";
import { toARS } from "@/utils/currency";
import { esInversion } from "@/utils/gastos";
import { planesDeCuotas } from "@/utils/cuotas";
import { MONTH_FULL, fmt, fmtShort } from "@/components/Promedios/utils";
import type { UsdRates, Concepto } from "@/types";

const card: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 16,
  overflow: "hidden",
};

function CardHead({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: "1px solid var(--line)" }}>
      <h3 className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--ink-3)" }}>{children}</h3>
      {right}
    </div>
  );
}

const fechaCorta = (f: string) =>
  new Date(f + "T12:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export default function CreditosPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { selectedYear, setYear } = useYearParam();

  const { data: todos = [], isLoading: l1 } = useQuery({
    queryKey: ["gastos", user?.id, "all"],
    queryFn: fetchTodosLosGastos,
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  });
  const { data: usdRates = {} as UsdRates, isLoading: l2 } = useQuery({
    queryKey: ["usd_rates", user?.id],
    queryFn: fetchUsdRates,
    enabled: !!user,
    staleTime: 1000 * 60 * 10,
  });

  // Todo lo pagado con tarjeta de crédito, más lo que está en la categoría Créditos
  const hoy = new Date().toISOString().slice(0, 10);
  const delCredito = useMemo(
    () => todos.filter((g) => !esInversion(g) && (g.forma === "Credito" || g.concepto === "Creditos")),
    [todos],
  );
  // Lo ya pagado (las cuotas con fecha futura se muestran como "que vienen")
  const pagados = useMemo(() => delCredito.filter((g) => g.fecha <= hoy), [delCredito, hoy]);

  const planes = useMemo(() => planesDeCuotas(delCredito, (g) => toARS(g, usdRates)), [delCredito, usdRates]);
  const activos = planes.filter((p) => !p.terminado);
  const terminados = planes.filter((p) => p.terminado);

  // Cuotas que vencen en los próximos meses (según los planes activos)
  const proximos = useMemo(() => {
    const porMes = new Map<string, number>();
    for (const p of activos) {
      for (const c of p.futuras) {
        const key = c.fecha.slice(0, 7);
        porMes.set(key, (porMes.get(key) ?? 0) + c.monto);
      }
    }
    return [...porMes.entries()].sort().map(([key, total]) => {
      const [y, m] = key.split("-").map(Number);
      return { label: `${MONTH_FULL[m - 1].slice(0, 3)} ${String(y).slice(2)}`, total };
    });
  }, [activos]);

  // Pagos con tarjeta por mes del año elegido
  const porMes = useMemo(() => {
    const filas = MONTH_FULL.map((name, idx) => ({ name, idx, cuotas: 0, intereses: 0, otros: 0, total: 0, n: 0 }));
    for (const g of pagados) {
      const d = new Date(g.fecha + "T12:00:00");
      if (d.getFullYear() !== selectedYear) continue;
      const f = filas[d.getMonth()];
      const v = toARS(g, usdRates);
      const nota = g.nota ?? "";
      if (/cuota\s+\d+\s*\/\s*\d+/i.test(nota)) f.cuotas += v;
      else if (/inter[eé]s/i.test(nota)) f.intereses += v;
      else f.otros += v;
      f.total += v;
      f.n += 1;
    }
    return filas;
  }, [pagados, usdRates, selectedYear]);

  const totalAno = porMes.reduce((a, f) => a + f.total, 0);
  const interesesAno = porMes.reduce((a, f) => a + f.intereses, 0);
  const faltaPagarTotal = activos.reduce((a, p) => a + p.faltaPagar, 0);
  const cuotasMesActual = activos.reduce((a, p) => a + p.montoCuota, 0);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [importAbierto, setImportAbierto] = useState(false);
  const queryClient = useQueryClient();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--bg)" }}>
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: "var(--accent)" }} />
      </div>
    );
  }
  if (!user) { navigate("/", { replace: true }); return null; }

  const loading = l1 || l2;

  const kpis = [
    { label: `Pagado con crédito ${selectedYear}`, value: fmt(totalAno), sub: `${porMes.reduce((a, f) => a + f.n, 0)} pagos` },
    { label: "Cuotas en curso", value: String(activos.length), sub: activos.length ? `${fmt(cuotasMesActual)} por mes` : "ninguna activa" },
    { label: "Falta pagar en cuotas", value: fmt(faltaPagarTotal), sub: activos.length ? `hasta ${proximos[proximos.length - 1]?.label ?? "—"}` : "al día" },
    { label: `Intereses ${selectedYear}`, value: fmt(interesesAno), sub: totalAno > 0 ? `${((interesesAno / totalAno) * 100).toFixed(1)}% de lo pagado` : "" },
  ];

  return (
    <AppShell user={user}>
      <header
        className="flex-shrink-0 flex items-center gap-3 px-5"
        style={{ height: 56, borderBottom: "1px solid var(--line)", background: "var(--surface)" }}
      >
        <CreditCard className="w-4 h-4 hidden sm:block" style={{ color: "var(--accent)" }} />
        <h1 className="text-sm font-semibold hidden sm:block" style={{ color: "var(--ink)" }}>Créditos</h1>
        <div className="flex-1" />
        <button
          onClick={() => setImportAbierto(true)}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
          style={{ background: "var(--surface)", color: "var(--ink-2)", border: "1px solid var(--line)", cursor: "pointer" }}
        >
          <FileUp size={14} />
          <span className="hidden sm:inline">Importar resumen</span>
        </button>
        <button
          onClick={() => setModalAbierto(true)}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
          style={{ background: "var(--accent)", color: "var(--accent-ink)", border: "none", cursor: "pointer" }}
        >
          <Plus size={14} strokeWidth={2.5} />
          <span>Compra en cuotas</span>
        </button>
        <YearPicker year={selectedYear} onChange={setYear} />
      </header>

      <div
        className="grid grid-cols-2 lg:grid-cols-4 flex-shrink-0"
        style={{ gap: 1, background: "var(--line)", borderBottom: "1px solid var(--line)" }}
      >
        {kpis.map((k, i) => (
          <div key={i} style={{ background: "var(--surface)", padding: "18px 20px" }}>
            <p className="text-[10px] uppercase tracking-widest" style={{ color: "var(--ink-3)", marginBottom: 8 }}>{k.label}</p>
            <p className="num font-semibold leading-none" style={{ fontSize: 22, letterSpacing: "-0.03em", color: "var(--ink)", marginBottom: 6 }}>{k.value}</p>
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
            {/* Cuotas en curso */}
            <div style={card}>
              <CardHead>Cuotas en curso</CardHead>
              {activos.length === 0 ? (
                <p className="px-5 py-6 text-sm" style={{ color: "var(--ink-3)" }}>
                  No tenés compras en cuotas pendientes. Cuando cargues un gasto con la nota "Cuota 1/3 | Compra" lo vas a ver acá.
                </p>
              ) : (
                activos.map((p) => (
                  <div key={p.clave} className="px-5 py-3" style={{ borderBottom: "1px solid var(--line)" }}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm" style={{ color: "var(--ink)" }}>{p.nombre}</span>
                      <span className="num text-xs" style={{ color: "var(--ink-3)" }}>
                        {p.pagadas}/{p.total} · {fmt(p.montoCuota)} por cuota · faltan {fmt(p.faltaPagar)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full" style={{ background: "var(--surface-alt)" }}>
                      <div className="h-full rounded-full" style={{ width: `${(p.pagadas / p.total) * 100}%`, background: "var(--accent)" }} />
                    </div>
                  </div>
                ))
              )}
            </div>

            {proximos.length > 0 && (
              <div style={card}>
                <CardHead>Cuotas que vienen</CardHead>
                <div className="px-4 pt-4 pb-2" style={{ height: 200 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={proximos} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "var(--ink-3)", fontSize: 10 }} tickFormatter={fmtShort} width={60} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: number) => [fmt(v), "Cuotas"]} contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }} cursor={{ fill: "var(--surface-alt)" }} />
                      <Bar dataKey="total" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Pagos por mes */}
            <div style={card}>
              <CardHead>Pagos con crédito por mes · {selectedYear}</CardHead>
              <div
                className="grid text-[10px] uppercase tracking-widest font-medium px-5 py-2"
                style={{ color: "var(--ink-3)", borderBottom: "1px solid var(--line)", gridTemplateColumns: "100px repeat(4, 1fr)" }}
              >
                <span>Mes</span>
                <span className="text-right">Cuotas</span>
                <span className="text-right">Intereses</span>
                <span className="text-right">Otros</span>
                <span className="text-right">Total</span>
              </div>
              {porMes.map((f) => (
                <div
                  key={f.idx}
                  className="grid items-center px-5 py-2.5"
                  style={{ gridTemplateColumns: "100px repeat(4, 1fr)", borderBottom: "1px solid var(--line)", opacity: f.total > 0 ? 1 : 0.35 }}
                >
                  <span className="text-sm" style={{ color: "var(--ink-2)" }}>{f.name}</span>
                  <span className="num text-xs text-right" style={{ color: "var(--ink-2)" }}>{f.cuotas > 0 ? fmt(f.cuotas) : "—"}</span>
                  <span className="num text-xs text-right" style={{ color: f.intereses > 0 ? "var(--warn)" : "var(--ink-3)" }}>{f.intereses > 0 ? fmt(f.intereses) : "—"}</span>
                  <span className="num text-xs text-right" style={{ color: "var(--ink-2)" }}>{f.otros > 0 ? fmt(f.otros) : "—"}</span>
                  <span className="num text-sm font-semibold text-right" style={{ color: "var(--ink)" }}>{f.total > 0 ? fmt(f.total) : "—"}</span>
                </div>
              ))}
              <div className="grid items-center px-5 py-3" style={{ gridTemplateColumns: "100px repeat(4, 1fr)", background: "var(--surface-alt)" }}>
                <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--ink-3)" }}>Total</span>
                <span className="num text-xs text-right" style={{ color: "var(--ink-2)" }}>{fmt(porMes.reduce((a, f) => a + f.cuotas, 0))}</span>
                <span className="num text-xs text-right" style={{ color: "var(--ink-2)" }}>{fmt(interesesAno)}</span>
                <span className="num text-xs text-right" style={{ color: "var(--ink-2)" }}>{fmt(porMes.reduce((a, f) => a + f.otros, 0))}</span>
                <span className="num text-sm font-bold text-right" style={{ color: "var(--accent)" }}>{fmt(totalAno)}</span>
              </div>
            </div>

            {/* Terminadas */}
            {terminados.length > 0 && (
              <div style={card}>
                <CardHead right={<span className="text-[11px]" style={{ color: "var(--ink-3)" }}>{terminados.length} compras</span>}>
                  Cuotas terminadas
                </CardHead>
                {terminados.map((p) => (
                  <div key={p.clave} className="flex items-center justify-between gap-3 px-5 py-2.5" style={{ borderBottom: "1px solid var(--line)" }}>
                    <span className="text-sm" style={{ color: "var(--ink-2)" }}>{p.nombre}</span>
                    <span className="num text-xs" style={{ color: "var(--ink-3)" }}>
                      {p.total} cuotas de {fmt(p.montoCuota)} · terminó {fechaCorta(p.ultimaFecha)} · {fmt(p.pagos.reduce((a, x) => a + x.monto, 0))}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[11px] px-1" style={{ color: "var(--ink-3)" }}>
              Se arma con lo que pagaste con la forma "Credito" y con la categoría Créditos. Las cuotas se reconocen por la nota ("Cuota 2/3 | Compra"), aunque cada cuota esté en una categoría distinta.
            </p>
          </div>
        )}
      </main>
      {importAbierto && (
        <ImportResumenModal
          existentes={todos}
          onClose={() => setImportAbierto(false)}
          onImported={() => queryClient.invalidateQueries({ queryKey: ["gastos"] })}
        />
      )}
      {modalAbierto && <CuotasModal onClose={() => setModalAbierto(false)} />}
    </AppShell>
  );
}

// ── Modal: nueva compra en cuotas ─────────────────────────────────────────────

const sumarMeses = (fecha: string, k: number) => {
  const [y, m, d] = fecha.split("-").map(Number);
  const f = new Date(y, m - 1 + k, 1);
  const dia = Math.min(d, new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate());
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
};

function CuotasModal({ onClose }: { onClose: () => void }) {
  const { settings } = useUserSettings();
  const queryClient = useQueryClient();
  const conceptos = settings.conceptos.filter((c) => c !== "Inversiones");
  const [nombre, setNombre] = useState("");
  const [concepto, setConcepto] = useState<string>(conceptos.includes("Otros") ? "Otros" : conceptos[0] ?? "Otros");
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [cuotas, setCuotas] = useState(3);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const monto = useNumericInput("");
  const montoCuota = typeof monto.numericValue === "number" ? monto.numericValue : 0;
  const n = Math.min(Math.max(Math.floor(cuotas) || 0, 0), 60);

  const inputStyle: React.CSSProperties = {
    background: "var(--surface-alt)", border: "1px solid var(--line)", color: "var(--ink)",
    borderRadius: 8, padding: "8px 10px", fontSize: 14, width: "100%",
  };
  const label: React.CSSProperties = { color: "var(--ink-3)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, display: "block" };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) { setError("Poné qué compraste"); return; }
    if (!montoCuota || montoCuota <= 0) { setError("Poné el monto de cada cuota"); return; }
    if (n < 2) { setError("Tienen que ser al menos 2 cuotas"); return; }
    setGuardando(true);
    setError("");
    try {
      for (let i = 0; i < n; i++) {
        await createGasto({
          fecha: sumarMeses(fecha, i),
          cantidad: montoCuota,
          forma: "Credito",
          concepto: concepto as Concepto,
          nota: `Cuota ${i + 1}/${n} | ${nombre.trim()}`,
          moneda: "ARS",
        });
      }
      await queryClient.invalidateQueries({ queryKey: ["gastos"] });
      onClose();
    } catch {
      setError("Hubo un error al guardar. Revisá en Gastos qué cuotas se llegaron a crear antes de reintentar.");
      await queryClient.invalidateQueries({ queryKey: ["gastos"] });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 backdrop-blur-sm z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }}>
      <form
        onSubmit={guardar}
        className="w-full max-w-md shadow-2xl rounded-2xl"
        style={{ background: "var(--surface)", border: "1px solid var(--line)" }}
      >
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: "1px solid var(--line)" }}>
          <h2 className="text-sm font-semibold" style={{ color: "var(--ink)" }}>Compra en cuotas</h2>
          <button type="button" onClick={onClose} style={{ color: "var(--ink-3)", background: "none", border: "none", cursor: "pointer" }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label style={label}>Qué compraste</label>
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Zapatillas" style={inputStyle} autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label style={label}>Monto de cada cuota</label>
              <input ref={monto.inputRef} value={monto.display} onChange={monto.onChange} inputMode="decimal" placeholder="$ 0" style={inputStyle} />
            </div>
            <div>
              <label style={label}>Cantidad de cuotas</label>
              <input type="number" min={2} max={60} value={cuotas} onChange={(e) => setCuotas(Number(e.target.value))} style={inputStyle} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label style={label}>Fecha de la 1ª cuota</label>
              <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={label}>Categoría</label>
              <select value={concepto} onChange={(e) => setConcepto(e.target.value)} style={inputStyle}>
                {conceptos.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          {n >= 2 && montoCuota > 0 && (
            <p className="text-xs" style={{ color: "var(--ink-3)" }}>
              Se cargan {n} gastos con la forma "Credito": del {fechaCorta(fecha)} al {fechaCorta(sumarMeses(fecha, n - 1))}, por un total de {fmt(montoCuota * n)}.
              Las cuotas futuras aparecen en Gastos del mes que les toca.
            </p>
          )}
          {error && <p className="text-xs" style={{ color: "var(--negative)" }}>{error}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4" style={{ borderTop: "1px solid var(--line)" }}>
          <button type="button" onClick={onClose} className="text-xs px-3 py-1.5 rounded-lg" style={{ color: "var(--ink-3)", background: "none", border: "none", cursor: "pointer" }}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="text-xs px-3 py-1.5 rounded-lg font-semibold"
            style={{ background: "var(--accent)", color: "var(--accent-ink)", border: "none", cursor: "pointer", opacity: guardando ? 0.6 : 1 }}
          >
            {guardando ? "Guardando…" : "Cargar cuotas"}
          </button>
        </div>
      </form>
    </div>
  );
}
