import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  LayoutDashboard,
  Package,
  Bot,
  History,
  Settings,
  Info,
  RefreshCw,
  Keyboard,
  ShieldCheck,
  ListFilter,
  X,
  CornerDownLeft,
} from 'lucide-react';
import { DevicePackage } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (
    tab: 'devices' | 'packages' | 'ai' | 'plan' | 'history' | 'settings' | 'about',
    searchParam?: string
  ) => void;
  onRescan: () => void;
  onOpenCandidateModal: () => void;
  onOpenShortcutsModal: () => void;
  packages: DevicePackage[];
}

type CmdGroup = 'Navigation' | 'Actions' | 'Packages' | 'Help';

interface CommandItem {
  id: string;
  group: CmdGroup;
  title: string;
  subtitle?: string;
  keys?: string[];
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  isPackage?: boolean;
  run: () => void;
}

export const CommandPalette: React.FC<Props> = ({
  isOpen,
  onClose,
  onNavigate,
  onRescan,
  onOpenCandidateModal,
  onOpenShortcutsModal,
  packages,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const baseCommands = useMemo<CommandItem[]>(
    () => [
      {
        id: 'nav-devices',
        group: 'Navigation',
        title: 'Dashboard',
        subtitle: 'Device connection & safety layers',
        keys: ['Ctrl', '1'],
        icon: LayoutDashboard,
        run: () => onNavigate('devices'),
      },
      {
        id: 'nav-packages',
        group: 'Navigation',
        title: 'Package Explorer',
        subtitle: 'System, vendor & user packages',
        keys: ['Ctrl', '2'],
        icon: Package,
        run: () => onNavigate('packages'),
      },
      {
        id: 'nav-ai',
        group: 'Navigation',
        title: 'AI Assistant',
        subtitle: 'Scoped debloat planning',
        keys: ['Ctrl', '3'],
        icon: Bot,
        run: () => onNavigate('ai'),
      },
      {
        id: 'nav-plan',
        group: 'Navigation',
        title: 'Action Plan',
        subtitle: 'Review proposed actions before execution',
        keys: ['Ctrl', '4'],
        icon: ShieldCheck,
        run: () => onNavigate('plan'),
      },
      {
        id: 'nav-history',
        group: 'Navigation',
        title: 'Journal & Recovery',
        subtitle: 'Snapshots & one-click rollback',
        keys: ['Ctrl', '5'],
        icon: History,
        run: () => onNavigate('history'),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        title: 'Settings',
        subtitle: 'Providers, theme & ADB path',
        keys: ['Ctrl', '6'],
        icon: Settings,
        run: () => onNavigate('settings'),
      },
      {
        id: 'nav-about',
        group: 'Navigation',
        title: 'About',
        subtitle: 'Version & architecture',
        keys: ['Ctrl', '7'],
        icon: Info,
        run: () => onNavigate('about'),
      },
      {
        id: 'action-rescan',
        group: 'Actions',
        title: 'Rescan device',
        subtitle: 'Refresh connected target & package states',
        keys: ['Ctrl', 'R'],
        icon: RefreshCw,
        run: onRescan,
      },
      {
        id: 'action-candidates',
        group: 'Actions',
        title: 'Candidate inventory',
        subtitle: 'Open read-only package browser',
        icon: ListFilter,
        run: onOpenCandidateModal,
      },
      {
        id: 'action-shortcuts',
        group: 'Help',
        title: 'Keyboard shortcuts',
        subtitle: 'View navigation & composer hotkeys',
        keys: ['Ctrl', '/'],
        icon: Keyboard,
        run: onOpenShortcutsModal,
      },
    ],
    [onNavigate, onRescan, onOpenCandidateModal, onOpenShortcutsModal]
  );

  const flatItems = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return baseCommands;

    const matchedBase = baseCommands.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.subtitle && c.subtitle.toLowerCase().includes(q)) ||
        c.group.toLowerCase().includes(q)
    );

    const matchedPkgs: CommandItem[] =
      q.length >= 2
        ? packages
            .filter(
              (p) =>
                p.package_id.toLowerCase().includes(q) ||
                (p.description || '').toLowerCase().includes(q)
            )
            .slice(0, 8)
            .map((p) => ({
              id: `pkg-${p.package_id}`,
              group: 'Packages',
              title: p.package_id,
              subtitle: `${p.state} · ${p.package_type} · ${p.removal_recommendation}`,
              icon: Package,
              isPackage: true,
              run: () => onNavigate('packages', p.package_id),
            }))
        : [];

    return [...matchedBase, ...matchedPkgs];
  }, [query, baseCommands, packages, onNavigate]);

  const groupedItems = useMemo(() => {
    const map = new Map<CmdGroup, Array<CommandItem & { flatIdx: number }>>();
    flatItems.forEach((item, flatIdx) => {
      const bucket = map.get(item.group) || [];
      bucket.push({ ...item, flatIdx });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [flatItems]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-cp-idx="${selectedIndex}"]`) as HTMLElement | null;
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatItems[selectedIndex];
      if (target) {
        target.run();
        onClose();
      }
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className="cp-backdrop" role="presentation" onClick={onClose}>
      <div
        className="cp-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="cp-sheen" aria-hidden="true" />

        {/* Minimal Search Bar */}
        <div className="cp-search-bar">
          <Search size={16} strokeWidth={1.75} className="cp-search-ico" />
          <input
            ref={inputRef}
            type="text"
            className="cp-input"
            placeholder="Search commands or packages…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            aria-label="Search commands or packages"
          />
          {query && (
            <button
              type="button"
              className="cp-clear"
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={13} strokeWidth={1.9} />
            </button>
          )}
          <kbd className="cp-esc">Esc</kbd>
        </div>

        {/* Grouped Command List */}
        <div ref={listRef} className="cp-list" role="listbox" aria-label="Commands">
          {groupedItems.length === 0 ? (
            <div className="cp-empty">
              No commands or packages match “{query}”.
            </div>
          ) : (
            groupedItems.map(([group, items]) => (
              <div key={group} className="cp-group">
                <div className="cp-group-label">{group}</div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = item.flatIdx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-cp-idx={item.flatIdx}
                      className={`cp-item ${active ? 'is-active' : ''}`}
                      onMouseEnter={() => setSelectedIndex(item.flatIdx)}
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                    >
                      <span className="cp-item-ico" aria-hidden="true">
                        <Icon size={15} strokeWidth={1.75} />
                      </span>
                      <span className="cp-item-copy">
                        <strong className={item.isPackage ? 'is-mono' : ''}>{item.title}</strong>
                        {item.subtitle && <span>{item.subtitle}</span>}
                      </span>
                      <span className="cp-item-end">
                        {item.keys ? (
                          <span className="cp-kbd-group">
                            {item.keys.map((k) => (
                              <kbd key={k}>{k}</kbd>
                            ))}
                          </span>
                        ) : active ? (
                          <CornerDownLeft size={13} strokeWidth={1.9} className="cp-enter-ico" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Minimal Footer Hints */}
        <footer className="cp-foot">
          <span>
            <kbd>↑↓</kbd> Navigate
          </span>
          <span>
            <kbd>↵</kbd> Open
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </footer>
      </div>
    </div>,
    document.body
  );
};
