# Medical Contract Manager 🏥

Hệ thống quản lý vòng đời hợp đồng y tế và tự động sinh **Mẫu 08A** / **Biên bản nghiệm thu/Bàn giao (BBNT/BBBG)** dạng file `.docx` chuẩn in ấn.

---

## 🏗️ Kiến trúc phân cấp dữ liệu

```
Năm (Year)
 └── Tỉnh/Thành phố (Province)
      └── Bệnh viện / Khách hàng (Hospital)
           ├── Gói thầu (TenderPackage)
           │    ├── Hợp đồng (Contract) ← LƯU VẾT VĨNH VIỄN
           │    │    └── Phụ lục (Appendix) ← LƯU VẾT VĨNH VIỄN
           │    └── Quy tắc (NoteRule) ← liên kết
           ├── Dữ liệu Sale (SaleBatch) ← CÓ THỂ XÓA FILE GỐC
           │    └── SaleItem
           └── Snapshot kết quả (GeneratedDocumentSnapshot) ← VĨNH VIỄN
                → Độc lập hoàn toàn với SaleBatch
```

---

## 🚀 Cài đặt & Chạy

### Yêu cầu
- Node.js >= 18
- npm hoặc yarn

### Các bước

```bash
# 1. Giải nén và vào thư mục
unzip medical-cm.zip && cd medical-cm

# 2. Cài dependencies
npm install

# 3. Khởi tạo database SQLite
npx prisma db push

# 4. Seed dữ liệu mẫu (BV Bạch Mai + HĐ + Sale T3/2026)
npm run db:seed

# 5. Chạy ứng dụng
npm run dev
# → http://localhost:3000
```

### Chuyển sang PostgreSQL (production)
```bash
# Sửa prisma/schema.prisma:
# provider = "postgresql"

# Sửa .env:
DATABASE_URL="postgresql://user:pass@localhost:5432/medical_cm"

# Migrate
npx prisma migrate dev
```

---

## 📁 Cấu trúc thư mục

```
medical-contract-manager/
├── prisma/
│   ├── schema.prisma          # 8 bảng đầy đủ quan hệ
│   └── seed.ts                # Dữ liệu mẫu BV Bạch Mai
├── lib/
│   ├── prisma.ts              # Singleton Prisma client
│   ├── utils.ts
│   └── engines/
│       ├── contractMerger.ts  # Hợp nhất HĐ + PL mới nhất
│       ├── ruleEngine.ts      # Giải quyết NoteRule → tính lũy kế Mục 6
│       ├── docxBuilder.ts     # Xuất .docx chuẩn lề A4
│       ├── snapshotManager.ts # Quản lý Snapshot bất biến + cây thư mục
│       └── generateOrchestrator.ts  # Điều phối toàn bộ luồng sinh mẫu
├── app/
│   ├── layout.tsx
│   ├── page.tsx               # Dashboard
│   ├── hospitals/page.tsx     # Quản lý BV, Tỉnh, Năm
│   ├── contracts/page.tsx     # Hợp đồng & Phụ lục
│   ├── sale-batches/page.tsx  # Upload dữ liệu Sale + xóa mềm
│   ├── generate/page.tsx      # Workflow sinh biểu mẫu 3 bước
│   ├── explorer/page.tsx      # Kho kết quả dạng cây thư mục
│   ├── note-rules/page.tsx    # Quy tắc nghiệp vụ từ File Note
│   └── api/                   # 15+ REST API endpoints
└── components/
    └── Sidebar.tsx
```

---

## 🔧 Lề chuẩn xuất .docx

| Vị trí   | Inch   | Twips (dxa) |
|----------|--------|-------------|
| Trái     | 1.18"  | 1701        |
| Phải     | 0.79"  | 1138        |
| Trên     | 0.79"  | 1138        |
| Dưới     | 0.79"  | 1138        |

---

## 📋 Quy tắc lũy kế Mục 6 (NoteRule)

| Mode                   | Ý nghĩa                                      |
|------------------------|----------------------------------------------|
| `PREVIOUS_ONLY`        | Lũy kế = tổng CÁC KỲ TRƯỚC (không gồm kỳ này) |
| `INCLUDE_CURRENT`      | Lũy kế = tổng KỂ CẢ KỲ NÀY (mặc định)       |
| `BY_PAYMENT_RECEIVED`  | Lũy kế = tiền đã về TK thực tế              |
| `NONE`                 | Không tính lũy kế                            |

**Độ ưu tiên rule:** Gói thầu cụ thể > Bệnh viện > Toàn hệ thống (priority số cao = ưu tiên cao hơn)

---

## 🛡️ Cơ chế Snapshot bất biến

```
1. Upload file Sale Excel → SaleBatch + SaleItems
2. Chạy sinh biểu mẫu → Snapshot lưu toàn bộ:
   - Dữ liệu HĐ + PL TẠI THỜI ĐIỂM TẠO (contractSnapshot JSON)
   - Quy tắc đã áp dụng (ruleSnapshot JSON)  
   - Input data đầy đủ (inputDataJson)
   - File .docx vật lý trong /storage/[HospitalShortName]/[folder]/
3. Xóa file Sale gốc → SaleBatch.isFileDeleted = true
   ✓ SaleItems giữ nguyên trong DB
   ✓ Snapshot không bị ảnh hưởng (saleBatchId → SetNull khi delete)
   ✓ File .docx trong /storage/ vẫn có thể tải xuống
```

---

## 📂 Cây thư mục output (Output Explorer)

```
BachMai/
├── MAU08A/
│   └── 2026/
│       ├── 08a T3.26.docx
│       ├── 08a T4.26.docx
│       └── 08a T7.26.docx
└── BBNT/
    └── 2026/
        ├── BBBG 13.3.26.docx
        ├── BBBG 29.7.26.docx
        └── BBNT 27.10.26.docx
```

---

## 📦 Stack

| Thư viện        | Phiên bản | Vai trò                           |
|-----------------|-----------|-----------------------------------|
| Next.js         | 14.1      | Framework full-stack App Router   |
| TypeScript      | 5.x       | Type safety toàn bộ               |
| Prisma          | 5.10      | ORM + SQLite/PostgreSQL           |
| `docx`          | 8.5       | Xuất file .docx chuẩn Word        |
| `xlsx`          | 0.18      | Đọc file Excel dữ liệu Sale       |
| Tailwind CSS    | 3.4       | Styling                           |
| Lucide React    | 0.330     | Icons                             |
