import React, { useState, useMemo, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Search,
  CheckSquare,
  Square,
  RotateCcw,
  Trash2,
  PowerOff,
  Power,
  X,
  ChevronRight,
  Lock,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Filter,
  Package,
  RefreshCw,
  Copy,
  Check,
  Terminal,
} from 'lucide-react';
import {
  ActionType,
  DeviceInfo,
  DevicePackage,
  AndroidUser,
  OperationOutcome,
  AndroidPackageType,
  BatchPreflightResult,
} from '../types';
import { useDebounce } from '../hooks/useDebounce';

export type ExplorerView = 'candidates' | 'all' | 'system' | 'removed';

interface Props {
  device: DeviceInfo | null;
  user: AndroidUser | null;
  packages: DevicePackage[];
  isLoading: boolean;
  onRefresh: () => void;
}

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

const CLI_SCAN_CMD = 'tz-debloater scan --json --user 0';

export const PackageExplorer: React.FC<Props> = ({
  device,
  user,
  packages,
  isLoading,
  onRefresh,
}) => {
  const [activeView, setActiveView] = useState<ExplorerView>('candidates');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 150);
  const [stateFilter, setStateFilter] = useState<'All' | 'Enabled' | 'Disabled' | 'Uninstalled'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [originFilter, setOriginFilter] = useState<string>('All');
  const [selectedPackages, setSelectedPackages] = useState<Set<string>>(new Set());
  const [activePackageDetail, setActivePackageDetail] = useState<DevicePackage | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);

  const hasActiveFilters = useMemo(() => {
    const isCustomView = activeView !== 'candidates';
    const hasSearch = searchInput.trim().length > 0;
    const hasState = stateFilter !== 'All';
    const hasCategory = categoryFilter !== 'All';
    const hasOrigin = originFilter !== 'All';
    return isCustomView || hasSearch || hasState || hasCategory || hasOrigin;
  }, [activeView, searchInput, stateFilter, categoryFilter, originFilter]);

  const resetAllFilters = () => {
    setActiveView('candidates');
    setSearchInput('');
    setStateFilter('All');
    setCategoryFilter('All');
    setOriginFilter('All');
  };

  // Notifications
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Batch Action & Preflight Revalidation Modal
  const [pendingBatchAction, setPendingBatchAction] = useState<ActionType | null>(null);
  const [preflightResult, setPreflightResult] = useState<BatchPreflightResult | null>(null);
  const [isPreflightValidating, setIsPreflightValidating] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const batchCancelRef = useRef(false);
  const [isExecutingBatch, setIsExecutingBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [batchResults, setBatchResults] = useState<{ succeeded: number; failed: number } | null>(null);

  useEffect(() => {
    setSelectedPackages(new Set());
    setActivePackageDetail(null);
    setPendingBatchAction(null);
    setPreflightResult(null);
    batchCancelRef.current = true;
  }, [device?.serial, user?.id]);

  // Compute view package counts
  const viewCounts = useMemo(() => {
    let candidates = 0;
    let system = 0;
    let removed = 0;

    for (const pkg of packages) {
      if (pkg.state === 'Uninstalled') {
        removed++;
      } else if (pkg.removal_eligibility === 'Eligible') {
        candidates++;
      }

      const isSys =
        pkg.package_type === 'System' ||
        pkg.package_type === 'UpdatedSystem' ||
        (pkg.list_category || '').toLowerCase() === 'oem' ||
        pkg.package_id.startsWith('com.mediatek.') ||
        pkg.package_id.startsWith('vendor.mediatek.') ||
        pkg.package_id.startsWith('com.miui.') ||
        pkg.package_id.startsWith('com.xiaomi.') ||
        pkg.package_id.startsWith('com.sec.') ||
        pkg.package_id.startsWith('com.samsung.') ||
        pkg.package_id.startsWith('com.qualcomm.');
      if (isSys) {
        system++;
      }
    }

    return {
      candidates,
      all: packages.length,
      system,
      removed,
    };
  }, [packages]);

  // Filter packages based on active view and search/dropdown filters
  const filteredPackages = useMemo(() => {
    return packages.filter((pkg) => {
      if (activeView === 'candidates') {
        if (pkg.state === 'Uninstalled' || pkg.removal_eligibility !== 'Eligible') return false;
      } else if (activeView === 'removed') {
        if (pkg.state !== 'Uninstalled') return false;
      } else if (activeView === 'system') {
        const isSys =
          pkg.package_type === 'System' ||
          pkg.package_type === 'UpdatedSystem' ||
          (pkg.list_category || '').toLowerCase() === 'oem' ||
          pkg.package_id.startsWith('com.mediatek.') ||
          pkg.package_id.startsWith('vendor.mediatek.') ||
          pkg.package_id.startsWith('com.miui.') ||
          pkg.package_id.startsWith('com.xiaomi.') ||
          pkg.package_id.startsWith('com.sec.') ||
          pkg.package_id.startsWith('com.samsung.') ||
          pkg.package_id.startsWith('com.qualcomm.');
        if (!isSys) return false;
      }

      if (debouncedSearch.trim()) {
        const q = debouncedSearch.toLowerCase();
        const matchesId = pkg.package_id.toLowerCase().includes(q);
        const matchesDesc = (pkg.description || '').toLowerCase().includes(q);
        if (!matchesId && !matchesDesc) return false;
      }

      if (activeView !== 'removed' && stateFilter !== 'All' && pkg.state !== stateFilter) return false;

      if (categoryFilter !== 'All') {
        if (categoryFilter === 'System' && pkg.package_type === 'User') return false;
        if (categoryFilter === 'User' && pkg.package_type !== 'User') return false;
        if (
          ['Recommended', 'Advanced', 'Expert', 'Unsafe', 'Unlisted'].includes(categoryFilter) &&
          pkg.removal_recommendation.toLowerCase() !== categoryFilter.toLowerCase()
        ) {
          return false;
        }
      }

      if (originFilter !== 'All' && (pkg.list_category || '').toLowerCase() !== originFilter.toLowerCase()) {
        return false;
      }

      return true;
    });
  }, [packages, activeView, debouncedSearch, stateFilter, categoryFilter, originFilter]);

  const visibleSelectedCount = useMemo(() => {
    let count = 0;
    for (const pkg of filteredPackages) {
      if (selectedPackages.has(pkg.package_id)) count++;
    }
    return count;
  }, [filteredPackages, selectedPackages]);

  const hiddenSelectedCount = selectedPackages.size - visibleSelectedCount;

  const toggleSelect = (pkgId: string) => {
    setSelectedPackages((prev) => {
      const next = new Set(prev);
      if (next.has(pkgId)) next.delete(pkgId);
      else next.add(pkgId);
      return next;
    });
  };

  const selectAllVisible = () => {
    const next = new Set(selectedPackages);
    for (const pkg of filteredPackages) {
      if (!pkg.is_protected) next.add(pkg.package_id);
    }
    setSelectedPackages(next);
  };

  const clearSelection = () => setSelectedPackages(new Set());

  const handleSingleAction = async (packageId: string, action: ActionType) => {
    if (!device || !user) return;
    setFeedbackMessage(null);
    try {
      const outcome: OperationOutcome = await invoke('execute_package_action', {
        deviceSerial: device.serial,
        userId: user.id,
        packageId,
        action,
      });

      if (outcome.success && outcome.verified) {
        setFeedbackMessage({ text: `${action} executed on ${packageId}`, type: 'success' });
        onRefresh();
        if (activePackageDetail && activePackageDetail.package_id === packageId) {
          setActivePackageDetail((prev) =>
            prev
              ? {
                  ...prev,
                  state:
                    action === 'Disable'
                      ? 'Disabled'
                      : action === 'UninstallUser'
                      ? 'Uninstalled'
                      : 'Enabled',
                }
              : null
          );
        }
      } else {
        setFeedbackMessage({ text: `Failed on ${packageId}: ${outcome.message}`, type: 'error' });
      }
    } catch (e: any) {
      setFeedbackMessage({ text: `Error: ${e?.message || e}`, type: 'error' });
    }
  };

  const initiateBatch = async (action: ActionType) => {
    if (!device || !user || selectedPackages.size === 0) return;
    setPendingBatchAction(action);
    setPreflightResult(null);
    setPreflightError(null);
    setBatchResults(null);
    setIsPreflightValidating(true);

    try {
      const res = await invoke<BatchPreflightResult>('validate_batch_selection', {
        deviceSerial: device.serial,
        userId: user.id,
        action,
        packageIds: Array.from(selectedPackages),
      });
      setPreflightResult(res);
    } catch (err: any) {
      setPreflightError(err?.message || String(err));
    } finally {
      setIsPreflightValidating(false);
    }
  };

  const executeBatch = async () => {
    if (!device || !user || !pendingBatchAction || !preflightResult) return;
    const eligibleItems = preflightResult.items.filter((item) => item.eligible);
    if (eligibleItems.length === 0) return;

    batchCancelRef.current = false;
    setIsExecutingBatch(true);
    const count = eligibleItems.length;
    setBatchProgress({ current: 0, total: count });
    setBatchResults(null);

    let succeeded = 0;
    let failed = 0;
    let index = 0;

    for (const item of eligibleItems) {
      if (batchCancelRef.current) break;
      setBatchProgress({ current: index + 1, total: count });
      try {
        const outcome: OperationOutcome = await invoke('execute_package_action', {
          deviceSerial: device.serial,
          userId: user.id,
          packageId: item.package_id,
          action: pendingBatchAction,
        });
        if (outcome.success && outcome.verified) succeeded++;
        else failed++;
      } catch {
        failed++;
      }
      index++;
    }

    setIsExecutingBatch(false);
    setBatchProgress(null);
    setBatchResults({ succeeded, failed });
    setSelectedPackages(new Set());
    onRefresh();
  };

  const handleCopyCli = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(CLI_SCAN_CMD)
      .then(() => {
        setCopiedCli(true);
        window.setTimeout(() => setCopiedCli(false), 1600);
      })
      .catch(() => {});
  };

  const getPackageTypeBadge = (type: AndroidPackageType) => {
    switch (type) {
      case 'System':
        return <span className="badge badge-zinc">System</span>;
      case 'UpdatedSystem':
        return (
          <span className="badge badge-zinc" style={{ color: 'var(--accent-teal)', borderColor: 'var(--border-hairline)' }}>
            Updated System
          </span>
        );
      case 'User':
        return <span className="badge badge-zinc">User</span>;
      default:
        return <span className="badge badge-zinc">{type}</span>;
    }
  };

  const getRemovalBadge = (removal: string) => {
    switch (removal.toLowerCase()) {
      case 'recommended':
        return <span className="badge badge-teal">Recommended</span>;
      case 'advanced':
        return <span className="badge badge-zinc">Advanced</span>;
      case 'expert':
        return <span className="badge badge-amber">Expert</span>;
      case 'unsafe':
        return <span className="badge badge-rose">Unsafe</span>;
      default:
        return <span className="badge badge-zinc">Unlisted</span>;
    }
  };

  const getEligibilityBadge = (pkg: DevicePackage) => {
    if (ROM_UTILITIES.has(pkg.package_id)) return <span className="badge badge-amber">Built-in utility</span>;
    switch (pkg.removal_eligibility) {
      case 'Eligible':
        return <span className="badge badge-teal">Eligible</span>;
      case 'ReviewOnly':
        return <span className="badge badge-amber">Review-Only</span>;
      case 'Protected':
        return <span className="badge badge-rose">Protected</span>;
      case 'AlreadyRemoved':
        return <span className="badge badge-zinc">Removed</span>;
      default:
        return <span className="badge badge-zinc">Review</span>;
    }
  };

  const getStateBadge = (state: string) => {
    switch (state) {
      case 'Enabled':
        return <span className="badge badge-teal">Enabled</span>;
      case 'Disabled':
        return <span className="badge badge-amber">Disabled</span>;
      case 'Uninstalled':
        return <span className="badge badge-rose">Uninstalled</span>;
      default:
        return <span className="badge badge-zinc">{state}</span>;
    }
  };

  const totalBase = Math.max(packages.length, 1);
  const viewTabs: Array<{ id: ExplorerView; label: string; count: number; icon?: React.ReactNode }> = [
    { id: 'candidates', label: 'Debloat candidates', count: viewCounts.candidates, icon: <ShieldCheck size={13} strokeWidth={1.75} /> },
    { id: 'all', label: 'All packages', count: viewCounts.all },
    { id: 'system', label: 'System & vendor', count: viewCounts.system },
    { id: 'removed', label: 'Removed', count: viewCounts.removed, icon: <RotateCcw size={12} strokeWidth={1.75} /> },
  ];
  const activeTabIdx = Math.max(0, viewTabs.findIndex((t) => t.id === activeView));

  return (
    <div className="pe-wrap">
      {/* Compact Header Row */}
      <div className="pe-head">
        <div>
          <h2 className="pe-title">Package Inventory</h2>
          <p className="pe-sub">
            {device ? (
              <>
                Inspecting <strong>{`${device.brand} ${device.model}`}</strong> · {user ? user.display_label : 'User 0'}
              </>
            ) : (
              'Connect an Android device in Dashboard to inspect, classify, and manage packages.'
            )}
          </p>
        </div>

        {device && (
          <div className="pe-head-actions">
            <button type="button" className="pe-ghost-btn" onClick={onRefresh} disabled={isLoading}>
              <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
              <span>Rescan</span>
            </button>
          </div>
        )}
      </div>

      {/* Unified 4-Column Telemetry Glass Strip (replaces 4 boxy ALL-CAPS tiles) */}
      <section className="pe-stats-strip glass-mold" aria-label="Inventory summary">
        <div className="pe-stat">
          <span className="pe-stat-k">Total inventory</span>
          <strong className="pe-stat-v">{packages.length.toLocaleString()}</strong>
          <div className="pe-meter">
            <span style={{ width: packages.length > 0 ? '100%' : '0%' }} />
          </div>
        </div>
        <div className="pe-stat">
          <span className="pe-stat-k">Debloat candidates</span>
          <strong className="pe-stat-v is-teal">{viewCounts.candidates.toLocaleString()}</strong>
          <div className="pe-meter is-teal">
            <span style={{ width: packages.length > 0 ? `${(viewCounts.candidates / totalBase) * 100}%` : '0%' }} />
          </div>
        </div>
        <div className="pe-stat">
          <span className="pe-stat-k">System &amp; vendor</span>
          <strong className="pe-stat-v">{viewCounts.system.toLocaleString()}</strong>
          <div className="pe-meter is-sky">
            <span style={{ width: packages.length > 0 ? `${(viewCounts.system / totalBase) * 100}%` : '0%' }} />
          </div>
        </div>
        <div className="pe-stat">
          <span className="pe-stat-k">Removed for user</span>
          <strong className="pe-stat-v is-amber">{viewCounts.removed.toLocaleString()}</strong>
          <div className="pe-meter is-amber">
            <span style={{ width: packages.length > 0 ? `${(viewCounts.removed / totalBase) * 100}%` : '0%' }} />
          </div>
        </div>
      </section>

      {/* Main Workspace Surface (Tabs + Filter Dock + Table + Empty State) */}
      <section className="pe-surface glass-mold" aria-label="Package explorer table">
        {/* Clean Sliding Underline View Tabs */}
        <div className="pe-tabs-bar" role="tablist" aria-label="Package views">
          <div className="pe-tabs-track">
            {viewTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeView === tab.id}
                className={`pe-tab-btn ${activeView === tab.id ? 'is-active' : ''}`}
                onClick={() => setActiveView(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span className="pe-tab-count">{tab.count}</span>
              </button>
            ))}
            <span
              className="pe-tab-line"
              style={{
                width: `${100 / viewTabs.length}%`,
                transform: `translateX(${activeTabIdx * 100}%)`,
              }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Notifications */}
        {feedbackMessage && (
          <div className={`pe-feedback ${feedbackMessage.type === 'success' ? 'is-ok' : 'is-err'}`}>
            <span>{feedbackMessage.text}</span>
            <button type="button" onClick={() => setFeedbackMessage(null)} aria-label="Dismiss notification">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Cohesive Glass Filter Toolbar */}
        <div className="pe-toolbar">
          <div className="pe-search-wrap">
            <Search size={14} strokeWidth={1.75} className="pe-search-ico" />
            <input
              type="text"
              className="pe-search-input"
              placeholder="Search package ID, label, or description"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {searchInput && (
              <button
                type="button"
                className="pe-search-clear"
                onClick={() => setSearchInput('')}
                title="Clear search"
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {activeView !== 'removed' && (
            <div className="pe-seg" role="group" aria-label="Package state filter">
              {(['All', 'Enabled', 'Disabled'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`pe-seg-btn ${stateFilter === s ? 'is-active' : ''}`}
                  onClick={() => setStateFilter(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <select
            className="pe-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Catalog rating filter"
          >
            <option value="All">All ratings</option>
            <option value="Recommended">Recommended</option>
            <option value="Advanced">Advanced</option>
            <option value="Expert">Expert</option>
            <option value="Unsafe">Unsafe</option>
            <option value="Unlisted">Unlisted</option>
            <option value="System">System apps</option>
            <option value="User">User apps</option>
          </select>

          <select
            className="pe-select pe-select-origin"
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value)}
            aria-label="Package origin filter"
          >
            <option value="All">All origins</option>
            <option value="aosp">AOSP</option>
            <option value="google">Google</option>
            <option value="oem">OEM</option>
            <option value="carrier">Carrier</option>
            <option value="misc">Miscellaneous</option>
          </select>
        </div>

        {/* Active Filter Chips */}
        {hasActiveFilters && (
          <div className="pe-chip-bar">
            <span className="pe-chip-lead">
              <Filter size={11} />
              Filters:
            </span>
            {activeView !== 'candidates' && (
              <span className="pe-chip">
                View: {activeView === 'all' ? 'All' : activeView === 'system' ? 'System & vendor' : 'Removed'}
                <button type="button" onClick={() => setActiveView('candidates')} aria-label="Reset view">
                  <X size={10} />
                </button>
              </span>
            )}
            {debouncedSearch.trim() && (
              <span className="pe-chip">
                “{debouncedSearch}”
                <button type="button" onClick={() => setSearchInput('')} aria-label="Clear query">
                  <X size={10} />
                </button>
              </span>
            )}
            {activeView !== 'removed' && stateFilter !== 'All' && (
              <span className="pe-chip">
                State: {stateFilter}
                <button type="button" onClick={() => setStateFilter('All')} aria-label="Clear state filter">
                  <X size={10} />
                </button>
              </span>
            )}
            {categoryFilter !== 'All' && (
              <span className="pe-chip">
                Rating: {categoryFilter}
                <button type="button" onClick={() => setCategoryFilter('All')} aria-label="Clear rating filter">
                  <X size={10} />
                </button>
              </span>
            )}
            {originFilter !== 'All' && (
              <span className="pe-chip">
                Origin: {originFilter}
                <button type="button" onClick={() => setOriginFilter('All')} aria-label="Clear origin filter">
                  <X size={10} />
                </button>
              </span>
            )}
            <button type="button" className="pe-chip-reset" onClick={resetAllFilters}>
              Reset all
            </button>
          </div>
        )}

        {/* Batch Action Toolbar */}
        {selectedPackages.size > 0 && (
          <div className="pe-batch-bar">
            <div className="pe-batch-info">
              <strong className="pe-batch-count">
                {selectedPackages.size} selected
                {hiddenSelectedCount > 0 && (
                  <span className="pe-batch-hidden"> ({hiddenSelectedCount} hidden by filter)</span>
                )}
              </strong>
              <button type="button" className="pe-link-reset" onClick={clearSelection}>
                Deselect all
              </button>
            </div>
            <div className="pe-batch-actions">
              <button type="button" className="pe-ghost-btn" onClick={() => initiateBatch('Disable')}>
                <PowerOff size={12} />
                <span>Disable</span>
              </button>
              <button type="button" className="pe-danger-btn" onClick={() => initiateBatch('UninstallUser')}>
                <Trash2 size={12} />
                <span>Uninstall (user)</span>
              </button>
              <button type="button" className="pe-ghost-btn" onClick={() => initiateBatch('Enable')}>
                <Power size={12} />
                <span>Enable</span>
              </button>
              <button type="button" className="pe-ghost-btn" onClick={() => initiateBatch('Restore')}>
                <RotateCcw size={12} />
                <span>Restore</span>
              </button>
            </div>
          </div>
        )}

        {/* Table + Optional Side Inspector */}
        <div className="pe-split">
          <div className="pe-table-shell">
            <table className="pe-table">
              <thead>
                <tr>
                  <th className="pe-th-chk">
                    <button
                      type="button"
                      className="pe-chk-btn"
                      onClick={selectedPackages.size === filteredPackages.length && filteredPackages.length > 0 ? clearSelection : selectAllVisible}
                      title="Select/Deselect visible"
                      aria-label="Select or deselect visible packages"
                    >
                      {selectedPackages.size > 0 ? (
                        <CheckSquare size={14} style={{ color: 'var(--accent-teal)' }} />
                      ) : (
                        <Square size={14} />
                      )}
                    </button>
                  </th>
                  <th>Package identifier</th>
                  <th>Type</th>
                  <th>Catalog rating</th>
                  <th>Eligibility</th>
                  <th>State</th>
                  <th>Description</th>
                  <th className="pe-th-end" />
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 7 }).map((_, i) => (
                    <tr key={`skeleton-${i}`}>
                      <td className="pe-td-chk">
                        <div className="skeleton-box" style={{ width: 13, height: 13, margin: '0 auto' }} />
                      </td>
                      <td>
                        <div className="skeleton-box" style={{ width: `${140 + (i % 4) * 32}px`, height: 12, marginBottom: 4 }} />
                        <div className="skeleton-box" style={{ width: 65, height: 9 }} />
                      </td>
                      <td><div className="skeleton-box" style={{ width: 48, height: 18 }} /></td>
                      <td><div className="skeleton-box" style={{ width: 78, height: 18 }} /></td>
                      <td><div className="skeleton-box" style={{ width: 62, height: 18 }} /></td>
                      <td><div className="skeleton-box" style={{ width: 52, height: 18 }} /></td>
                      <td><div className="skeleton-box" style={{ width: `${160 + (i % 3) * 40}px`, height: 11 }} /></td>
                      <td />
                    </tr>
                  ))
                ) : filteredPackages.length === 0 ? (
                  <tr className="pe-empty-tr">
                    <td colSpan={8}>
                      <div className="pe-empty">
                        <div className="pe-empty-radar" aria-hidden="true">
                          <span className="pe-radar-ring" />
                          <span className="pe-radar-ring is-delay" />
                          <span className="pe-radar-core">
                            <Package size={20} strokeWidth={1.75} />
                          </span>
                        </div>
                        {packages.length === 0 ? (
                          <>
                            <h3 className="pe-empty-title">No package inventory loaded</h3>
                            <p className="pe-empty-desc">
                              {device
                                ? 'Run a device scan to classify installed packages across system, vendor, and user layers.'
                                : 'Connect an Android phone over USB or Wi-Fi ADB on the Dashboard, then scan inventory to inspect packages.'}
                            </p>
                            <div className="pe-empty-actions">
                              {device ? (
                                <button type="button" className="pe-primary-btn" onClick={onRefresh}>
                                  <RefreshCw size={13} />
                                  <span>Scan device now</span>
                                </button>
                              ) : (
                                <button type="button" className="pe-cli-chip" onClick={handleCopyCli}>
                                  <Terminal size={12} strokeWidth={1.75} className="pe-cli-ico" />
                                  <code>{CLI_SCAN_CMD}</code>
                                  {copiedCli ? <Check size={12} strokeWidth={2.2} /> : <Copy size={12} strokeWidth={1.75} />}
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <h3 className="pe-empty-title">No packages match the current filters</h3>
                            <p className="pe-empty-desc">
                              {activeView === 'candidates'
                                ? 'No eligible debloat candidates remain under the active search or state filters.'
                                : 'Adjust your search term, rating, or origin filters to see matching packages.'}
                            </p>
                            {hasActiveFilters && (
                              <div className="pe-empty-actions">
                                <button type="button" className="pe-ghost-btn" onClick={resetAllFilters}>
                                  <RotateCcw size={12} />
                                  <span>Reset all filters</span>
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredPackages.map((pkg) => {
                    const isSelected = selectedPackages.has(pkg.package_id);
                    const isInspecting = activePackageDetail?.package_id === pkg.package_id;

                    return (
                      <tr
                        key={pkg.package_id}
                        onClick={() => setActivePackageDetail(pkg)}
                        className={`pe-row ${isSelected ? 'is-selected' : ''} ${isInspecting ? 'is-inspecting' : ''}`}
                      >
                        <td className="pe-td-chk" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={pkg.is_protected}
                            onChange={() => toggleSelect(pkg.package_id)}
                            style={{ cursor: pkg.is_protected ? 'not-allowed' : 'pointer' }}
                          />
                        </td>
                        <td>
                          <div className="pe-pkg-id">
                            <span>{pkg.package_id}</span>
                            {pkg.is_protected && (
                              <span title={pkg.protection_reason || 'Protected by policy'}>
                                <Lock size={11} style={{ color: 'var(--status-negative)' }} />
                              </span>
                            )}
                          </div>
                          {pkg.list_category && <div className="pe-pkg-origin">Origin: {pkg.list_category}</div>}
                        </td>
                        <td>{getPackageTypeBadge(pkg.package_type)}</td>
                        <td>{getRemovalBadge(pkg.removal_recommendation)}</td>
                        <td>{getEligibilityBadge(pkg)}</td>
                        <td>{getStateBadge(pkg.state)}</td>
                        <td className="pe-td-desc">{pkg.description || 'No community description'}</td>
                        <td className="pe-th-end">
                          <ChevronRight size={13} style={{ color: isInspecting ? 'var(--accent-teal)' : 'var(--text-muted)' }} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Side Inspector Drawer */}
          {activePackageDetail && (
            <aside className="pe-inspector" aria-label="Package inspector">
              <div className="pe-insp-head">
                <div className="pe-insp-titles">
                  <span className="pe-insp-k">Package inspector</span>
                  <div className="pe-insp-id">{activePackageDetail.package_id}</div>
                  {activePackageDetail.list_category && (
                    <span className="pe-pkg-origin">Origin: {activePackageDetail.list_category}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="pe-insp-close"
                  onClick={() => setActivePackageDetail(null)}
                  aria-label="Close package inspector"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="pe-insp-badges">
                {getStateBadge(activePackageDetail.state)}
                {getPackageTypeBadge(activePackageDetail.package_type)}
                {getRemovalBadge(activePackageDetail.removal_recommendation)}
                {getEligibilityBadge(activePackageDetail)}
              </div>

              <div className="pe-insp-body">
                <div>
                  <span className="pe-insp-k">Description</span>
                  <p className="pe-insp-text">
                    {activePackageDetail.description || 'No community description recorded for this package.'}
                  </p>
                </div>

                {activePackageDetail.protection_reason && (
                  <div>
                    <span className="pe-insp-k" style={{ color: 'var(--status-negative)' }}>Protection policy</span>
                    <p className="pe-insp-text" style={{ color: 'var(--status-negative)' }}>
                      {activePackageDetail.protection_reason}
                    </p>
                  </div>
                )}

                {activePackageDetail.dependencies.length > 0 && (
                  <div>
                    <span className="pe-insp-k">Dependencies</span>
                    <div className="pe-insp-deps">
                      {activePackageDetail.dependencies.map((dep) => (
                        <span key={dep} className="badge badge-zinc" style={{ fontSize: 10 }}>
                          {dep}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {activePackageDetail.needed_by.length > 0 && (
                  <div>
                    <span className="pe-insp-k">Needed by</span>
                    <div className="pe-insp-deps">
                      {activePackageDetail.needed_by.map((dep) => (
                        <span key={dep} className="badge badge-zinc" style={{ fontSize: 10 }}>
                          {dep}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pe-insp-actions">
                <span className="pe-insp-k">Direct mutations</span>
                {activePackageDetail.state === 'Enabled' && (
                  <>
                    <button
                      type="button"
                      className="pe-ghost-btn pe-btn-full"
                      onClick={() => handleSingleAction(activePackageDetail.package_id, 'Disable')}
                      disabled={activePackageDetail.is_protected}
                    >
                      <PowerOff size={12} />
                      <span>Disable package</span>
                    </button>
                    <button
                      type="button"
                      className="pe-danger-btn pe-btn-full"
                      onClick={() => handleSingleAction(activePackageDetail.package_id, 'UninstallUser')}
                      disabled={activePackageDetail.is_protected}
                    >
                      <Trash2 size={12} />
                      <span>Uninstall for user</span>
                    </button>
                  </>
                )}

                {activePackageDetail.state === 'Disabled' && (
                  <button
                    type="button"
                    className="pe-ghost-btn pe-btn-full"
                    onClick={() => handleSingleAction(activePackageDetail.package_id, 'Enable')}
                  >
                    <Power size={12} />
                    <span>Enable package</span>
                  </button>
                )}

                {activePackageDetail.state === 'Uninstalled' && (
                  <button
                    type="button"
                    className="pe-primary-btn pe-btn-full"
                    onClick={() => handleSingleAction(activePackageDetail.package_id, 'Restore')}
                  >
                    <RotateCcw size={12} />
                    <span>Restore package</span>
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
      </section>

      {/* Minimal Footer — Shivam Singh */}
      <footer className="ab-footer">
        <span className="ab-footer-name">Shivam Singh</span>
        <span className="ab-footer-ver">TZ AI Debloater Tool · v2.0.0</span>
      </footer>

      {/* Modal: Preflight Batch Revalidation & Confirmation */}
      {pendingBatchAction && (
        <div className="modal-overlay" onClick={() => !isExecutingBatch && setPendingBatchAction(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 650, width: '95%' }}>
            <div className="modal-header">
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                Preflight Revalidation: Batch {pendingBatchAction}
              </h3>
              <button
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => !isExecutingBatch && setPendingBatchAction(null)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Target: <strong style={{ color: 'var(--text-primary)' }}>{device?.brand} {device?.model} ({device?.serial})</strong> ·{' '}
                Profile: <strong style={{ color: 'var(--text-primary)' }}>User {user?.id ?? 0} ({user?.display_label || 'Owner'})</strong>
              </div>

              {isPreflightValidating && (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                  Revalidating selection against fresh device state and protection policy...
                </div>
              )}

              {preflightError && (
                <div className="badge badge-rose" style={{ padding: '10px 14px', fontSize: 12, width: '100%' }}>
                  <AlertTriangle size={14} style={{ marginRight: 6 }} />
                  {preflightError}
                </div>
              )}

              {preflightResult && (
                <>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span className="badge badge-zinc">
                      Requested: <strong style={{ marginLeft: 4 }}>{preflightResult.total_requested}</strong>
                    </span>
                    <span className="badge badge-teal">
                      Eligible to execute: <strong style={{ marginLeft: 4 }}>{preflightResult.eligible_count}</strong>
                    </span>
                    {preflightResult.excluded_count > 0 && (
                      <span className="badge badge-rose">
                        Excluded by policy: <strong style={{ marginLeft: 4 }}>{preflightResult.excluded_count}</strong>
                      </span>
                    )}
                  </div>

                  <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-sm)' }}>
                    <table className="data-table" style={{ fontSize: 11 }}>
                      <thead>
                        <tr>
                          <th>Package ID</th>
                          <th>Type</th>
                          <th>Current State</th>
                          <th>Action</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preflightResult.items.map((item) => (
                          <tr key={item.package_id} style={{ background: item.eligible ? undefined : 'var(--surface-deep)' }}>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>{item.package_id}</td>
                            <td>{item.package_type}</td>
                            <td>{item.current_state}</td>
                            <td style={{ fontWeight: 600 }}>{item.action}</td>
                            <td>
                              {item.eligible ? (
                                <span className="badge badge-teal" style={{ fontSize: 10 }}>
                                  <CheckCircle2 size={10} style={{ marginRight: 3 }} /> Eligible
                                </span>
                              ) : (
                                <span className="badge badge-rose" style={{ fontSize: 10 }} title={item.exclusion_reason || 'Excluded'}>
                                  <AlertTriangle size={10} style={{ marginRight: 3 }} />
                                  {item.exclusion_reason || 'Excluded'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {isExecutingBatch && batchProgress && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    <span>Executing batch operations...</span>
                    <span>{batchProgress.current} / {batchProgress.total}</span>
                  </div>
                  <div style={{ height: 4, background: 'var(--surface-raised)', borderRadius: 'var(--radius-xs)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%`,
                        background: 'var(--accent-teal)',
                        transition: 'width 0.15s var(--ease-out)',
                      }}
                    />
                  </div>
                </div>
              )}

              {batchResults && (
                <div style={{ fontSize: 12, color: 'var(--accent-teal)', marginTop: 4 }}>
                  Batch finished: {batchResults.succeeded} succeeded, {batchResults.failed} failed
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              {isExecutingBatch && (
                <button className="btn btn-danger btn-sm" onClick={() => { batchCancelRef.current = true; }}>
                  Stop after current
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={() => setPendingBatchAction(null)} disabled={isExecutingBatch}>
                {batchResults ? 'Close' : 'Cancel'}
              </button>
              {!batchResults && preflightResult && preflightResult.eligible_count > 0 && (
                <button className="btn btn-primary btn-sm" onClick={executeBatch} disabled={isExecutingBatch}>
                  {isExecutingBatch ? 'Executing...' : `Confirm & Execute (${preflightResult.eligible_count} verified)`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
