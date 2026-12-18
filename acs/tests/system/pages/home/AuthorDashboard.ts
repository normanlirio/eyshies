import { Page, Locator, Response } from '@playwright/test';
import Home from './Home';
import { ManuscriptTableHeaders } from '@/system/fixtures/types/enums';

/**
 * A draft left in "Awaiting Submission" by an accepted transfer — see
 * AuthorDashboard.getTransferredDrafts for why these cards need their own shape.
 */
export interface TransferredDraft {
  /** The card's `data-qa-id`: a NEW numeric publication id, not the source msc id. */
  qaId: string;
  title: string;
  /** Full journal title, struck through on the card — where it came FROM. */
  sourceJournal: string;
  /** Full journal title it went TO. This journal's form is the one to fill. */
  targetJournal: string;
  /** As rendered, e.g. "04 Oct 2026" — day-granular, so a weak tie-break. */
  created: string;
}

/**
 * One card as it is rendered right now, read in a single pass so a spec can pick
 * the card it needs instead of guessing at a position. Resolve it immediately
 * before acting on it — these columns change under us between runs.
 */
export interface DashboardCard {
  /**
   * The `.task__id` text, or '' when the card has none. A DRAFT never has one,
   * and neither does a card in "Awaiting Submission" — the msc id is only
   * rendered once the manuscript is submitted.
   */
  mscId: string;
  title: string;
  /** Avatar title of the card's Corresponding Author, or '' if it has none. */
  correspondingAuthor: string;
  /** Visible action labels, e.g. "View Decision", "Continue Submission". */
  actions: string[];
}

export default class AuthorDashboard extends Home {
  private static readonly MANUSCRIPTS_SELECTORS = {
    tabs: '.tabs',
    manuscriptCard: '.task.card',
    publicationStatus: '.publication-status',
    author: '.author',
    searchInput: 'input[placeholder="Search"]',
    publicationStatusActions: '.publication-status__actions',
    publicationStatusItem: '.publication-status__item',
    itemCount: '.publication-status__item__count',
    taskService: '.task__service',
    taskSection: '.task__section',
    taskHeading: '.task__heading',
    taskActionsButton: 'button[title="Show task actions"]',
    deleteDraftButton: 'button',

    roleSpan: 'span.role',
    columnHeader: '.publication-status__item__header',
    mscId: '.task__id .text',
    cardTitleLink: '.link',
  } as const;

  private static readonly BUTTON_NAMES = {
    search: 'Search',
    viewDecision: 'View Decision',
    startRevision: 'Start Revision',
    startResubmission: 'Start Resubmission',
    respondToOffer: 'Respond to Offer',
    continueSubmission: 'Continue Submission',
  } as const;

  /** The author dashboard's own path. */
  static readonly PATH = '/app/dashboard';

  /** The calls that populate the swimlanes — see waitForBoard. */
  private static readonly BOARD_API =
    /AuthorDashboard\/dashboard|manuscriptSummary|Publications\/draft|getpublishedmanuscriptssummary/i;

  private static readonly TEXT = {
    deleteDraft: 'Delete Draft',
    submittingAgentTitle: 'Submitting Agent',
    correspondingAuthorTitle: 'Corresponding Author',
  } as const;

  constructor(page: Page) {
    super(page);
  }

