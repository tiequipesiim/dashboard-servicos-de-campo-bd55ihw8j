import React, { useEffect, useRef } from 'react'
import L, { type Map as LeafletMap, type LayerGroup } from 'leaflet'
import { Tecnico, ChamadoAberto } from '@/types/fieldService'
import { MALHA_RMSP, type MunicipioMalha } from '@/components/dashboard/malhaRmsp'
import logoSiim from '@/assets/equipe-sim-icone-original-sem-fundo-7d71e.png'
import 'leaflet/dist/leaflet.css'
import './mapa-leaflet.css'

// DEPENDÊNCIA EXIGIDA no package.json: "leaflet" 1.9.4 (+ "@types/leaflet" como
// devDependency). Este arquivo importa de 'leaflet' diretamente; sem o pacote, o
// build falha no import acima. Na v0.0.12 o package.json estava protegido, mas
// hoje "leaflet": "1.9.4" já está presente e instalado.
// -----------------------------------------------------------------------------
// TILES: CARTO agora exige API key ("API KEY REQUIRED" visto no preview).
// Usamos OpenStreetMap padrão (sem chave) com filtro CSS de inversão para o tema
// dark. O URL é configurável via VITE_MAP_TILE_URL; se a rede falhar, o painel
// escuro e a malha local continuam visíveis (fallback).
// -----------------------------------------------------------------------------
const TILE_URL_PADRAO = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_URL_ENV = (import.meta.env.VITE_MAP_TILE_URL as string | undefined)?.trim()
const TILE_URL = TILE_URL_ENV && TILE_URL_ENV.length > 0 ? TILE_URL_ENV : TILE_URL_PADRAO
const TILE_ATRIBUICAO =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> — Colaboradores'

// Zoom a partir do qual a classe de "zoom baixo" some (era o gatilho dos rótulos).
const ZOOM_ROTULOS = 9

// Enquadramento inicial: centro geográfico da cidade de São José do Rio Preto/SP
// (confirmado via Nominatim/OSM), em zoom 12 para enquadrar a área urbana inteira
// (bounding box da cidade: lat −20.932 a −20.635, lng −49.464 a −49.256). Depois o
// usuário pode arrastar/dar zoom livremente — nada recentraliza após a montagem.
const CENTRO_INICIAL: L.LatLngExpression = [-20.8125851, -49.3804212]
const ZOOM_INICIAL = 12

// Sede da empresa (fixa, sempre visível): R. São Carlos, 272 – Jardim Europa,
// São José do Rio Preto/SP, 15014-480 (coordenadas exatas do cadastro oficial
// da empresa no Google Maps; as antigas −20.8226904/−49.383173 caíam na R.
// Capitão José Maria).
const SEDE = {
  nome: 'Sede da empresa',
  endereco: 'R. São Carlos, 272 – Jardim Europa, São José do Rio Preto – SP, 15014-480',
  latlng: [-20.8213949, -49.3821225] as L.LatLngExpression,
}
// Zoom mínimo 4: permite afastar até ver o Brasil inteiro no rodapé de zoom
// (deve casar com ZOOM_MINIMO de MapaTempoReal.tsx).
const ZOOM_MINIMO = 4
const ZOOM_MAXIMO = 18

// FEATURE FLAG (pedido: "desative/remova a camada de polígonos"). false = o mapa
// abre SEM os contornos azuis e SEM os rótulos dos municípios; basta trocar para
// true para religar a malha local embutida em malhaRmsp.ts.
const MALHA_ATIVA = false

const temCoord = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng)

// Estado de cada registro no mapa: "valido" (coordenada plausível — exibido como
// ponto normal, em qualquer lugar do país) ou "semGps" (0,0, ausente ou
// implausível — nunca exibido, apenas contado no aviso).
export type EstadoPonto = 'valido' | 'semGps'

export interface ContagensPontos {
  valido: number
  semGps: number
}

export interface ClassificacaoPontos {
  tecnicos: Record<string, EstadoPonto>
  chamados: Record<string, EstadoPonto>
  contagens: ContagensPontos
}

