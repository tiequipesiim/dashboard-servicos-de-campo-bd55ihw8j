// Utilitários compartilhados pelas abas do ApiConfigModal.
import React from 'react'

export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—'
  const ts = Date.parse(iso)
  if (!ts) return '—'
  return new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export const Aviso: React.FC<{ erro?: string; ok?: string }> = ({ erro, ok }) => {
  if (!erro && !ok) return null
  return (
    <p
      className={
        erro
          ? 'text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded px-3 py-2'
          : 'text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded px-3 py-2'
      }
    >
      {erro || ok}
    </p>
  )
}
