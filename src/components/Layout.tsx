import { Outlet } from 'react-router-dom'
import { Header, MobileNavTabs } from './Header'
import { ApiConfigModal } from './ApiConfigModal'

export default function Layout() {
  return (
    <div className="min-h-screen bg-[#081120] text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      <Header />
      <MobileNavTabs />
      <main className="flex-1 w-full flex flex-col overflow-x-hidden">
        <Outlet />
      </main>
      <ApiConfigModal />
    </div>
  )
}
