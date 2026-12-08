/**
 * index.tsx — the public entry point, unchanged in shape from the vanilla
 * player: `RepoStoryPlayer.init(opts)`.
 *
 * Hosts pass values and callbacks; nothing about Preact crosses this boundary,
 * which is what lets books.landry.bot stay vanilla with no toolchain of its own.
 */

import { render, createRef } from 'preact';
import { Shell, type ShellRefs } from './view/Shell.tsx';
import { PlayerEngine, continueAt as landAt } from './engine/player.ts';
import { readDiag, type DiagEntry } from './core/diagnostics.ts';
import type { RemoteProgressBackend, RemoteRecord } from './core/remote-progress.ts';
import { resumeBookId, resumePoint as resumePointOf, acceptPoint, type ResumePoint } from './core/progress.ts';
import { safeStorage } from './core/storage.ts';

export interface PlayerChrome {
  back?: boolean;
  nowPlaying?: boolean;
  libraryHeading?: boolean;
}

/** One entry in a host-supplied per-book menu. Values and callbacks only. */
export interface BookAction {
  id: string;
  label: string;
  /** Optional per-book predicate; absent means enabled for every book. */
  enabled?: (book: unknown) => boolean;
  onSelect: (book: unknown) => void;
}

/**
 * What a host is told when a chapter action is chosen.
 *
 * `hash` is the player's own address for that chapter — the player owns the
 * hash format, so a host that composed one itself would be a second copy of
 * routing.ts free to drift from the first.
 */
export interface ChapterActionContext {
  book: unknown;
  chapter: unknown;
  /** 0-based, the index into the book's chapters. */
  chapterIndex: number;
  /** 1-based, the ordinal the chapter list shows and the hash carries. */
  chapterNumber: number;
  /** '#/<slug>/<n>' — append to an origin and a shelf path for a full link. */
  hash: string;
}

/**
 * One entry in a host-supplied per-chapter menu.
 *
 * `label` may be a function because the same action can mean different things
 * for different books — a link to a private book has to say so before it is
 * chosen, not after. Still values and callbacks: no component crosses here.
 */
export interface ChapterAction {
  id: string;
  label: string | ((ctx: ChapterActionContext) => string);
  onSelect: (ctx: ChapterActionContext) => void;
}

export interface PlayerOptions {
  container: HTMLElement;
  books: unknown[];
  tree?: unknown;
  audioBaseUrl?: string;
  transcriptUrl?: string;
  feedbackUrl?: string;
  title?: string;
  embedded?: boolean;
  autoOpenLast?: boolean;
  scenePauseMs?: number;
  /** How long a silent, non-advancing chapter is given before it is reloaded. */
  stallTimeoutMs?: number;
  onAuthRefresh?: () => void | Promise<void>;
  /**
   * Re-mint ONE book's media signature (sets its `media_query` in place).
   * Called when an offline download of a book that is not open meets a 403:
   * only the open book's signature is kept fresh.
   */
  onMediaRefresh?: (bookId: string) => void | Promise<void>;
  chrome?: PlayerChrome;
  /** Absent means no menu is rendered at all — a static host cannot show one. */
  bookActions?: BookAction[];
  /**
   * Where this reader is in each book, ON THEIR OTHER DEVICES.
   *
   * Values and promises only — the engine never names `fetch`, because the host
   * is the only layer that knows whether anyone is signed in, what a credential
   * is, and which transport survives a page going away. ABSENT IS THE DEFAULT
   * AND ABSENT IS TODAY'S BEHAVIOUR: a signed-out listener stays
   * localStorage-only, and no anonymous id is minted for them.
   */
  remoteProgress?: RemoteProgressBackend;
  /**
   * A short label for THIS device, shown in the offer ("…on phone?"). Coarse by
   * intent — phone/tablet/desktop. The host supplies it because the host is
   * where a device class can be decided without fingerprinting anyone.
   */
  remoteProgressDevice?: string;
  /**
   * Absent means a chapter row keeps the browser's own context menu. Taking
   * that away and offering nothing in its place is strictly worse than leaving
   * it, so the player only claims the gesture when a host has something to put
   * behind it. See docs/spec-chapter-list.md §6.
   */
  chapterActions?: ChapterAction[];
}

