/* Main App Component - Handles routing (using react-router-dom), query client and other providers - use this file to add all routes */
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ConfigProvider } from '@/context/ConfigContext'
import Layout from './components/Layout'

// Páginas do Sistema
import Index from './pages/Index'
import ChamadosPage from './pages/ChamadosPage'
import TecnicosPage from './pages/TecnicosPage'
import MapaPage from './pages/MapaPage'
import RelatoriosPage from './pages/RelatoriosPage'
import NotFound from './pages/NotFound'

const App = () => (
  <ConfigProvider>
    <BrowserRouter>
      <TooltipProvider>
        <Toaster />
        <Sonner position="top-right" richColors />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Index />} />
            <Route path="/chamados" element={<ChamadosPage />} />
            <Route path="/tecnicos" element={<TecnicosPage />} />
            <Route path="/mapa" element={<MapaPage />} />
            <Route path="/relatorios" element={<RelatoriosPage />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </TooltipProvider>
    </BrowserRouter>
  </ConfigProvider>
)

export default App
