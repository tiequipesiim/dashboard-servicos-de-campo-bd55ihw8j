import React, { useEffect, useRef } from 'react'
import L, { type Map as LeafletMap, type LayerGroup } from 'leaflet'
import { Tecnico, ChamadoAberto } from '@/types/fieldService'
import 'leaflet/dist/leaflet.css'
import './mapa-leaflet.css'

// Malha municipal do estado de São Paulo (IBGE, domínio público), servida por CDN.
const MUNICIPIOS_SP_URL =
  'https://cdn.jsdelivr.net/gh/henriquemalvar/br-geojson@main/dist/municipios/SP.geojson'

// Abaixo deste zoom os nomes dos municípios ficam ocultos para não poluir o mapa.
const ZOOM_MINIMO_ROTULOS = 9

const TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
const TILE_ATRIBUICAO =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'

interface MapaCamadaProps {
  tecnicos: Tecnico[]
  chamadosAbertos: ChamadoAberto[]
  filtroRotas: boolean
  mapaRef: React.RefObject<LeafletMap | null>
  onZoom: (zoom: number) => void
}

// Subconjunto do GeoJSON usado pela malha municipal.
interface MalhaMunicipios {
  type: 'FeatureCollection'
  features: { type: 'Feature'; properties: Record<string, unknown> | null; geometry: unknown }[]
}
type DadosGeoJson = Parameters<typeof L.geoJSON>[0]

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

// Nome do município: a malha usa "name" (ou variantes do IBGE).
const nomeMunicipio = (propriedades: Record<string, unknown> | null): string => {
  const valor =
    propriedades?.name ?? propriedades?.NM_MUN ?? propriedades?.nm_mun ?? propriedades?.nome
  return typeof valor === 'string' ? valor : ''
}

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
  const camadaMunicipiosRef = useRef<LayerGroup | null>(null)
  const camadaDadosRef = useRef<LayerGroup | null>(null)
  const enquadradoRef = useRef(false)
  const onZoomRef = useRef(onZoom)
  onZoomRef.current = onZoom

  // Cria o mapa Leaflet uma única vez e o destrói ao desmontar.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const mapa = L.map(el, {
      center: [-23.5505, -46.6333],
      zoom: 10,
      minZoom: 7,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: false,
    })
    L.tileLayer(TILE_URL, { attribution: TILE_ATRIBUICAO, subdomains: 'abcd', maxZoom: 19 }).addTo(
      mapa,
    )
    L.control.attribution({ prefix: false }).addAttribution(TILE_ATRIBUICAO).addTo(mapa)

    const aoMudarZoom = () => {
      const zoom = mapa.getZoom()
      el.classList.toggle('mapa-zoom-baixo', zoom < ZOOM_MINIMO_ROTULOS)
      onZoomRef.current(Math.round(zoom))
    }
    mapa.on('zoomend', aoMudarZoom)
    aoMudarZoom()

    camadaMunicipiosRef.current = L.layerGroup().addTo(mapa)
    camadaDadosRef.current = L.layerGroup().addTo(mapa)
    mapaRef.current = mapa

    // Carrega a malha municipal (silhuetas e nomes); sem ela o mapa segue funcionando.
    const controle = new AbortController()
    fetch(MUNICIPIOS_SP_URL, { signal: controle.signal })
      .then((resposta) => {
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`)
        return resposta.json() as Promise<MalhaMunicipios>
      })
      .then((malha) => {
        const camada = L.geoJSON(malha as unknown as DadosGeoJson, {
          style: {
            color: '#3B82F6',
            weight: 1,
            opacity: 0.55,
            fillColor: '#3B82F6',
            fillOpacity: 0.03,
          },
          onEachFeature: (feature, layer) => {
            const nome = nomeMunicipio(feature.properties)
            if (nome) {
              layer.bindTooltip(escaparHtml(nome), {
                permanent: true,
                direction: 'center',
                className: 'rotulo-municipio',
              })
            }
          },
        })
        camadaMunicipiosRef.current?.addLayer(camada)
      })
      .catch((erro: unknown) => {
        if (!controle.signal.aborted) console.warn('Malha municipal indisponível:', erro)
      })

    return () => {
      controle.abort()
      mapa.off('zoomend', aoMudarZoom)
      mapa.remove()
      mapaRef.current = null
      camadaMunicipiosRef.current = null
      camadaDadosRef.current = null
    }
  }, [mapaRef])

  // Redesenha técnicos, chamados e rotas sempre que os dados ou o filtro mudam.
  useEffect(() => {
    const mapa = mapaRef.current
    const camada = camadaDadosRef.current
    if (!mapa || !camada) return
    camada.clearLayers()

    const tecnicosValidos = tecnicos.filter((t) =>
      temCoord(t.localizacaoAtual.lat, t.localizacaoAtual.lng),
    )
    const chamadosValidos = chamadosAbertos.filter((c) => temCoord(c.lat, c.lng))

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

    // Enquadra os pontos uma única vez, quando os primeiros dados chegam.
    const pontos: [number, number][] = [
      ...tecnicosValidos.map((t): [number, number] => [
        t.localizacaoAtual.lat,
        t.localizacaoAtual.lng,
      ]),
      ...chamadosValidos.map((c): [number, number] => [c.lat, c.lng]),
    ]
    if (!enquadradoRef.current && pontos.length > 0) {
      enquadradoRef.current = true
      mapa.fitBounds(L.latLngBounds(pontos), { padding: [40, 40], maxZoom: 12 })
    }
  }, [tecnicos, chamadosAbertos, filtroRotas, mapaRef])

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-0 h-full w-full"
      role="region"
      aria-label="Mapa da região de São Paulo"
    />
  )
}
