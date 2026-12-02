declare module 'pdf-parse/lib/pdf-parse.js' {
  const pdfParse: (data: Buffer, opts?: any) => Promise<{ text: string; numpages: number; info?: any }>
  export default pdfParse
}
declare module 'word-extractor' {
  const WordExtractor: any
  export default WordExtractor
}
