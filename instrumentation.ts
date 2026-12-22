// Chạy 1 lần khi server khởi động: bật lịch sao lưu tự động hằng ngày + lịch đọc hộp thư phản hồi chấm công + lịch lấy call từ Google Sheet
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startBackupSchedule } = await import('@/lib/backup')
    startBackupSchedule()
    // Đọc hộp thư phản hồi chấm công 5 phút / lần (chỉ chạy khi admin đã cài Gmail và bật)
    const { startMailSchedule } = await import('@/lib/chamcong/mailing')
    startMailSchedule()
    // Call chi tiết từ link Google Sheet: tự lấy lại mỗi 3 giờ (6h–22h) cho tháng này + tháng trước chưa duyệt
    const { startSheetSchedule } = await import('@/lib/chamcong/sheetSync')
    startSheetSchedule()
  }
}
