import { clsx, type ClassValue } from 'clsx'
export function cn(...inputs: ClassValue[]) { return clsx(inputs) }
export const FMT  = (n: number) => new Intl.NumberFormat('vi-VN').format(n)
export const FMTD = (s: string | Date) => new Date(s).toLocaleDateString('vi-VN')
