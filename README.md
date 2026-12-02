# Quản lý Hợp đồng & Biểu mẫu (Mẫu 08A · BBNT)

Ứng dụng Next.js + Prisma (SQLite) cho bộ phận công nợ:

**Khách hàng → Hợp đồng → Phụ lục danh mục (đơn giá, ĐVT) + Phụ lục sửa đổi → Hóa đơn từ file Sale → Mẫu 08A (theo tháng) & Biên bản bàn giao – nghiệm thu (theo ngày hoặc tháng).**

## Chức năng chính

| Phần | Mô tả |
|---|---|
| Đăng nhập & phân quyền | Tên đăng nhập = số điện thoại, mật khẩu ban đầu = số điện thoại. Lần đầu chạy: tạo tài khoản admin. Admin tạo tài khoản con, phân quyền từng chức năng (không / chỉ xem / xem & sửa). Luôn giữ ≥ 1 admin. Ai cũng tự đổi được mật khẩu. |
| Hợp đồng & phụ lục | Tải file **.docx hoặc .pdf** → tự đọc số, ngày ký, giá trị, thông tin bên mua, bảng danh mục hàng hóa → người dùng kiểm tra rồi lưu. PDF scan (ảnh) không đọc được chữ → nhập tay. |
| Dữ liệu Sale | Tải Excel → tự nhận cột theo tiêu đề, nhóm theo số hóa đơn. **Số lượng lấy từ Sale**; tên hàng, ĐVT, đơn giá lấy từ danh mục phụ lục. Báo lệch tiền / dòng không khớp. |
| Mẫu 08A | Mục 4: căn cứ HĐ + các phụ lục, giá trị đã ký và sau điều chỉnh. Mục 5: BBNT theo ngày / tháng (cài đặt từng viện), bảng theo hóa đơn. Mục 6: lũy kế theo quy tắc File Note. Mục 8 = tổng hóa đơn. |
| BBNT | Căn cứ HĐ, phụ lục, hóa đơn GTGT; bên mua theo HĐ + phụ lục gần nhất; bảng hàng; tổng bằng chữ. |
| Trang ký | Ngắt trang cứng: 08A trang ký bắt đầu từ Mục 8; BBNT trang ký bắt đầu từ dòng “Tổng” → sai thông tin phía trên chỉ in lại trang đầu, không phải ký lại. |
| Lề | Mọi file xuất: trái 1.18″ (3 cm), trên/phải/dưới 0.79″ (2 cm) — ép cả với mẫu riêng. |
| Mẫu riêng | Tải mẫu gốc (Word có thẻ `{so_hop_dong}`…), sửa câu chữ cho từng viện, tải lên lại. |
| Kho file | File đã sinh lưu bất biến kèm dữ liệu; xóa file Sale gốc không ảnh hưởng; sinh lại không ghi đè. |

## Cài đặt & chạy

Yêu cầu Node.js ≥ 18.

```bash
npm install
cp .env.example .env          # rồi điền AUTH_SECRET (chuỗi ngẫu nhiên ≥ 32 ký tự)
npx prisma db push            # tạo database SQLite
npm run db:seed               # (tuỳ chọn) dữ liệu mẫu tên giả
npm run build && npm start    # → http://localhost:3000
```

Lần đầu mở app: nhập số điện thoại để tạo tài khoản admin, rồi đăng nhập với mật khẩu = số điện thoại đó.

## Cấu trúc

```
prisma/schema.prisma        Mô hình dữ liệu
lib/auth.ts, session.ts     Đăng nhập (cookie ký HS256), kiểm tra quyền trong mọi API
lib/permissions.ts          Danh sách chức năng phân quyền
lib/parse/contractParser.ts Đọc HĐ / phụ lục (.docx, .pdf)
lib/parse/saleParser.ts     Đọc Excel Sale
lib/docs/builtinTemplates.ts Mẫu gốc 08A / BBNT (có thẻ, ngắt trang ký)
lib/docs/data.ts            Tính dữ liệu: bên mua theo phụ lục, lũy kế, bảng hàng
lib/docs/render.ts          Điền mẫu (docxtemplater) + ép lề
lib/docs/tags.ts            Bảng thẻ cho mẫu riêng
app/(app)/…                 Giao diện; app/api/… API
storage/                    File tải lên & file đã sinh (không đưa lên git)
```
