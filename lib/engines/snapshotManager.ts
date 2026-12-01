/**
 * snapshotManager.ts
 * Lưu kết quả sinh biểu mẫu thành Snapshot bất biến:
 * - Độc lập hoàn toàn với SaleBatch (SaleBatch xóa → Snapshot vẫn tồn tại)
 * - Lưu toàn bộ dữ liệu đầu vào dưới dạng JSON tại thời điểm tạo
 * - Đặt tên file theo chuẩn: "08a T3.26.docx", "BBBG 13.3.26.docx"
 * - Tổ chức thư mục ảo: "[HospitalShortName]/BBNT/[year]"
 */

import { prisma } from '@/lib/prisma'
import path from 'path'
import fs from 'fs/promises'
import { formatDateShort } from './contractMerger'
import type { MergedContractInfo } from './contractMerger'
import type { ResolvedRules }       from './ruleEngine'
import type { CumulativeResult }    from './ruleEngine'

// ─── Đặt tên file chuẩn ──────────────────────────────────────────────────────

export type DocumentType = 'MAU_08A' | 'BBNT' | 'BBBG'

export function buildFileName(type: DocumentType, date: Date, suffix?: string): string {
  const d = date
  const y = String(d.getFullYear()).slice(-2)  // 2026 → "26"
  const m = d.getMonth() + 1

  switch (type) {
    case 'MAU_08A':
      // "08a T3.26.docx"
      return `08a T${m}.${y}.docx`
    case 'BBNT':
      // "BBNT 13.3.26.docx" (nếu theo ngày) hoặc "BBNT T3.26.docx" (theo tháng)
      return suffix === 'monthly'
        ? `BBNT T${m}.${y}.docx`
        : `BBNT ${d.getDate()}.${m}.${y}.docx`
    case 'BBBG':
      // "BBBG 13.3.26.docx"
      return suffix === 'monthly'
        ? `BBBG T${m}.${y}.docx`
        : `BBBG ${d.getDate()}.${m}.${y}.docx`
  }
}

/**
 * Xây dựng đường dẫn thư mục ảo theo chuẩn:
 * "[HospitalShortName]/BBNT/[year]"
 */
export function buildFolderPath(
  hospitalShortName: string,
  year: number,
  type: DocumentType
): string {
  const folder = type === 'MAU_08A' ? 'MAU08A' : 'BBNT'
  return `${hospitalShortName}/${folder}/${year}`
}

// ─── Lưu file vật lý ─────────────────────────────────────────────────────────

const STORAGE_BASE = process.env.LOCAL_STORAGE_PATH ?? './storage'

export async function saveFileLocally(
  folderPath: string,
  fileName:   string,
  buffer:     Buffer
): Promise<string> {
  const dir  = path.join(STORAGE_BASE, folderPath)
  await fs.mkdir(dir, { recursive: true })
  const full = path.join(dir, fileName)
  await fs.writeFile(full, buffer)
  // Return public URL relative path
  return `/api/files/${folderPath}/${fileName}`
}

export async function readFileLocally(relUrl: string): Promise<Buffer> {
  // relUrl: "/api/files/BachMai/BBNT/2026/BBBG 13.3.26.docx"
  const fileKey = relUrl.replace('/api/files/', '')
  const full    = path.join(STORAGE_BASE, fileKey)
  return fs.readFile(full)
}

// ─── Tạo và lưu Snapshot ─────────────────────────────────────────────────────

export interface CreateSnapshotInput {
  hospitalId:        number
  hospitalShortName: string
  saleBatchId?:      number
  documentType:      DocumentType
  documentDate:      Date
  documentMonth?:    number
  documentYear?:     number
  contractInfo:      MergedContractInfo
  rules:             ResolvedRules
  cumulative?:       CumulativeResult
  inputData:         Record<string, unknown>
  fileBuffer:        Buffer
  createdBy?:        string
}

export async function createSnapshot(input: CreateSnapshotInput): Promise<{
  id:          number
  fileName:    string
  folderPath:  string
  fileUrl:     string
}> {
  const year       = input.documentYear ?? input.documentDate.getFullYear()
  const fileName   = buildFileName(input.documentType, input.documentDate)
  const folderPath = buildFolderPath(input.hospitalShortName, year, input.documentType)

  // Lưu file vật lý
  const fileUrl = await saveFileLocally(folderPath, fileName, input.fileBuffer)

  // Lưu Snapshot vào DB — không phụ thuộc SaleBatch
  const snapshot = await prisma.generatedDocumentSnapshot.create({
    data: {
      hospitalId:       input.hospitalId,
      saleBatchId:      input.saleBatchId ?? null,
      documentType:     input.documentType,
      documentMonth:    input.documentMonth ?? (input.documentDate.getMonth() + 1),
      documentYear:     year,
      documentDate:     input.documentDate,
      fileName,
      folderPath,
      inputDataJson:    JSON.stringify(input.inputData),
      outputFileUrl:    fileUrl,
      outputFileKey:    `${folderPath}/${fileName}`,
      contractSnapshot: input.contractInfo.snapshotJson,
      appendixSnapshot: JSON.stringify(input.contractInfo.appendices),
      ruleSnapshot:     input.rules.ruleSnapshotJson,
      createdBy:        input.createdBy,
    },
  })

  return { id: snapshot.id, fileName, folderPath, fileUrl }
}

// ─── Liệt kê Snapshot theo cây thư mục ─────────────────────────────────────

export interface FolderNode {
  type:       'folder' | 'file'
  name:       string
  path:       string
  children?:  FolderNode[]
  // File metadata
  snapshotId?: number
  fileUrl?:    string
  createdAt?:  Date
  docType?:    DocumentType
}

export async function buildFolderTree(hospitalId: number): Promise<FolderNode[]> {
  const snapshots = await prisma.generatedDocumentSnapshot.findMany({
    where:   { hospitalId },
    orderBy: [{ documentYear: 'desc' }, { documentMonth: 'desc' }, { createdAt: 'desc' }],
    select:  {
      id: true, fileName: true, folderPath: true, fileUrl: true,
      documentType: true, documentYear: true, documentMonth: true, createdAt: true,
    },
  })

  // Xây dựng cây: folderPath → [files]
  const treeMap: Record<string, FolderNode[]> = {}

  for (const snap of snapshots) {
    if (!treeMap[snap.folderPath]) treeMap[snap.folderPath] = []
    treeMap[snap.folderPath].push({
      type:       'file',
      name:       snap.fileName,
      path:       `${snap.folderPath}/${snap.fileName}`,
      snapshotId: snap.id,
      fileUrl:    snap.fileUrl ?? undefined,
      createdAt:  snap.createdAt,
      docType:    snap.documentType as DocumentType,
    })
  }

  // Chuyển treeMap thành cây phân cấp thư mục
  const root: FolderNode[] = []
  const folderCache: Record<string, FolderNode> = {}

  const getOrCreateFolder = (folderPath: string): FolderNode => {
    if (folderCache[folderPath]) return folderCache[folderPath]
    const parts = folderPath.split('/')
    const name  = parts[parts.length - 1]
    const node: FolderNode = { type: 'folder', name, path: folderPath, children: [] }
    folderCache[folderPath] = node

    if (parts.length === 1) {
      root.push(node)
    } else {
      const parentPath   = parts.slice(0, -1).join('/')
      const parentFolder = getOrCreateFolder(parentPath)
      parentFolder.children!.push(node)
    }
    return node
  }

  for (const [folderPath, files] of Object.entries(treeMap)) {
    const folder = getOrCreateFolder(folderPath)
    folder.children!.push(...files)
  }

  return root
}
