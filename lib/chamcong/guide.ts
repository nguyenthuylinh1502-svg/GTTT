// Hướng dẫn chấm công GP: cách làm, máy lấy dữ liệu từ đâu, quy tắc đang dùng, cách kiểm tra lại.
// Dùng chung cho trang web và sheet "Hướng dẫn" của file kiểm tra call — sửa ở đây là cả hai cùng đổi.
import { RULE_CHANGE_LABEL, parseScope, scopeLabel, valueLabel, type RuleChange } from './ruleChanges'

export interface GuideSection { title: string; items: string[] }

type R = { amLatest: string; pmFrom: string; pmTo: string; minCallsDay: number; minCallsSat: number; minCallsSpecial: number; roleplayCalls: number; countExpired: boolean; minCallsAffectsWork: boolean; newHireOfficeDays: number }

const dmy = (ymd: string) => ymd.split('-').reverse().join('/')

/** Mô tả 1 quy tắc bổ sung: "Từ 15/01/2027 (Tỉnh Hà Nội): Sáng: check trước = 09:00 — ghi chú" */
export function describeChange(c: RuleChange): string {
  const what = c.key === 'holiday' || c.key === 'meetingDay' ? `${RULE_CHANGE_LABEL[c.key]}: ${Number(c.value) > 1 ? `${c.value} ngày liền` : '1 ngày'}`
    : c.key === 'note' ? 'Quy tắc khác (máy chưa tự áp dụng — ô bị ảnh hưởng sửa tay)'
    : `${RULE_CHANGE_LABEL[c.key] ?? c.key} = ${valueLabel(c)}`
  const scope = parseScope(c.scope).t === 'all' ? '' : ` (${scopeLabel(c.scope)})`
  return `Từ ${dmy(c.from)}${scope}: ${what}${c.note ? ` — ${c.note}` : ''}`
}

