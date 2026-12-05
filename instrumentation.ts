// Chạy 1 lần khi server khởi động: bật lịch sao lưu tự động hằng ngày
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startBackupSchedule } = await import('@/lib/backup')
    startBackupSchedule()
  }
}
