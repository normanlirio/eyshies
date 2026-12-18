import * as fs from 'fs';
import * as path from 'path';
import { Page, Video, chromium, Browser, BrowserContext } from '@playwright/test';
import { Scholar1Login } from '../pages/scholar1/Scholar1Login';
import { Scholar1Dashboard } from '../pages/scholar1/Scholar1Dashboard';
import { ACSAdminDashboard } from '../pages/scholar1/ACSAdminDashboard';
import { SearchResults } from '../pages/scholar1/SearchResults';
import { MSCDetails } from '../pages/scholar1/MSCDetails';

export type S1Session = { page: Page; context: BrowserContext };

export class Scholar1Manager {
  private static readonly LOGIN_URL =
    process.env.S1_LOGIN_URL ?? 'https://acs-impl.manuscriptcentral.com/acs/s1login';

  static readonly AUTH_STATE_PATH = path.resolve(
    __dirname, '../fixtures/auth/scholar1-auth.json',
  );

  // Workflow account publisher session — loaded alongside Scholar1 cookies so the
  // Paragon Plus SSO redirect to publishprep.acs.org is satisfied by existing cookies.
  private static readonly PUBLISHER_AUTH_PATH = path.resolve(
    __dirname, '../fixtures/auth/auth-account3.json',
  );

  private s1Browser: Browser | null = null;
  private s1Session: S1Session | null = null;
  private videoDir: string | null = null;
  private videoRef: Video | null = null;

  private _login?: Scholar1Login;
  private _dashboard?: Scholar1Dashboard;
  private _adminDashboard?: ACSAdminDashboard;
  private _searchResults?: SearchResults;
  private _mscDetails?: MSCDetails;

  private static mergeAuthStates(
    primary: string | undefined,
    secondary: string | undefined,
  ): string | { cookies: object[]; origins: object[] } | undefined {
    if (!primary && !secondary) return undefined;
    if (primary && !secondary) return primary;
    if (!primary && secondary) return secondary;

    const load = (p: string) =>
      JSON.parse(fs.readFileSync(p, 'utf-8')) as { cookies: any[]; origins: any[] };

    const a = load(primary!);
    const b = load(secondary!);

    // Primary wins on duplicate name+domain+path
    const cookieMap = new Map<string, object>();
    for (const c of [...(b.cookies ?? []), ...(a.cookies ?? [])]) {
      cookieMap.set(`${(c as any).name}|${(c as any).domain}|${(c as any).path}`, c);
    }

    return {
      cookies: [...cookieMap.values()],
      origins: [...(b.origins ?? []), ...(a.origins ?? [])],
    };
  }

  private get s(): S1Session {
    if (!this.s1Session) throw new Error('Scholar1Manager: call open() first');
    return this.s1Session;
  }

  setVideoDir(dir: string) {
    this.videoDir = dir;
  }

  async open(opts?: { loadStoredAuth?: boolean }) {
    this._login = undefined;
    this._dashboard = undefined;
    this._adminDashboard = undefined;
    this._searchResults = undefined;
    this._mscDetails = undefined;

    const args = process.env.CI ? ['--no-sandbox', '--disable-setuid-sandbox'] : [];
    this.s1Browser = await chromium.launch({ headless: !!process.env.CI && !process.env.S1_HEADED, args });

    const { loadStoredAuth = true } = opts ?? {};
    const storageState = loadStoredAuth
      ? Scholar1Manager.mergeAuthStates(
          fs.existsSync(Scholar1Manager.AUTH_STATE_PATH) ? Scholar1Manager.AUTH_STATE_PATH : undefined,
          fs.existsSync(Scholar1Manager.PUBLISHER_AUTH_PATH) ? Scholar1Manager.PUBLISHER_AUTH_PATH : undefined,
        )
      : undefined;
    const contextOptions = {
      ...(this.videoDir ? { recordVideo: { dir: this.videoDir } } : {}),
      ...(storageState ? { storageState } : {}),
    };
    const context = await this.s1Browser.newContext(contextOptions as any);
    const page = await context.newPage();

    this.s1Session = { page, context };
    this.videoRef = page.video();

    await page.goto(Scholar1Manager.LOGIN_URL);
    await this.dismissCookieBanner(page);
  }

  private async dismissCookieBanner(page: Page) {
    const rejectAll = page.getByRole('button', { name: 'Reject All' });
    if (await rejectAll.isVisible({ timeout: 3000 }).catch(() => false)) {
      await rejectAll.click();
    }
  }

  // Navigate to Paragon Plus and complete the SSO chain (Scholar1 → ssoimpl → publishprep login).
  // After this call, the browser context holds Paragon Plus + SSO cookies; saveAuthState() persists them.
  async establishParagonPlusSession(acsId: string, acsPw: string): Promise<void> {
    const page = this.s.page;

    await page.goto('https://acsparagonplusimpl.acs.org/psweb/', { waitUntil: 'domcontentloaded' }).catch(() => {});

    // SSO chain: Paragon Plus → ssoimpl.acs.org → publishprep.acs.org/app/login
    try {
      await page.waitForURL(
        (url) => url.href.includes('acsparagonplusimpl.acs.org') || url.href.includes('/login'),
        { timeout: 15000 },
      );
    } catch {
      // Timed out — check current URL below
    }

    if (page.url().includes('acsparagonplusimpl.acs.org')) return;

    // ACS's IdP moved to Auth0 Universal Login on 2026-10-22, so this is the
    // `loginimpl.acs.org/u/login` form, not the old ChronosHub one — hence
    // #username/#password rather than #loginId/#loginPassword. The form also
    // renders TWO `button[type="submit"]` reading "Log In" (one aria-hidden),
    // so a CSS selector matches both and throws strict mode; the role engine
    // skips the aria-hidden twin.
    const usernameLocator = page.locator('#username');
    const loginVisible = await usernameLocator.isVisible({ timeout: 10000 }).catch(() => false);
    if (!loginVisible) return;

    await usernameLocator.fill(acsId);
    await page.locator('#password').fill(acsPw);
    await page.getByRole('button', { name: 'Log In' }).click();

    await page.waitForURL(
      (url) => url.href.includes('acsparagonplusimpl.acs.org'),
      { timeout: 60000 },
    );
  }

  async saveAuthState() {
    await this.s.context.storageState({ path: Scholar1Manager.AUTH_STATE_PATH });
  }

  async close() {
    await this.s1Browser?.close();
    this.s1Session = null;
  }

  getPage(): Page | null {
    return this.s1Session?.page ?? null;
  }

  async closeAndGetVideoPath(): Promise<string | null> {
    const video = this.videoRef;
    await this.close();
    return video?.path().catch(() => null) ?? null;
  }

  get login(): Scholar1Login {
    return (this._login ??= new Scholar1Login(this.s));
  }

  get dashboard(): Scholar1Dashboard {
    return (this._dashboard ??= new Scholar1Dashboard(this.s));
  }

  get adminDashboard(): ACSAdminDashboard {
    return (this._adminDashboard ??= new ACSAdminDashboard(this.s));
  }

  get searchResults(): SearchResults {
    return (this._searchResults ??= new SearchResults(this.s));
  }

  get mscDetails(): MSCDetails {
    return (this._mscDetails ??= new MSCDetails(this.s));
  }
}
