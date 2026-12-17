// Aba 3 do ApiConfigModal: Metas da Equipe — metas diárias de horas por
// categoria, refletidas no card "Capacidade da Equipe" do Painel.
import React, { useEffect, useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { METAS_PADRAO, obterMetas, salvarMetas } from '@/services/integracaoHibrida'
import type { MetaCategoria } from '@/types/fieldService'
import { Aviso } from './TabUtils'

export const AbaMetas: React.FC<{ onMetasSalvas: () => void }> = ({ onMetasSalvas }) => {
  const [metas, setMetas] = useState<MetaCategoria[] | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  useEffect(() => {
    let vivo = true
    obterMetas()
      .then((lista) => {
        if (vivo) setMetas(lista.length ? lista : METAS_PADRAO)
      })
      .catch(() => {
        if (vivo) setMetas(METAS_PADRAO)
      })
    return () => {
      vivo = false
    }
  }, [])

  const salvar = async () => {
    if (!metas) return
    setSalvando(true)
    setErro('')
    setOk('')
    try {
      await salvarMetas(metas)
      setOk('Metas salvas — o card Capacidade da Equipe já reflete os novos valores.')
      onMetasSalvas()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar as metas.')
    } finally {
      setSalvando(false)
    }
  }

  if (!metas) {
    return (
      <div className="flex items-center justify-center py-8 text-slate-400 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Carregando metas...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-400">
        Metas diárias de horas por categoria. Elas alimentam o card{' '}
        <span className="text-slate-200">Capacidade da Equipe</span> do Painel.
      </p>
      {metas.map((m, i) => (
        <div key={m.categoria} className="space-y-1.5">
          <Label htmlFor={`meta-${i}`} className="text-xs font-semibold text-slate-200">
            {m.categoria}
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id={`meta-${i}`}
              type="number"
              min={0}
              max={24}
              step={0.5}
              inputMode="decimal"
              value={m.meta_horas_dia}
              onChange={(e) => {
                const v = Math.max(0, Math.min(24, Number(e.target.value) || 0))
                setMetas(
                  metas.map((x) => (x.categoria === m.categoria ? { ...x, meta_horas_dia: v } : x)),
                )
              }}
              className="bg-[#081120] border-[#1E3A5F] text-white text-sm h-10"
            />
            <span className="text-xs text-slate-400 shrink-0">h/dia</span>
          </div>
        </div>
      ))}
      <Aviso erro={erro} ok={ok} />
      <Button
        type="button"
        disabled={salvando}
        onClick={salvar}
        className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold"
      >
        {salvando ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Salvando...
          </>
        ) : (
          <>
            <Save className="w-4 h-4 mr-2" /> Salvar metas
          </>
        )}
      </Button>
    </div>
  )
}
