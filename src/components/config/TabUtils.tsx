// Componentes compartilhados das abas: aviso de erro/ok, formatação de
// data/hora e expansão "Ver detalhes / JSON" (endpoint, status HTTP,
// quantidades recebidas vs. gravadas, headers relevantes e JSON bruto).
// Nunca exibe chaves, senhas ou tokens.
import React, { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CabecalhosWebhook } from '@/types/fieldService'

export const Aviso: React.FC<{ erro?: string; ok?: string }> = ({ erro, ok }) => {
  if (!erro && !ok) return null
  return (
    <div
      role="status"
      className={
        erro
          ? 'text-xs text-red-400 bg-red-950/40 border border-red-900/60 rounded p-2'
          : 'text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-900/60 rounded p-2'
      }
    >
      {erro || ok}
    </div>
  )
}

export function formatarDataHora(iso: string): string {
  if (!iso) return '—'
  const ts = Date.parse(iso)
  if (!ts) return iso
  return new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })
}

// Serializa qualquer detalhe/payload para exibição (objeto, string JSON ou
// qualquer valor) sem quebrar.
export function jsonTexto(valor: unknown): string {
  if (valor === undefined || valor === null || valor === '') return '(sem detalhes gravados)'
  if (typeof valor === 'string') {
    // A v0.0.9 grava o JSON como string em alguns casos: tenta embelezar.
    try {
      return JSON.stringify(JSON.parse(valor), null, 2)
    } catch {
      return valor
    }
  }
  try {
    return JSON.stringify(valor, null, 2)
  } catch {
    return String(valor)
  }
}

export function objetoDe(valor: unknown): Record<string, unknown> {
  if (!valor) return {}
  if (typeof valor === 'string') {
    try {
      const parsed = JSON.parse(valor)
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return typeof valor === 'object' ? (valor as Record<string, unknown>) : {}
}

export function textoDe(valor: unknown): string {
  if (valor === undefined || valor === null) return ''
  if (typeof valor === 'object') {
    try {
      return JSON.stringify(valor)
    } catch {
      return String(valor)
    }
  }
  return String(valor)
}

// Headers relevantes derivados dos campos gravados no payload pelo receptor
// da v0.0.9 (X-FieldControl-Event/Delivery/Account) — sem segredos.
export function cabecalhosWebhookDe(log: {
  tipo_evento: string
  payload_bruto: unknown
}): CabecalhosWebhook {
  const corpo = objetoDe(log.payload_bruto)
  const delivery = textoDe(corpo.__delivery)
  return {
    evento: log.tipo_evento || textoDe(corpo.event) || '—',
    delivery: delivery || '—',
    account: textoDe(corpo.__account) || '—',
  }
}

export const BotaoDetalhes: React.FC<{
  aberto: boolean
  onClick: () => void
  rotulo?: string
}> = ({ aberto, onClick, rotulo = 'Ver detalhes / JSON' }) => (
  <Button
    type="button"
    variant="ghost"
    size="sm"
    onClick={onClick}
    aria-expanded={aberto}
    className="h-7 px-2 text-[11px] text-blue-400 hover:bg-blue-950/40 hover:text-blue-300 gap-1"
  >
    {aberto ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
    {aberto ? 'Ocultar detalhes' : rotulo}
  </Button>
)

export const PainelDetalhes: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mx-2 mb-2 p-2 rounded bg-[#081120] border border-[#1E3A5F] space-y-1.5">
    {children}
  </div>
)

export const LinhaDetalhe: React.FC<{ rotulo: string; valor: React.ReactNode }> = ({
  rotulo,
  valor,
}) => (
  <div className="flex items-start justify-between gap-2 text-[11px]">
    <span className="text-slate-500 shrink-0">{rotulo}</span>
    <span className="text-slate-300 text-right break-all">{valor}</span>
  </div>
)

export const JsonBruto: React.FC<{ valor: unknown }> = ({ valor }) => (
  <div className="space-y-1">
    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
      JSON bruto
    </span>
    <pre className="p-2 rounded bg-[#0A1628] border border-[#1E3A5F] text-[10px] leading-relaxed text-slate-300 overflow-x-auto max-h-44">
      {jsonTexto(valor)}
    </pre>
  </div>
)
