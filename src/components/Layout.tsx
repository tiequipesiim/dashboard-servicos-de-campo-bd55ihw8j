import { Outlet } from 'react-router-dom'
import { Header, MobileNavTabs } from './Header'
import { ApiConfigModal } from './ApiConfigModal'

export default function Layout() {
  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#081120] text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      <Header />
      <MobileNavTabs />
      <main className="flex-1 w-full flex flex-col overflow-x-hidden lg:min-h-0 lg:overflow-hidden">
        <Outlet />
      </main>
      <ApiConfigModal />
    </div>
  )
}
