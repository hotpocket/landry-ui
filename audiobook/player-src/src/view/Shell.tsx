/**
 * Shell.tsx — the player's DOM contract.
 *
 * Every id and class here is asserted by the Playwright suites, and by three
 * host stylesheets. The port reproduces the structure exactly: this is the
 * parity bar, so idiomatic-but-different markup would be a regression even
 * where it looked better.
 *
 * Preact owns structure only. The 60 fps updates — progress widths, active
 * chunk classes, the clock — stay imperative through refs, because re-rendering
 * a component tree every frame to move one CSS width is the wrong tool, not a
 * concession.
 */

import type { RefObject } from 'preact';

export interface ShellProps {
  title: string;
  hideBackButton: boolean;
  hideNowPlaying: boolean;
  refs: ShellRefs;
}

/** Every node the engine mutates directly, collected in one place. */
export interface ShellRefs {
  library: RefObject<HTMLDivElement>;
  bookList: RefObject<HTMLDivElement>;
  searchInput: RefObject<HTMLInputElement>;
  searchResults: RefObject<HTMLDivElement>;
  searchSpinner: RefObject<HTMLSpanElement>;
  playerView: RefObject<HTMLDivElement>;
  readingProgress: RefObject<HTMLDivElement>;
  readingProgressFill: RefObject<HTMLDivElement>;
  resumeOffer: RefObject<HTMLDivElement>;
  resumeOfferText: RefObject<HTMLSpanElement>;
  resumeOfferGo: RefObject<HTMLButtonElement>;
  resumeOfferNo: RefObject<HTMLButtonElement>;
  backBtn: RefObject<HTMLButtonElement>;
  nowPlaying: RefObject<HTMLDivElement>;
  bookTitle: RefObject<HTMLDivElement>;
  chapterTitle: RefObject<HTMLDivElement>;
  chapterList: RefObject<HTMLUListElement>;
  divider: RefObject<HTMLDivElement>;
  contentArea: RefObject<HTMLDivElement>;
  chapterPanel: RefObject<HTMLDivElement>;
  transcriptPanel: RefObject<HTMLDivElement>;
  readingChapter: RefObject<HTMLDivElement>;
  sourceLink: RefObject<HTMLAnchorElement>;
  lastUpdated: RefObject<HTMLTimeElement>;
  modeToggle: RefObject<HTMLSpanElement>;
  modeFull: RefObject<HTMLButtonElement>;
  modeSummary: RefObject<HTMLButtonElement>;
  miniPrev: RefObject<HTMLButtonElement>;
  miniPlay: RefObject<HTMLButtonElement>;
  miniNext: RefObject<HTMLButtonElement>;
  tsDec: RefObject<HTMLButtonElement>;
  tsInc: RefObject<HTMLButtonElement>;
  followBtn: RefObject<HTMLButtonElement>;
  readingBtn: RefObject<HTMLButtonElement>;
  transcriptChunks: RefObject<HTMLDivElement>;
  currentTime: RefObject<HTMLSpanElement>;
  totalTime: RefObject<HTMLSpanElement>;
  trackBar: RefObject<HTMLDivElement>;
  progress: RefObject<HTMLDivElement>;
  startBtn: RefObject<HTMLButtonElement>;
  back30: RefObject<HTMLButtonElement>;
  prevBtn: RefObject<HTMLButtonElement>;
  playBtn: RefObject<HTMLButtonElement>;
  nextBtn: RefObject<HTMLButtonElement>;
  fwd30: RefObject<HTMLButtonElement>;
  endBtn: RefObject<HTMLButtonElement>;
  speedBtn: RefObject<HTMLButtonElement>;
  bookSearchInput: RefObject<HTMLInputElement>;
  bookSearchResults: RefObject<HTMLDivElement>;
  bookSearchNav: RefObject<HTMLSpanElement>;
  bookSearchPos: RefObject<HTMLSpanElement>;
  bookSearchPrev: RefObject<HTMLButtonElement>;
  bookSearchNext: RefObject<HTMLButtonElement>;
  bookSearchClose: RefObject<HTMLButtonElement>;
  bookSearchNow: RefObject<HTMLDivElement>;
  bookSearchScope: RefObject<HTMLDivElement>;
  bookSearchList: RefObject<HTMLDivElement>;
}

