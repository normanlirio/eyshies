export interface EnvironmentConfig {
  baseUrl: string;
  loginUrl: string;
  headless: boolean;
  timeout: number;
  slowMo: number;
  trace: 'on' | 'off' | 'on-first-retry' | 'retain-on-failure';
  username: string;
  password: string;
  browser: 'chromium' | 'firefox' | 'webkit';
  viewport: {
    width: number;
    height: number;
  };
  api: {
    baseUrl: string;
    apiKey: string;
    profileId: string;
    userId: string;
  };
  sftp: {
    address: string;
    username: string;
    password: string;
    remotePath: string;
  };
  dateFormat: 'MM/DD/YYYY' | 'DD/MM/YYYY';
}

export type Environment = 'staging' | 'dev' | 'prod' | 'preprod' | 'stagingthieme' | 'devtampere';