  private get manuscriptSearchBtn(): Locator {
    return this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.tabs)
      .getByRole('button', { name: AuthorDashboard.BUTTON_NAMES.search });
  }

  private get manusciptSearchInput(): Locator {
    return this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.publicationStatusActions)
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.searchInput);
  }

  private get manuscriptCard(): Locator {
    return this.page.locator(
      AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard,
    );
  }

  private get deleteDraftBtn(): Locator {
    return this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.taskService)
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.deleteDraftButton)
      .filter({ hasText: AuthorDashboard.TEXT.deleteDraft });
  }

  getColumnHeader(columnName: string) {
    return this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.columnHeader)
      .filter({ hasText: columnName });
  }

  retrieveCardByTitle(columnName: string, cardTitle: string) {
    return this.getColumnHeader(columnName).filter({ hasText: cardTitle });
  }

  async clickFirstCardEllipsis() {
    await this.manuscriptCard
      .first()
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.taskActionsButton)
      .click();
  }

  async clickCardEllipsis(cardTitle: string) {
    await this.manuscriptCard
      .filter({ hasText: cardTitle })
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.taskActionsButton)
      .click();
  }

  async cleanUp() {
    await this.clickFirstCardEllipsis();
    await this.deleteDraftBtn.click();
  }

  async cleanUpColumn(columnName: string, timeout = 30000) {
    const card = this.getColumnByName(columnName)
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard)
      .first();

    // The dashboard fetches its columns asynchronously after navigation, so a
    // just-created draft card can take a moment to render. Wait for it explicitly
    // (with a one-shot reload fallback) before hovering — hovering an empty,
    // still-loading column is what caused the intermittent 15s timeout.
    try {
      await card.waitFor({ state: 'visible', timeout: timeout / 2 });
    } catch {
      await this.page.reload({ waitUntil: 'domcontentloaded' });
      await card.waitFor({ state: 'visible', timeout });
    }

    await card.hover({ timeout });
    const actionsBtn = card.locator(
      AuthorDashboard.MANUSCRIPTS_SELECTORS.taskActionsButton,
    );
    // The actions button only mounts on hover — wait for it before clicking.
    await actionsBtn.waitFor({ state: 'visible', timeout });
    await actionsBtn.click({ timeout });
    await this.deleteDraftBtn.click({ timeout });
  }

  async deleteManuscript(cardTitle: string) {
    this.logger.action(`Deleting manuscript: ${cardTitle}`);
    await this.clickCardEllipsis(cardTitle);
    await this.deleteDraftBtn.click();
  }

  async searchManuscript(query: string) {
    this.logger.action(`Searching manuscript with query: ${query}`);
    await this.clickManuscriptSearch();
    await this.enterSearchQuery(query);
  }

  /**
   * Wait for a specific API response with retry on timeout
   * @param urlPattern - URL pattern to match (can be partial URL)
   * @param timeout - Timeout in milliseconds (default: 30000)
   * @param maxRetries - Maximum number of retries (default: 2)
   */
  async waitForApiResponse(
    urlPattern: string,
    timeout: number = 30000,
    maxRetries: number = 2,
  ): Promise<void> {
    let retryCount = 0;

    while (retryCount <= maxRetries) {
      try {
        this.logger.action(
          `Waiting for API response: ${urlPattern} (attempt ${retryCount + 1}/${maxRetries + 1})`,
        );
        await this.page.waitForResponse(
          (response) => response.url().includes(urlPattern),
          { timeout },
        );
        this.logger.info(`API response received: ${urlPattern}`);
        return; // Success
      } catch (error) {
        retryCount++;
        const errorMessage =
          error instanceof Error ? error.message : String(error);

        if (errorMessage.includes('timeout') && retryCount <= maxRetries) {
          this.logger.warn(
            `API response timeout for ${urlPattern}, refreshing page and retrying...`,
          );
          await this.page.reload({
            waitUntil: 'domcontentloaded',
            timeout: 30000,
          });
          // Continue to next iteration
        } else {
          throw new Error(
            `Failed to receive API response for ${urlPattern} after ${retryCount} attempts: ${errorMessage}`,
          );
        }
      }
    }
  }

  async clickManuscriptSearch() {
    this.logger.action('Clicking manuscript search button');
    await this.manuscriptSearchBtn.waitFor({ state: 'visible' });
    await this.manuscriptSearchBtn.click({ force: true });
  }

  async enterSearchQuery(query: string) {
    this.logger.action(`Entering manuscript search query: ${query}`);
    await this.manusciptSearchInput.fill(query);
  }

  /**
   * "Continue Submission" is a plain <button> with no `data-element-name` and no
   * href (confirmed live 2026-10-27) — it used to be matched as
   * `a[data-element-name="continue submission"]`, which matches nothing.
   */
  async clickContinueSubmission(cardTitle: string) {
    this.logger.action(
      `Clicking continue submission for manuscript: ${cardTitle}`,
    );
    await this.manuscriptCard
      .filter({ hasText: cardTitle })
      .getByRole('button', {
        name: AuthorDashboard.BUTTON_NAMES.continueSubmission,
      })
      .click();
  }

  async clickViewDecision(cardTitle: string) {
    this.logger.action(`Clicking view decision for manuscript: ${cardTitle}`);
    await this.manuscriptCard
      .filter({ hasText: cardTitle })
      .getByRole('button', { name: AuthorDashboard.BUTTON_NAMES.viewDecision })
      .first()
      .click();
  }

  // Scan a column (e.g. "Decision Made") for cards offering a given action
  // button and return the first msc id + title per journal. Journal code is the
  // msc-id prefix, e.g. "ol-2026-028822" -> "ol". None of these buttons carry a
  // data-element-name attribute, so each is matched by its visible text.
  private async getMscIdsPerJournalWithButton(
    columnName: string,
    buttonName: string,
  ): Promise<Record<string, { mscId: string; title: string }>> {
    // waitForColumnCards, NOT just waitForColumnVisible. The board renders in
    // stages: the column appears (and reports its full count) BEFORE its cards
    // are in the DOM, so a read that only waits for the column evaluates against
    // an empty column and returns {} — indistinguishable from "there is nothing
    // to do".
    //
    // (This is NOT what caused workflow-transfer-accept to report
    // `Transfer Offered — account3: (none)` on 2026-10-30 — that was a filter in
    // the caller, see TRANSFER_ACCEPT_TARGETS. The staged render is a real
    // hazard, just not that one.)
    await this.waitForColumnCards(columnName);
    return this.page.evaluate(
      ({ column, buttonName: name }) => {
        const map: Record<string, { mscId: string; title: string }> = {};
        const items = Array.from(
          document.querySelectorAll('.publication-status__item'),
        );
        const col = items.find(
          (i) =>
            i
              .querySelector('.publication-status__item__heading')
              ?.textContent?.trim() === column,
        );
        if (!col) return map;

        const MSC_ID_PATTERN = /^[a-z]{2}-\d{4}-\w+$/i;
        col.querySelectorAll('.task.card').forEach((card) => {
          const hasButton = Array.from(card.querySelectorAll('button')).some(
            (b) => b.textContent?.trim() === name,
          );
          if (!hasButton) return;
          const mscId =
            card.querySelector('.task__id .text')?.textContent?.trim() ?? '';
          const title =
            card.querySelector('.task__heading')?.textContent?.trim() ?? '';
          if (!MSC_ID_PATTERN.test(mscId) || !title) return;
          const code = mscId.split('-')[0].toLowerCase();
          if (code && !map[code]) map[code] = { mscId, title };
        });
        return map;
      },
      { column: columnName, buttonName },
    );
  }

  /** Rejected manuscripts offering a resubmission ("Start Resubmission"). */
  async getRejectedMscIdsPerJournal(columnName: string) {
    return this.getMscIdsPerJournalWithButton(
      columnName,
      AuthorDashboard.BUTTON_NAMES.startResubmission,
    );
  }

  /** Manuscripts offering a revision ("Start Revision"). */
  async getRevisableMscIdsPerJournal(columnName: string) {
    return this.getMscIdsPerJournalWithButton(
      columnName,
      AuthorDashboard.BUTTON_NAMES.startRevision,
    );
  }

  /** Manuscripts with a pending transfer offer — the card reads "Transfer Offered". */
  async getTransferOfferedMscIdsPerJournal(columnName: string) {
    return this.getMscIdsPerJournalWithButton(
      columnName,
      AuthorDashboard.BUTTON_NAMES.respondToOffer,
    );
  }

  /**
   * Every card in a column whose status heading is `status`, as
   * `{ qaId, title }` — e.g. the "Awaiting Transferred Submission" drafts that
   * an accepted transfer leaves in "Awaiting Submission".
   *
   * `qaId` is the card's `data-qa-id`, which is the ONLY reliable identity here
   * (all verified live 2026-10-01):
   *  - these draft cards have no `.task__id` element at all — the msc id belonged
   *    to the manuscript in the SOURCE journal and does not carry over;
   *  - the title does carry over, but is NOT unique: every journal's manuscripts
   *    are titled "<prefix> - ACS_<CODE> <MMDD-HHMM> - <Type>", so two drafts
   *    collide as soon as two manuscripts share a journal, type and minute;
   *  - `data-qa-id` holds the msc id on an ordinary card and a numeric
   *    publication id on a transferred draft — a NEW id, not the source's.
   */
  /**
   * Every card on the board whose title contains `text`, with the column and
   * status it is sitting in.
   *
   * For DIAGNOSTICS, not for driving a flow: when a verify cannot find a
   * manuscript in the column it expects, this says where the manuscript
   * actually went — "Awaiting Submission / Awaiting Corrected Submission" is a
   * completely different problem from "it was never submitted", and the two are
   * indistinguishable from a bare "not found".
   *
   * Scans every column deliberately, since the point is that the card is not
   * where the caller expected it.
   */
  async findCardsContaining(
    text: string,
  ): Promise<{ column: string; title: string; status: string; qaId: string }[]> {
    return this.page.evaluate((wanted) => {
      const read = (el: Element | null) => el?.textContent?.trim() ?? '';
      const out: {
        column: string;
        title: string;
        status: string;
        qaId: string;
      }[] = [];

      for (const col of Array.from(
        document.querySelectorAll('.publication-status__item'),
      )) {
        const column = read(col.querySelector('.publication-status__item__heading'));
        for (const card of Array.from(col.querySelectorAll('.task.card'))) {
          const title = read(card.querySelector('.task__heading'));
          if (!title.includes(wanted)) continue;
          out.push({
            column,
            title,
            status: read(card.querySelector('.task__section__workflow')),
            qaId: card.getAttribute('data-qa-id') ?? '',
          });
        }
      }
      return out;
    }, text);
  }

  async getCardsByStatus(
    columnName: string,
    status: string,
  ): Promise<{ qaId: string; title: string }[]> {
    // Same staged-render trap as getMscIdsPerJournalWithButton above — wait for
    // the CARDS, not just the column.
    await this.waitForColumnCards(columnName);
    return this.page.evaluate(
      ({ column, status: wanted }) => {
        const col = Array.from(
          document.querySelectorAll('.publication-status__item'),
        ).find(
          (i) =>
            i
              .querySelector('.publication-status__item__heading')
              ?.textContent?.trim() === column,
        );
        if (!col) return [];

        return Array.from(col.querySelectorAll('.task.card'))
          .filter(
            (card) =>
              card.querySelector('.task__section__workflow')?.textContent?.trim() ===
              wanted,
          )
          .map((card) => ({
            qaId: card.getAttribute('data-qa-id') ?? '',
            title:
              card.querySelector('.task__heading')?.textContent?.trim() ?? '',
          }))
          .filter((card) => card.qaId);
      },
      { column: columnName, status },
    );
  }

  /** A card's workflow status heading, by msc id. Null if not in the column. */
  async getCardStatusInColumn(
    columnName: string,
    mscId: string,
  ): Promise<string | null> {
    await this.waitForColumnVisible(columnName);
    return this.page.evaluate(
      ({ column, id }) => {
        const col = Array.from(
          document.querySelectorAll('.publication-status__item'),
        ).find(
          (i) =>
            i
              .querySelector('.publication-status__item__heading')
              ?.textContent?.trim() === column,
        );
        if (!col) return null;

        const card = Array.from(col.querySelectorAll('.task.card')).find(
          (c) => c.querySelector('.task__id .text')?.textContent?.trim() === id,
        );
        return (
          card?.querySelector('.task__section__workflow')?.textContent?.trim() ??
          null
        );
      },
      { column: columnName, id: mscId },
    );
  }

  /**
   * Transferred drafts in a column, with the journals the transfer moved them
   * between.
   *
   * These need their own reader: clickCardActionForJournal scopes by the msc id
   * prefix, and these cards have no msc id. They carry
   * `.task__journal-selection` instead — source struck through (`<s>`), target
   * plain. Read the source from the `<s>` node, never the card text: ol/am/es/ja
   * all transfer into JO and jo/jf/ea into ACS Omega, so a title match hits both
   * the drafts going into a journal and the one coming out of it.
   */
  async getTransferredDrafts(
    columnName: string,
    status: string,
  ): Promise<TransferredDraft[]> {
    await this.waitForColumnVisible(columnName);
    return this.page.evaluate(
      ({ column, status: wanted }) => {
        const col = Array.from(
          document.querySelectorAll('.publication-status__item'),
        ).find(
          (i) =>
            i
              .querySelector('.publication-status__item__heading')
              ?.textContent?.trim() === column,
        );
        if (!col) return [];

        return Array.from(col.querySelectorAll('.task.card'))
          .filter(
            (card) =>
              card.querySelector('.task__section__workflow')?.textContent?.trim() ===
              wanted,
          )
          .map((card) => {
            const selection = card.querySelector('.task__journal-selection');
            const entries = Array.from(selection?.children ?? []);
            // The target is the one entry that is NOT struck through.
            const target = entries.find((entry) => !entry.querySelector('s'));
            return {
              qaId: card.getAttribute('data-qa-id') ?? '',
              title:
                card.querySelector('.task__heading')?.textContent?.trim() ?? '',
              sourceJournal:
                selection?.querySelector('s')?.textContent?.trim() ?? '',
              targetJournal: target?.textContent?.trim() ?? '',
              created:
                card.querySelector('.dates .date__value')?.textContent?.trim() ??
                '',
            };
          })
          .filter((draft) => draft.qaId);
      },
      { column: columnName, status },
    );
  }

  /**
   * Clicks "Continue Submission" on a transferred draft, by `data-qa-id`.
   *
   * By id deliberately: these drafts accumulate and neither usual handle
   * separates them — no msc id, and titles repeat.
   */
  async continueTransferredSubmission(qaId: string): Promise<void> {
    this.logger.action(`Continuing transferred submission draft: ${qaId}`);
    const card = this.page.locator(
      `${AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard}[data-qa-id="${qaId}"]`,
    );
    await card.waitFor({ state: 'visible', timeout: 15000 });
    await card
      .getByRole('button', {
        name: AuthorDashboard.BUTTON_NAMES.continueSubmission,
      })
      .click();
  }

  // First manuscript in a column for this journal carrying the given marker.
  // Matched ANYWHERE in the title, not just at the end: a manuscript can stack
  // suffixes ("... - Resubmission test - Revision test"), so endsWith would miss
  // whichever marker isn't last.
  async getResubmittedManuscriptTitle(
    journalCode: string,
    columnName: string,
    marker: string,
  ): Promise<string | null> {
    const journalMarker = `ACS_${journalCode.toUpperCase()}`;
    return this.page.evaluate(
      ({ column, journalMarker: jm, marker: m }) => {
        const items = Array.from(
          document.querySelectorAll('.publication-status__item'),
        );
        const col = items.find(
          (i) =>
            i
              .querySelector('.publication-status__item__heading')
              ?.textContent?.trim() === column,
        );
        if (!col) return null;
        for (const card of Array.from(col.querySelectorAll('.task.card'))) {
          const title =
            card.querySelector('.task__heading')?.textContent?.trim() ?? '';
          if (title.includes(jm) && title.includes(m)) return title;
        }
        return null;
      },
      { column: columnName, journalMarker, marker },
    );
  }

  /**
   * Whether a card whose heading is EXACTLY `title` is in `columnName`.
   *
   * Use this over getResubmittedManuscriptTitle whenever the setup recorded the
   * title it actually submitted. That one matches any card carrying the journal
   * token AND the marker suffix — which is every manuscript the journal has ever
   * put through the flow, because the suffix says what KIND of manuscript this
   * is, never which one. On 2026-11-18 a transfer verify passed that way against
   * a card nine days older than the one the run had just produced.
   *
   * Waits rather than reading once: a column's cards arrive on a later fetch than
   * the column shell, so a single evaluate can miss a card that is there.
   */
  async hasExactTitleInColumn(
    columnName: string,
    title: string,
    timeout = 30000,
  ): Promise<boolean> {
    try {
      await this.page.waitForFunction(
        ({ column, expected }) => {
          const col = Array.from(
            document.querySelectorAll('.publication-status__item'),
          ).find(
            (i) =>
              i
                .querySelector('.publication-status__item__heading')
                ?.textContent?.trim() === column,
          );
          if (!col) return false;
          return Array.from(col.querySelectorAll('.task.card')).some(
            (card) =>
              card.querySelector('.task__heading')?.textContent?.trim() ===
              expected,
          );
        },
        { column: columnName, expected: title },
        { timeout },
      );
      return true;
    } catch {
      // Absent within the budget. The caller checks the other account next and
      // reports where the card actually is, so this is not the failure path.
      return false;
    }
  }

  // Clicks an action button on the journal's first card in a column. Reads the
  // msc id and title right before clicking so neither goes stale, and returns
  // both — the title matters for transfers, whose drafts carry no msc id.
  private async clickCardActionForJournal(
    journalCode: string,
    columnName: string,
    buttonName: string,
  ): Promise<{ mscId: string; title: string } | null> {
    this.logger.action(`Clicking "${buttonName}" for journal: ${journalCode}`);
    const actionBtn = this.page.getByRole('button', {
      name: buttonName,
      exact: true,
    });
    const card = this.getColumnByName(columnName)
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard)
      .filter({ has: actionBtn })
      .filter({ hasText: `${journalCode}-` })
      .first();

    // Wait for the column to finish PAINTING ITS CARDS before looking for one.
    // waitForColumnVisible only waits for the column shell; the cards arrive on a
    // separate, later fetch, and on a heavy board (account2 runs ~280 cards, and
    // this flow adds one per journal as it goes) they can take longer than the
    // 15s card wait below. When that happens the lookup returns null and the
    // caller reports "no pending transfer offer — skipping", which is
    // indistinguishable from the journal genuinely having nothing to do.
    //
    // Measured 2026-11-17: workflow-transfer-accept's own census listed `se` as
    // offered, then four minutes later this returned null and skipped it — while
    // the card was still sitting there with a live "Respond to Offer" button.
    // waitForColumnCards gates on the column's own header count, i.e. the app's
    // statement of how many cards it is about to render.
    await this.waitForColumnCards(columnName);

    const appeared = await card
      .waitFor({ state: 'visible', timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!appeared) return null;

    const mscId =
      (
        await card
          .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.mscId)
          .first()
          .textContent()
      )?.trim() ?? '';
    const title =
      (
        await card
          .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.taskHeading)
          .first()
          .textContent()
      )?.trim() ?? '';

    // .click() auto-scrolls and auto-waits for actionability — no manual
    // scrollIntoViewIfNeeded (that only adds a flaky race).
    await card.getByRole('button', { name: buttonName, exact: true }).click();
    return { mscId, title };
  }

  /** Starts a resubmission (Rejected: Option to Resubmit). Returns the msc id. */
  async startResubmissionForJournal(
    journalCode: string,
    columnName: string,
  ): Promise<string | null> {
    const card = await this.clickCardActionForJournal(
      journalCode,
      columnName,
      AuthorDashboard.BUTTON_NAMES.startResubmission,
    );
    return card?.mscId ?? null;
  }

  /** Starts a revision (Immediate Major Revision). Returns the msc id. */
  async startRevisionForJournal(
    journalCode: string,
    columnName: string,
  ): Promise<string | null> {
    const card = await this.clickCardActionForJournal(
      journalCode,
      columnName,
      AuthorDashboard.BUTTON_NAMES.startRevision,
    );
    return card?.mscId ?? null;
  }

  /**
   * Opens the transfer-offer modal; the author still picks a journal there.
   *
   * Returns msc id AND title — the draft accepting creates carries no msc id.
   */
  async respondToTransferOfferForJournal(
    journalCode: string,
    columnName: string,
  ): Promise<{ mscId: string; title: string } | null> {
    return this.clickCardActionForJournal(
      journalCode,
      columnName,
      AuthorDashboard.BUTTON_NAMES.respondToOffer,
    );
  }

  private getAuthorInCard(
    manuscriptTitle: string,
    authorName: string,
    columnName: string,
    roleTitle: string,
  ) {
    const column = this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.publicationStatusItem)
      .filter({ hasText: columnName });

    const agent = this.page.locator(
      `div[title="${authorName}"] + ${AuthorDashboard.MANUSCRIPTS_SELECTORS.roleSpan}`,
    );

    return column
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard)
      .filter({ hasText: manuscriptTitle })
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.author)
      .last()
      .filter({ has: agent })
      .getByTitle(roleTitle);
  }

  async clickSubmittingAgentInCard(
    manuscriptTitle: string,
    submittingAgent: string,
    columnName: string,
  ) {
    this.logger.action(
      `Clicking submitting agent: ${submittingAgent} in manuscript card: ${manuscriptTitle}`,
    );

    await this.getAuthorInCard(
      manuscriptTitle,
      submittingAgent,
      columnName,
      AuthorDashboard.TEXT.submittingAgentTitle,
    ).click();
  }

  async clickCorrespondAuthorInCard(
    manuscriptTitle: string,
    correspondingAuthor: string,
    columnName: string,
  ) {
    this.logger.action(
      `Clicking submitting agent: ${correspondingAuthor} in manuscript card: ${manuscriptTitle}`,
    );

    await this.getAuthorInCard(
      manuscriptTitle,
      correspondingAuthor,
      columnName,
      AuthorDashboard.TEXT.correspondingAuthorTitle,
    ).click();
  }

  getCorrespondingAuthorInCard(
    manuscriptTitle: string,
    correspondingAuthor: string,
    columnName: string,
  ) {
    this.logger.action(
      `Getting corresponding author: ${correspondingAuthor} in manuscript card: ${manuscriptTitle}`,
    );

    return this.getAuthorInCard(
      manuscriptTitle,
      correspondingAuthor,
      columnName,
      AuthorDashboard.TEXT.correspondingAuthorTitle,
    );
  }

  /**
   * What the "Under Consideration" column actually holds, for diagnostics only.
   *
   * `scanUnderConsideration()` deliberately skips any card whose id is still the
   * placeholder "Awaiting Manuscript ID" — writing that to msc-ids.json gives the
   * workflow a target it can never act on. The cost is that "0 found" reads the
   * same whether the lane is EMPTY or FULL of cards Scholar1 has not registered,
   * and those two want completely different answers: seed the account, or replace
   * it. Measured 2026-12-16 on account3 `wf_261121_705297` — 29 cards, every one
   * "Awaiting Manuscript ID" and five days old, reported as `account3: 0/8 (none)`
   * for four consecutive nights and read as "never seeded" each time.
   *
   * Reads only; never used to choose a manuscript.
   */
  async describeUnderConsideration(): Promise<{
    cards: number;
    registered: number;
    awaitingId: number;
  }> {
    await this.waitForColumnVisible(ManuscriptTableHeaders.UNDER_CONSIDERATION);

    return this.page.evaluate((submittedColumn) => {
      const column = Array.from(
        document.querySelectorAll('.publication-status__item'),
      ).find((col) => col.textContent?.includes(submittedColumn));
      if (!column) return { cards: 0, registered: 0, awaitingId: 0 };

      // Count CARDS, not `.task__section`: a card holds three of those (measured
      // 2026-12-16 — 18 cards, 54 sections), so counting sections reports ~3x the
      // manuscripts there are. `scanUnderConsideration()` iterates sections and
      // gets away with it only because it also requires an id AND a heading,
      // which one section per card carries.
      //
      // The id/heading test below is the same one the scan applies, so the two
      // can never disagree about what counts as a usable manuscript.
      const MSC_ID_PATTERN = /^[a-z]{2}-\d{4}-\w+$/i;
      const cards = Array.from(column.querySelectorAll('.task.card'));
      let registered = 0;

      for (const card of cards) {
        const id = card.querySelector('.task__id .text')?.textContent?.trim() ?? '';
        const title = card.querySelector('.task__heading')?.textContent?.trim() ?? '';
        if (MSC_ID_PATTERN.test(id) && title) registered += 1;
      }

      return { cards: cards.length, registered, awaitingId: cards.length - registered };
    }, ManuscriptTableHeaders.UNDER_CONSIDERATION);
  }

  private async scanUnderConsideration(): Promise<
    Record<
      string,
      {
        mscId: string;
        rejectMscId?: string;
        revisionMscId?: string;
        transferMscId?: string;
        title: string;
      }
    >
  > {
    return this.page.evaluate((submittedColumn) => {
      const map: Record<
        string,
        {
          mscId: string;
          rejectMscId?: string;
          revisionMscId?: string;
          transferMscId?: string;
          title: string;
        }
      > = {};
      const allColumns = Array.from(document.querySelectorAll('.publication-status__item'));
      // Only pick from the "Under Consideration" column. Those are the genuinely
      // submitted manuscripts — the only ones that can be unsubmitted/rejected.
      // Sweeping every column except "Decision Made" (the old behaviour) also
      // pulled in "Awaiting Submission" drafts (shown as "Awaiting Manuscript ID")
      // and post-decision manuscripts; since that column is leftmost it was seen
      // first, so a leftover/previously-unsubmitted manuscript would be chosen as
      // the unsubmit target and unsubmit would no-op on the wrong msc — the OL/SE
      // "can't find after unsubmit" bug that shows up once the dashboard has
      // accumulated manuscripts (e.g. after running the ACS test jobs first).
      const submittedCol = allColumns.find((col) =>
        col.textContent?.includes(submittedColumn),
      );
      if (!submittedCol) return map;
      // A real Scholar1 manuscript id looks like "ol-2026-02840z": 2-letter
      // journal code, 4-digit year, then the running number. A just-submitted
      // card reads "Awaiting Manuscript ID" (or briefly a provisional id) until
      // Scholar1 registers it. Skip anything that isn't a committed id — writing
      // one to msc-ids.json is the JA/OL/SE "msc id that doesn't exist on CI" bug
      // (auto-discovery runs on CI because workflow-submissions isn't a CI dep).
      const MSC_ID_PATTERN = /^[a-z]{2}-\d{4}-\w+$/i;
      submittedCol.querySelectorAll('.task__section').forEach((section) => {
        const mscIdEl = section.querySelector('.task__id .text');
        const headingEl = section.querySelector('.task__heading');
        if (!mscIdEl || !headingEl) return;
        const mscId = mscIdEl.textContent?.trim() ?? '';
        const title = headingEl.textContent?.trim() ?? '';
        // Only accept a fully-registered card: it must have BOTH a committed msc
        // id AND a non-empty title. A card missing either is a just-submitted
        // manuscript that hasn't finished registering (id still "Awaiting
        // Manuscript ID", or the heading not yet painted). Writing such a card to
        // msc-ids.json gives the workflow a target it can't act on downstream —
        // the EA "manuscript that doesn't exist" bug. Skip it and let the next,
        // settled card for this journal be chosen instead.
        if (!MSC_ID_PATTERN.test(mscId) || !title) return;
        const code = mscId.split('-')[0].toLowerCase();
        if (!code) return;
        // 1st distinct manuscript -> mscId (unsubmit), 2nd -> rejectMscId
        // (reject), 3rd -> revisionMscId (major revision), 4th -> transferMscId
        // (reserved for the future transfer workflow).
        if (!map[code]) {
          map[code] = { mscId, title };
        } else if (!map[code].rejectMscId) {
          map[code].rejectMscId = mscId;
        } else if (!map[code].revisionMscId) {
          map[code].revisionMscId = mscId;
        } else if (!map[code].transferMscId) {
          map[code].transferMscId = mscId;
        }
      });
      return map;
    }, ManuscriptTableHeaders.UNDER_CONSIDERATION);
  }

  async getFirstMscIdAndTitlePerJournal(): Promise<
    Record<
      string,
      {
        mscId: string;
        rejectMscId?: string;
        revisionMscId?: string;
        transferMscId?: string;
        title: string;
      }
    >
  > {
    // Wait for the column this scan actually reads, not just for "some manuscript
    // id somewhere". An id can be visible in Awaiting Submission or Decision Made
    // while "Under Consideration" hasn't painted yet — on a heavy dashboard
    // (hundreds of cards) the scan then reads ZERO .publication-status__item
    // columns and returns {}, which callers correctly treat as "nothing to act
    // on" and skip. The result is a green run that silently did nothing. Same
    // guard the other column readers here already use; it swallows its own
    // timeout, so an account with a legitimately empty swimlane still falls
    // through to the id check below.
    await this.waitForColumnVisible(ManuscriptTableHeaders.UNDER_CONSIDERATION);

    const hasManuscripts = await this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.mscId)
      .first()
      .waitFor({ state: 'visible', timeout: 30000 })
      .then(() => true)
      .catch(() => false);

    if (!hasManuscripts) return {};

    // Scan twice, a few seconds apart, and only keep an entry if BOTH reads agree
    // on its mscId/title/rejectMscId. A manuscript that's still mid-registration
    // (e.g. a still-provisional number that Scholar1 is about to swap for its
    // final one) reads as a valid-looking id on one pass but changes on the next
    // — recording it would give the workflow an id that stops existing by the
    // time stepUnsubmit/verify runs (the "recorded id returns no results in
    // Scholar1" bug). A settled, truly-registered manuscript reads identically
    // both times.
    const first = await this.scanUnderConsideration();
    await this.page.waitForTimeout(5000);
    const second = await this.scanUnderConsideration();

    const stable: Record<
      string,
      {
        mscId: string;
        rejectMscId?: string;
        revisionMscId?: string;
        transferMscId?: string;
        title: string;
      }
    > = {};
    for (const [code, entry] of Object.entries(first)) {
      const repeat = second[code];
      const isStable =
        repeat &&
        repeat.mscId === entry.mscId &&
        repeat.title === entry.title &&
        repeat.rejectMscId === entry.rejectMscId &&
        repeat.revisionMscId === entry.revisionMscId &&
        repeat.transferMscId === entry.transferMscId;
      if (isStable) {
        stable[code] = entry;
      } else {
        this.logger.action(
          `[${code}] dropped from account3 scan — mscId/title changed between two reads (still registering): ${JSON.stringify(entry)} -> ${JSON.stringify(repeat)}`,
        );
      }
    }
    return stable;
  }

  /**
   * The manuscript id on the card with this exact title, or null.
   *
   * Returns null when the card exists but has no REAL id yet. A manuscript
   * Scholar1 has not finished registering renders the literal placeholder
   * **"Awaiting Manuscript ID"** in the id slot, and returning that verbatim is
   * worse than returning nothing: both callers record it straight into
   * `msc-ids.json`, and the workflow steps then search Scholar1 for a
   * manuscript called "Awaiting Manuscript ID". Measured 2026-10-26 — a fresh
   * OL submission was recorded as `mscId: "Awaiting Manuscript ID"`.
   *
   * The same `MSC_ID_PATTERN` guard `scanUnderConsideration()` already applies
   * is used here, so "no id yet" and "no card" look identical to callers, which
   * is what they already handle.
   */
  async getMscIdByTitle(title: string): Promise<string | null> {
    return this.page.evaluate((t) => {
      const MSC_ID_PATTERN = /^[a-z]{2}-\d{4}-\w+$/i;
      const sections = Array.from(document.querySelectorAll('.task__section'));
      for (const section of sections) {
        const heading = section.querySelector('.task__heading');
        if (heading?.textContent?.trim() === t) {
          const id = section.querySelector('.task__id .text')?.textContent?.trim() ?? '';
          return MSC_ID_PATTERN.test(id) ? id : null;
        }
      }
      return null;
    }, title);
  }

  async getFirstMscIdPerJournal(): Promise<Record<string, string>> {
    const locator = this.page.locator(
      AuthorDashboard.MANUSCRIPTS_SELECTORS.mscId,
    );

    const ids = await locator.allTextContents();
    const map: Record<string, string> = {};
    for (const id of ids) {
      const trimmed = id.trim();
      const code = trimmed.split('-')[0];
      if (code && !map[code]) map[code] = trimmed;
    }
    return map;
  }

  /** Navigates to the dashboard and waits for its columns to render. */
  async openBoard(): Promise<void> {
    await this.navigateTo(AuthorDashboard.PATH);
    await this.waitForBoard();
  }

  /**
   * Waits for the board to actually render its columns, re-navigating once if
   * they never arrive.
   *
   * Two reasons `page.goto` returning is NOT proof the dashboard is up:
   *
   *  - the app paints its heading and the "Start Submission" banner long
   *    before it fetches the swimlanes (~10s on a healthy account), and
   *  - the swimlane calls can be REFUSED. Measured 2026-10-27, a board that
   *    never rendered had 403s on all four of its data calls
   *    (`/Core/Author/AuthorDashboard/dashboard/acs/<userId>`,
   *    `/integration/s1/manuscriptSummary`, the drafts endpoint and
   *    `getpublishedmanuscriptssummary`) — the same token-scope problem that
   *    403s draft saves, so the page renders an empty board rather than an
   *    error. Waiting longer cannot fix that, which is why the throw names it:
   *    a bare "locator not visible" sends the next reader after the selector.
   */
  async waitForBoard(timeout = 60000): Promise<void> {
    const column = this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.publicationStatusItem)
      .first();
    const refused = new Set<string>();
    const watch = (response: Response) => {
      if (
        response.status() === 403 &&
        AuthorDashboard.BOARD_API.test(response.url())
      ) {
        refused.add(new URL(response.url()).pathname);
      }
    };

    this.page.on('response', watch);
    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await column.waitFor({ state: 'visible', timeout: timeout / 2 });
          return;
        } catch {
          if (attempt === 2) break;
          this.logger.warn(
            'Dashboard columns did not render — reopening the board.',
          );
          await this.navigateTo(AuthorDashboard.PATH);
        }
      }

      throw new Error(
        refused.size
          ? 'The dashboard rendered no columns because its data calls were ' +
            `REFUSED (403): ${[...refused].join(', ')}. This is the ` +
            'token-scope problem that also 403s draft saves, not a broken ' +
            'locator — the account and the page are fine.'
          : `The dashboard rendered no columns within ${timeout}ms across two ` +
            'attempts, and none of its data calls were refused.',
      );
    } finally {
      // Registered per call and removed here: a listener left behind
      // accumulates across every board wait in the run.
      this.page.off('response', watch);
    }
  }

  /**
   * Best-effort wait for a column to finish rendering its cards, using the
   * column's own header count as the target. Without it a caller reads a
   * half-populated column and concludes the card it wants isn't there — the
   * cards arrive in batches, so the first few are on screen well before the
   * rest. Gives up quietly: a column that never reaches its own count is
   * better reported by the caller's own skip than by a timeout here.
   */
  async waitForColumnCards(columnName: string, timeout = 30000) {
    await this.page
      .waitForFunction(
        (column) => {
          const col = Array.from(
            document.querySelectorAll('.publication-status__item'),
          ).find((c) =>
            c
              .querySelector('.publication-status__item__header')
              ?.textContent?.includes(column),
          );
          if (!col) return false;
          const expected = Number(
            col
              .querySelector('.publication-status__item__count')
              ?.textContent?.trim() ?? '0',
          );
          return col.querySelectorAll('.task.card').length >= expected;
        },
        columnName,
        { timeout },
      )
      .catch(() =>
        this.logger.warn(
          `Column "${columnName}" never rendered as many cards as its header claims.`,
        ),
      );
  }

  /**
   * Read every card in one column in a single pass: msc id, title, the
   * Corresponding Author's name and the action buttons on offer.
   *
   * Specs use this to resolve a real card LIVE instead of hard-coding a title
   * or trusting a position — these columns hold hundreds of cards on the shared
   * accounts and their contents change run to run. A spec that finds nothing
   * usable should `test.skip()`, not fail.
   */
  async getCardsInColumn(columnName: string): Promise<DashboardCard[]> {
    this.logger.action(`Reading cards in column: ${columnName}`);
    await this.waitForBoard();
    await this.waitForColumnCards(columnName);

    return this.page.evaluate((column) => {
      const col = Array.from(
        document.querySelectorAll('.publication-status__item'),
      ).find((c) =>
        c
          .querySelector('.publication-status__item__header')
          ?.textContent?.includes(column),
      );
      if (!col) return [];

      return Array.from(col.querySelectorAll('.task.card')).map((card) => ({
        mscId: card.querySelector('.task__id .text')?.textContent?.trim() ?? '',
        title: card.querySelector('.task__heading')?.textContent?.trim() ?? '',
        // The role is a sibling <span title="Corresponding Author"> of the
        // avatar, and the avatar's own title holds the author's name.
        correspondingAuthor:
          card
            .querySelector('span.role[title="Corresponding Author"]')
            ?.parentElement?.querySelector('.avatar')
            ?.getAttribute('title') ?? '',
        actions: Array.from(card.querySelectorAll('button'))
          .map((b) => b.textContent?.trim() ?? '')
          .filter(Boolean),
      }));
    }, columnName);
  }

  /** The header count for a column, as a number. '' / missing reads as 0. */
  async getColumnCountValue(columnName: string): Promise<number> {
    return Number((await this.getColumnCount(columnName)).trim()) || 0;
  }

  /**
   * Every card currently sitting INSIDE one of the five status columns.
   *
   * Scoping matters: filtering the board with the search box does NOT remove
   * the non-matching cards from the DOM. They stay attached outside the
   * columns, each still reporting a real bounding box — measured 2026-10-27, a
   * search that matched exactly one manuscript left 131 `.task.card` nodes on
   * the page, only 1 of them in a column. So a bare `.task.card` count (or an
   * unscoped `hasText` filter) reads the UNFILTERED board, and `:visible`
   * does not save you.
   */
  getBoardCards(): Locator {
    return this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.publicationStatusItem)
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard);
  }

  /** How many cards the board is showing right now, across every column. */
  async getBoardCardCount(): Promise<number> {
    return this.getBoardCards().count();
  }

  /**
   * Clicks a card's Corresponding Author avatar, which opens the author details
   * modal (name, e-mail, primary affiliation, roles).
   */
  async clickCorrespondingAuthorAvatar(cardTitle: string, authorName: string) {
    this.logger.action(
      `Opening author details for ${authorName} on card: ${cardTitle}`,
    );
    await this.manuscriptCard
      .filter({ hasText: cardTitle })
      .locator(`.avatar[title="${authorName}"]`)
      .first()
      .click();
  }

  getManuscriptCardByTitle(title: string) {
    return this.manuscriptCard.filter({ hasText: title });
  }

  getColumnByName(columnName: string) {
    this.logger.action(`Getting column by name: ${columnName}`);
    return this.page
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.publicationStatusItem)
      .filter({ hasText: columnName });
  }

  async getColumnCount(columnName: string) {
    this.logger.action(`Getting manuscript count for column: ${columnName}`);
    const locator = this.getColumnByName(columnName).locator(
      AuthorDashboard.MANUSCRIPTS_SELECTORS.itemCount,
    );
    return (await locator.textContent()) ?? '0';
  }

  /**
   * Bounded, best-effort check for whether a column currently shows at least one
   * manuscript card. Returns false (instead of waiting the full default timeout)
   * when the column is empty, so callers can cheaply probe a possibly-empty
   * swimlane without hanging on a slow/failed dashboard load.
   */
  async hasManuscriptsInColumn(
    columnName: string,
    timeout = 8000,
  ): Promise<boolean> {
    const card = this.getColumnByName(columnName)
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard)
      .first();
    return card
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);
  }

  /**
   * Bounded, best-effort check for whether a column currently shows a draft card.
   * Used by cleanup so a slow/failed dashboard load can't hang teardown — it
   * returns false instead of waiting the full default timeout.
   */
  async hasDraftInColumn(columnName: string, timeout = 8000): Promise<boolean> {
    return this.hasManuscriptsInColumn(columnName, timeout);
  }

  async waitForColumnVisible(
    columnName: string,
    timeout = 30000,
  ): Promise<void> {
    await this.getColumnByName(columnName)
      .waitFor({ state: 'visible', timeout })
      .catch(() => {});
  }

  getManuscriptByTitleInColumn(columnName: string, manuscriptTitle: string) {
    this.logger.action(
      `Getting manuscript by title: ${manuscriptTitle} in column: ${columnName}`,
    );
    const column = this.getColumnByName(columnName);
    return column
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.manuscriptCard)
      .filter({ hasText: manuscriptTitle });
  }

  /**
   * How many failed click attempts to allow before checking whether the card
   * even has a manuscript ID.
   *
   * Five attempts is ~4 minutes, deliberately generous: the point is to stop
   * burning the FULL ~7.5 minute budget on a manuscript Scholar1 has not
   * registered, not to fail a card whose id is merely late. Assignment is
   * bimodal in practice — the id is either already there (the card is clickable
   * first time) or absent for over an hour (measured 64 min, 2026-11-20) — so
   * anything in between is unexpected, and this errs toward waiting for it.
   * Lower it only with evidence that nothing lands in the 2-7 minute window.
   */
  private static readonly UNASSIGNED_GRACE_ATTEMPTS = 5;

  async clickManuscriptUntilEnabled(
    columnName: ManuscriptTableHeaders,
    cardTitle: string,
  ) {
    this.logger.action(`Clicking manuscript card until enabled: ${cardTitle}`);
    const card = this.getManuscriptByTitleInColumn(columnName, cardTitle);
    const cardTitleLink = card
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.cardTitleLink)
      .filter({ hasText: cardTitle });

    for (let retries = 0; retries < 15; retries++) {
      try {
        this.logger.info(
          `Attempt ${retries + 1}/15: Trying to click manuscript card ${cardTitle}...`,
        );

        // Use Playwright's built-in actionability checks with a reasonable timeout
        await cardTitleLink.click({ timeout: 10000 });

        this.logger.info(`Successfully clicked manuscript card ${cardTitle}`);
        return; // Success!
      } catch (error) {
        this.logger.action(
          `Manuscript card ${cardTitle} not clickable yet (attempt ${retries + 1}/15)`,
        );
        this.logger.error(
          `Error clicking manuscript card ${cardTitle}: ${error}`,
        );

        // A card with no msc id yet is NOT a transient click failure — Scholar1
        // has not registered the manuscript, and the title only becomes a link
        // once it has. Retrying cannot fix it inside this budget: assignment was
        // measured at over 64 minutes on 2026-11-20, against a ~7.5 minute budget
        // here. Give it a short grace in case the id is seconds away, then fail
        // with the real reason instead of burning the full budget to report a
        // locator that was never going to resolve.
        if (
          retries >= AuthorDashboard.UNASSIGNED_GRACE_ATTEMPTS &&
          !(await this.hasMscId(card))
        ) {
          throw new Error(
            `Card "${cardTitle}" has no manuscript ID yet — Scholar1 has not ` +
              'registered it, so the title is not a link. This is a registration ' +
              'lag, not a broken locator: the card is on the board and correctly ' +
              'titled. Re-run once Scholar1 has caught up, or submit the ' +
              'manuscripts further ahead of this verify. See the 2026-11-23 ' +
              'gotcha in acs/CLAUDE.md.',
          );
        }

        if (retries < 9) {
          // Don't wait/reload on the last attempt
          await this.page.waitForTimeout(30000); // Wait for S1 to ingest
          await this.page.reload({ waitUntil: 'domcontentloaded' });
          // Optional: wait for the element to appear after reload
          await cardTitleLink
            .waitFor({ state: 'attached', timeout: 10000 })
            .catch(() => {});
        }
      }
    }

    this.logger.warn(
      `Manuscript card ${cardTitle} not clickable after 15 attempts`,
    );
    throw new Error(`Card "${cardTitle}" not clickable after 15 attempts`);
  }

  /**
   * True when the card shows a real msc id (`es-2026-12345x`).
   *
   * Before Scholar1 assigns one the slot reads the literal text
   * "Awaiting Manuscript ID", so a non-empty id is not enough — it has to match
   * the id shape. Never throws: an unreadable card counts as "no id", which is
   * what the caller already handles.
   */
  private async hasMscId(card: Locator): Promise<boolean> {
    const text = await card
      .locator(AuthorDashboard.MANUSCRIPTS_SELECTORS.mscId)
      .first()
      .textContent({ timeout: 5000 })
      .catch(() => null);

    return /^[a-z]{2}-\d{4}-\w+$/i.test((text ?? '').trim());
  }
}
