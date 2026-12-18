import path from 'path';
import { JOURNAL_TITLES } from '../config/journal-titles';
import { ManuscriptTypeEnum } from '../types/enums';

/**
 * One batch0 journal as the Manuscript checker sees it.
 *
 * `title` is the journal name the page renders (slot card, picker row and
 * results column all use the same string), and `manuscriptType` is the
 * research type that journal offers — the checker's type dropdown is
 * journal-specific, so there is no single value that works everywhere.
 */
export interface CheckerJournal {
  code: string;
  title: string;
  manuscriptType: ManuscriptTypeEnum;
}

/** `/app/manuscript-checker?journal=acs-ol` for code `ol`. */
export const manuscriptCheckerPath = (code: string): string =>
  `/app/manuscript-checker?journal=acs-${code}`;

/**
 * The batch0 journals, which are exactly the journals the Manuscript checker
 * offers (confirmed live 2026-10-19 — the "Select journal" picker lists these
 * seven and nothing else, so EA is deliberately absent).
 *
 * Every journal takes "Article" except Organic Letters, whose research type is
 * "Communication" — see the journal-types table in acs/CLAUDE.md.
 */
export const CHECKER_JOURNALS: CheckerJournal[] = [
  {
    code: 'am',
    title: JOURNAL_TITLES.ACS_AM,
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
  },
  {
    code: 'es',
    title: JOURNAL_TITLES.ACS_ES,
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
  },
  {
    code: 'ja',
    title: JOURNAL_TITLES.ACS_JA,
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
  },
  {
    code: 'jf',
    title: JOURNAL_TITLES.ACS_JF,
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
  },
  {
    code: 'jo',
    title: JOURNAL_TITLES.ACS_JO,
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
  },
  {
    code: 'ol',
    title: JOURNAL_TITLES.ACS_OL,
    manuscriptType: ManuscriptTypeEnum.COMMUNICATION,
  },
  {
    code: 'se',
    title: JOURNAL_TITLES.ACS_SE,
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
  },
];

/** Look a journal up by its two-letter code. Throws if the code is unknown. */
export const checkerJournal = (code: string): CheckerJournal => {
  const journal = CHECKER_JOURNALS.find((j) => j.code === code);
  if (!journal) {
    throw new Error(`No Manuscript checker journal for code "${code}"`);
  }
  return journal;
};

/**
 * A real ACS PDF per batch0 journal, kept for the rejected-filetype cases.
 *
 * The checker takes DOC, DOCX, TEX and ZIP only, so these are never valid
 * manuscripts — they exist to prove each journal's upload refuses a PDF.
 */
export const rejectedManuscript = (code: string): string =>
  path.resolve(__dirname, `../files/manuscript-checker/${code}.pdf`);
