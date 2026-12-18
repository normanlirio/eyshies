// managers/ManuscriptManager.ts
import { Page } from '@playwright/test';
import { logger } from '../utils/logger.instance';
import { ManuscriptTypeEnum } from '../fixtures/types/enums';
import type { ManuscriptKeys } from '../fixtures/types/interfaces';
import { BaseManuscript } from '../pages/submission/manuscript-types/BaseManuscript';
import { Article } from '../pages/submission/manuscript-types/Article';
import { Proposal } from '../pages/submission/manuscript-types/Proposal';
import { AdditionsCorrections } from '../pages/submission/manuscript-types/AdditionsCorrections';
import { Communication } from '../pages/submission/manuscript-types/Communication';
import { Note } from '../pages/submission/manuscript-types/Note';
import { Comment } from '../pages/submission/manuscript-types/Comment';
import { Letter } from '../pages/submission/manuscript-types/Letter';
import { Perspective } from '../pages/submission/manuscript-types/Perspective';
import { Review } from '../pages/submission/manuscript-types/Review';
import { Correspondence } from '../pages/submission/manuscript-types/Correspondence';
import { Editorial } from '../pages/submission/manuscript-types/Editorial';
import { Feature } from '../pages/submission/manuscript-types/Feature';
import { LetterEditor } from '../pages/submission/manuscript-types/LetterEditor';
import { PolicyAnalysis } from '../pages/submission/manuscript-types/PolicyAnalysis';
import { SpecialIssuePreface } from '../pages/submission/manuscript-types/SpecialIssuePreface';
import { Spotlight } from '../pages/submission/manuscript-types/Spotlight';
import { Viewpoint } from '../pages/submission/manuscript-types/Viewpoint';
import { ManuscriptType } from '../pages/submission/ManuscriptType';

type ManuscriptCtor = new (page: Page) => BaseManuscript;

/** Every manuscript page object by key. Add a type = one row here + a getter. */
const MANUSCRIPT_REGISTRY: Record<ManuscriptKeys, ManuscriptCtor> = {
  article: Article,
  comment: Comment,
  communication: Communication,
  correspondenceRebuttal: Correspondence,
  feature: Feature,
  letter: Letter,
  note: Note,
  perspective: Perspective,
  policyAnalysis: PolicyAnalysis,
  review: Review,
  specialIssuePreface: SpecialIssuePreface,
  additionsCorrections: AdditionsCorrections,
  editorial: Editorial,
  letterToEditor: LetterEditor,
  spotlight: Spotlight,
  viewpoint: Viewpoint,
  proposal: Proposal,
};

/**
 * Manuscript-type name -> registry key. CORRESPONDENCE and
 * CORRESPONDENCE_REBUTTAL both resolve to the shared Correspondence page.
 */
const TYPE_TO_KEY: Record<string, ManuscriptKeys> = {
  // Complete Standard Fields
  [ManuscriptTypeEnum.ARTICLE]: 'article',
  [ManuscriptTypeEnum.COMMENT]: 'comment',
  [ManuscriptTypeEnum.COMMUNICATION]: 'communication',
  [ManuscriptTypeEnum.CORRESPONDENCE]: 'correspondenceRebuttal',
  [ManuscriptTypeEnum.FEATURE]: 'feature',
  [ManuscriptTypeEnum.LETTER]: 'letter',
  [ManuscriptTypeEnum.NOTE]: 'note',
  [ManuscriptTypeEnum.PERSPECTIVE]: 'perspective',
  [ManuscriptTypeEnum.REVIEW]: 'review',
  [ManuscriptTypeEnum.SPECIAL_ISSUE_PREFACE]: 'specialIssuePreface',
  [ManuscriptTypeEnum.POLICY_ANALYSIS]: 'policyAnalysis',
  [ManuscriptTypeEnum.CORRESPONDENCE_REBUTTAL]: 'correspondenceRebuttal',

  // Basic Fields
  [ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS]: 'additionsCorrections',
  [ManuscriptTypeEnum.EDITORIAL]: 'editorial',
  [ManuscriptTypeEnum.LETTER_TO_EDITOR]: 'letterToEditor',
  [ManuscriptTypeEnum.SPOTLIGHT]: 'spotlight',
  [ManuscriptTypeEnum.VIEWPOINT]: 'viewpoint',

  // Minimal Fields
  [ManuscriptTypeEnum.PROPOSAL]: 'proposal',
};

