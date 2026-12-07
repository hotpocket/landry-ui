/**
 * Library.tsx — the book list, flat or nested.
 *
 * Nested when the payload carries a tree, flat otherwise. karagame and
 * brandonlandry.com send no tree at all and must keep rendering exactly as they
 * did, so the flat array stays the fallback rather than a legacy path.
 *
 * The per-book menu is the one deliberate seam for hosts. It is absent unless
 * the host passes `bookActions`, so a static site cannot render a menu whose
 * every action would 404. Items cross the boundary as values and callbacks —
 * never as components — which is what lets books.landry.bot supply a menu while
 * staying vanilla with no toolchain.
 */

import type { BookAction } from '../index.tsx';

export interface LibraryBook {
  book_id?: string;
  slug?: string;
  title?: string;
  description?: string;
  duration: number;
  chapters: unknown[];
  /** A short host-supplied label for the row (books.landry.bot: Public /
   *  Private). The player attaches no meaning to it; absent renders nothing. */
  badge?: string;
  /** Optional second short label (e.g. "Expires in 29 days" for one-offs). */
  secondaryBadge?: string;
}

export interface TreeNode {
  name: string;
  path: string;
  children?: TreeNode[];
  books?: LibraryBook[];
}

export interface LibraryProps {
  books: LibraryBook[];
  tree?: TreeNode | null;
  formatTime: (s: number) => string;
  progressStatus: (bookIdx: number) => '' | 'in-progress' | 'complete';
  offlineState: Record<number, 'downloading' | 'downloaded' | 'error' | undefined>;
  onOpen: (bookIdx: number) => void;
  onDownload: (bookIdx: number) => void;
  bookActions?: BookAction[];
  openMenuFor: number | null;
  onToggleMenu: (bookIdx: number | null) => void;
}

/**
 * The flat books array is the index space for progress and routing, so a book
 * rendered from the tree has to resolve back to its position in it. Identity
 * comparison is not enough: tree and books arrive as separate JSON objects
 * describing the same book.
 */
export function bookIndex(books: LibraryBook[], book: LibraryBook): number {
  const key = book.book_id ?? book.slug;
  return books.findIndex((b) => (b.book_id ?? b.slug) === key);
}

function hasContent(tree: TreeNode | null | undefined): boolean {
  return !!tree && ((tree.children?.length ?? 0) > 0 || (tree.books?.length ?? 0) > 0);
}

export function Library(props: LibraryProps) {
  return hasContent(props.tree)
    ? <TreeLevel node={props.tree!} {...props} />
    : <>{props.books.map((b, i) => <BookItem key={i} book={b} idx={i} {...props} />)}</>;
}

function TreeLevel({ node, ...props }: { node: TreeNode } & LibraryProps) {
  return (
    <>
      {(node.books ?? []).map((book) => {
        const idx = bookIndex(props.books, book);
        return idx >= 0
          ? <BookItem key={idx} book={props.books[idx]} idx={idx} {...props} />
          : null;
      })}
      {(node.children ?? []).map((child) => (
        <div class="lib-group" data-path={child.path} key={child.path}>
          <div class="lib-group-name">{child.name}</div>
          <div class="lib-group-body">
            <TreeLevel node={child} {...props} />
          </div>
        </div>
      ))}
    </>
  );
}

function BookItem({ book, idx, ...p }: { book: LibraryBook; idx: number } & LibraryProps) {
  const offline = p.offlineState[idx];
  // An icon, not a word. This was a 128px pill on every row, sitting beside the
  // title and reading as the primary thing to do with a book — which it is not:
  // the primary thing to do with a book is open it. The action itself now has a
  // home in the chapter menu (docs/spec-chapter-list.md §6); what stays here is
  // the at-a-glance REPORT of offline state, and a way in for a reader who is
  // choosing what to take on a journey and is on the shelf, not inside a book.
  // The two are never on screen together.
  const dlGlyph = offline === 'downloaded' ? '✓'
    : offline === 'downloading' ? '⋯'
    : offline === 'error' ? '↻'
    : '⇣';
  // The name is what a screen reader reads and what a hover explains; the glyph
  // carries none of it, so this is not decoration.
  const dlName = offline === 'downloaded' ? 'Downloaded — available offline'
    : offline === 'downloading' ? 'Download in progress'
    : offline === 'error' ? 'Download failed — click to retry'
    : 'Download all chapters for offline';
  const menuOpen = p.openMenuFor === idx;
  const actions = (p.bookActions ?? []).filter((a) => !a.enabled || a.enabled(book));

  return (
    <div class="book-item">
      {/* Opening a book is the primary action in this view, and it lived on a
          bare div: no role, no focus, no key handler. The download and menu
          buttons beside it are real buttons, so tabbing through the library
          looked like it worked. role+tabIndex rather than a <button> because a
          button element resets the typography of the title, meta and
          description inside it and cannot legally contain them. */}
      <div
        class="book-open"
        role="button"
        tabIndex={0}
        aria-label={`Open ${book.title}`}
        style="flex: 1; cursor: pointer"
        onClick={() => p.onOpen(idx)}
        onKeyDown={(e: KeyboardEvent) => {
          // Space scrolls the page by default, which is the wrong answer for
          // something announced as a button.
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          p.onOpen(idx);
        }}
      >
        <div class="title">{book.title}</div>
        <div class="meta">
          {book.chapters.length} chapters &middot; {p.formatTime(book.duration)}
          {book.badge ? <span class="book-badge">{book.badge}</span> : null}
          {book.secondaryBadge ? <span class="book-badge book-badge-secondary">{book.secondaryBadge}</span> : null}
        </div>
        {book.description ? <div class="book-desc">{book.description}</div> : null}
      </div>
      <div class="book-actions">
        <button
          class={'dl-btn' + (offline ? ' ' + offline : '')}
          title={dlName}
          aria-label={dlName}
          onClick={(e) => {
            e.stopPropagation();
            // 'error' stays clickable: the failed state IS the retry button.
            if (offline === 'downloading' || offline === 'downloaded') return;
            p.onDownload(idx);
          }}
        >{dlGlyph}</button>
        {actions.length ? (
          <div class="book-menu">
            <button
              class="book-menu-btn"
              id={`book-menu-btn-${idx}`}
              title="More"
              aria-haspopup="menu"
              aria-expanded={menuOpen ? 'true' : 'false'}
              onClick={(e) => {
                e.stopPropagation();
                p.onToggleMenu(menuOpen ? null : idx);
              }}
            >
              &#8943;
            </button>
            {menuOpen ? (
              <div class="book-menu-items" role="menu">
                {actions.map((a) => (
                  <button
                    class="book-menu-item"
                    role="menuitem"
                    key={a.id}
                    data-action={a.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      p.onToggleMenu(null);
                      a.onSelect(book);
                    }}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <div class={'progress-dot ' + p.progressStatus(idx)} />
      </div>
    </div>
  );
}
