import { Page } from '@playwright/test';
import Home from '../pages/home/Home';
import Login from '../pages/auth/Login';
import RoleSelection from '../pages/auth/RoleSelection';
import { RegistrationPage } from '../pages/auth/RegistrationPage';
import { AcsSignUpPage } from '../pages/auth/AcsSignUpPage';
import ParagonPlus from '../pages/scholar1/ParagonPlus';
import Modal from '../pages/Modal';
import AuthorDashboard from '../pages/home/AuthorDashboard';
import TransferOfferModal from '../pages/home/TransferOfferModal';
import Journals from '../pages/submission/Journals';
import ManuscriptManager from './ManuscriptManager';
import Affiliations from '../pages/Affiliations';
import { EditorialReview } from '../pages/EditorialReview';
import ReviewSubmission from '../pages/submission/ReviewSubmission';
import { Scholar1Manager } from './Scholar1Manager';
import Profile from '../pages/Profile';
import ManuscriptChecker from '../pages/ManuscriptChecker';

/**
 * Centralized PageManager to manage all page objects.
 * All page objects are lazy-initialized on first access and cached for reuse.
 */
export class PageManager {
  private _home?: Home;
  private _login?: Login;
  private _roleSelection?: RoleSelection;
  private _modal?: Modal;
  private _authorDashboard?: AuthorDashboard;
  private _transferOfferModal?: TransferOfferModal;
  private _journals?: Journals;
  private _manuscriptManager?: ManuscriptManager;
  private _affiliations?: Affiliations;
  private _reviewSubmission?: ReviewSubmission;
  private _editorialReview?: EditorialReview;
  private _scholar1?: Scholar1Manager;
  private _registrationPage?: RegistrationPage;
  private _acsSignUpPage?: AcsSignUpPage;
  private _paragonPlus?: ParagonPlus;
  private _profile?: Profile;

  private _manuscriptChecker?: ManuscriptChecker;

  constructor(private page: Page) {}

  get home(): Home {
    return (this._home ??= new Home(this.page));
  }

  get login(): Login {
    return (this._login ??= new Login(this.page));
  }

  get roleSelection(): RoleSelection {
    return (this._roleSelection ??= new RoleSelection(this.page));
  }

  get modal(): Modal {
    return (this._modal ??= new Modal(this.page));
  }

  get authorDashboard(): AuthorDashboard {
    return (this._authorDashboard ??= new AuthorDashboard(this.page));
  }

  get transferOfferModal(): TransferOfferModal {
    return (this._transferOfferModal ??= new TransferOfferModal(this.page));
  }

  get journals(): Journals {
    return (this._journals ??= new Journals(this.page));
  }

  get affiliations(): Affiliations {
    return (this._affiliations ??= new Affiliations(this.page));
  }

  get reviewSubmission(): ReviewSubmission {
    return (this._reviewSubmission ??= new ReviewSubmission(this.page));
  }

  get manuscriptManager(): ManuscriptManager {
    return (this._manuscriptManager ??= new ManuscriptManager(this.page));
  }

  get editorialReview(): EditorialReview {
    return (this._editorialReview ??= new EditorialReview(this.page));
  }

  get scholar1(): Scholar1Manager {
    return (this._scholar1 ??= new Scholar1Manager());
  }

  get registrationPage(): RegistrationPage {
    return (this._registrationPage ??= new RegistrationPage(this.page));
  }

  /** ACS's own signup form — where registration lives since the Auth0 move. */
  get acsSignUpPage(): AcsSignUpPage {
    return (this._acsSignUpPage ??= new AcsSignUpPage(this.page));
  }

  get paragonPlus(): ParagonPlus {
    return (this._paragonPlus ??= new ParagonPlus(this.page));
  }

  get profile(): Profile {
    return (this._profile ??= new Profile(this.page));
  }

  get manuscriptChecker(): ManuscriptChecker {
    return (this._manuscriptChecker ??= new ManuscriptChecker(this.page));
  }

  async goto(path: string): Promise<void> {
    await this.page.goto(path);
  }

  getPage(): Page {
    return this.page;
  }

  /**
   * Wait for a specific API response, retrying with a page reload on timeout.
   * @param urlPattern - Partial URL to match against response URLs
   * @param timeout - Milliseconds to wait per attempt (default: 30000)
   * @param maxRetries - Number of reload retries before throwing (default: 2)
   */
  async waitForApiResponse(
    urlPattern: string,
    timeout: number = 30000,
    maxRetries: number = 2,
  ): Promise<void> {
    let retryCount = 0;

    while (retryCount <= maxRetries) {
      try {
        await this.page.waitForResponse(
          (response) => response.url().includes(urlPattern),
          { timeout },
        );
        return;
      } catch (error) {
        retryCount++;
        const errorMessage =
          error instanceof Error ? error.message : String(error);

        if (errorMessage.includes('timeout') && retryCount <= maxRetries) {
          console.warn(
            `API response timeout for ${urlPattern}, refreshing page and retrying...`,
          );
          await this.page.reload({
            waitUntil: 'domcontentloaded',
            timeout: 30000,
          });
        } else {
          throw new Error(
            `Failed to receive API response for ${urlPattern} after ${retryCount} attempts: ${errorMessage}`,
          );
        }
      }
    }
  }

  async close(): Promise<void> {
    await this.page.close();
  }

  /** Clear cached page objects — call after navigating away from a page. */
  reset(): void {
    this._home = undefined;
    this._login = undefined;
    this._roleSelection = undefined;
    this._modal = undefined;
    this._authorDashboard = undefined;
    this._transferOfferModal = undefined;
    this._journals = undefined;
    this._manuscriptManager = undefined;
    this._affiliations = undefined;
    this._reviewSubmission = undefined;
    this._editorialReview = undefined;
    this._scholar1 = undefined;
    this._registrationPage = undefined;
    this._acsSignUpPage = undefined;
    this._paragonPlus = undefined;
    this._profile = undefined;
    this._manuscriptChecker = undefined;
  }
}

export default PageManager;
