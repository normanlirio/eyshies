import * as XLSX from 'xlsx';
import * as fs from 'fs';

export function parseExcelDate(raw: any): Date | null {
  if (raw instanceof Date) return raw
  if (typeof raw === 'number') {
    // Excel serial date — days since 1899-12-30
    return new Date(Math.round((raw - 25569) * 86400 * 1000))
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = new Date(raw)
    return isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

/**
 * Reads an Excel file and returns the data as an array of objects
 * @param filePath - Path to the Excel file
 * @param sheetName - Name of the sheet to read (defaults to first sheet)
 * @returns Array of objects where keys are column headers
 */
export function readExcelFile(filePath: string, sheetName?: string, rowStart: string | number = 0): any[] {
    try {
        // Read the file
        const workbook = XLSX.readFile(filePath);

        // Get the sheet name (use provided name or first sheet)
        const sheet = sheetName
            ? workbook.Sheets[sheetName]
            : workbook.Sheets[workbook.SheetNames[0]];

        if (!sheet) {
            throw new Error(`Sheet "${sheetName}" not found in the Excel file`);
        }

        // Convert sheet to JSON
        // Headers start from B2 to Z2, data starts from row 3
        const data = XLSX.utils.sheet_to_json(sheet, {
            range: rowStart, // Start from row 2 (0-indexed, so 1 = row 2)
            defval: '', // Default value for empty cells
            blankrows: false // Skip blank rows
        });

        // Since range:1 starts from row 2 but includes column A,
        // we need to filter out column A if it's empty or shift the data
        // If your data truly starts at column B, the above should work

        return data;
    } catch (error) {
        console.error('Error reading Excel file:', error);
        throw error;
    }
}

/**
 * Reads an Excel sheet and returns data as a key-value map
 * Useful for lookup tables like ASJC classification codes
 * @param filePath - Path to the Excel file
 * @param sheetName - Name of the sheet to read
 * @param keyColumn - Column name to use as the key (e.g., 'Code')
 * @param valueColumn - Column name to use as the value (e.g., 'Description')
 * @param rowStart - Row to start reading from (0-indexed)
 * @returns Record mapping keys to values
 */
export function readExcelAsMap(
    filePath: string,
    sheetName: string,
    keyColumn: string,
    valueColumn: string,
    rowStart: number = 0
): Record<string, string> {
    try {
        const workbook = XLSX.readFile(filePath);
        const sheet = workbook.Sheets[sheetName];

        if (!sheet) {
            throw new Error(`Sheet "${sheetName}" not found in the Excel file`);
        }

        const data = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
            range: rowStart,
            defval: '',
            blankrows: false
        });

        const result: Record<string, string> = {};

        for (const row of data) {
            const key = String(row[keyColumn] ?? '').trim();
            const value = String(row[valueColumn] ?? '').trim();

            if (key) {
                result[key] = value;
            }
        }

        return result;
    } catch (error) {
        console.error('Error reading Excel file as map:', error);
        throw error;
    }
}

/**
 * Writes data to an Excel file
 * @param data - Array of objects to write
 * @param filePath - Path where the Excel file should be saved
 * @param sheetName - Name of the sheet (defaults to 'Sheet1')
 */
export function writeExcelFile(data: any[], filePath: string, sheetName: string = 'Sheet1'): void {
    try {
        // Create a new workbook
        const workbook = XLSX.utils.book_new();

        // Convert data to worksheet
        const worksheet = XLSX.utils.json_to_sheet(data);

        // Add worksheet to workbook
        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

        // Write to file
        XLSX.writeFile(workbook, filePath);
    } catch (error) {
        console.error('Error writing Excel file:', error);
        throw error;
    }
}

/**
 * Adds (or replaces) a single named sheet in an existing workbook without
 * disturbing the other sheets. Creates the workbook if the file doesn't exist.
 * @param filePath - Path to the .xlsx file
 * @param sheetName - Sheet to create/replace
 * @param data - Array of row objects (keys become column headers)
 */
export function upsertExcelSheet(
    filePath: string,
    sheetName: string,
    data: any[],
    opts: { autofilter?: boolean } = {}
): void {
    try {
        const workbook: XLSX.WorkBook = fs.existsSync(filePath)
            ? XLSX.readFile(filePath)
            : XLSX.utils.book_new();

        // Drop an existing sheet with the same name so we replace, not duplicate.
        if (workbook.SheetNames.includes(sheetName)) {
            delete workbook.Sheets[sheetName];
            workbook.SheetNames = workbook.SheetNames.filter((n) => n !== sheetName);
        }

        const worksheet = XLSX.utils.json_to_sheet(data);
        // Turn on Excel's AutoFilter (header-row dropdowns) over the whole used range,
        // so the reader can immediately filter e.g. "Audit Issue?" = YES.
        if (opts.autofilter && worksheet['!ref']) {
            worksheet['!autofilter'] = { ref: worksheet['!ref'] };
        }
        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
        XLSX.writeFile(workbook, filePath);
    } catch (error) {
        console.error('Error upserting Excel sheet:', error);
        throw error;
    }
}