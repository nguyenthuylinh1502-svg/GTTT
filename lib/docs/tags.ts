// Danh sách thẻ dùng trong mẫu Word. Mẫu riêng của từng viện dùng đúng các thẻ này.
export const COMMON_TAGS: [string, string][] = [
  ['{ten_benh_vien}', 'Tên đơn vị sử dụng ngân sách / bên mua'],
  ['{ma_don_vi}', 'Mã đơn vị sử dụng ngân sách'],
  ['{ma_nguon}', 'Mã nguồn'],
  ['{ma_ctmtqg}', 'Mã CTMTQG, Dự án ODA'],
  ['{loai_hop_dong}', 'Loại hợp đồng, VD "Hợp đồng kinh tế"'],
  ['{so_hop_dong}', 'Số hợp đồng'],
  ['{ngay_hop_dong}', 'Ngày ký HĐ dạng 27/02/2026'],
  ['{ngay_hop_dong_chu}', 'Ngày ký HĐ dạng "ngày 27 tháng 02 năm 2026"'],
  ['{gia_tri_hop_dong}', 'Giá trị hợp đồng đã ký'],
  ['{gia_tri_hien_hanh}', 'Giá trị HĐ sau phụ lục gần nhất'],
  ['{#co_dieu_chinh}…{/co_dieu_chinh}', 'Chỉ hiện khi phụ lục làm thay đổi giá trị HĐ'],
  ['{#phu_luc}…{/phu_luc}', 'Lặp theo từng phụ lục sửa đổi; bên trong dùng {so}, {ngay}, {ngay_chu}, {gia_tri_moi}'],
  ['{ben_mua_ten} / {ben_mua_ten_hoa}', 'Tên bên mua (thường / IN HOA) — theo HĐ + phụ lục gần nhất'],
  ['{ben_mua_mst} {ben_mua_dia_chi} {ben_mua_tai_khoan}', 'MST, địa chỉ, tài khoản bên mua'],
  ['{ben_mua_xung_ho} {ben_mua_dai_dien} {ben_mua_chuc_vu}', 'Ông/Bà, người đại diện, chức vụ bên mua'],
  ['{ben_ban_ten} / {ben_ban_ten_hoa}', 'Tên công ty mình'],
  ['{ben_ban_dia_chi} {ben_ban_dien_thoai} {ben_ban_email} {ben_ban_tai_khoan} {ben_ban_mst}', 'Thông tin công ty mình'],
  ['{ben_ban_xung_ho} {ben_ban_dai_dien} {ben_ban_chuc_vu} {ben_ban_chuc_vu_ky}', 'Đại diện công ty mình; chức vụ ký (viết tắt)'],
]

export const TAGS_08A: [string, string][] = [
  ['{ky}', 'Kỳ thanh toán, VD "tháng 03/2026"'],
  ['{can_cu_bbnt}', 'Mục 5: "ngày 13/03/2026" (BBNT theo ngày) hoặc "tháng 03/2026" (theo tháng)'],
  ['{#hoa_don}…{/hoa_don}', 'Lặp dòng bảng Mục 5; bên trong: {stt} {noi_dung} {dvt} {so_luong} {don_gia} {thanh_tien}'],
  ['{tong_so}', 'Tổng số bảng Mục 5 (= Mục 8)'],
  ['{luy_ke_truoc} {luy_ke_tam_ung} {luy_ke_truc_tiep}', 'Mục 6 — lũy kế theo quy tắc của viện'],
  ['{du_tam_ung}', 'Mục 7 — số dư tạm ứng'],
  ['{de_nghi} {de_nghi_tam_ung} {de_nghi_truc_tiep}', 'Mục 8 — đề nghị thanh toán kỳ này'],
  ['{bang_chu}', 'Số đề nghị thanh toán bằng chữ'],
]

export const TAGS_BBNT: [string, string][] = [
  ['{ngay_bbnt}', 'Ngày lập biên bản 13/03/2026'],
  ['{ngay_bbnt_chu}', '"ngày 13 tháng 03 năm 2026"'],
  ['{hoa_don_can_cu}', 'Danh sách hóa đơn: "14598 ngày 13/03/2026"'],
  ['{#hang}…{/hang}', 'Lặp dòng hàng; bên trong: {stt} {ma} {ten} {quy_cach} {dvt} {so_luong} {don_gia} {thanh_tien}'],
  ['{tong}', 'Tổng tiền'],
  ['{bang_chu}', 'Tổng tiền bằng chữ'],
  ['{so_ban} {moi_ben_giu}', 'Số bản lập, số bản mỗi bên giữ (04 / 02)'],
]
