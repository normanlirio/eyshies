import { test, expect } from '@playwright/test';
import { SftpUploader } from '../../src/utils/sftpUploader';
import * as path from 'path';
import dotenv from 'dotenv';
import fs from 'fs';

// Load environment variables
dotenv.config({ path: '.env.test' });

test.setTimeout(0);

test.describe('SFTP Upload Tests', () => {
  const localDir = path.join(process.cwd(), 'src/data/downloadedFiles');

  test('Upload PDFs to SFTP server with validation and verification', async () => {
    console.log('Starting SFTP upload process...\n');

    // Debug: Check if environment variables are loaded
    console.log('Loading environment variables...');
    console.log('SFTP_ADDRESS:', process.env.SFTP_ADDRESS ? 'loaded' : 'MISSING');
    console.log('SFTP_USERNAME:', process.env.SFTP_USERNAME ? 'loaded' : 'MISSING');
    console.log('SFTP_PASSWORD:', process.env.SFTP_PASSWORD ? 'loaded' : 'MISSING');
    console.log('SFTP_REMOTE_PATH:', process.env.SFTP_REMOTE_PATH ? 'loaded' : 'MISSING');
    console.log('');

    // Validate environment variables
    const sftpConfig = {
      host: process.env.SFTP_ADDRESS!,
      username: process.env.SFTP_USERNAME!,
      password: process.env.SFTP_PASSWORD!,
    };

    const remotePath = process.env.SFTP_REMOTE_PATH!;

    console.log('Validating configuration...');
    expect(sftpConfig.host).toBeDefined();
    expect(sftpConfig.username).toBeDefined();
    expect(sftpConfig.password).toBeDefined();
    expect(remotePath).toBeDefined();
    console.log('Configuration validated successfully!\n');

    console.log(`SFTP Host: ${sftpConfig.host}`);
    console.log(`Remote Path: ${remotePath}`);
    console.log(`Local Directory: ${localDir}\n`);

    // Check if local directory exists and has files
    if (!fs.existsSync(localDir)) {
      console.log('Local directory does not exist. No files to upload.');
      return;
    }

    const localFiles = fs.readdirSync(localDir).filter(f => f.endsWith('.pdf'));
    console.log(`Found ${localFiles.length} PDF files in local directory\n`);

    if (localFiles.length === 0) {
      console.log('No PDF files to upload.');
      return;
    }

    const uploader = new SftpUploader(sftpConfig, remotePath);

    // Step 1: List existing files on SFTP server (before upload)
    console.log('Connecting to SFTP server...');
    let sftp = await uploader.connect();
    console.log('Connected successfully!');
    console.log('Listing remote files...');
    const remoteFilesBeforeUpload = await uploader.listRemoteFiles(sftp);
    console.log(`Found ${remoteFilesBeforeUpload.length} files already on SFTP server`);
    console.log('Closing connection...\n');
    await sftp.end();

    // Step 2: Upload files
    console.log('Starting upload...\n');
    const startTime = Date.now();

    const { succeeded, failed, skipped } = await uploader.uploadDirectory(
      localDir,
      true, // skipExisting
      10, // batchSize - process 10 files in parallel
      (current, total, result) => {
        const percent = ((current / total) * 100).toFixed(1);
        const status = result.success ? '✓' : '✗';
        const sizeInfo = result.fileSize ? `(${(result.fileSize / 1024).toFixed(1)} KB)` : '';
        const skipMsg = result.skipped ? '[SKIPPED - Already exists]' : '';
        const errorMsg = result.error ? `[ERROR: ${result.error}]` : '';

        console.log(
          `[${percent}%] ${status} ${result.fileName} ${sizeInfo} ${skipMsg}${errorMsg}`
        );
      }
    );

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    const totalSize = succeeded.reduce((sum, r) => sum + (r.fileSize || 0), 0);

    console.log('\n' + '='.repeat(60));
    console.log('Upload Complete!');
    console.log('='.repeat(60));
    console.log(`Total files: ${localFiles.length}`);
    console.log(`Uploaded: ${succeeded.length}`);
    console.log(`Skipped (already exist): ${skipped.length}`);
    console.log(`Failed: ${failed.length}`);
    console.log(`Total uploaded size: ${(totalSize / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Duration: ${duration}s`);
    console.log('='.repeat(60));

    if (failed.length > 0) {
      console.log('\nFailed uploads:');
      failed.forEach(f => console.log(`  - ${f.fileName}: ${f.error}`));
    }

    // Step 3: Verify uploaded files on SFTP server (after upload)
    console.log('\nVerifying uploaded files on SFTP server...');
    sftp = await uploader.connect();
    const remoteFilesAfterUpload = await uploader.listRemoteFiles(sftp);
    console.log(`Total files on SFTP server: ${remoteFilesAfterUpload.length}`);

    if (remoteFilesAfterUpload.length > 0) {
      console.log('\nRemote files (first 10):');
      remoteFilesAfterUpload.slice(0, 10).forEach(file => console.log(`  - ${file}`));
      if (remoteFilesAfterUpload.length > 10) {
        console.log(`  ... and ${remoteFilesAfterUpload.length - 10} more`);
      }
    }
    await sftp.end();

    // Assert no failures
    expect(failed.length).toBe(0);
    expect(remoteFilesAfterUpload.length).toBeGreaterThanOrEqual(succeeded.length + skipped.length);
  });
});