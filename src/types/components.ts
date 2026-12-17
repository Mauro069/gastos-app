import type { Gasto, UsdRates } from "./gasto";
import type { User } from "@supabase/supabase-js";

export interface HeaderProps {
  total: number;
  prevTotal?: number;
  inversionesTotal?: number;
  usdRate: number;
  usdRates: UsdRates;
  setUsdRates: (newRates: UsdRates) => void;
  monthKey: string;
  monthLabel: string;
  isPromedios: boolean;
  user: User | null;
  onSignOut: () => void;
  demo?: boolean;
  onSignIn?: () => void;
}

export interface GastosTableProps {
  gastos: Gasto[];
  selectedYear: number;
  selectedMonth?: number;
  usdRates?: UsdRates;
  demo?: boolean;
  onImport?: () => void;
  externalShowAdd?: boolean;
  onAddClose?: () => void;
}

export interface GastoModalProps {
  gasto: Gasto | null;
  defaultDate?: string;
  recentGastos?: Gasto[];
  /** "inversion": categoría fija en Inversiones, sin toggle de fijo ni selector de categoría */
  modo?: "gasto" | "inversion";
  onClose: () => void;
  onSave: (
    data: Partial<Gasto> & {
      fecha: string;
      cantidad: number;
      forma: string;
      concepto: string;
      nota?: string;
      fijo?: boolean;
      necesidad?: import('./gasto').Necesidad;
      moneda?: import('./gasto').Moneda;
    },
  ) => Promise<void>;
}

export interface ChartsProps {
  gastos: Gasto[];
  prevGastos: Gasto[];
  monthLabel: string;
  prevMonthLabel: string;
}

export type PromediosTab = 'resumen' | 'categorias' | 'tipo' | 'comparacion';

export interface PromediosProps {
  gastos: Gasto[];
  selectedYear: number;
  usdRates: UsdRates;
  prevYearGastos?: Gasto[];
  prevYear?: number;
  activeTab: PromediosTab;
  onTabChange: (tab: PromediosTab) => void;
}

export interface LandingProps {
  // Landing has no props from parent
}

export interface LoginProps {
  // Login has no props from parent
}
