import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Search } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  id: string;
  keys: string[];
  altKeys?: string[];
  desc: string;
  group: 'navigation' | 'system' | 'composer';
}

const SHORTCUTS: ShortcutItem[] = [
  { id: 'nav-1', keys: ['Ctrl', '1'], desc: 'Connected Devices', group: 'navigation' },
  { id: 'nav-2', keys: ['Ctrl', '2'], desc: 'Package Explorer', group: 'navigation' },
  { id: 'nav-3', keys: ['Ctrl', '3'], desc: 'AI Assistant', group: 'navigation' },
  { id: 'nav-4', keys: ['Ctrl', '4'], desc: 'Action Plan Review', group: 'navigation' },
  { id: 'nav-5', keys: ['Ctrl', '5'], desc: 'Journal & Recovery', group: 'navigation' },
  { id: 'nav-6', keys: ['Ctrl', '6'], desc: 'Settings', group: 'navigation' },
  { id: 'nav-7', keys: ['Ctrl', '7'], desc: 'About', group: 'navigation' },
  { id: 'sys-k', keys: ['Ctrl', 'K'], desc: 'Command Palette', group: 'system' },
  { id: 'sys-r', keys: ['Ctrl', 'R'], altKeys: ['F5'], desc: 'Refresh device inventory', group: 'system' },
  { id: 'sys-h', keys: ['Ctrl', '/'], altKeys: ['?'], desc: 'Keyboard shortcuts', group: 'system' },
  { id: 'sys-esc', keys: ['Esc'], desc: 'Close active overlay', group: 'system' },
  { id: 'cmp-e', keys: ['Enter'], desc: 'Send prompt or confirm', group: 'composer' },
  { id: 'cmp-se', keys: ['Shift', 'Enter'], desc: 'Insert line break', group: 'composer' },
];

/* Sculpted miniature keycap deck layout — only keys bound in this console */
const DECK_ROWS: Array<Array<{ label: string; token: string; wide?: number }>> = [
  [
    { label: 'Esc', token: 'esc', wide: 1.2 },
    { label: '1', token: '1' },
    { label: '2', token: '2' },
    { label: '3', token: '3' },
    { label: '4', token: '4' },
    { label: '5', token: '5' },
    { label: '6', token: '6' },
    { label: '7', token: '7' },
    { label: 'F5', token: 'f5', wide: 1.15 },
  ],
  [
    { label: 'Shift', token: 'shift', wide: 1.65 },
    { label: 'R', token: 'r' },
    { label: 'K', token: 'k' },
    { label: '/', token: '/' },
    { label: '?', token: '?' },
    { label: 'Enter', token: 'enter', wide: 2.15 },
    { label: 'Ctrl', token: 'ctrl', wide: 1.65 },
  ],
];

function norm(key: string): string {
  const k = key.toLowerCase();
  if (k === 'control') return 'ctrl';
  if (k === 'escape') return 'esc';
  return k;
}