/**
 * Centralized ManuscriptManager to manage all manuscript types
 * Provides lazy initialization and consistent access to manuscript page objects
 */
export class ManuscriptManager {
  private cache = new Map<ManuscriptKeys, BaseManuscript>();
  private _manuscriptType?: ManuscriptType;

  constructor(private page: Page) {}

  /** Lazily construct (and memoize) the page object for a registry key. */
  private resolve<T extends BaseManuscript>(key: ManuscriptKeys): T {
    let instance = this.cache.get(key);
    if (!instance) {
      logger.debug(`Initializing ${key}`);
      instance = new MANUSCRIPT_REGISTRY[key](this.page);
      this.cache.set(key, instance);
    }
    return instance as T;
  }

  get article(): Article {
    return this.resolve<Article>('article');
  }

  get comment(): Comment {
    return this.resolve<Comment>('comment');
  }

  get communication(): Communication {
    return this.resolve<Communication>('communication');
  }

  get correspondenceRebuttal(): Correspondence {
    return this.resolve<Correspondence>('correspondenceRebuttal');
  }

  get feature(): Feature {
    return this.resolve<Feature>('feature');
  }

  get letter(): Letter {
    return this.resolve<Letter>('letter');
  }

  get note(): Note {
    return this.resolve<Note>('note');
  }

  get perspective(): Perspective {
    return this.resolve<Perspective>('perspective');
  }

  get policyAnalysis(): PolicyAnalysis {
    return this.resolve<PolicyAnalysis>('policyAnalysis');
  }

  get review(): Review {
    return this.resolve<Review>('review');
  }

  get specialIssuePreface(): SpecialIssuePreface {
    return this.resolve<SpecialIssuePreface>('specialIssuePreface');
  }

  get additionsCorrections(): AdditionsCorrections {
    return this.resolve<AdditionsCorrections>('additionsCorrections');
  }

  get editorial(): Editorial {
    return this.resolve<Editorial>('editorial');
  }

  get letterToEditor(): LetterEditor {
    return this.resolve<LetterEditor>('letterToEditor');
  }

  get spotlight(): Spotlight {
    return this.resolve<Spotlight>('spotlight');
  }

  get viewpoint(): Viewpoint {
    return this.resolve<Viewpoint>('viewpoint');
  }

  get proposal(): Proposal {
    return this.resolve<Proposal>('proposal');
  }

  get manuscriptType(): ManuscriptType {
    if (!this._manuscriptType) {
      this._manuscriptType = new ManuscriptType(this.page);
    }
    return this._manuscriptType;
  }

  /** Get a manuscript by type name (case-insensitive). Throws if unknown. */
  getManuscript(type: string): BaseManuscript {
    const normalizedType = type.trim();

    const key = TYPE_TO_KEY[normalizedType];
    if (!key) {
      const availableTypes = Object.keys(TYPE_TO_KEY).join(', ');
      throw new Error(
        `Unknown manuscript type: "${type}". Available types: ${availableTypes}`,
      );
    }

    logger.info(`Getting manuscript type: ${type}`);
    return this.resolve(key);
  }

  /** Whether a manuscript type exists. */
  hasManuscriptType(type: string): boolean {
    const normalizedType = type.toLowerCase().trim();
    const validTypes = Object.values(ManuscriptTypeEnum) as string[];
    // Also check for 'correspondence/rebuttal' variant (without space)
    const additionalVariants = ['correspondence/rebuttal'];
    return (
      validTypes.includes(normalizedType) ||
      additionalVariants.includes(normalizedType)
    );
  }

  /** All available manuscript type names. */
  getAvailableTypes(): string[] {
    return Object.values(ManuscriptTypeEnum).map((type) => {
      return type
        .split(' ')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
        .replace('/ ', '/');
    });
  }

  /**
   * Reset all manuscript instances (useful after navigation)
   */
  reset(): void {
    logger.debug('Resetting all manuscript instances');
    this.cache.clear();
    this._manuscriptType = undefined;
  }

  /**
   * Get the current page instance
   */
  getPage(): Page {
    return this.page;
  }
}

export default ManuscriptManager;
