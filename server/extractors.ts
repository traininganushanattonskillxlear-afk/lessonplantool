import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

export interface ExtractedSyllabusFile {
  kind: 'text' | 'pdf';
  fileType: string;
  textContent: string;
  base64Pdf?: string;
}

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'docx',
  'doc',
  'xlsx',
  'xls',
  'csv',
  'pptx',
  'txt',
]);

export function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function stripXml(xml: string): string {
  return xml
    .replace(/<a:br\s*\/>/g, '\n')
    .replace(/<\/a:p>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export async function extractSyllabusFromUpload(
  fileName: string,
  base64Data: string
): Promise<ExtractedSyllabusFile> {
  const ext = getExtension(fileName);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file format (.${ext || 'unknown'}). Upload PDF, DOCX, DOC, XLSX, CSV, PPTX, or TXT.`
    );
  }

  const normalizedBase64 = base64Data.replace(/^data:[^,]*;base64,/i, '').replace(/\s+/g, '');
  const buffer = Buffer.from(normalizedBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.length > 15 * 1024 * 1024) {
    throw new Error('File exceeds the 15 MB upload limit.');
  }

  if (ext === 'pdf') {
    return {
      kind: 'pdf',
      fileType: 'PDF',
      textContent: '',
      base64Pdf: normalizedBase64,
    };
  }

  if (ext === 'txt' || ext === 'csv') {
    const raw = buffer.toString('utf8').trim();
    return {
      kind: 'text',
      fileType: ext.toUpperCase(),
      textContent: raw.slice(0, 60000),
    };
  }

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.trim();
    if (!text) {
      throw new Error('Could not extract readable text from this DOCX file.');
    }
    return {
      kind: 'text',
      fileType: 'DOCX',
      textContent: text.slice(0, 60000),
    };
  }

  if (ext === 'doc') {
    // Legacy binary .doc fallback: extract printable ASCII/UTF-8 runs
    const raw = buffer
      .toString('latin1')
      .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, ' ')
      .replace(/\s{3,}/g, '\n')
      .trim();
    if (raw.length < 20) {
      throw new Error(
        'This legacy .doc file could not be parsed cleanly. Please save it as .docx or .pdf and re-upload.'
      );
    }
    return {
      kind: 'text',
      fileType: 'DOC',
      textContent: raw.slice(0, 60000),
    };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const lines: string[] = [];
    for (const sheetName of workbook.SheetNames.slice(0, 10)) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      if (csv.trim()) {
        lines.push(`--- Sheet: ${sheetName} ---\n${csv.trim()}`);
      }
    }
    const text = lines.join('\n\n').trim();
    if (!text) {
      throw new Error('Spreadsheet appears to be empty.');
    }
    return {
      kind: 'text',
      fileType: ext.toUpperCase(),
      textContent: text.slice(0, 60000),
    };
  }

  if (ext === 'pptx') {
    const zip = await JSZip.loadAsync(buffer);
    const slidePaths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        return na - nb;
      });

    const slides: string[] = [];
    for (const slidePath of slidePaths) {
      const xml = await zip.files[slidePath].async('string');
      const cleaned = stripXml(xml);
      if (cleaned) {
        const num = slidePath.match(/slide(\d+)\.xml/i)?.[1] || '';
        slides.push(`--- Slide ${num} ---\n${cleaned}`);
      }
    }
    const text = slides.join('\n\n').trim();
    if (!text) {
      throw new Error('No readable slide text was found in this PPTX file.');
    }
    return {
      kind: 'text',
      fileType: 'PPTX',
      textContent: text.slice(0, 60000),
    };
  }

  throw new Error('Unsupported file format.');
}