export function guideSections(r: R, changes: RuleChange[] = []): GuideSection[] {
  return [
    {
      title: 'Cách làm (4 bước)',
      items: [
        'Chọn tháng cần chấm.',
        'Mục 1 — tải đủ file đầu vào (kéo thả, máy tự nhận loại file). Tải lại file mới cùng loại thì máy dùng bản mới. Call chi tiết: dán link Google Sheet 1 lần là đủ — dữ liệu tự cập nhật, bảng tự tính lại. Mới có call chi tiết vẫn ra bảng SƠ BỘ (xét giờ check, số call); thêm call team, nghỉ phép, KQ GP, thông tin nhân sự thì chặt hơn.',
        'Bấm "Tính lại": máy chấm từng ô. Ô có dấu ⚠ là ô máy không chắc — cần người xem.',
        'Bấm vào ô để xem lý do và danh sách call trong ngày; sửa tay nếu cần (ghi lý do) → Duyệt → Xuất Excel. Xuất thêm "File kiểm tra call" để người khác đối chiếu.',
      ],
    },
    {
      title: 'Máy lấy dữ liệu từ đâu',
      items: [
        'Call chi tiết (Báo cáo call nhân viên): mỗi dòng là 1 call — mã NV, giờ check in, tên tổ chức, trạng thái duyệt, ghi chú. Chỉ tính call "Đã duyệt".',
        'Phân loại call: KH = khách hàng; VP = tên / mã tổ chức là văn phòng; NR = khách hàng nhà riêng; "Không tính" = ghi chú di chuyển / thể thao / bếp ăn. Khi có quy tắc "Call Khách hàng khai phá không tính": call ở tổ chức "Khách hàng khai phá" ghi "KH khai phá" và không tính (không xét giờ, không đếm số call).',
        'Call team / chấm công app (TCKH): nền sáng / chiều / nghỉ từng ngày và ngày lễ của nhóm.',
        'Đăng ký lịch làm việc: đơn nghỉ Đã duyệt / Đã chỉnh sửa — phép (P), việc riêng (R), không lương (Ro), ốm (Ô), thai sản (TS), nghỉ việc, đi học / công tác.',
        'Note nhân sự: nhân viên mới (ngày nhận việc), thử việc lại, thai sản, lên chính thức, nghỉ việc.',
        'KQ GP: lịch họp nhóm (buổi sáng / chiều / cả ngày), điểm danh đào tạo thứ 7, roleplay.',
        'Thông tin nhân sự: tình trạng (chính thức / thử việc), tỉnh. Bảng chấm công tháng trước: danh sách, thứ tự nhân viên, phép tồn.',
      ],
    },
    {
      title: 'Quy tắc chấm',
      items: [
        `Buổi sáng có công khi có ít nhất 1 call được tính check trước ${r.amLatest}; buổi chiều khi có ít nhất 1 call trong ${r.pmFrom}–${r.pmTo}. Thứ 7 chỉ xét buổi sáng (x/2).`,
        'Áp dụng cho tất cả, kể cả quản lý. Ngày họp nhóm / đào tạo / giao ban vẫn xét giờ như thường, chỉ khác số call cần.',
        `Số call cần: ngày thường ${r.minCallsDay}, thứ 7 ${r.minCallsSat}, ngày họp / đào tạo / giao ban ${r.minCallsSpecial}, quản lý 1; làm 1 buổi thì cần nửa số call; 1 roleplay = ${r.roleplayCalls} call. ${r.minCallsAffectsWork ? 'Thiếu call thì trừ buổi ít call hơn.' : 'Thiếu call máy KHÔNG tự trừ — chỉ đánh ⚠.'}`,
        'Trạng thái call được tính: "Đã duyệt" (báo cáo call), "Đã đánh giá" (Google Sheet); "Đã hoàn thành" (QL chưa đánh giá) tạm tính và ghi chú ở ô. "Đã hủy" / "Bị hủy" không tính.',
        r.countExpired ? 'Call "Hết hạn duyệt" / "Duyệt chậm-Hủy" vẫn được tính.' : 'Call "Hết hạn duyệt" / "Duyệt chậm-Hủy" không tính — đánh ⚠; quản lý đã duyệt ngoài thì sửa tay ô đó.',
        'Tháng đang chạy: chỉ chấm tới ngày đã có call, các ngày sau để trống (tự điền khi có dữ liệu); ô hôm nay có thể còn đổi.',
        `Lý do ô Ro chia 5 nhóm: Không có call (cả buổi không có call) · Sai giờ check (sáng sau ${r.amLatest}, chiều không có call trong ${r.pmFrom}–${r.pmTo}) · Call không được tính (bị hủy, quá hạn duyệt, khách hàng khai phá, di chuyển / thể thao / bếp ăn) · Nghỉ (đơn nghỉ, call team ghi nghỉ, lễ khi thử việc) · Khác (đào tạo T7 không đạt…). NV không đưa vào bảng chia 3 nhóm: Không có call · Thực tập sinh (mã TTS) · Đã nghỉ việc.`,
        `Call VP / nhà riêng: máy gắn lý do giống cột "Loại call" khi chấm tay — họp nhóm, ĐT đạt (đào tạo T7), RPL (roleplay), Giao ban (VP sáng thứ 2), SS (quản lý), NV mới (${r.newHireOfficeDays} ngày đầu). Không thấy lý do thì ghi "chưa rõ lý do": vẫn tính, xem lại ở file kiểm tra (khám sức khỏe, công tác…).`,
        'Đơn nghỉ theo buổi; nghỉ phép khi thử việc → Ro. Ngày lễ: chính thức L, thử việc Ro (lễ cố định 1/1, 30/4, 1/5, 2/9, 24/11 + lễ trong call team + lễ nhập ở quy tắc).',
        'Nhân viên mới tính từ ngày đầu có call; nghỉ việc / chưa vào làm tô xám; thai sản TS đến ngày đi làm lại đều đặn.',
        'NV không có call nào trong tháng (trừ đang thai sản / có đơn nghỉ / call team ghi có làm) → không đưa vào bảng; tên hiện ở dòng cảnh báo "Không đưa vào bảng…". Thực tập sinh (mã NV bắt đầu TTS) không chấm.',
        ...(changes.length ? changes.map(c => 'Quy tắc bổ sung — ' + describeChange(c)) : ['Chưa có quy tắc bổ sung nào (thêm ở mục Quy tắc → "Quy tắc bổ sung có ngày hiệu lực").']),
      ],
    },
    {
      title: 'Kiểm tra lại thế nào',
      items: [
        'Trên web: bấm vào ô → xem máy chấm vì sao và từng call trong ngày (giờ, loại call, đạt giờ hay không, có được tính không).',
        'File kiểm tra call — sheet "Call tổng": mọi call trong tháng. Lọc "Trạng thái check" = Đạt và "Được tính" = Có → chính là các call làm buổi đó có công.',
        'Sheet "Check theo giờ": đếm call đạt giờ theo nhân viên × buổi × ngày (giống pivot chấm tay). Ô trống / 0 = buổi đó không có check đúng giờ → Ro.',
        'Sheet "Số call": đếm call được tính theo nhân viên × buổi × ngày (đối chiếu thiếu call). Sheet "Công theo ngày": máy chấm, ô sau khi sửa tay và lý do của từng ô.',
      ],
    },
    {
      title: 'Email & phản hồi nhân viên',
      items: [
        'Kết nối Gmail (admin, làm 1 lần): tạo mật khẩu ứng dụng tại myaccount.google.com/apppasswords → "Cài đặt email" → dán 16 chữ → bấm "Lưu & kết nối". Thấy 2 dòng ✅ là web tự chạy.',
        'Danh bạ email lấy từ file Thông tin nhân sự (cột "Mã NV" + "Mail", sheet nào cũng được); thiếu thì nhập tay ở tab Danh bạ email.',
        'Tab "Gửi bảng công cho NV": chọn NGÀY + GIỜ hạn phản hồi & chốt công → xem trước → gửi. Mỗi người chỉ nhận bảng công của chính mình (tổng công, lịch từng ngày, ngày chưa đủ công + lý do) kèm 2 nút "✅ Xác nhận đúng" / "❌ Không xác nhận".',
        'NV bấm nút → điện thoại / Gmail mở sẵn thư trả lời: xác nhận thì bấm Gửi; không xác nhận thì ghi NGÀY + BUỔI + LÝ DO rồi Gửi. Cột "Phản hồi" cho biết ai đã xác nhận, ai không, ai chưa trả lời / quá hạn; nút "Nhắc NV chưa phản hồi" gửi lại cho những người đó.',
        'Web tự đọc hộp thư 5 phút/lần (hoặc bấm "Kiểm tra hộp thư ngay"): thư "Không xác nhận" hiện ở tab Phản hồi với ngày + lý do máy lọc sẵn, ô ngày đó trên bảng có chấm xanh; cạnh tên NV có dấu ✅ đã xác nhận / ❌ không xác nhận. Gửi lại bảng công thì NV phải xác nhận lại.',
        'Bấm ngày trong phản hồi → mở ô công, xem call + nội dung thư → sửa ô (lý do tự điền "Theo phản hồi email") → chọn trạng thái "Đã sửa công" hoặc "Giữ nguyên" và ghi chú.',
      ],
    },
  ]
}
