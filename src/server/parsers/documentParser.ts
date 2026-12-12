import crypto from 'node:crypto';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import { validateResumeFile } from '../../shared/validation';

export interface ParsedDocument {
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt';
  fileSize: number;
  contentHash: string;
  pageCount: number;
  rawText: string;
  sections: Array<{ refId: string; text: string }>;
  layoutNotes: string[];
}

/**
 * Normalizes inconsistent bullet characters, tabular separators, and multi-column
 * horizontal whitespace gaps while preserving verbatim content for quote grounding.
 */
export function normalizeResumeLayoutText(input: string): {
  text: string;
  layoutNotes: string[];
} {
  const layoutNotes: string[] = [];
  let normalized = input.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ');

  // Detect tabular/pipe or tab-separated blocks
  const tabLineCount = (normalized.match(/\t/g) || []).length;
  const pipeLineCount = (normalized.match(/\s\|\s/g) || []).length;
  if (tabLineCount >= 2 || pipeLineCount >= 3) {
    layoutNotes.push('Tabular or pipe-delimited layout detected and normalized.');
  }

  // Detect multi-column text lines separated by >= 4 consecutive spaces
  const multiColLines = normalized
    .split('\n')
    .filter((line) => /\S {4,}\S/.test(line.trim()));
  if (multiColLines.length >= 3) {
    layoutNotes.push(
      `Multi-column spacing detected across ${multiColLines.length} line(s); columns preserved with explicit separators.`
    );
  }

  // Convert inconsistent unicode bullets into standard ASCII '- ' bullets
  normalized = normalized
    .split('\n')
    .map((line) => {
      let cleaned = line.replace(/^\s*[•▪◦‣⁃●■◆–—*]\s+/, '- ');
      // Replace tabs with clear column delimiter
      if (cleaned.includes('\t')) {
        cleaned = cleaned.replace(/\t+/g, ' | ');
      }
      // Preserve multi-column visual gaps cleanly without collapsing unrelated columns together
      if (/\S {4,}\S/.test(cleaned.trim())) {
        cleaned = cleaned.replace(/ {4,}/g, ' | ');
      }
      return cleaned.trimEnd();
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text: normalized, layoutNotes };
}

function extractTextFromHtmlTables(html: string): string {
  // Convert HTML tables into clean pipe-delimited rows while stripping tags safely
  return html
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<\/(p|div|li|h[1-6]|br\s*\/?)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/ \|\s*\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function parseResumeBuffer(
  fileName: string,
  buffer: Buffer
): Promise<ParsedDocument> {
  const validation = validateResumeFile(fileName, buffer.byteLength);
  if (!validation.valid || !validation.extension) {
    throw new Error(validation.error || 'Invalid resume file.');
  }

  const fileType = validation.extension;
  const contentHash = crypto.createHash('sha256').update(buffer).digest('hex');

  let rawText = '';
  let pageCount = 1;
  const sections: Array<{ refId: string; text: string }> = [];
  const layoutNotes: string[] = [];

  if (fileType === 'pdf') {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: false });
    const pages = Array.isArray(result.text)
      ? result.text
      : [String(result.text ?? '')];
    pageCount = result.totalPages || pages.length || 1;
    const formattedPages = pages.map((pageText, idx) => {
      const { text: cleaned, layoutNotes: pageNotes } =
        normalizeResumeLayoutText(pageText);
      for (const note of pageNotes) {
        if (!layoutNotes.includes(note)) layoutNotes.push(note);
      }
      const refId = `Page ${idx + 1}`;
      sections.push({ refId, text: cleaned });
      return `[${refId}]\n${cleaned}`;
    });
    rawText = formattedPages.join('\n\n').trim();
  } else if (fileType === 'docx') {
    const htmlResult = await mammoth.convertToHtml({ buffer });
    const hasTable = /<table[\s>]/i.test(htmlResult.value || '');
    let extracted = '';
    if (hasTable) {
      extracted = extractTextFromHtmlTables(htmlResult.value || '');
      layoutNotes.push('DOCX table structure converted to delimited text rows.');
    } else {
      const rawResult = await mammoth.extractRawText({ buffer });
      extracted = rawResult.value || '';
    }
    const normalized = normalizeResumeLayoutText(extracted);
    rawText = normalized.text;
    layoutNotes.push(...normalized.layoutNotes);

    const blocks = rawText
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    pageCount = Math.max(1, Math.ceil(rawText.length / 2800));
    blocks.forEach((block, idx) => {
      sections.push({ refId: `Section ${idx + 1}`, text: block });
    });
  } else {
    const rawUtf8 = buffer.toString('utf8');
    const normalized = normalizeResumeLayoutText(rawUtf8);
    rawText = normalized.text;
    layoutNotes.push(...normalized.layoutNotes);

    const blocks = rawText
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);
    pageCount = Math.max(1, Math.ceil(rawText.length / 2800));
    blocks.forEach((block, idx) => {
      sections.push({ refId: `Section ${idx + 1}`, text: block });
    });
  }

  if (!rawText || rawText.replace(/\s+/g, '').length < 20) {
    throw new Error(
      `Document "${fileName}" contains insufficient extractable text (possibly a scanned image PDF without embedded text).`
    );
  }

  return {
    fileName,
    fileType,
    fileSize: buffer.byteLength,
    contentHash,
    pageCount,
    rawText,
    sections,
    layoutNotes,
  };
}
