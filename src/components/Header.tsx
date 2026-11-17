import React, { useState, useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import {
  Wrench,
  LayoutDashboard,
  ClipboardList,
  Users,
  MapPin,
  BarChart3,
  Settings,
} from 'lucide-react'
import { useConfig } from '@/context/ConfigContext'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

export const Header: React.FC = () => {
  const { openModal } = useConfig()
  const [dataHoraFormatada, setDataHoraFormatada] = useState('')

  useEffect(() => {
    const atualizarDataHora = () => {
      const agora = new Date()
      // Formato exigido: "15 de mai. de 2025 14:32"
      const dia = agora.getDate()
      const mesAbrev = agora.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
      const ano = agora.getFullYear()
      const horas = String(agora.getHours()).padStart(2, '0')
      const minutos = String(agora.getMinutes()).padStart(2, '0')
      setDataHoraFormatada(`${dia} de ${mesAbrev}. de ${ano} ${horas}:${minutos}`)
    }

    atualizarDataHora()
    const timer = setInterval(atualizarDataHora, 1000)
    return () => clearInterval(timer)
  }, [])

  const navItems = [
    { label: 'Painel', path: '/', icon: LayoutDashboard },
    { label: 'Chamados', path: '/chamados', icon: ClipboardList },
    { label: 'Técnicos', path: '/tecnicos', icon: Users },
    { label: 'Mapa', path: '/mapa', icon: MapPin },
    { label: 'Relatórios', path: '/relatorios', icon: BarChart3 },
  ]

  return (
    <header className="bg-[#0A1628] border-b border-[#1E3A5F] h-14 max-h-14 w-full sticky top-0 z-40 px-3 md:px-5 flex items-center justify-between gap-2 select-none">
      {/* Lado Esquerdo: Marca + Navegação */}
      <div className="flex items-center gap-4 md:gap-6 h-full min-w-0">
        {/* Logo / Título */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            <Wrench className="w-4 h-4 text-blue-500" />
          </div>
          <span className="hidden lg:block font-bold text-white text-sm tracking-tight whitespace-nowrap">
            Serviços de Campo
          </span>
        </div>

        {/* Menu Desktop */}
        <nav className="hidden md:flex items-center gap-0.5 h-full">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `flex items-center gap-1.5 px-2.5 md:px-3 h-14 text-xs md:text-[13px] font-medium transition-all relative ${
                  isActive
                    ? 'text-blue-400 font-semibold after:content-[""] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#3B82F6]'
                    : 'text-slate-400 hover:text-slate-200'
                }`
              }
            >
              <item.icon className="w-4 h-4" />
              <span className="hidden lg:inline">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Lado Direito: Status Ao Vivo, Data/Hora, Engrenagem, Avatar */}
      <div className="flex items-center gap-2 md:gap-3 shrink-0">
        {/* Indicador Verde Pulsante */}
        <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full shrink-0">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 duration-1000" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span className="hidden md:inline text-[11px] font-semibold text-emerald-400 tracking-wide uppercase">
            Operações ao vivo
          </span>
        </div>

        {/* Data/Hora em Tempo Real */}
        <div className="hidden xl:flex text-slate-300 font-mono text-[11px] tracking-tight bg-[#081120] px-2.5 py-1 rounded-md border border-[#1E3A5F] whitespace-nowrap">
          {dataHoraFormatada || '15 de mai. de 2025 14:32'}
        </div>

        {/* Botão de Engrenagem (Configurações de API) — sempre visível */}
        <button
          onClick={openModal}
          title="Configurar API"
          aria-label="Configurar API"
          className="p-1.5 rounded-lg bg-[#0E1F38] border border-[#1E3A5F] text-slate-300 hover:text-white hover:border-blue-500/50 hover:bg-[#1E3A5F]/40 transition-colors focus:outline-none focus:ring-1 focus:ring-blue-500 shrink-0"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Avatar Circular de Usuário Genérico */}
        <Avatar className="hidden sm:inline-flex w-7 h-7 border border-[#1E3A5F] bg-[#0E1F38] shrink-0">
          <AvatarImage
            src="https://img.usecurling.com/ppl/thumbnail?gender=male&seed=42"
            alt="Operador"
          />
          <AvatarFallback className="bg-blue-900 text-blue-200 text-[10px] font-bold">
            OP
          </AvatarFallback>
        </Avatar>
      </div>
    </header>
  )
}

export const MobileNavTabs: React.FC = () => {
  const navItems = [
    { label: 'Painel', path: '/', icon: LayoutDashboard },
    { label: 'Chamados', path: '/chamados', icon: ClipboardList },
    { label: 'Técnicos', path: '/tecnicos', icon: Users },
    { label: 'Mapa', path: '/mapa', icon: MapPin },
    { label: 'Relatórios', path: '/relatorios', icon: BarChart3 },
  ]

  return (
    <div className="md:hidden bg-[#0A1628] border-b border-[#1E3A5F] overflow-x-auto scrollbar-none px-2 flex items-center gap-1 z-30 sticky top-14">
      {navItems.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) =>
            `flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors border-b-2 ${
              isActive
                ? 'text-blue-400 border-blue-500 font-semibold'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`
          }
        >
          <item.icon className="w-3.5 h-3.5" />
          <span>{item.label}</span>
        </NavLink>
      ))}
    </div>
  )
}
