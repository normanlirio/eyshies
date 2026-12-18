import { Page, Locator } from '@playwright/test';
import { dateFormat } from 'src/data/testData';

export class TestHelper {
  static async waitForResponse(
    page: Page,
    urlPattern: string | RegExp,
    action: () => Promise<void>
  ): Promise<any> {
    const [response] = await Promise.all([
      page.waitForResponse(urlPattern),
      action()
    ]);
    return await response.json();
  }

  static async waitForRequest(
    page: Page,
    urlPattern: string | RegExp,
    action: () => Promise<void>
  ): Promise<void> {
    await Promise.all([
      page.waitForRequest(urlPattern),
      action()
    ]);
  }

  static generateRandomEmail(): string {
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 10000);
    return `test.user.${timestamp}.${random}@example.com`;
  }

  static generateRandomString(length: number = 10): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  static parseDateDDMMYYYY(dateString: string): number {
    const parts = dateString.split('/')
    const isoStr = dateFormat === 'MM/DD/YYYY'
      ? `${parts[2]}-${parts[0]}-${parts[1]}`  // MM/DD/YYYY → YYYY-MM-DD
      : `${parts[2]}-${parts[1]}-${parts[0]}`  // DD/MM/YYYY → YYYY-MM-DD
    return new Date(isoStr).getTime()
  }

  static generateRandomNumber(min: number = 0, max: number = 100): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  static formatDate(date: Date, format: string = dateFormat): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return format.replace('YYYY', String(year)).replace('MM', month).replace('DD', day);
  }

  /**
   * Parses a date string in any of the supported display formats and returns it
   * normalised to the current environment's dateFormat.
   *
   * Supported input formats:
   *   - "DD MMM YYYY"    e.g. "28 Apr 2025"  (staging article-card format)
   *   - "MMM DD, YYYY"   e.g. "Apr 28, 2025" (dev article-card format)
   *   - "DD/MM/YYYY" or "MM/DD/YYYY" (with or without leading zeros)
   *     Auto-detects format when unambiguous (either part > 12); falls back to
   *     dateFormat ordering when both parts are ≤ 12.
   */
  // en-GB Intl formatting (e.g. Thieme preprod) abbreviates September as "Sept"; our formatters use "Sep".
  static normalizeMonthAbbr(text: string): string {
    return text.replace(/\bSept\b/g, 'Sep')
  }

  static normalizeDateToEnvFormat(raw: string): string {
    if (!raw) return raw
    raw = TestHelper.normalizeMonthAbbr(raw)

    const MONTHS: Record<string, number> = {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
      jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    }

    // "DD MMM YYYY" — e.g. "28 Apr 2025" (staging formatArticleDate)
    const ddMmmYyyy = raw.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/)
    if (ddMmmYyyy) {
      const day   = parseInt(ddMmmYyyy[1], 10)
      const month = MONTHS[ddMmmYyyy[2].toLowerCase()]
      const year  = parseInt(ddMmmYyyy[3], 10)
      if (month && !isNaN(day) && !isNaN(year)) {
        const d = new Date(year, month - 1, day)
        if (!isNaN(d.getTime())) return TestHelper.formatDate(d, dateFormat)
      }
      return raw
    }

    // "MMM DD, YYYY" — e.g. "Apr 28, 2025" (dev formatArticleDate)
    const mmmDdYyyy = raw.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})$/)
    if (mmmDdYyyy) {
      const month = MONTHS[mmmDdYyyy[1].toLowerCase()]
      const day   = parseInt(mmmDdYyyy[2], 10)
      const year  = parseInt(mmmDdYyyy[3], 10)
      if (month && !isNaN(day) && !isNaN(year)) {
        const d = new Date(year, month - 1, day)
        if (!isNaN(d.getTime())) return TestHelper.formatDate(d, dateFormat)
      }
      return raw
    }

    // "DD/MM/YYYY" or "MM/DD/YYYY" slash-separated formats
    const parts = raw.split('/')
    if (parts.length !== 3) return raw
    const p1   = parseInt(parts[0], 10)
    const p2   = parseInt(parts[1], 10)
    const year = parseInt(parts[2], 10)
    if (isNaN(p1) || isNaN(p2) || isNaN(year) || year < 1000) return raw

    let month: number, day: number
    if (p1 > 12) {
      // Unambiguous: first part is day → DD/MM/YYYY
      day = p1; month = p2
    } else if (p2 > 12) {
      // Unambiguous: second part is day → MM/DD/YYYY
      month = p1; day = p2
    } else {
      // Ambiguous: trust dateFormat to determine order
      if (dateFormat === 'MM/DD/YYYY') { month = p1; day = p2 }
      else                             { day = p1; month = p2 }
    }

    const date = new Date(year, month - 1, day)
    if (isNaN(date.getTime())) return raw
    return TestHelper.formatDate(date, dateFormat)
  }

  static parseDate(dateString: string): Date {
    const [y, m, d] = dateString.split('/').reverse()
    return new Date(parseInt(y), parseInt(m) - 1, parseInt(d))
  }

  static getCurrentDate(): string {
    return this.formatDate(new Date());
  }

  static async delay(milliseconds: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
  }

  static async interceptAPICall(
    page: Page,
    urlPattern: string | RegExp,
    mockResponse: any
  ): Promise<void> {
    await page.route(urlPattern, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockResponse)
      });
    });
  }

  static async blockAPICall(
    page: Page,
    urlPattern: string | RegExp
  ): Promise<void> {
    await page.route(urlPattern, route => route.abort());
  }

  static async getLocalStorage(page: Page, key: string): Promise<string | null> {
    return await page.evaluate((key) => {
      return localStorage.getItem(key);
    }, key);
  }

  static async setLocalStorage(page: Page, key: string, value: string): Promise<void> {
    await page.evaluate(([key, value]) => {
      localStorage.setItem(key, value);
    }, [key, value]);
  }

  static async clearLocalStorage(page: Page): Promise<void> {
    await page.evaluate(() => {
      localStorage.clear();
    });
  }

  static async getSessionStorage(page: Page, key: string): Promise<string | null> {
    return await page.evaluate((key) => {
      return sessionStorage.getItem(key);
    }, key);
  }

  static async setSessionStorage(page: Page, key: string, value: string): Promise<void> {
    await page.evaluate(([key, value]) => {
      sessionStorage.setItem(key, value);
    }, [key, value]);
  }

  static async getCookies(page: Page): Promise<any[]> {
    return await page.context().cookies();
  }

  static async setCookie(
    page: Page,
    name: string,
    value: string,
    domain?: string
  ): Promise<void> {
    await page.context().addCookies([{
      name,
      value,
      domain: domain || new URL(page.url()).hostname,
      path: '/'
    }]);
  }

  static async clearCookies(page: Page): Promise<void> {
    await page.context().clearCookies();
  }

  static getRandomUniqueIndices(
    total: number,
    count: number
  ): number[] {
    if (count > total) {
      throw new Error('Count cannot exceed total items');
    }

    const indices = Array.from({ length: total }, (_, i) => i);

    // Fisher–Yates shuffle
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }

    return indices.slice(0, count);
  }

  static parseDateLocalDMY(str: string): Date | null {
    if (!str) return null;
    const parts = str.split('/').map(Number);
    if (parts.length !== 3) return null;
    const [first, second, third] = parts;
    const [dd, mm, yyyy] = dateFormat === 'MM/DD/YYYY'
      ? [second, first, third]   // MM/DD/YYYY → day is second part
      : [first, second, third]   // DD/MM/YYYY → day is first part
    if (!dd || !mm || !yyyy) return null;
    return new Date(yyyy, mm - 1, dd, 0, 0, 0, 0);
  }

  static getRandomArrayElement<T>(array: T[]): T {
    return array[Math.floor(Math.random() * array.length)];
  }

  static pickRandom(values: (string | undefined | null)[]): string {
    const unique = [...new Set(values.map(v => v?.trim()).filter(Boolean))] as string[]
    return unique.length > 0 ? TestHelper.getRandomArrayElement(unique) : ''
  }

  static getRandomFutureDate(daysAhead: number = 30): string {
    const today = new Date();
    const futureDate = new Date(today.getTime() + daysAhead * 24 * 60 * 60 * 1000);
    return TestHelper.formatDate(futureDate);
  }

  static getValue<T>(value: T | null | undefined, fallback: T): T {
    return value != null ? value : fallback;
  }

  static getString(value: any): string {
    return value != null ? String(value) : '';
  }

  static getStringArray(arr: any[] | null | undefined): string[] {
    return Array.isArray(arr) ? arr.map(a => a.name || '') : [];
  }

  static getRandomDateBefore(endDateStr: string, minDateStr?: string): string {
    const endDate = TestHelper.parseDateLocalDMY(endDateStr)!;
    const minDate = minDateStr ? TestHelper.parseDateLocalDMY(minDateStr)! : new Date(1970, 0, 1);

    endDate.setHours(0, 0, 0, 0);
    minDate.setHours(0, 0, 0, 0);

    if (endDate.getTime() <= minDate.getTime()) return TestHelper.formatDate(minDate);

    const randomTime =
      minDate.getTime() + Math.floor(Math.random() * (endDate.getTime() - minDate.getTime()));
    return TestHelper.formatDate(new Date(randomTime));
  }

  static getRandomDateAfter(startDateStr: string, maxDateStr?: string): string {
    const startDate = TestHelper.parseDateLocalDMY(startDateStr)!;
    const maxDate = maxDateStr
      ? TestHelper.parseDateLocalDMY(maxDateStr)!
      : new Date(startDate.getTime() + 365 * 24 * 60 * 60 * 1000);

    startDate.setHours(0, 0, 0, 0);
    maxDate.setHours(0, 0, 0, 0);

    if (startDate.getTime() >= maxDate.getTime()) return TestHelper.formatDate(maxDate);

    const randomTime =
      startDate.getTime() + Math.floor(Math.random() * (maxDate.getTime() - startDate.getTime()));
    return TestHelper.formatDate(new Date(randomTime));
  }

  static formatArticleDate(dateString: string | null): string {
    if (!dateString) return ''
    const date = new Date(dateString)
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const month = months[date.getMonth()]
    const day = date.getDate()
    const year = date.getFullYear()
    return dateFormat === 'DD/MM/YYYY'
      ? `${day} ${month} ${year}`      // STAGING: "28 Apr 2025"
      : `${month} ${day}, ${year}`     // DEV: "Sep 9, 2025"
  }

  static async getTotalPages(pagination: Locator): Promise<number> {
    const isVisible = await pagination.isVisible().catch(() => false)
    if (!isVisible) return 1

    const text = (await pagination.textContent()) ?? ''
    const match = text.match(/of\s*(\d+)/)
    if (!match) return 1

    return parseInt(match[1].trim(), 10)
  }

}
