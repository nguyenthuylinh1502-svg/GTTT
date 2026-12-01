'use client'
// app/explorer/page.tsx — Trình quản lý thư mục kết quả (Output Explorer)
import { useState, useEffect, useCallback } from 'react'
import {
  FolderOpen, Folder, FileText, Download, Eye,
  ChevronRight, ChevronDown, RefreshCw, Building2 as Hospital,
} from 'lucide-react'
import type { FolderNode } from '@/lib/engines/snapshotManager'

interface HospitalItem { id: number; name: string; shortName: string | null }

const FILE_ICONS: Record<string, { color: string; label: string }> = {
  MAU_08A:  { color: 'text-blue-500',   label: '08A' },
  BBNT:     { color: 'text-green-500',  label: 'BBNT'},
  BBBG:     { color: 'text-amber-500',  label: 'BBBG'},
}

function FolderTreeNode({ node, level = 0 }: { node: FolderNode; level?: number }) {
  const [expanded, setExpanded] = useState(level < 2)
  const isFolder = node.type === 'folder'
  const hasChild = isFolder && (node.children?.length ?? 0) > 0
  const fileInfo = node.docType ? FILE_ICONS[node.docType] : null

  return (
    <div>
      <div
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg cursor-pointer hover:bg-slate-100 group transition-colors ${
          isFolder ? '' : 'ml-4'
        }`}
        style={{ paddingLeft: `${level * 16 + 12}px` }}
        onClick={() => isFolder && setExpanded(!expanded)}
      >
        {/* Folder toggle arrow */}
        {isFolder && (
          <span className="w-4 h-4 flex items-center justify-center text-slate-400">
            {hasChild
              ? expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />
              : <span className="w-3" />
            }
          </span>
        )}

        {/* Icon */}
        {isFolder ? (
          expanded
            ? <FolderOpen size={16} className="text-amber-400 flex-shrink-0" />
            : <Folder     size={16} className="text-amber-400 flex-shrink-0" />
        ) : (
          <FileText size={16} className={`flex-shrink-0 ${fileInfo?.color ?? 'text-slate-400'}`} />
        )}

        {/* Name */}
        <span className={`flex-1 text-sm truncate ${isFolder ? 'font-medium text-slate-700' : 'text-slate-600'}`}>
          {node.name}
        </span>

        {/* File badge + actions */}
        {!isFolder && (
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {fileInfo && (
              <span className={`text-xs font-bold ${fileInfo.color}`}>{fileInfo.label}</span>
            )}
            {node.fileUrl && (
              <>
                <a href={node.fileUrl} download
                  className="p-1 rounded hover:bg-blue-100 text-slate-400 hover:text-blue-600 transition-colors"
                  title="Tải xuống .docx"
                  onClick={e => e.stopPropagation()}>
                  <Download size={13} />
                </a>
                <button
                  className="p-1 rounded hover:bg-green-100 text-slate-400 hover:text-green-600 transition-colors"
                  title="Xem trước"
                  onClick={e => { e.stopPropagation(); window.open(node.fileUrl, '_blank') }}>
                  <Eye size={13} />
                </button>
              </>
            )}
          </div>
        )}

        {/* Date */}
        {!isFolder && node.createdAt && (
          <span className="text-xs text-slate-300 flex-shrink-0">
            {new Date(node.createdAt).toLocaleDateString('vi-VN')}
          </span>
        )}
      </div>

      {/* Children */}
      {isFolder && expanded && node.children && (
        <div>
          {node.children.map((child, i) => (
            <FolderTreeNode key={i} node={child} level={level + 1} />
          ))}
          {node.children.length === 0 && (
            <p className="text-xs text-slate-300 italic"
              style={{ paddingLeft: `${(level + 1) * 16 + 12}px` }}>
              (trống)
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default function ExplorerPage() {
  const [hospitals,   setHospitals]  = useState<HospitalItem[]>([])
  const [selHospital, setSelH]       = useState<HospitalItem | null>(null)
  const [tree,        setTree]       = useState<FolderNode[]>([])
  const [loading,     setLoading]    = useState(false)

  useEffect(() => {
    fetch('/api/hospitals').then(r => r.json()).then(setHospitals)
  }, [])

  const loadTree = useCallback(async (hospital: HospitalItem) => {
    setLoading(true)
    const res  = await fetch(`/api/hospitals/${hospital.id}/folder-tree`)
    const data = await res.json()
    setTree(data)
    setLoading(false)
  }, [])

  useEffect(() => {
    if (selHospital) loadTree(selHospital)
  }, [selHospital, loadTree])

  return (
    <div className="p-8">
      <div className="mb-7 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FolderOpen size={24} className="text-amber-500" />
            Kho kết quả & Thư mục
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Toàn bộ file đã sinh — độc lập với file Sale gốc
          </p>
        </div>
        {selHospital && (
          <button className="btn-secondary" onClick={() => loadTree(selHospital)}>
            <RefreshCw size={14} />Làm mới
          </button>
        )}
      </div>

      <div className="flex gap-6">
        {/* Hospital list */}
        <div className="w-56 flex-shrink-0">
          <div className="card p-3">
            <p className="text-xs font-semibold text-slate-400 uppercase mb-2 px-1">Bệnh viện</p>
            <div className="space-y-0.5">
              {hospitals.map(h => (
                <button key={h.id}
                  onClick={() => setSelH(h)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors ${
                    selHospital?.id === h.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}>
                  <Hospital size={14} className="flex-shrink-0" />
                  <span className="truncate">{h.shortName ?? h.name}</span>
                </button>
              ))}
              {hospitals.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-4">Chưa có BV nào</p>
              )}
            </div>
          </div>
        </div>

        {/* File tree */}
        <div className="flex-1">
          {!selHospital ? (
            <div className="card flex flex-col items-center justify-center h-64 text-slate-400">
              <FolderOpen size={40} className="mb-3 opacity-30" />
              <p className="text-sm">Chọn bệnh viện để xem cây thư mục</p>
            </div>
          ) : loading ? (
            <div className="card flex items-center justify-center h-48 text-slate-400 gap-2">
              <RefreshCw size={18} className="animate-spin" />
              <span className="text-sm">Đang tải...</span>
            </div>
          ) : (
            <div className="card p-3">
              {/* Breadcrumb */}
              <div className="flex items-center gap-1 text-xs text-slate-500 mb-3 px-2 pb-2 border-b border-slate-100">
                <FolderOpen size={13} className="text-amber-400" />
                <span className="font-medium">{selHospital.name}</span>
                <span className="text-slate-300">· {tree.length} thư mục</span>
              </div>

              {/* Legend */}
              <div className="flex items-center gap-4 text-xs text-slate-400 mb-3 px-2">
                <span className="flex items-center gap-1"><FileText size={12} className="text-blue-500" />08A</span>
                <span className="flex items-center gap-1"><FileText size={12} className="text-green-500" />BBNT</span>
                <span className="flex items-center gap-1"><FileText size={12} className="text-amber-500" />BBBG</span>
                <span className="ml-auto italic">Hover → Tải / Xem</span>
              </div>

              {tree.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-10">
                  Chưa có file nào được tạo cho bệnh viện này.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {tree.map((node, i) => (
                    <FolderTreeNode key={i} node={node} level={0} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
