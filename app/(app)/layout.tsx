import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import Sidebar from '@/components/Sidebar'
import TopBar from '@/components/TopBar'
import ChangePasswordPage from './doi-mat-khau/page'

export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar user={user} />
      <div className="flex-1 flex flex-col min-w-0">
      <TopBar />
      <main className="flex-1 overflow-y-auto">
        {user.mustChangePw && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-sm text-amber-800">
            Bạn đang dùng mật khẩu tạm — cần đổi mật khẩu mới trước khi sử dụng.
          </div>
        )}
        {/* Còn mật khẩu tạm: chỉ hiện trang đổi mật khẩu (API cũng chặn mọi thao tác khác) */}
        <div className="p-6">{user.mustChangePw ? <ChangePasswordPage /> : children}</div>
      </main>
      </div>
    </div>
  )
}
