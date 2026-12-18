import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { EnvironmentConfig, Environment } from './environment.types';

export class EnvironmentManager {
  private static instance: EnvironmentManager;
  private config: EnvironmentConfig;
  private environment: Environment;
  private savedConfig: EnvironmentConfig | null = null;


  private constructor() {
    this.environment = this.loadEnvironment();
    this.config = this.parseConfig();
  }

  public static getInstance(): EnvironmentManager {
    if (!EnvironmentManager.instance) {
      EnvironmentManager.instance = new EnvironmentManager();
    }
    return EnvironmentManager.instance;
  }

  private loadEnvironment(): Environment {
    const candidates = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(__dirname, '../../.env'),
      path.resolve(__dirname, '../../../.env'),
    ];
    const envPath = candidates.find(p => fs.existsSync(p));

    if (!envPath) {
      throw new Error(
        `Failed to load environment file: .env (tried: ${candidates.join(', ')})`
      );
    }

    const result = dotenv.config({ path: envPath });
    if (result.error) {
      throw new Error(`Failed to load environment file at ${envPath}: ${result.error.message}`);
    }

    return (process.env.ENVIRONMENT as Environment) || 'staging';
  }

  private getEnvVar(key: string, prefix: string = this.environment.toUpperCase()): string {
    return process.env[`${prefix}_${key}`] || '';
  }

  private normalizeBaseUrl(raw: string): string {
    try {
      const u = new URL(raw)
      const pathname = u.pathname.endsWith('/') ? u.pathname : u.pathname + '/'
      return `${u.origin}${pathname}`
    } catch {
      return raw.endsWith('/') ? raw : raw + '/'
    }
  }

  private parseConfig(prefix: string = this.environment.toUpperCase()): EnvironmentConfig {
    console.log(`Loaded environment: ${this.environment} (config prefix ${prefix})`);
    const gv = (key: string) => this.getEnvVar(key, prefix);

    return {
      baseUrl: this.normalizeBaseUrl(gv('BASE_URL')),
      loginUrl: gv('BASE_URL'),
      headless: gv('HEADLESS') === 'true',
      timeout: parseInt(gv('TIMEOUT') || '30000', 10),
      slowMo: parseInt(gv('SLOW_MO') || '0', 10),
      trace: (gv('TRACE') as EnvironmentConfig['trace']) || 'on-first-retry',
      username: gv('APP_USERNAME'),
      password: gv('APP_PASSWORD'),
      browser: (gv('BROWSER') as EnvironmentConfig['browser']) || 'chromium',
      viewport: {
        width: parseInt(gv('VIEWPORT_WIDTH') || '1920', 10),
        height: parseInt(gv('VIEWPORT_HEIGHT') || '1080', 10),
      },
      api: {
        baseUrl: gv('API_BASE_URL'),
        apiKey: gv('API_KEY'),
        profileId: gv('API_PROFILE_ID'),
        userId: gv('API_USER_ID'),
      },
      sftp: {
        address: gv('SFTP_ADDRESS'),
        username: gv('SFTP_USERNAME'),
        password: gv('SFTP_PASSWORD'),
        remotePath: gv('SFTP_REMOTE_PATH'),
      },
      dateFormat: (gv('DATE_FORMAT') || 'MM/DD/YYYY') as EnvironmentConfig['dateFormat'],
    };
  }

  public getConfig(): EnvironmentConfig {
    return this.config;
  }

  /** Build a config from an arbitrary `<PREFIX>_*` block in .env (e.g. a second publisher). */
  public getConfigForPrefix(prefix: string): EnvironmentConfig {
    return this.parseConfig(prefix.toUpperCase());
  }

  /** Temporarily point getConfig() at another config (Rule 9 secondary publisher). Restore after. */
  public overrideConfig(cfg: EnvironmentConfig): void {
    if (!this.savedConfig) this.savedConfig = this.config;
    this.config = cfg;
  }

  public restoreConfig(): void {
    if (this.savedConfig) {
      this.config = this.savedConfig;
      this.savedConfig = null;
    }
  }

  public getEnvironment(): Environment {
    return this.environment;
  }

  public get(key: keyof EnvironmentConfig): any {
    return this.config[key];
  }
}

export const envConfig = EnvironmentManager.getInstance();