export const KeyboardShortcutsModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [activeKeyFilter, setActiveKeyFilter] = useState<string | null>(null);
  const [hoveredShortcutId, setHoveredShortcutId] = useState<string | null>(null);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveKeyFilter(null);
      setHoveredShortcutId(null);
      setPressedKey(null);
      return;
    }

    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeKeyFilter || query) {
          setActiveKeyFilter(null);
          setQuery('');
        } else {
          onClose();
        }
        return;
      }
      setPressedKey(norm(e.key));
    };
    const onUp = () => setPressedKey(null);

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [isOpen, activeKeyFilter, query, onClose]);

  const hoveredTokens = useMemo(() => {
    const set = new Set<string>();
    const row = SHORTCUTS.find((s) => s.id === hoveredShortcutId);
    if (row) {
      row.keys.forEach((k) => set.add(norm(k)));
      row.altKeys?.forEach((k) => set.add(norm(k)));
    }
    if (pressedKey) set.add(pressedKey);
    if (activeKeyFilter) set.add(activeKeyFilter);
    return set;
  }, [hoveredShortcutId, pressedKey, activeKeyFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUTS.filter((s) => {
      const tokens = [...s.keys, ...(s.altKeys || [])].map(norm);
      if (activeKeyFilter && !tokens.includes(activeKeyFilter)) return false;
      if (!q) return true;
      return `${tokens.join(' ')} ${s.desc} ${s.group}`.toLowerCase().includes(q);
    });
  }, [query, activeKeyFilter]);

  if (!isOpen) return null;

  const navItems = filtered.filter((s) => s.group === 'navigation');
  const sysItems = filtered.filter((s) => s.group === 'system');
  const cmpItems = filtered.filter((s) => s.group === 'composer');

  const isRowHighlighted = (item: ShortcutItem) => {
    if (!pressedKey) return false;
    const tokens = [...item.keys, ...(item.altKeys || [])].map(norm);
    return tokens.includes(pressedKey);
  };

  const toggleKeyFilter = (token: string) => {
    setActiveKeyFilter((prev) => (prev === token ? null : token));
  };

  const renderRow = (item: ShortcutItem) => (
    <li
      key={item.id}
      className={`km-row ${isRowHighlighted(item) ? 'is-live' : ''}`}
      onMouseEnter={() => setHoveredShortcutId(item.id)}
      onMouseLeave={() => setHoveredShortcutId(null)}
    >
      <span className="km-label">{item.desc}</span>
      <span className="km-combo">
        {item.keys.map((k, idx) => (
          <React.Fragment key={`${item.id}-${k}`}>
            {idx > 0 && <span className="km-sep">+</span>}
            <kbd className={`km-cap ${hoveredTokens.has(norm(k)) ? 'is-active' : ''}`}>{k}</kbd>
          </React.Fragment>
        ))}
        {item.altKeys?.map((ak) => (
          <React.Fragment key={`${item.id}-alt-${ak}`}>
            <span className="km-sep">/</span>
            <kbd className={`km-cap ${hoveredTokens.has(norm(ak)) ? 'is-active' : ''}`}>{ak}</kbd>
          </React.Fragment>
        ))}
      </span>
    </li>
  );

  return (
    <div
      className="modal-overlay km-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="km-heading"
    >
      <div className="modal-box km-sheet glass-mold" onClick={(e) => e.stopPropagation()}>
        {/* Top Row: Quiet Confident Title + Minimal Underlined Filter + Close */}
        <header className="km-head">
          <div className="km-head-title">
            <h2 id="km-heading">Keyboard Shortcuts</h2>
            <span className="km-meta">{filtered.length} bindings</span>
          </div>

          <div className="km-head-controls">
            <label className="km-filter">
              <Search size={13} strokeWidth={1.75} aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter..."
                aria-label="Filter keyboard shortcuts"
              />
              {(query || activeKeyFilter) && (
                <button
                  type="button"
                  className="km-filter-clear"
                  onClick={() => {
                    setQuery('');
                    setActiveKeyFilter(null);
                  }}
                  aria-label="Clear filter"
                >
                  <X size={11} />
                </button>
              )}
            </label>

            <button
              type="button"
              className="tzd-top-circle-btn km-close"
              onClick={onClose}
              aria-label="Close keyboard shortcuts"
              title="Close (Esc)"
            >
              <X size={15} strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Signature Hero Element: Interactive Hardware Keymap Deck */}
        <div className="km-deck" aria-label="Interactive keymap preview">
          <span className="km-deck-sheen" aria-hidden="true" />
          {DECK_ROWS.map((row, ri) => (
            <div key={ri} className="km-deck-row">
              {row.map((cap) => {
                const isActive = hoveredTokens.has(cap.token);
                const isPressed = pressedKey === cap.token;
                const isFiltered = activeKeyFilter === cap.token;
                return (
                  <button
                    key={cap.token}
                    type="button"
                    style={{ flex: cap.wide ?? 1 }}
                    onClick={() => toggleKeyFilter(cap.token)}
                    aria-pressed={isFiltered}
                    title={`Filter shortcuts using ${cap.label}`}
                    className={`km-deck-key ${isActive ? 'is-lit' : ''} ${isPressed ? 'is-down' : ''} ${isFiltered ? 'is-locked' : ''}`}
                  >
                    {cap.label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Flat Hairline-Ruled 2-Column Diagnostic Keymap (Zero box-inside-box clutter!) */}
        <div className="km-body modal-body">
          {filtered.length === 0 ? (
            <div className="km-empty">
              <span>No shortcuts match this filter.</span>
              <button
                type="button"
                className="km-reset-link"
                onClick={() => {
                  setQuery('');
                  setActiveKeyFilter(null);
                }}
              >
                Show all shortcuts
              </button>
            </div>
          ) : (
            <div className="km-columns">
              <div className="km-col">
                {navItems.length > 0 && (
                  <section aria-label="Navigation shortcuts">
                    <div className="km-section-label">Navigation</div>
                    <ul className="km-list">{navItems.map(renderRow)}</ul>
                  </section>
                )}
              </div>

              <div className="km-col">
                {sysItems.length > 0 && (
                  <section aria-label="System shortcuts">
                    <div className="km-section-label">System</div>
                    <ul className="km-list">{sysItems.map(renderRow)}</ul>
                  </section>
                )}
                {cmpItems.length > 0 && (
                  <section aria-label="Composer shortcuts" style={{ marginTop: 18 }}>
                    <div className="km-section-label">Composer</div>
                    <ul className="km-list">{cmpItems.map(renderRow)}</ul>
                  </section>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Quiet Single-Hairline Footer */}
        <footer className="km-foot">
          <span className="km-foot-note">
            {activeKeyFilter
              ? `Filtered by key "${activeKeyFilter.toUpperCase()}"`
              : 'Hover a row or tap any key above to inspect bindings'}
          </span>
          <button type="button" className="km-done" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
};
