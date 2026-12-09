import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getCurrentUser } from '@/lib/auth'
import Sidebar from '@/components/Sidebar'
import TopBar from '@/components/TopBar'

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
            Bạn đang dùng mật khẩu mặc định (chính là số điện thoại).{' '}
            <Link href="/doi-mat-khau" className="font-semibold underline">Đổi mật khẩu ngay</Link>
          </div>
        )}
        <div className="p-6">{children}</div>
      </main>
      </div>
    </div>
  )
}
