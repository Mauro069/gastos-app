import { createContext, useContext, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getUserSettings, saveUserSettings, bulkRenameGastoField } from '@/api'
import { useAuth } from './AuthContext'
import type { UserSettings, UserSettingsContextValue } from '@/types'
import { FORMAS, CONCEPTOS } from '@/constants'

const DEFAULT_SETTINGS: UserSettings = {
  formas: [...FORMAS],
  conceptos: [...CONCEPTOS],
}

const UserSettingsContext = createContext<UserSettingsContextValue | null>(null)

export function UserSettingsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!user) {
      setSettings(DEFAULT_SETTINGS)
      return
    }
    setLoading(true)
    getUserSettings()
      .then(setSettings)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [user?.id])

  const updateFormas = async (formas: string[]) => {
    const next = { ...settings, formas }
    setSettings(next)
    await saveUserSettings(next)
  }

  const updateConceptos = async (conceptos: string[]) => {
    const next = { ...settings, conceptos }
    setSettings(next)
    await saveUserSettings(next)
  }

  const renameForma = async (oldName: string, newName: string) => {
    await bulkRenameGastoField('forma', oldName, newName)
    const next = { ...settings, formas: settings.formas.map(f => f === oldName ? newName : f) }
    setSettings(next)
    await saveUserSettings(next)
    queryClient.invalidateQueries({ queryKey: ['gastos'] })
  }

  const renameConcepto = async (oldName: string, newName: string) => {
    await bulkRenameGastoField('concepto', oldName, newName)
    const nec = { ...(settings.necesidadPorConcepto ?? {}) }
    if (nec[oldName]) { nec[newName] = nec[oldName]; delete nec[oldName] }
    const next = { ...settings, conceptos: settings.conceptos.map(c => c === oldName ? newName : c), necesidadPorConcepto: nec }
    setSettings(next)
    await saveUserSettings(next)
    queryClient.invalidateQueries({ queryKey: ['gastos'] })
  }

  const deleteForma = async (name: string) => {
    const next = { ...settings, formas: settings.formas.filter(f => f !== name) }
    setSettings(next)
    await saveUserSettings(next)
    // gastos with this forma become orphaned — intentional
  }

  const deleteConcepto = async (name: string) => {
    const nec = { ...(settings.necesidadPorConcepto ?? {}) }
    delete nec[name]
    const next = { ...settings, conceptos: settings.conceptos.filter(c => c !== name), necesidadPorConcepto: nec }
    setSettings(next)
    await saveUserSettings(next)
    // gastos with this concepto become orphaned — intentional
  }

  const updateFormaColor = async (name: string, color: string) => {
    const next = { ...settings, formaColors: { ...settings.formaColors, [name]: color } }
    setSettings(next)
    await saveUserSettings(next)
  }

  const updateConceptoColor = async (name: string, color: string) => {
    const next = { ...settings, conceptoColors: { ...settings.conceptoColors, [name]: color } }
    setSettings(next)
    await saveUserSettings(next)
  }

  const updateNecesidadConcepto = async (
    concepto: string,
    necesidad: 'necesario' | 'prescindible',
  ) => {
    const next = {
      ...settings,
      necesidadPorConcepto: { ...(settings.necesidadPorConcepto ?? {}), [concepto]: necesidad },
    }
    setSettings(next)
    await saveUserSettings(next)
  }

  const updateObjetivoTipo = async (
    tipo: 'fijo' | 'necesario' | 'prescindible',
    usd: number | null,
  ) => {
    const objetivos = { ...(settings.objetivosTipo ?? {}) }
    if (usd === null || !Number.isFinite(usd) || usd <= 0) delete objetivos[tipo]
    else objetivos[tipo] = Math.round(usd)
    const next = { ...settings, objetivosTipo: objetivos }
    setSettings(next)
    await saveUserSettings(next)
  }

  /** null o lista vacía vuelve a los tipos sugeridos. */
  const updateTiposInversion = async (tipos: { nombre: string; palabras: string[] }[] | null) => {
    const limpios = (tipos ?? [])
      .map(t => ({ nombre: t.nombre.trim(), palabras: t.palabras.map(p => p.trim()).filter(Boolean) }))
      .filter(t => t.nombre)
    const next = { ...settings, tiposInversion: limpios.length > 0 ? limpios : undefined }
    setSettings(next)
    await saveUserSettings(next)
  }

  const updateMapeoComercios = async (entradas: Record<string, string>) => {
    const next = { ...settings, mapeoComercios: { ...(settings.mapeoComercios ?? {}), ...entradas } }
    setSettings(next)
    await saveUserSettings(next)
  }

  return (
    <UserSettingsContext.Provider value={{ settings, updateTiposInversion, updateMapeoComercios, updateObjetivoTipo, updateNecesidadConcepto, updateFormas, updateConceptos, renameForma, renameConcepto, deleteForma, deleteConcepto, updateFormaColor, updateConceptoColor, loading }}>
      {children}
    </UserSettingsContext.Provider>
  )
}

export function useUserSettings(): UserSettingsContextValue {
  const ctx = useContext(UserSettingsContext)
  if (!ctx) throw new Error('useUserSettings must be used within UserSettingsProvider')
  return ctx
}
