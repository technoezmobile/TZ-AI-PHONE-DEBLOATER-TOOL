import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  ShieldAlert,
  Package,
  Check,
  Copy,
  Terminal,
  RotateCcw,
} from 'lucide-react';
import { DeviceInfo, AndroidUser, DevicePackage } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  device: DeviceInfo | null;
  user: AndroidUser | null;
  packages: DevicePackage[];
}

type FilterTab = 'all' | 'candidates' | 'system' | 'review' | 'protected' | 'removed';

const ROM_UTILITIES = new Set([
  'com.miui.compass',
  'com.miui.notes',
  'com.miui.calculator',
  'com.miui.weather2',
  'com.miui.screenrecorder',
  'com.miui.soundrecorder',
  'com.xiaomi.scanner',
  'com.miui.fm',
  'com.sec.android.app.popupcalculator',
  'com.samsung.android.app.notes',
  'com.google.android.calculator',
  'com.google.android.deskclock',
]);

const CLI_CMD = 'tz-debloater scan --json --user 0';

const isSystemPackage = (p: DevicePackage) =>
  p.package_type === 'System' ||
  p.package_type === 'UpdatedSystem' ||
  (p.list_category || '').toLowerCase() === 'oem' ||
  p.package_id.startsWith('com.mediatek.') ||
  p.package_id.startsWith('vendor.mediatek.') ||
  p.package_id.startsWith('com.miui.') ||
  p.package_id.startsWith('com.xiaomi.') ||
  p.package_id.startsWith('com.sec.') ||
  p.package_id.startsWith('com.samsung.');

