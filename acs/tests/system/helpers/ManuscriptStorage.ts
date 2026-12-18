import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { ManuscriptData, ManuscriptStorageData } from '../fixtures/types/types';

export class ManuscriptStorage {
  private filePath: string;

  constructor(filePath = 'tests/system/fixtures/data/manuscript-storage.json') {
    this.filePath = filePath;
    this.ensureFileExists();
  }

  private ensureFileExists(): void {
    if (!existsSync(this.filePath)) {
      mkdirSync(dirname(this.filePath), { recursive: true });
      writeFileSync(this.filePath, JSON.stringify({}, null, 2));
    }
  }

  private async read(): Promise<ManuscriptStorageData> {
    try {
      const content = readFileSync(this.filePath, 'utf-8');
      return JSON.parse(content);
    } catch (error) {
      console.error('Error reading manuscript storage:', error);
      return {};
    }
  }

  private async write(data: ManuscriptStorageData): Promise<void> {
    try {
      writeFileSync(this.filePath, JSON.stringify(data, null, 2));
    } catch (error) {
      console.error('Error writing manuscript storage:', error);
    }
  }

  async saveManuscript(
    journal: string,
    manuscriptData?: Omit<ManuscriptData, 'submissionDate'> | null,
  ): Promise<void> {
    if (!manuscriptData) return; // guard against undefined/null

    const storage = await this.read();

    if (!storage[journal]) {
      storage[journal] = [];
    }

    const existingIndex = storage[journal].findIndex(
      (manuscript) =>
        manuscript.manuscriptType === manuscriptData.manuscriptType,
    );

    const newManuscript: ManuscriptData = {
      ...manuscriptData,
      submissionDate: new Date().toISOString().split('T')[0],
    };

    if (existingIndex >= 0) {
      storage[journal][existingIndex] = newManuscript;
    } else {
      storage[journal].push(newManuscript);
    }

    await this.write(storage);
  }

  async getManuscripts(
    journal: string,
  ): Promise<ManuscriptData[]> {
    const storage = await this.read();
    return storage[journal] || [];
  }

  async findManuscript(
    journal: string,
    manuscriptType: string,
  ): Promise<ManuscriptData | undefined> {
    const manuscripts = await this.getManuscripts(journal);
    return manuscripts.find((m) => m.manuscriptType === manuscriptType);
  }

  async getLatestManuscript(
    journal: string,
  ): Promise<ManuscriptData | undefined> {
    const manuscripts = await this.getManuscripts(journal);
    return manuscripts[manuscripts.length - 1];
  }

  async getAllManuscripts(): Promise<ManuscriptStorageData> {
    const storage = await this.read();
    return storage;
  }

  async clearStorage(): Promise<void> {
    await this.write({});
  }

  async clearJournalData(journal: string): Promise<void> {
    const storage = await this.read();
    delete storage[journal];
    await this.write(storage);
  }

  // Method removed - use clearJournalData instead

  async clearAllAutomationJournals(): Promise<string[]> {
    const storage = await this.read();
    // Clear all ACS journals (they all start with ACS_)
    const automationJournals = Object.keys(storage).filter((key) =>
      key.startsWith('ACS_'),
    );

    for (const journal of automationJournals) {
      delete storage[journal];
    }

    await this.write(storage);
    return automationJournals;
  }
}
