import { PDFParse } from 'pdf-parse';

/** Outcome of validating a PDF's raw bytes. */
export interface PdfValidation {
  /** True when the bytes begin with the `%PDF-` magic signature. */
  isPdf: boolean;
  sizeBytes: number;
}

export class PdfHelper {
  /** Validates a byte buffer (e.g. a fetched response body). */
  static validateBytes(bytes: Buffer): PdfValidation {
    const isPdf = bytes.subarray(0, 5).toString('latin1') === '%PDF-';
    return { isPdf, sizeBytes: bytes.length };
  }

  static async extractText(bytes: Buffer): Promise<string> {
    const parser = new PDFParse({ data: bytes });
    try {
      const result = await parser.getText();
      return (result.text || '').replace(/\s+/g, ' ').trim();
    } finally {
      await parser.destroy();
    }
  }

  static textContainsToken(text: string, token: string): boolean {
    const strip = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const needle = strip(token);
    return needle.length > 0 && strip(text).includes(needle);
  }
}