function makeRefs(): ShellRefs {
  const keys = [
    'library', 'bookList', 'searchInput', 'searchResults', 'searchSpinner', 'playerView', 'readingProgress', 'readingProgressFill', 'backBtn', 'nowPlaying', 'bookTitle',
    'resumeOffer', 'resumeOfferText', 'resumeOfferGo', 'resumeOfferNo',
    'chapterTitle', 'chapterList', 'divider', 'contentArea', 'chapterPanel',
    'transcriptPanel', 'readingChapter', 'sourceLink', 'lastUpdated', 'modeToggle', 'modeFull', 'modeSummary',
    'miniPrev', 'miniPlay', 'miniNext', 'tsDec', 'tsInc', 'followBtn',
    'readingBtn', 'transcriptChunks', 'currentTime', 'totalTime', 'trackBar',
    'progress', 'startBtn', 'back30', 'prevBtn', 'playBtn', 'nextBtn', 'fwd30', 'endBtn', 'speedBtn',
    'bookSearchInput', 'bookSearchResults', 'bookSearchNav', 'bookSearchPos',
    'bookSearchPrev', 'bookSearchNext', 'bookSearchClose',
    'bookSearchNow', 'bookSearchScope', 'bookSearchList',
  ] as const;
  const refs = {} as Record<string, unknown>;
  for (const k of keys) refs[k] = createRef();
  return refs as unknown as ShellRefs;
}

function init(opts: PlayerOptions): void {
  const chrome = opts.chrome ?? {};

  // Marked on the container rather than on #player-view, because the library is
  // a sibling of the player view and needs to respond to embedding too.
  // player.css scopes its reset and its palette to this class, so the stylesheet
  // stops at the player instead of restyling the host's whole document.
  opts.container.classList.add('rs-player');
  // …and an embedding host takes its page back. Marked here rather than
  // required in the host's HTML so no consumer has to change anything, and
  // stated as the negative so the standalone shell — most consumers — is styled
  // from the stylesheet alone and never flashes unstyled. A host that wants the
  // guarantee before this line runs can set the class in its own <body>.
  document.body.classList.toggle('rs-embedded-page', !!opts.embedded);

  opts.container.classList.toggle('player-embedded-host', !!opts.embedded);
  opts.container.classList.toggle('player-no-library-heading', chrome.libraryHeading === false);

  const refs = makeRefs();
  render(
    <Shell
      title={opts.title ?? 'audiobook'}
      hideBackButton={chrome.back === false}
      hideNowPlaying={chrome.nowPlaying === false}
      refs={refs}
    />,
    opts.container,
  );

  // feedback.js is a separate artifact loaded by the host page; a site that
  // does not include it simply has no feedback link.
  const feedback = (globalThis as { RepoStoryFeedback?: { init: (url?: string) => void } })
    .RepoStoryFeedback;
  feedback?.init(opts.feedbackUrl);

  const engine = new PlayerEngine(opts, refs, safeStorage());
  engine.start();
}

/**
 * What playback recorded when it last failed, oldest first.
 *
 * Exposed because the failures that matter happen on a phone with its screen
 * off, where there is no console to read and nobody at the machine: the host
 * renders this back to the person who was listening.
 */
function diagnostics(): DiagEntry[] {
  // safeStorage already answers null for storage that is blocked or refuses to
  // be read; the try stays for readDiag, which parses whatever it is handed.
  try {
    return readDiag(safeStorage().getItem('rs-diag'));
  } catch {
    return [];
  }
}

/**
 * The book a launch should open, or null: the newest place this reader was, on
 * this device or on any device in `remote` (the host's progress backend's
 * `list()`). `knownIds`, when given, is the library now; anything else is
 * skipped rather than opened as a 404.
 *
 * For hosts that route for themselves (autoOpenLast:false) and so decide WHEN
 * to resume; the player owns WHICH, because it owns the stored records.
 */
function resumeTarget(remote: RemoteRecord[] = [], knownIds?: string[]): string | null {
  // safeStorage is the whole guard: a getter that throws (iOS "Block All
  // Cookies") reads as an empty store, and an empty store resumes nothing.
  const known = knownIds ? new Set(knownIds) : null;
  return resumeBookId(safeStorage(), remote, known ? (id) => known.has(id) : undefined);
}

/**
 * resumeTarget's choice with the place in that book -- {bookId, chapterN,
 * seconds, progress, at} or null -- for a host's "Continue reading". Same
 * guard: a store that throws reads as empty, and empty offers nothing.
 */
function resumePoint(remote: RemoteRecord[] = [], knownIds?: string[]): ResumePoint | null {
  const known = knownIds ? new Set(knownIds) : null;
  return resumePointOf(safeStorage(), remote, known ? (id) => known.has(id) : undefined);
}

/**
 * A host's "Continue reading" was tapped on `point` (a resumePoint answer):
 * the next book opened lands there, and that place counts as taken -- not
 * offered again, here or in the book, even if it cannot land (release review,
 * 2026-10-13: a chapter gone from this build offered the same point forever).
 */
function continueAt(point: ResumePoint | null): void {
  acceptPoint(safeStorage(), point);
  landAt(point);
}

// Named, not default: esbuild's globalName would otherwise expose the API as
// RepoStoryPlayer.default.init and silently break every host.
export { init, diagnostics, resumeTarget, resumePoint, continueAt };
