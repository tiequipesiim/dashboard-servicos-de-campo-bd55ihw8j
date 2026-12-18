import React, { useEffect, useRef } from 'react'
import L, { type Map as LeafletMap, type LayerGroup } from 'leaflet'
import { Tecnico, ChamadoAberto } from '@/types/fieldService'
import { MALHA_RMSP, type MunicipioMalha } from '@/components/dashboard/malhaRmsp'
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

// Zoom mínimo para exibir os nomes dos municípios (rótulos).
const ZOOM_MINIMO_ROTULOS = 9

// Enquadramento inicial FORÇADO na RMSP: ignore qualquer fitBounds automático.
const CENTRO_SP: L.LatLngExpression = [-23.5505, -46.6333]
const ZOOM_INICIAL = 11
// Zoom mínimo 9: em 8 a Grande SP fica pequena demais e os rótulos somem.
const ZOOM_MINIMO = 9
const ZOOM_MAXIMO = 18

// Caixa razoável ao redor da Grande SP. Pontos fora dela (ex.: lat/lng 0 do
// banco, quando o técnico ainda não reportou posição) são descartados da
// exibição em vez de deslocar o enquadramento.
const CAIXA_RMSP = { latMin: -24.1, latMax: -23.2, lngMin: -47.0, lngMax: -45.9 }
const dentroDaRmsp = (lat: number, lng: number) =>
  temCoord(lat, lng) &&
  lat >= CAIXA_RMSP.latMin &&
  lat <= CAIXA_RMSP.latMax &&
  lng >= CAIXA_RMSP.lngMin &&
  lng <= CAIXA_RMSP.lngMax

interface MapaCamadaProps {
  tecnicos: Tecnico[]
  chamadosAbertos: ChamadoAberto[]
  filtroRotas: boolean
  mapaRef: React.RefObject<LeafletMap | null>
  onZoom: (zoom: number) => void
}

const temCoord = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng)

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
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const camadaDadosRef = useRef<LayerGroup | null>(null)
  const onZoomRef = useRef(onZoom)
  onZoomRef.current = onZoom

  // Dev: contador de chegada vs. aprovação no filtro da caixa RMSP, exibido no
  // console em desenvolvimento para diagnosticar pinos que "sumiram".
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const tecnicosOk = tecnicos.filter((t) =>
      dentroDaRmsp(t.localizacaoAtual.lat, t.localizacaoAtual.lng),
    ).length
    const chamadosOk = chamadosAbertos.filter((c) => dentroDaRmsp(c.lat, c.lng)).length
    console.info(
      `[Mapa] técnicos ${tecnicosOk}/${tecnicos.length} • chamados ${chamadosOk}/${chamadosAbertos.length} dentro da caixa RMSP`,
    )
    if (tecnicos.length > 0 && tecnicosOk === 0) {
      console.warn('[Mapa] Nenhum técnico passou no filtro RMSP — confira lat/lng (invertidas?)')
    }
    if (chamadosAbertos.length > 0 && chamadosOk === 0) {
      console.warn('[Mapa] Nenhum chamado passou no filtro RMSP — confira lat/lng (invertidas?)')
    }
  }, [tecnicos, chamadosAbertos])

  // Cria o mapa Leaflet uma única vez e o destrói ao desmontar.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const mapa = L.map(el, {
      center: CENTRO_SP,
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
      // Fallback claro: se o tile falhar, o painel escuro + malha local permanecem.
      errorTileUrl:
        'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==',
    }).addTo(mapa)
    L.control.attribution({ prefix: false }).addAttribution(TILE_ATRIBUICAO).addTo(mapa)

    const aoMudarZoom = () => {
      const zoom = mapa.getZoom()
      el.classList.toggle('mapa-zoom-baixo', zoom < ZOOM_MINIMO_ROTULOS)
      // Passa o zoom REAL (Leaflet pode estar em fração com zoomSnap 0.5);
      // o arredondamento acontece só na exibição, não no estado interno.
      onZoomRef.current(zoom)
    }
    mapa.on('zoomend', aoMudarZoom)
    aoMudarZoom()

    camadaDadosRef.current = L.layerGroup().addTo(mapa)
    mapaRef.current = mapa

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
    const desenharMalha = () => {
      camadaMalha.clearLayers()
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
    desenharMalha()

    // Redimensionamento correto: mount, ResizeObserver do contêiner e mudanças de layout.
    const invalidarTamanho = () => mapa.invalidateSize()
    invalidarTamanho()
    const observador = new ResizeObserver(() => mapa.invalidateSize())
    observador.observe(el)
    const janela = window as Window & { __mapaInvalidarTamanho?: () => void }
    janela.__mapaInvalidarTamanho = invalidarTamanho

    // Enquadra a Grande SP uma única vez após o primeiro layout estável.
    const rafEnquadramento = requestAnimationFrame(() => {
      mapa.invalidateSize()
      mapa.setView(CENTRO_SP, ZOOM_INICIAL, { animate: false })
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

  // Redesenha técnicos, chamados e rotas sempre que os dados ou o filtro mudam.
  useEffect(() => {
    const mapa = mapaRef.current
    const camada = camadaDadosRef.current
    if (!mapa || !camada) return
    camada.clearLayers()
    // Alternar rotas/painel pode mudar o layout: garante escala correta.
    mapa.invalidateSize()

    // Só entram no mapa pontos dentro da caixa da Grande SP (descarta lat/lng
    // zerados do banco e coordenadas de fora da região).
    const tecnicosValidos = tecnicos.filter((t) =>
      dentroDaRmsp(t.localizacaoAtual.lat, t.localizacaoAtual.lng),
    )
    const chamadosValidos = chamadosAbertos.filter((c) => dentroDaRmsp(c.lat, c.lng))

    // Rotas tracejadas: técnico i -> chamado i (até três, como antes).
    if (filtroRotas) {
      const quantidade = Math.min(tecnicosValidos.length, chamadosValidos.length, 3)
      for (let i = 0; i < quantidade; i++) {
        const tec = tecnicosValidos[i]
        const ch = chamadosValidos[i]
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
    tecnicosValidos.forEach((tec) => {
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
    chamadosValidos.forEach((ch) => {
      L.marker([ch.lat, ch.lng], { icon: iconeCh, keyboard: false })
        .bindTooltip(htmlChamado(ch), {
          direction: 'top',
          offset: [0, -12],
          className: 'tooltip-mapa',
        })
        .addTo(camada)
    })
  }, [tecnicos, chamadosAbertos, filtroRotas, mapaRef])

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-0 h-full w-full mapa-tiles-dark"
      role="region"
      aria-label="Mapa da região de São Paulo"
    />
  )
}