const estadoDe = (lat: number, lng: number): EstadoPonto => {
  if (!temCoord(lat, lng)) return 'semGps'
  // (0,0) do banco = técnico ainda sem tracking; descarta também lixo fora dos
  // limites geográficos plausíveis da Terra.
  if ((lat === 0 && lng === 0) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return 'semGps'
  return 'valido'
}

// Classifica técnicos e chamados uma única vez; usado tanto para desenhar o
// mapa quanto para o aviso de contagem no painel (MapaTempoReal).
export const classificarPontos = (
  tecnicos: Tecnico[],
  chamados: ChamadoAberto[],
): ClassificacaoPontos => {
  const tecnicosClass: Record<string, EstadoPonto> = {}
  const chamadosClass: Record<string, EstadoPonto> = {}
  const contagens: ContagensPontos = { valido: 0, semGps: 0 }
  tecnicos.forEach((t) => {
    const estado = estadoDe(t.localizacaoAtual.lat, t.localizacaoAtual.lng)
    tecnicosClass[t.id] = estado
    contagens[estado] += 1
  })
  chamados.forEach((c) => {
    const estado = estadoDe(c.lat, c.lng)
    chamadosClass[c.id] = estado
    contagens[estado] += 1
  })
  return { tecnicos: tecnicosClass, chamados: chamadosClass, contagens }
}

interface MapaCamadaProps {
  tecnicos: Tecnico[]
  chamadosAbertos: ChamadoAberto[]
  filtroRotas: boolean
  mapaRef: React.RefObject<LeafletMap | null>
  onZoom: (zoom: number) => void
  /** Recebe as contagens válidas/semGps para o aviso do painel. */
  onContagens?: (contagens: ContagensPontos, total: number) => void
}

// Todo texto vindo dos dados passa por aqui antes de entrar em HTML (tooltips e ícones).
const escaparHtml = (texto: string) =>
  texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const iconeTecnico = (iniciais: string) =>
  L.divIcon({
    className: 'marcador-mapa',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div class="relative flex items-center justify-center w-8 h-8">
      <span class="motion-safe:animate-ping absolute inline-flex h-8 w-8 rounded-full bg-blue-400 opacity-30"></span>
      <div class="relative w-7 h-7 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center text-[10px] font-bold text-white">${escaparHtml(iniciais)}</div>
    </div>`,
  })

const iconeChamado = () =>
  L.divIcon({
    className: 'marcador-mapa',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div class="relative flex items-center justify-center w-7 h-7">
      <span class="motion-safe:animate-ping absolute inline-flex h-7 w-7 rounded-full bg-amber-400 opacity-40"></span>
      <div class="relative w-6 h-6 rounded-full bg-amber-500 border-2 border-white shadow-lg flex items-center justify-center text-[11px] font-bold text-white">!</div>
    </div>`,
  })

const htmlTecnico = (t: Tecnico) => `
  <div class="flex items-center gap-2 mb-1"><span class="w-2 h-2 rounded-full bg-emerald-400"></span>
    <p class="font-bold text-blue-400">${escaparHtml(t.nome)}</p></div>
  <p class="text-slate-300 text-[11px] mb-0.5">${escaparHtml(t.cargo)}</p>
  <p class="text-slate-400 text-[11px]">${escaparHtml(t.localizacaoAtual.descricao)}</p>
  <div class="mt-1 pt-1 border-t border-[#1E3A5F] flex items-center justify-between text-[10px] text-slate-400">
    <span>Veículo: ${escaparHtml(t.veiculo)}</span>
    <span class="text-emerald-400 font-semibold">${t.horasAlocadas}h alocadas</span>
  </div>`

const iconeSede = () =>
  L.divIcon({
    className: 'marcador-mapa',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div class="relative flex items-center justify-center w-9 h-9">
      <div class="relative w-8 h-8 rounded-lg bg-slate-900 border-2 border-white shadow-lg flex items-center justify-center p-0.5">
        <img src="${logoSiim}" alt="" class="h-5 w-5 object-contain" draggable="false" />
      </div>
    </div>`,
  })

const htmlChamado = (c: ChamadoAberto) => `
  <p class="font-bold text-amber-400">${escaparHtml(c.codigo)} - ${escaparHtml(c.titulo)}</p>
  <p class="text-slate-300 font-medium text-[11px]">${escaparHtml(c.cliente)}</p>
  <p class="text-slate-400 text-[11px]">${escaparHtml(c.endereco)}</p>
  <div class="mt-1.5 pt-1 border-t border-[#1E3A5F] flex items-center justify-between text-[10px]">
    <span class="text-rose-400 font-bold uppercase">Espera: ${escaparHtml(c.tempoEspera)}</span>
    <span class="text-slate-400">Aberto às ${escaparHtml(c.horaAbertura)}</span>
  </div>`

export const MapaCamada: React.FC<MapaCamadaProps> = ({
  tecnicos,
  chamadosAbertos,
  filtroRotas,
  mapaRef,
  onZoom,
  onContagens,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const camadaDadosRef = useRef<LayerGroup | null>(null)
  const onZoomRef = useRef(onZoom)
  onZoomRef.current = onZoom
  const onContagensRef = useRef(onContagens)
  onContagensRef.current = onContagens

  // Classificação única (válido vs. sem GPS), compartilhada pelo log [Mapa],
  // pelo desenho dos pinos e pelo aviso do painel.
  const classificacao = React.useMemo(
    () => classificarPontos(tecnicos, chamadosAbertos),
    [tecnicos, chamadosAbertos],
  )

  // Log [Mapa] + callback de contagens para o aviso discreto do painel.
  useEffect(() => {
    const { contagens } = classificacao
    const total = tecnicos.length + chamadosAbertos.length
    onContagensRef.current?.(contagens, total)
    if (!import.meta.env.DEV) return
    console.info(
      `[Mapa] chegou ${total} • com GPS ${contagens.valido} • sem GPS ${contagens.semGps}`,
    )
    if (contagens.semGps > 0) {
      console.warn(
        `[Mapa] ${contagens.semGps} registro(s) sem GPS (0,0 ou ausente) — não aparecem no mapa`,
      )
    }
  }, [classificacao, tecnicos.length, chamadosAbertos.length])

  // Cria o mapa Leaflet uma única vez e o destrói ao desmontar.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const mapa = L.map(el, {
      center: CENTRO_INICIAL,
      zoom: ZOOM_INICIAL,
      minZoom: ZOOM_MINIMO,
      maxZoom: ZOOM_MAXIMO,
      zoomSnap: 0.5,
      zoomDelta: 1,
      wheelPxPerZoomLevel: 120,
      zoomControl: false,
      attributionControl: false,
    })

    // Tiles OpenStreetMap (sem API key). Tema dark aplicado via CSS (mapa-leaflet.css).
    L.tileLayer(TILE_URL, {
      attribution: TILE_ATRIBUICAO,
      maxZoom: 19,
      crossOrigin: true,
      // Fallback claro: se o tile falhar, o painel escuro permanece visível.
      errorTileUrl:
        'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==',
    }).addTo(mapa)
    L.control.attribution({ prefix: false }).addAttribution(TILE_ATRIBUICAO).addTo(mapa)

    const aoMudarZoom = () => {
      const zoom = mapa.getZoom()
      el.classList.toggle('mapa-zoom-baixo', zoom < ZOOM_ROTULOS)
      // Passa o zoom REAL (Leaflet pode estar em fração com zoomSnap 0.5);
      // o arredondamento acontece só na exibição, não no estado interno.
      onZoomRef.current(zoom)
    }
    mapa.on('zoomend', aoMudarZoom)
    aoMudarZoom()

    camadaDadosRef.current = L.layerGroup().addTo(mapa)
    mapaRef.current = mapa

    // Sede da empresa: marcador fixo e permanente, fora da camada de dados —
    // nunca é afetado pelos filtros de técnicos/chamados nem pelas rotas.
    // Tooltip ao passar o mouse + popup ao clicar.
    L.marker(SEDE.latlng, { icon: iconeSede(), zIndexOffset: 500, keyboard: true })
      .bindTooltip(
        `<p class="font-bold text-emerald-400">${escaparHtml(SEDE.nome)}</p><p class="text-slate-400 text-[11px]">${escaparHtml(SEDE.endereco)}</p>`,
        { direction: 'top', offset: [0, -18], className: 'tooltip-mapa' },
      )
      .bindPopup(
        `<p class="font-bold text-emerald-400">${escaparHtml(SEDE.nome)}</p><p class="text-slate-300 text-[11px]">${escaparHtml(SEDE.endereco)}</p>`,
        { className: 'tooltip-mapa', closeButton: true },
      )
      .addTo(mapa)

    if (MALHA_ATIVA) {
      // Pane dedicado à malha municipal: acima dos tiles (zIndex 200) e abaixo
      // dos overlays/marcadores (400/600) — contornos nunca cobrem os pinos.
      mapa.createPane('malha-rmsp')
      const paneMalha = mapa.getPane('malha-rmsp')
      if (paneMalha) {
        paneMalha.style.zIndex = '350'
        paneMalha.style.pointerEvents = 'none'
      }

      // Malha municipal local (sem rede). MALHA_RMSP é um array de { nome, anel }
      // com anel em [lat, lng] — NÃO é GeoJSON (que seria [lng, lat]). Desenhamos
      // explicitamente com L.polygon, que espera [lat, lng], no pane 'malha-rmsp'.
      const camadaMalha = L.layerGroup([], { pane: 'malha-rmsp' }).addTo(mapa)
      MALHA_RMSP.forEach((municipio: MunicipioMalha) => {
        L.polygon(municipio.anel, {
          pane: 'malha-rmsp',
          interactive: false,
          color: '#60A5FA',
          weight: 2,
          opacity: 0.95,
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
        }).addTo(camadaMalha)

        const centroide = municipio.anel.reduce(
          (acc, [lat, lng]) =>
            [acc[0] + lat / municipio.anel.length, acc[1] + lng / municipio.anel.length] as [
              number,
              number,
            ],
          [0, 0] as [number, number],
        )
        L.marker(centroide, {
          interactive: false,
          icon: L.divIcon({
            className: 'marcador-mapa rotulo-municipio-marcador',
            iconSize: [0, 0],
            html: `<span class="rotulo-municipio">${escaparHtml(municipio.nome)}</span>`,
          }),
        }).addTo(camadaMalha)
      })
    }

    // Redimensionamento correto: mount, ResizeObserver do contêiner e mudanças de layout.
    const invalidarTamanho = () => mapa.invalidateSize()
    invalidarTamanho()
    const observador = new ResizeObserver(() => mapa.invalidateSize())
    observador.observe(el)
    const janela = window as Window & { __mapaInvalidarTamanho?: () => void }
    janela.__mapaInvalidarTamanho = invalidarTamanho

    // Enquadra o centro de SP uma única vez após o primeiro layout estável.
    const rafEnquadramento = requestAnimationFrame(() => {
      mapa.invalidateSize()
      mapa.setView(CENTRO_INICIAL, ZOOM_INICIAL, { animate: false })
    })

    return () => {
      observador.disconnect()
      cancelAnimationFrame(rafEnquadramento)
      mapa.off('zoomend', aoMudarZoom)
      delete janela.__mapaInvalidarTamanho
      mapa.remove()
      mapaRef.current = null
      camadaDadosRef.current = null
    }
  }, [mapaRef])

  // Redesenha técnicos, chamados e rotas sempre que os dados ou o filtro de
  // rotas mudarem. Todo ponto com coordenada válida é exibido, sem filtro de região.
  useEffect(() => {
    const mapa = mapaRef.current
    const camada = camadaDadosRef.current
    if (!mapa || !camada) return
    camada.clearLayers()
    // Alternar rotas/painel pode mudar o layout: garante escala correta.
    mapa.invalidateSize()

    const { tecnicos: estadoTecnicos, chamados: estadoChamados } = classificacao
    const tecnicosExibidos = tecnicos.filter((t) => estadoTecnicos[t.id] === 'valido')
    const chamadosExibidos = chamadosAbertos.filter((c) => estadoChamados[c.id] === 'valido')

    // Rotas tracejadas: técnico i -> chamado i (até três, como antes), usando
    // apenas pontos com coordenada válida.
    if (filtroRotas) {
      const quantidade = Math.min(tecnicosExibidos.length, chamadosExibidos.length, 3)
      for (let i = 0; i < quantidade; i++) {
        const tec = tecnicosExibidos[i]
        const ch = chamadosExibidos[i]
        L.polyline(
          [
            [tec.localizacaoAtual.lat, tec.localizacaoAtual.lng],
            [ch.lat, ch.lng],
          ],
          {
            color: i === 2 ? '#F59E0B' : '#3B82F6',
            weight: 2,
            dashArray: '4 6',
            opacity: 0.9,
            interactive: false,
          },
        ).addTo(camada)
      }
    }

    const iconeCh = iconeChamado()
    tecnicosExibidos.forEach((tec) => {
      L.marker([tec.localizacaoAtual.lat, tec.localizacaoAtual.lng], {
        icon: iconeTecnico(tec.iniciais),
        keyboard: false,
      })
        .bindTooltip(htmlTecnico(tec), {
          direction: 'top',
          offset: [0, -14],
          className: 'tooltip-mapa',
        })
        .addTo(camada)
    })
    chamadosExibidos.forEach((ch) => {
      L.marker([ch.lat, ch.lng], {
        icon: iconeCh,
        keyboard: false,
      })
        .bindTooltip(htmlChamado(ch), {
          direction: 'top',
          offset: [0, -12],
          className: 'tooltip-mapa',
        })
        .addTo(camada)
    })
  }, [tecnicos, chamadosAbertos, filtroRotas, classificacao, mapaRef])

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-0 h-full w-full mapa-tiles-dark"
      role="region"
      aria-label="Mapa de chamados e técnicos em tempo real"
    />
  )
}