export function Shell({ title, hideBackButton, hideNowPlaying, refs }: ShellProps) {
  return (
    <>
      <div class="library" id="library" ref={refs.library}>
        <div class="library-head">
          <h1>{title}</h1>
          {/* The spinner is a 6px pip, not a modal or a bar: loading a
              transcript is background work that must not imply the library is
              unusable. Its title says what is loading, so a hover or a tap
              explains it without spending any layout on the explanation. */}
          <span
            class="search-spinner"
            id="search-spinner"
            ref={refs.searchSpinner}
            title=""
            hidden
          />
        </div>
        <input
          class="search-input"
          id="search-input"
          type="search"
          placeholder="Search titles and transcripts…"
          autocomplete="off"
          ref={refs.searchInput}
        />
        <div class="search-results" id="search-results" ref={refs.searchResults} hidden />
        <div class="book-list" id="book-list" ref={refs.bookList} />
      </div>
      <div class="player-view" id="player-view" ref={refs.playerView}>
        {/* Reading mode hides the transport, the track bar and the chapter
            list, and every indication of position goes with them. This says
            how far through the CURRENT CHAPTER playback is — the unit a reader
            is actually in — without giving the chrome back. Hidden by CSS
            outside reading mode. */}
        <div class="reading-progress" id="reading-progress" ref={refs.readingProgress}>
          <div class="reading-progress-fill" id="reading-progress-fill" ref={refs.readingProgressFill} />
        </div>
        {/* Where the same reader left this book on another device.
            Non-blocking and hidden until there is something to say: an offer,
            never a seek. A device that was paused for a month must not be able
            to yank a listener mid-sentence because it woke up — so the merge is
            last-write-wins, and the WIN is this row. */}
        <div class="resume-offer" id="resume-offer" ref={refs.resumeOffer} hidden>
          <span class="resume-offer-text" id="resume-offer-text" ref={refs.resumeOfferText} />
          <button class="resume-offer-go" id="resume-offer-go" ref={refs.resumeOfferGo}>
            Continue
          </button>
          <button class="resume-offer-no" id="resume-offer-no" ref={refs.resumeOfferNo}>
            Dismiss
          </button>
        </div>
        <button
          class="back-btn"
          id="back-btn"
          ref={refs.backBtn}
          style={hideBackButton ? 'display:none' : undefined}
        >
          &larr; Library
        </button>
        <div
          class="now-playing"
          ref={refs.nowPlaying}
          style={hideNowPlaying ? 'display:none' : undefined}
        >
          <div class="book-title" id="book-title" ref={refs.bookTitle} />
          <div class="chapter-title" id="chapter-title" ref={refs.chapterTitle} />
        </div>
        {/* Search inside this book (docs/spec-book-search.md): the box, the
            match bar beside it once a match is picked, and the list of
            chapters that match, dropped over the content while typing. */}
        <div class="book-search" id="book-search">
          <div class="book-search-row">
            <input
              class="book-search-input"
              id="book-search-input"
              type="search"
              placeholder="Search this book…"
              aria-label="Search this book"
              autocomplete="off"
              ref={refs.bookSearchInput}
            />
            <span class="book-search-nav" id="book-search-nav" ref={refs.bookSearchNav} hidden>
              <span class="book-search-pos" id="book-search-pos" ref={refs.bookSearchPos} />
              <button class="bs-btn" id="book-search-prev" title="Previous match" aria-label="Previous match" ref={refs.bookSearchPrev}>
                &#8249;
              </button>
              <button class="bs-btn" id="book-search-next" title="Next match" aria-label="Next match" ref={refs.bookSearchNext}>
                &#8250;
              </button>
              <button class="bs-btn" id="book-search-close" title="Close search" aria-label="Close search" ref={refs.bookSearchClose}>
                &#10005;
              </button>
            </span>
          </div>
          {/* Above where the results drop, so the chapter playing stays
              readable while they cover the chapter list. Only where the
              header above does not already name it. */}
          <div class="book-search-now" id="book-search-now" ref={refs.bookSearchNow}
            style={hideNowPlaying ? undefined : 'display:none'} />
          <div class="book-search-results" id="book-search-results" ref={refs.bookSearchResults} hidden>
            <div class="bs-scope" id="book-search-scope" role="radiogroup" aria-label="Search in"
              ref={refs.bookSearchScope}>
              <label class="bs-scope-opt"><input type="radio" name="bs-scope" value="chapter" checked /> This chapter</label>
              <label class="bs-scope-opt"><input type="radio" name="bs-scope" value="book" /> This book</label>
              <label class="bs-scope-opt"><input type="radio" name="bs-scope" value="all" /> All books</label>
            </div>
            <div class="bs-list" id="book-search-list" ref={refs.bookSearchList} />
          </div>
        </div>
        <div class="content-area" ref={refs.contentArea}>
          <div class="chapter-panel" style="flex: 0 0 50%" ref={refs.chapterPanel}>
            <div class="chapter-panel-header">
              <h3>Chapters</h3>
            </div>
            <ul class="chapter-list" id="chapter-list" ref={refs.chapterList} />
          </div>
          <div class="panel-divider" ref={refs.divider} />
          <div
            class="transcript-panel"
            style="flex: 0 0 calc(50% - 5px)"
            ref={refs.transcriptPanel}
          >
            {/* Reading mode only. The chapter list normally says which chapter
                this is, and reading mode hides it — so the label moves here,
                above the row whose buttons change it. */}
            <div class="reading-chapter" id="reading-chapter" ref={refs.readingChapter} />
            <div class="transcript-panel-header">
              <h3>Transcript</h3>
              {/* The link to the original source, labelled by its date when
                  recorded (or "YouTube" / "Original source" when undated).
                  Shown whenever the transcript carries source_url; hidden by
                  default so a book of original prose never flashes a link
                  before the engine hides it. Text is set per chapter. */}
              <span class="transcript-dates">
                <a
                  class="source-link"
                  id="source-link"
                  style="display:none"
                  target="_blank"
                  rel="noopener noreferrer"
                  ref={refs.sourceLink}
                >
                </a>
                <time id="last-updated" class="last-updated" style="display:none" ref={refs.lastUpdated} />
              </span>
              <span class="mode-toggle" id="mode-toggle" style="display:none" ref={refs.modeToggle}>
                <button class="mode-btn" id="mode-full" title="Full chapter audio + transcript" ref={refs.modeFull}>
                  Full
                </button>
                <button class="mode-btn" id="mode-summary" title="Condensed summary audio + transcript" ref={refs.modeSummary}>
                  Summary
                </button>
              </span>
              <span class="th-spacer" />
              {/* The controls are one unit: on a narrow screen the header
                  breaks between the dates and this group, never inside it —
                  a flat row once stranded A− beside the date and sent A+ to
                  the next line. Reading mode's transport is a second group
                  inside it, so the only break seven buttons may take on the
                  narrowest phones is between the two. */}
              <span class="th-controls">
              <span class="th-group">
              {/* Reading mode drops the transport and the chapter list, which
                  between them were the only ways to change chapter — so
                  prev/next join the one row that survives. */}
              <button class="mini-nav-btn" id="mini-prev-btn" title="Previous chapter" ref={refs.miniPrev}>
                &laquo;
              </button>
              <button class="mini-play-btn" id="mini-play-btn" title="Play/pause" ref={refs.miniPlay}>
                &#9654;
              </button>
              <button class="mini-nav-btn mini-next" id="mini-next-btn" title="Next chapter" ref={refs.miniNext}>
                &raquo;
              </button>
              </span>
              <span class="th-group">
              <button class="ts-btn ts-dec" id="ts-dec" title="Smaller text" ref={refs.tsDec}>
                A&#8722;
              </button>
              <button class="ts-btn ts-inc" id="ts-inc" title="Larger text" ref={refs.tsInc}>
                A+
              </button>
              <button class="follow-btn" id="follow-btn" title="Follow along with playback" ref={refs.followBtn}>
                &#8982; follow
              </button>
              <button class="reading-btn" id="reading-btn" title="Reading mode — transcript only" ref={refs.readingBtn}>
                &#9707; read
              </button>
              </span>
              </span>
            </div>
            <div class="transcript-chunks" id="transcript-chunks" ref={refs.transcriptChunks} />
          </div>
        </div>
        <div class="player-controls">
          <div class="time-display">
            <span id="current-time" ref={refs.currentTime}>0:00</span>
            <span id="total-time" ref={refs.totalTime}>0:00</span>
          </div>
          <div class="track-bar" id="track-bar" ref={refs.trackBar}>
            <div class="progress" id="progress" ref={refs.progress} />
          </div>
          <div class="controls">
            <button id="btn-back30" ref={refs.back30}>-30s</button>
            <button id="btn-start" title="First chapter" aria-label="First chapter" ref={refs.startBtn}>&laquo;</button>
            <button id="btn-prev" title="Previous chapter" aria-label="Previous chapter" ref={refs.prevBtn}>&lsaquo;</button>
            <button class="play-btn" id="play-btn" ref={refs.playBtn}>&#9654;</button>
            <button id="btn-next" title="Next chapter" aria-label="Next chapter" ref={refs.nextBtn}>&rsaquo;</button>
            <button id="btn-end" title="Last chapter" aria-label="Last chapter" ref={refs.endBtn}>&raquo;</button>
            <button id="btn-fwd30" ref={refs.fwd30}>+30s</button>
            <button class="speed-btn" id="speed-btn" ref={refs.speedBtn}>1x</button>
          </div>
        </div>
      </div>
    </>
  );
}
