// Sao lưu toàn bộ dữ liệu app (database + file đã tải lên/đã sinh) thành 1 file .zip.
// Thư mục sao lưu mặc định: ../Sao luu du lieu (cạnh thư mục code, SynologyDrive tự đồng bộ lên NAS, không bị đẩy lên GitHub).
import fs from 'fs'
import path from 'path'
import PizZip from 'pizzip'
import { prisma } from '@/lib/prisma'
import { STORAGE_ROOT } from '@/lib/storage'

export const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), '..', 'Sao luu du lieu'))
const KEEP = Number(process.env.BACKUP_KEEP || 30)
const NAME_RE = /^medical-cm_\d{4}-\d{2}-\d{2}_\d{6}(-\d+)?(_[a-z-]+)?\.zip$/

export function dbFile() {
  const url = process.env.DATABASE_URL ?? ''
  if (!url.startsWith('file:')) throw new Error('Sao lưu tự động hiện chỉ hỗ trợ SQLite (DATABASE_URL="file:...")')
  const p = url.slice(5)
  return path.isAbsolute(p) ? p : path.resolve(process.cwd(), 'prisma', p)
}

const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`

function walk(dir: string, base = dir, out: string[] = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, base, out)
    else if (e.isFile()) out.push(path.relative(base, p))
  }
  return out
}

export type BackupInfo = { name: string; size: number; createdAt: string; reason: string }

export function listBackups(): BackupInfo[] {
  if (!fs.existsSync(BACKUP_DIR)) return []
  return fs.readdirSync(BACKUP_DIR)
    .filter(n => NAME_RE.test(n))
    .map(n => {
      const st = fs.statSync(path.join(BACKUP_DIR, n))
      const reason = n.match(/_([a-z-]+)\.zip$/)?.[1] ?? 'tay'
      return { name: n, size: st.size, createdAt: st.mtime.toISOString(), reason }
    })
    .sort((a, b) => b.name.localeCompare(a.name))
}

export function backupPath(name: string) {
  if (!NAME_RE.test(name)) throw new Error('Tên file sao lưu không hợp lệ')
  return path.join(BACKUP_DIR, name)
}

let running: Promise<BackupInfo> | null = null

/** Tạo 1 bản sao lưu. reason: tay | tu-dong | truoc-khoi-phuc | truoc-nhap */
export async function createBackup(reason = 'tay'): Promise<BackupInfo> {
  if (running) return running
  running = (async () => {
    fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 })
    const tmp = path.join(BACKUP_DIR, `.tmp-${process.pid}-${Date.now()}.db`)
    try {
      // Chụp DB nhất quán kể cả khi app đang ghi
      await prisma.$executeRawUnsafe(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`)
      const zip = new PizZip()
      zip.file('database.db', fs.readFileSync(tmp))
      for (const rel of walk(STORAGE_ROOT)) zip.file('storage/' + rel.split(path.sep).join('/'), fs.readFileSync(path.join(STORAGE_ROOT, rel)))
      const counts = {
        hospitals: await prisma.hospital.count(), contracts: await prisma.contract.count(), invoices: await prisma.invoice.count(),
        payments: await prisma.payment.count(), documents: await prisma.generatedDocument.count().catch(() => 0),
      }
      zip.file('thong-tin.json', JSON.stringify({ createdAt: new Date().toISOString(), reason, counts }, null, 2))
      const st = stamp()
      const mk = (i: number) => `medical-cm_${st}${i ? '-' + i : ''}${reason === 'tay' ? '' : '_' + reason}.zip`
      let i = 0
      while (fs.existsSync(path.join(BACKUP_DIR, mk(i)))) i++
      const name = mk(i)
      fs.writeFileSync(path.join(BACKUP_DIR, name), zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }), { mode: 0o600 }) // chỉ chủ máy đọc được
      for (const old of listBackups().slice(KEEP)) fs.rmSync(path.join(BACKUP_DIR, old.name), { force: true })
      return listBackups().find(b => b.name === name)!
    } finally {
      fs.rmSync(tmp, { force: true })
      running = null
    }
  })()
  return running
}

/** Sao lưu nếu bản gần nhất cũ hơn maxAgeHours (dùng cho lịch tự động và trước khi nhập dữ liệu). */
export async function backupIfStale(maxAgeHours: number, reason = 'tu-dong') {
  const last = listBackups()[0]
  if (last && Date.now() - new Date(last.createdAt).getTime() < maxAgeHours * 3600_000) return null
  return createBackup(reason)
}

/** Khôi phục từ 1 file .zip sao lưu: tự sao lưu hiện trạng trước, rồi thay DB + thư mục file. */
export async function restoreBackup(buf: Buffer) {
  let zip: PizZip
  try { zip = new PizZip(buf) } catch { throw new Error('File không phải bản sao lưu (.zip) của app') }
  const db = zip.file('database.db')
  if (!db) throw new Error('File .zip này không có database.db — không phải bản sao lưu của app')
  const dbBuf = db.asNodeBuffer()
  if (dbBuf.subarray(0, 15).toString() !== 'SQLite format 3') throw new Error('database.db trong file bị hỏng')
  const before = await createBackup('truoc-khoi-phuc')

  // Thư mục file: giải nén ra chỗ tạm rồi đổi chỗ
  const newDir = STORAGE_ROOT + `.restore-${Date.now()}`
  for (const [name, f] of Object.entries(zip.files)) {
    if (f.dir || !name.startsWith('storage/')) continue
    const rel = path.normalize(name.slice('storage/'.length))
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    const out = path.join(newDir, rel)
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, f.asNodeBuffer())
  }
  fs.mkdirSync(newDir, { recursive: true })
  const oldDir = STORAGE_ROOT + `.old-${Date.now()}`
  if (fs.existsSync(STORAGE_ROOT)) fs.renameSync(STORAGE_ROOT, oldDir)
  fs.renameSync(newDir, STORAGE_ROOT)
  fs.rmSync(oldDir, { recursive: true, force: true })

  // Database: ngắt kết nối, ghi đè, Prisma tự kết nối lại ở truy vấn sau
  await prisma.$disconnect()
  const file = dbFile()
  for (const ext of ['-journal', '-wal', '-shm']) fs.rmSync(file + ext, { force: true })
  fs.writeFileSync(file, dbBuf)
  await prisma.$connect()
  let info: unknown = null
  try { info = JSON.parse(zip.file('thong-tin.json')?.asText() ?? 'null') } catch {}
  return { before: before.name, info }
}

/** Chạy nền trong server: kiểm tra mỗi giờ, quá 24h chưa có bản sao lưu thì tạo. */
export function startBackupSchedule() {
  const g = globalThis as { __backupTimer?: NodeJS.Timeout }
  if (g.__backupTimer || process.env.BACKUP_DISABLED === '1') return
  const tick = () => backupIfStale(24).then(b => b && console.log('[sao lưu] đã tạo', b.name)).catch(e => console.error('[sao lưu] lỗi', e))
  setTimeout(tick, 15_000)
  g.__backupTimer = setInterval(tick, 3600_000)
}
