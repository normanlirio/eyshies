import SftpClient from 'ssh2-sftp-client';
import fs from 'fs';
import * as path from 'path';

export interface SftpConfig {
  host: string;
  port?: number;
  username: string;
  password: string;
}

export interface UploadResult {
  fileName: string;
  localPath: string;
  remotePath: string;
  success: boolean;
  skipped: boolean;
  error?: string;
  fileSize?: number;
}

export class SftpUploader {
  private config: SftpConfig;
  private remotePath: string;

  constructor(config: SftpConfig, remotePath: string) {
    this.config = {
      port: 22,
      ...config
    };
    this.remotePath = remotePath;
  }

  async connect(): Promise<SftpClient> {
    const sftp = new SftpClient();
    await sftp.connect(this.config);
    // Suppress MaxListenersExceededWarning for parallel operations
    try {
      (sftp as any).client?.setMaxListeners(50);
    } catch (e) {
      // Ignore if not available
    }
    return sftp;
  }

  async fileExists(sftp: SftpClient, remoteFilePath: string): Promise<boolean> {
    try {
      const exists = await sftp.exists(remoteFilePath);
      return exists !== false;
    } catch (error) {
      return false;
    }
  }

  async uploadFile(
    sftp: SftpClient,
    localFilePath: string,
    fileName: string,
    skipExisting: boolean = true
  ): Promise<UploadResult> {
    const remoteFilePath = path.posix.join(this.remotePath, fileName);

    try {
      if (!fs.existsSync(localFilePath)) {
        return {
          fileName,
          localPath: localFilePath,
          remotePath: remoteFilePath,
          success: false,
          skipped: false,
          error: 'Local file does not exist'
        };
      }

      const fileSize = fs.statSync(localFilePath).size;

      if (skipExisting) {
        const exists = await this.fileExists(sftp, remoteFilePath);
        if (exists) {
          return {
            fileName,
            localPath: localFilePath,
            remotePath: remoteFilePath,
            success: true,
            skipped: true,
            fileSize
          };
        }
      }

      await sftp.put(localFilePath, remoteFilePath);

      return {
        fileName,
        localPath: localFilePath,
        remotePath: remoteFilePath,
        success: true,
        skipped: false,
        fileSize
      };

    } catch (error) {
      return {
        fileName,
        localPath: localFilePath,
        remotePath: remoteFilePath,
        success: false,
        skipped: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async uploadDirectory(
    localDir: string,
    skipExisting: boolean = true,
    batchSize: number = 10,
    onProgress?: (current: number, total: number, result: UploadResult) => void
  ): Promise<{ succeeded: UploadResult[], failed: UploadResult[], skipped: UploadResult[] }> {
    const sftp = await this.connect();

    try {
      if (!fs.existsSync(localDir)) {
        throw new Error(`Local directory does not exist: ${localDir}`);
      }

      // Ensure remote directory exists
      const remoteExists = await this.fileExists(sftp, this.remotePath);
      if (!remoteExists) {
        await sftp.mkdir(this.remotePath, true);
      }

      const files = fs.readdirSync(localDir).filter(f => f.endsWith('.pdf'));
      const results: UploadResult[] = [];
      let current = 0;

      // Process files in batches
      for (let i = 0; i < files.length; i += batchSize) {
        const batch = files.slice(i, i + batchSize);

        const batchResults = await Promise.all(
          batch.map(async file => {
            const localFilePath = path.join(localDir, file);
            const result = await this.uploadFile(sftp, localFilePath, file, skipExisting);
            current++;

            if (onProgress) {
              onProgress(current, files.length, result);
            }

            return result;
          })
        );

        results.push(...batchResults);
      }

      return {
        succeeded: results.filter(r => r.success && !r.skipped),
        failed: results.filter(r => !r.success),
        skipped: results.filter(r => r.skipped)
      };

    } finally {
      await sftp.end();
    }
  }

  async listRemoteFiles(sftp: SftpClient): Promise<string[]> {
    try {
      const exists = await this.fileExists(sftp, this.remotePath);
      if (!exists) {
        return [];
      }

      const fileList = await sftp.list(this.remotePath);
      return fileList.map(file => file.name);
    } catch (error) {
      console.error('Error listing remote files:', error);
      return [];
    }
  }
}