export const CandidateListModal: React.FC<Props> = ({
  isOpen,
  onClose,
  device,
  user,
  packages,
}) => {
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    window.setTimeout(() => searchRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const stats = useMemo(() => {
    let candidates = 0;
    let system = 0;
    let review = 0;
    let protectedCount = 0;
    let removed = 0;

    for (const p of packages) {
      if (p.state === 'Uninstalled') {
        removed++;
        continue;
      }
      if (p.removal_eligibility === 'Protected') protectedCount++;
      else if (p.removal_eligibility === 'Eligible') candidates++;
      else review++;
      if (isSystemPackage(p)) system++;
    }

    return {
      total: packages.length,
      candidates,
      system,
      review,
      protected: protectedCount,
      removed,
    };
  }, [packages]);

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packages.filter((p) => {
      if (q) {
        const hit =
          p.package_id.toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.list_category || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (filterTab === 'removed') return p.state === 'Uninstalled';
      if (p.state === 'Uninstalled') return filterTab === 'all';
      if (filterTab === 'candidates') return p.removal_eligibility === 'Eligible';
      if (filterTab === 'system') return isSystemPackage(p);
      if (filterTab === 'review') return p.removal_eligibility === 'ReviewOnly';
      if (filterTab === 'protected') return p.removal_eligibility === 'Protected';
      return true;
    });
  }, [packages, search, filterTab]);

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: stats.total },
    { id: 'candidates', label: 'Candidates', count: stats.candidates },
    { id: 'system', label: 'System', count: stats.system },
    { id: 'review', label: 'Review', count: stats.review },
    { id: 'protected', label: 'Protected', count: stats.protected },
    { id: 'removed', label: 'Removed', count: stats.removed },
  ];

  const handleCopy = (pkgId: string) => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(pkgId)
      .then(() => {
        setCopiedId(pkgId);
        window.setTimeout(() => setCopiedId((curr) => (curr === pkgId ? null : curr)), 1600);
      })
      .catch(() => {});
  };

  const handleCopyCli = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(CLI_CMD)
      .then(() => {
        setCopiedCli(true);
        window.setTimeout(() => setCopiedCli(false), 1600);
      })
      .catch(() => {});
  };

  const getEligibilityLabel = (pkg: DevicePackage) => {
    if (ROM_UTILITIES.has(pkg.package_id)) return { text: 'Utility', cls: 'is-warn' };
    switch (pkg.removal_eligibility) {
      case 'Eligible':
        return { text: 'Eligible', cls: 'is-ok' };
      case 'ReviewOnly':
        return { text: 'Review', cls: 'is-warn' };
      case 'Protected':
        return { text: 'Protected', cls: 'is-err' };
      case 'AlreadyRemoved':
        return { text: 'Removed', cls: 'is-muted' };
      default:
        return { text: 'Review', cls: 'is-muted' };
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === filterTab));
  const hasFilters = Boolean(search.trim() || filterTab !== 'all');

  return createPortal(
    <div className="cm-backdrop" role="presentation" onClick={onClose}>
      <div
        className="cm-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Candidate package inventory"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="cm-head">
          <div className="cm-head-id">
            <span className="cm-ico-box" aria-hidden="true">
              <Package size={16} strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="cm-title">Candidate inventory</h2>
              <p className="cm-sub">
                {device?.brand ? `${device.brand} ${device.model}` : 'No device connected'} · User {user?.id ?? 0} ({user?.name || 'Owner'})
              </p>
            </div>
          </div>

          <button type="button" className="cm-close" onClick={onClose} aria-label="Close candidate inventory">
            <X size={15} strokeWidth={1.9} />
          </button>
        </header>

        {/* Quiet Search + Sliding Underline Tabs */}
        <div className="cm-controls">
          <div className="cm-search-box">
            <Search size={14} strokeWidth={1.75} className="cm-search-ico" />
            <input
              ref={searchRef}
              type="text"
              className="cm-search-inp"
              placeholder="Search by package ID, description, or origin…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="cm-clear-btn"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="cm-tabs-scroll" role="tablist" aria-label="Filter candidate packages">
            <div className="cm-tabs">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filterTab === tab.id}
                  className={`cm-tab ${filterTab === tab.id ? 'is-active' : ''}`}
                  onClick={() => setFilterTab(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className="cm-tab-n">{tab.count}</span>
                </button>
              ))}
              <span
                className="cm-tab-line"
                style={{
                  width: `${100 / tabs.length}%`,
                  transform: `translateX(${activeIdx * 100}%)`,
                }}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="cm-body">
          {filteredCandidates.length === 0 ? (
            <div className="cm-empty">
              <div className="cm-radar" aria-hidden="true">
                <span className="cm-radar-ring" />
                <span className="cm-radar-core">
                  <Package size={18} strokeWidth={1.75} />
                </span>
              </div>
              {packages.length === 0 ? (
                <>
                  <h3>No package inventory scanned yet</h3>
                  <p>
                    Connect an Android device over USB or Wi-Fi ADB and scan its packages to inspect read-only candidates here.
                  </p>
                  <button type="button" className="cm-cli-btn" onClick={handleCopyCli}>
                    <Terminal size={12} strokeWidth={1.75} className="cm-cli-ico" />
                    <code>{CLI_CMD}</code>
                    {copiedCli ? <Check size={12} strokeWidth={2.2} /> : <Copy size={12} strokeWidth={1.75} />}
                  </button>
                </>
              ) : (
                <>
                  <h3>No packages match this filter</h3>
                  <p>Try clearing your search or switching to another category.</p>
                  {hasFilters && (
                    <button
                      type="button"
                      className="cm-reset-btn"
                      onClick={() => {
                        setSearch('');
                        setFilterTab('all');
                      }}
                    >
                      <RotateCcw size={12} />
                      <span>Reset filters</span>
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="cm-list">
              {filteredCandidates.map((pkg) => {
                const isRemoved = pkg.state === 'Uninstalled';
                const status = getEligibilityLabel(pkg);
                return (
                  <div key={pkg.package_id} className={`cm-row ${isRemoved ? 'is-removed' : ''}`}>
                    <div className="cm-row-top">
                      <div className="cm-pkg-wrap">
                        <code className="cm-pkg-id">{pkg.package_id}</code>
                        <button
                          type="button"
                          className="cm-copy-ico"
                          onClick={() => handleCopy(pkg.package_id)}
                          title="Copy package identifier"
                          aria-label={`Copy ${pkg.package_id}`}
                        >
                          {copiedId === pkg.package_id ? (
                            <Check size={12} strokeWidth={2.2} />
                          ) : (
                            <Copy size={12} strokeWidth={1.75} />
                          )}
                        </button>
                      </div>

                      <div className="cm-row-meta">
                        <span className="cm-meta-type">{pkg.package_type}</span>
                        <span className="cm-meta-dot" aria-hidden="true">·</span>
                        <span className={`cm-meta-state ${status.cls}`}>{status.text}</span>
                      </div>
                    </div>

                    <p className="cm-row-desc">
                      {pkg.description || 'No description recorded for this package.'}
                    </p>

                    {pkg.protection_reason && (
                      <div className="cm-row-warn">
                        <ShieldAlert size={11.5} strokeWidth={1.9} />
                        <span>{pkg.protection_reason}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="cm-foot">
          <span className="cm-foot-note">Read-only snapshot · safety policies always take precedence</span>
          <button type="button" className="cm-done" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
};
