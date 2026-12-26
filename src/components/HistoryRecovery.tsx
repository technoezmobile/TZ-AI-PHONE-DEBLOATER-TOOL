import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  History,
  RotateCcw,
  Camera,
  Trash2,
  Download,
  Upload,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Info,
  X,
  FileText,
  ShieldCheck,
  Database,
  Copy,
  Check,
  Terminal
} from 'lucide-react';
import { isTauriRuntime } from '../utils/tauri';
import {
  ActionPlan,
  DeviceInfo,
  DeviceSnapshot,
  JournalEntry,
  AndroidUser,
  RecoveryProposal,
  OperationOutcome,
  DebloatProfile
} from '../types';

interface Props {
  device: DeviceInfo | null;
  user: AndroidUser | null;
  onRefresh: () => void;
  onOpenPlan: (plan: ActionPlan) => void;
}

export const HistoryRecovery: React.FC<Props> = ({ device, user, onRefresh, onOpenPlan }) => {
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [snapshots, setSnapshots] = useState<DeviceSnapshot[]>([]);
  const [activeTab, setActiveTab] = useState<'journal' | 'snapshots' | 'profiles'>('journal');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Rollback Proposal Modal State
  const [activeProposal, setActiveProposal] = useState<{ entry: JournalEntry; proposal: RecoveryProposal } | null>(null);
  const [isExecutingRecovery, setIsExecutingRecovery] = useState(false);

  // Snapshot Creation Modal State
  const [showSnapshotModal, setShowSnapshotModal] = useState(false);
  const [snapshotNote, setSnapshotNote] = useState('');
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState(false);

  // Snapshot Inspection Modal State
  const [inspectingSnapshot, setInspectingSnapshot] = useState<DeviceSnapshot | null>(null);

  // Profile Export / Import State
  const [exportedProfileJson, setExportedProfileJson] = useState<string | null>(null);
  const [importProfileText, setImportProfileText] = useState('');

  // Clear Journal Confirmation
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  const handleCopyCli = (cmd: string) => {
    navigator.clipboard?.writeText(cmd).catch(() => {});
    setCopiedCli(true);
    window.setTimeout(() => setCopiedCli(false), 1600);
  };

  const loadHistory = async () => {
    if (!isTauriRuntime()) {
      setJournal([]);
      setSnapshots([]);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const jEntries: JournalEntry[] = await invoke('get_journal_history');
      setJournal(Array.isArray(jEntries) ? jEntries : []);
      const snaps: DeviceSnapshot[] = await invoke('list_snapshots');
      setSnapshots(Array.isArray(snaps) ? snaps : []);
    } catch (e: any) {
      setErrorMessage(`Failed to load history: ${e?.message || e}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleClearHistory = async () => {
    setShowClearConfirm(false);
    try {
      await invoke('clear_journal_history');
      setSuccessMessage('Operation journal cleared successfully');
      loadHistory();
    } catch (e: any) {
      setErrorMessage(`Failed to clear journal: ${e?.message || e}`);
    }
  };

  const handleCreateSnapshot = async () => {
    if (!device || !user) {
      setErrorMessage('Please connect and select an active Android device and user profile');
      return;
    }
    if (!snapshotNote.trim()) {
      setErrorMessage('Please enter a descriptive label for the snapshot');
      return;
    }

    setIsCreatingSnapshot(true);
    setErrorMessage(null);
    try {
      await invoke('create_snapshot', {
        deviceSerial: device.serial,
        userId: user.id,
        note: snapshotNote.trim(),
      });
      setShowSnapshotModal(false);
      setSnapshotNote('');
      setSuccessMessage('Snapshot captured and saved successfully');
      loadHistory();
    } catch (e: any) {
      setErrorMessage(`Snapshot capture failed: ${e?.message || e}`);
    } finally {
      setIsCreatingSnapshot(false);
    }
  };

  // Step 1 of Rollback: Propose Recovery via Backend Policy
  const handleInitiateRollback = async (entry: JournalEntry) => {
    if (!device || !user) {
      setErrorMessage('Please connect and select an active Android device first');
      return;
    }

    setErrorMessage(null);
    try {
      const proposal: RecoveryProposal = await invoke('propose_recovery_action', {
        entryId: entry.entry_id,
        currentSerial: device.serial,
        currentUserId: user.id,
      });
      setActiveProposal({ entry, proposal });
    } catch (e: any) {
      setErrorMessage(`Recovery proposal failed: ${e?.message || e}`);
    }
  };

  // Step 2 of Rollback: Execute Backend Recovery
  const handleConfirmExecuteRecovery = async () => {
    if (!activeProposal || !device || !user) return;

    setIsExecutingRecovery(true);
    setErrorMessage(null);
    try {
      const outcomes: OperationOutcome[] = await invoke('execute_recovery', {
        entryId: activeProposal.entry.entry_id,
        currentSerial: device.serial,
        currentUserId: user.id,
      });

      const outcome = outcomes[outcomes.length - 1];
      if (outcome && outcomes.every((o) => o.success && o.verified)) {
        setSuccessMessage(`Recovery executed successfully on ${outcome.package_id}`);
        setActiveProposal(null);
        loadHistory();
        onRefresh();
      } else {
        setErrorMessage(`Recovery failed: ${outcome?.message || 'No operations completed'}`);
      }
    } catch (e: any) {
      setErrorMessage(`Execution error: ${e?.message || e}`);
    } finally {
      setIsExecutingRecovery(false);
    }
  };

  // Profile Export
  const handleExportProfile = async () => {
    if (!device || !user) {
      setErrorMessage('Select a device and user profile to export');
      return;
    }
    setErrorMessage(null);
    try {
      const profile: DebloatProfile = await invoke('export_profile', {
        deviceSerial: device.serial,
        userId: user.id,
      });
      setExportedProfileJson(JSON.stringify(profile, null, 2));
      setSuccessMessage(`Profile exported: ${profile.actions.length} package state rules recorded`);
    } catch (e: any) {
      setErrorMessage(`Export failed: ${e?.message || e}`);
    }
  };

  // Profile Import
  const handleImportProfile = async () => {
    if (!device || !user) {
      setErrorMessage('Select a device and profile before reviewing imported actions');
      return;
    }
    if (!importProfileText.trim()) {
      setErrorMessage('Please paste valid profile JSON to import');
      return;
    }
    setErrorMessage(null);
    try {
      const profile: DebloatProfile = await invoke('import_profile', {
        profileJson: importProfileText.trim(),
      });
      onOpenPlan({
        id: crypto.randomUUID(),
        revision: 1,
        target_device_serial: device.serial,
        target_user_id: user.id,
        explanation: `Imported profile: ${profile.profile_name}. Every selected rule is checked against this device before execution.`,
        preserved_functionality: [],
        created_at: Math.floor(Date.now() / 1000),
        approved_by_user: false,
        is_valid: false,
        invalidation_reason: null,
        actions: profile.actions.map((a) => ({
          package_id: a.package_id,
          package_name: null,
          proposed_action: a.desired_action,
          reason: 'Imported package state rule',
          evidence: 'User-supplied profile; requires local validation',
          expected_side_effects: null,
          uncertainty: 'High',
          removal_category: 'Unlisted',
          is_protected: false,
          protection_warning: null,
          selected: true,
          is_executable: true,
        })),
      });
      setImportProfileText('');
    } catch (e: any) {
      setErrorMessage(`Import error: ${e?.message || e}`);
    }
  };

  const verifiedCount = journal.filter((j) => j.success).length;
  const targetLabel = device ? `${device.brand || ''} ${device.model}`.trim() : 'No active target';

  return (
    <div className="jr-wrap fx-stagger">
      {/* Page Header (matches Overview rhythm) */}
      <div className="ov-head">
        <div>
          <h2>Journal &amp; Recovery</h2>
          <p>Audit executed package changes, inspect pre-change state snapshots, and restore safely.</p>
        </div>
        <div className="ov-head-actions">
          <button
            type="button"
            className="ov-pill-btn jr-opt-btn"
            onClick={() => {
              setSnapshotNote(`Manual checkpoint ${new Date().toLocaleTimeString()}`);
              setShowSnapshotModal(true);
            }}
            disabled={!device || !user}
            title={!device || !user ? 'Connect an Android device and select a profile first' : 'Capture state snapshot'}
          >
            <Camera size={14} strokeWidth={1.75} />
            Capture snapshot
          </button>
          <button
            type="button"
            className="tzd-top-circle-btn"
            onClick={loadHistory}
            disabled={isLoading}
            title="Refresh journal and snapshots"
            aria-label="Refresh journal and snapshots"
          >
            <RotateCcw size={14} strokeWidth={1.75} className={isLoading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* Browser Preview Glass Bar (single-purpose status, CLI copy lives in empty state below) */}
      {!isTauriRuntime() && (
        <div className="fx-preview-notice" role="status">
          <div className="fx-preview-notice-left">
            <Terminal size={15} strokeWidth={1.75} style={{ color: 'var(--accent-teal)', flexShrink: 0 }} />
            <span>
              Browser preview active. Local <code>operation_journal.json</code> reads and snapshot recovery require the desktop app or CLI.
            </span>
          </div>
        </div>
      )}

      {/* Messages */}
      {errorMessage && (
        <div className="error-banner" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', display: 'flex' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="badge badge-teal" role="status" style={{ width: '100%', padding: '10px 14px', fontSize: 12.5, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss message"
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', display: 'flex' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 3-Column Glass Telemetry Strip */}
      <section className="jr-stats-strip glass-mold" aria-label="Recovery summary">
        <div className="jr-stat">
          <span className="jr-stat-k">Recorded operations</span>
          <span className="jr-stat-v">{journal.length}</span>
          <span className="jr-stat-sub">
            {journal.length > 0 ? `${verifiedCount} succeeded in audit trail` : 'Waiting for first change'}
          </span>
        </div>
        <div className="jr-stat">
          <span className="jr-stat-k">Saved snapshots</span>
          <span className="jr-stat-v">{snapshots.length}</span>
          <span className="jr-stat-sub">Pre-change package state records</span>
        </div>
        <div className="jr-stat">
          <span className="jr-stat-k">Active target lock</span>
          <span className="jr-stat-v" style={{ fontSize: device ? 18 : 20, paddingTop: 3 }}>
            {targetLabel}
          </span>
          <span className="jr-stat-sub">
            {device && user ? `Serial match enforced · User ${user.id}` : 'Connect USB or Wi-Fi ADB to unlock recovery'}
          </span>
        </div>
      </section>

      {/* Segmented Molded Glass Pill Tabs */}
      <div className="jr-tabs-bar">
        <div className="jr-seg" role="tablist" aria-label="Journal views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'journal'}
            onClick={() => setActiveTab('journal')}
            className={`jr-seg-tab ${activeTab === 'journal' ? 'is-active' : ''}`}
          >
            <History size={14} strokeWidth={1.75} />
            <span>Audit trail</span>
            <span className="jr-tab-count">{journal.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'snapshots'}
            onClick={() => setActiveTab('snapshots')}
            className={`jr-seg-tab ${activeTab === 'snapshots' ? 'is-active' : ''}`}
          >
            <Camera size={14} strokeWidth={1.75} />
            <span>Snapshots</span>
            <span className="jr-tab-count">{snapshots.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profiles'}
            onClick={() => setActiveTab('profiles')}
            className={`jr-seg-tab ${activeTab === 'profiles' ? 'is-active' : ''}`}
          >
            <FileText size={14} strokeWidth={1.75} />
            <span>Profiles &amp; presets</span>
          </button>
        </div>

        {activeTab === 'journal' && journal.length > 0 && (
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="ov-pill-btn jr-opt-btn"
            style={{ color: 'var(--status-negative)', borderColor: 'var(--status-negative-border)' }}
          >
            <Trash2 size={13} strokeWidth={1.75} />
            Clear journal
          </button>
        )}
      </div>

      {/* Tab 1: Journal Audit Trail */}
      {activeTab === 'journal' && (
        <section className="jr-surface glass-mold" aria-label="Operation audit trail">
          {isLoading ? (
            <div className="jr-empty">
              <div className="jr-empty-ico">
                <RotateCcw size={22} strokeWidth={1.75} className="spin" />
              </div>
              <h3>Loading local journal…</h3>
              <p>Reading recorded operations and rollback metadata.</p>
            </div>
          ) : journal.length === 0 ? (
            <div className="jr-empty">
              <div className="jr-empty-ico">
                <History size={22} strokeWidth={1.75} />
              </div>
              <h3>No operations recorded yet</h3>
              <p>
                Every package disable or user-scoped uninstall writes a verified pre-change record here so you can undo it in one click.
              </p>
              <div className="jr-cli-chip">
                <span>tz-debloater history --json</span>
                <button
                  type="button"
                  className="ov-pill-btn"
                  style={{ height: 28, padding: '0 11px', fontSize: 11.5 }}
                  onClick={() => handleCopyCli('tz-debloater history --json')}
                >
                  {copiedCli ? <Check size={12} strokeWidth={2} /> : <Copy size={12} strokeWidth={1.75} />}
                  {copiedCli ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="jr-empty-actions">
                <button
                  type="button"
                  className="ov-pill-btn jr-opt-btn"
                  onClick={() => setActiveTab('snapshots')}
                >
                  <Camera size={13} strokeWidth={1.75} />
                  Open snapshots
                </button>
                <button
                  type="button"
                  className="ov-pill-btn jr-opt-btn"
                  onClick={() => setActiveTab('profiles')}
                >
                  <FileText size={13} strokeWidth={1.75} />
                  Import a profile
                </button>
              </div>
            </div>
          ) : (
            <div className="jr-table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Target device</th>
                    <th>Package identifier</th>
                    <th>Action</th>
                    <th>Outcome</th>
                    <th>Message</th>
                    <th style={{ textAlign: 'right' }}>Rollback</th>
                  </tr>
                </thead>
                <tbody>
                  {journal.map((item) => {
                    const matchesDevice = device?.serial === item.device_serial;
                    const matchesUser = user?.id === item.user_id;

                    return (
                      <tr key={item.entry_id}>
                        <td style={{ color: 'var(--text-muted)', fontSize: 11.5, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                          {new Date(item.timestamp * 1000).toLocaleString()}
                        </td>
                        <td style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{item.device_serial}</span>
                          <span style={{ color: 'var(--text-muted)', marginLeft: 5 }}>(User {item.user_id})</span>
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--accent-teal)' }}>
                          {item.package_id}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              item.action === 'Disable'
                                ? 'badge-amber'
                                : item.action === 'UninstallUser'
                                ? 'badge-rose'
                                : 'badge-teal'
                            }`}
                          >
                            {item.action}
                          </span>
                        </td>
                        <td>
                          {item.success ? (
                            <span className="badge badge-teal">
                              <CheckCircle2 size={11} strokeWidth={1.75} /> Succeeded
                            </span>
                          ) : (
                            <span className="badge badge-rose">
                              <XCircle size={11} strokeWidth={1.75} /> Failed
                            </span>
                          )}
                        </td>
                        <td
                          style={{
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                            maxWidth: 240,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.message}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm jr-opt-btn"
                            onClick={() => handleInitiateRollback(item)}
                            disabled={!matchesDevice || !matchesUser}
                            title={
                              !matchesDevice || !matchesUser
                                ? 'Device or profile mismatch: cannot execute cross-device recovery'
                                : 'Propose inverse recovery action'
                            }
                          >
                            <RotateCcw size={12} strokeWidth={1.75} />
                            Rollback
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Snapshots */}
      {activeTab === 'snapshots' && (
        <div className="jr-snap-grid">
          {snapshots.length === 0 ? (
            <section className="jr-surface glass-mold" style={{ gridColumn: '1 / -1' }}>
              <div className="jr-empty">
                <div className="jr-empty-ico">
                  <Camera size={22} strokeWidth={1.75} />
                </div>
                <h3>No saved snapshots yet</h3>
                <p>
                  Snapshots capture enabled, disabled, and uninstalled package states per profile before any batch change runs.
                </p>
                <div className="jr-empty-actions">
                  <button
                    type="button"
                    className="ov-pill-btn jr-opt-btn"
                    onClick={() => {
                      setSnapshotNote(`Manual checkpoint ${new Date().toLocaleTimeString()}`);
                      setShowSnapshotModal(true);
                    }}
                    disabled={!device || !user}
                  >
                    <Camera size={13} strokeWidth={1.75} />
                    Capture snapshot
                  </button>
                </div>
              </div>
            </section>
          ) : (
            snapshots.map((snap) => (
              <div key={snap.snapshot_id} className="jr-snap-card glass-mold">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13.5 }}>
                      {snap.note || 'State snapshot'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, fontFamily: 'var(--font-mono)' }}>
                      {snap.device_serial} · User {snap.user_id}
                    </div>
                  </div>
                  <span className="badge badge-teal" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {snap.package_states.length} pkgs
                  </span>
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  Captured {new Date(snap.timestamp * 1000).toLocaleString()}
                </div>

                <div>
                  <button
                    type="button"
                    className="ov-pill-btn jr-opt-btn"
                    onClick={() => setInspectingSnapshot(snap)}
                  >
                    View package states
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 3: Profiles & Presets */}
      {activeTab === 'profiles' && (
        <div className="jr-profiles-grid">
          <section className="jr-profile-card glass-mold">
            <div>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15.5, fontWeight: 650, color: 'var(--text-primary)', margin: 0 }}>
                Export device profile
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                Save current package states for {device ? `${device.brand} ${device.model}` : 'your connected phone'} as reusable JSON.
              </p>
            </div>
            <div>
              <button
                type="button"
                className="btn btn-secondary btn-sm jr-opt-btn"
                onClick={handleExportProfile}
                disabled={!device || !user}
              >
                <Download size={13} strokeWidth={1.75} />
                Export state profile
              </button>
            </div>

            {exportedProfileJson && (
              <textarea
                className="jr-textarea"
                style={{ height: 150 }}
                readOnly
                value={exportedProfileJson}
                aria-label="Exported profile JSON"
              />
            )}
          </section>

          <section className="jr-profile-card glass-mold">
            <div>
              <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 15.5, fontWeight: 650, color: 'var(--text-primary)', margin: 0 }}>
                Import profile preset
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
                Paste a validated profile JSON to queue rules through local SafetyPolicy review.
              </p>
            </div>
            <textarea
              className="jr-textarea"
              placeholder='{"profile_name": "Clean MIUI", "actions": [...]}'
              style={{ height: 112 }}
              value={importProfileText}
              onChange={(e) => setImportProfileText(e.target.value)}
              aria-label="Profile JSON to import"
            />
            <div>
              <button
                type="button"
                className="btn btn-primary btn-sm jr-opt-btn"
                onClick={handleImportProfile}
                disabled={!importProfileText.trim()}
              >
                <Upload size={13} strokeWidth={1.75} />
                Review imported rules
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Calm 3-Column Glass Safety Boundary Strip (replaces boxy bullet list) */}
      <section className="jr-boundaries glass-mold" aria-label="Rollback boundaries">
        <div className="jr-boundary-item">
          <span className="jr-boundary-ico" aria-hidden="true">
            <Database size={14} strokeWidth={1.75} />
          </span>
          <div>
            <strong>State records</strong>
            <span>Snapshots record enabled, disabled, and uninstalled status per profile — not private app user data.</span>
          </div>
        </div>
        <div className="jr-boundary-item">
          <span className="jr-boundary-ico" aria-hidden="true">
            <Info size={14} strokeWidth={1.75} />
          </span>
          <div>
            <strong>Non-root restoration</strong>
            <span>Restoring re-enables or reinstalls system APKs from the read-only partition without requiring root.</span>
          </div>
        </div>
        <div className="jr-boundary-item">
          <span className="jr-boundary-ico" aria-hidden="true">
            <ShieldCheck size={14} strokeWidth={1.75} />
          </span>
          <div>
            <strong>Target protection</strong>
            <span>Recovery strictly enforces matching device serial and user profile ID before applying any change.</span>
          </div>
        </div>
      </section>

      {/* Modal: Rollback Proposal */}
      {activeProposal && (
        <div className="modal-overlay" onClick={() => !isExecutingRecovery && setActiveProposal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520, width: '100%' }}>
            <div className="modal-header">
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <RotateCcw size={16} style={{ color: 'var(--accent-teal)' }} />
                Confirm Inverse Recovery Action
              </h3>
              <button
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => !isExecutingRecovery && setActiveProposal(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                A recovery action will be executed on the active device:
              </div>

              <div
                className="card"
                style={{
                  background: 'var(--surface-deep)',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12,
                }}
              >
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Package:</span>{' '}
                  <code style={{ color: 'var(--accent-teal)' }}>{activeProposal.entry.package_id}</code>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Original mutation:</span>{' '}
                  <span className="badge badge-zinc">{activeProposal.entry.action}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Recovery actions:</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {activeProposal.proposal.steps.map((act, i) => (
                      <span key={i} className="badge badge-teal">
                        {act}
                      </span>
                    ))}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  Target: {activeProposal.proposal.device_serial} · User {activeProposal.proposal.user_id}
                </div>
              </div>

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Restoring re-enables or reinstalls the system package. Any application user data purged by previous operations cannot be retrieved.
              </div>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setActiveProposal(null)}
                disabled={isExecutingRecovery}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={handleConfirmExecuteRecovery}
                disabled={isExecutingRecovery}
              >
                {isExecutingRecovery ? 'Executing...' : 'Execute recovery'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Snapshot */}
      {showSnapshotModal && (
        <div className="modal-overlay" onClick={() => !isCreatingSnapshot && setShowSnapshotModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, width: '100%' }}>
            <div className="modal-header">
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Camera size={16} style={{ color: 'var(--accent-teal)' }} />
                Capture State Snapshot
              </h3>
              <button
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => !isCreatingSnapshot && setShowSnapshotModal(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Snapshot label / description:
              </div>
              <input
                type="text"
                className="input-field"
                placeholder="e.g. Pre-optimization checkpoint"
                value={snapshotNote}
                onChange={(e) => setSnapshotNote(e.target.value)}
                autoFocus
              />
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Records enabled/disabled states for all installed packages on {device?.serial} (User {user?.id}).
              </div>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setShowSnapshotModal(false)}
                disabled={isCreatingSnapshot}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={handleCreateSnapshot}
                disabled={isCreatingSnapshot || !snapshotNote.trim()}
              >
                {isCreatingSnapshot ? 'Capturing...' : 'Save snapshot'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Inspect Snapshot Package States */}
      {inspectingSnapshot && (
        <div className="modal-overlay" onClick={() => setInspectingSnapshot(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, width: '100%', maxHeight: '80vh' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {inspectingSnapshot.note || 'Snapshot Details'}
                </h3>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {inspectingSnapshot.device_serial} · User {inspectingSnapshot.user_id} · {inspectingSnapshot.package_states.length} packages
                </div>
              </div>
              <button
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => setInspectingSnapshot(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="modal-body">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Package identifier</th>
                    <th>State</th>
                    <th>Installed</th>
                  </tr>
                </thead>
                <tbody>
                  {inspectingSnapshot.package_states.map((pkg) => (
                    <tr key={pkg.package_id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--text-primary)' }}>
                        {pkg.package_id}
                      </td>
                      <td>
                        <span className={`badge ${pkg.state === 'Enabled' ? 'badge-teal' : pkg.state === 'Disabled' ? 'badge-amber' : 'badge-rose'}`}>
                          {pkg.state}
                        </span>
                      </td>
                      <td style={{ fontSize: 11, color: pkg.state !== 'Uninstalled' ? 'var(--accent-teal)' : 'var(--text-muted)' }}>
                        {pkg.state !== 'Uninstalled' ? 'Yes' : 'No'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setInspectingSnapshot(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Clear Journal Confirmation */}
      {showClearConfirm && (
        <div className="modal-overlay" onClick={() => setShowClearConfirm(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400, width: '100%' }}>
            <div className="modal-header">
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                Clear Operation Journal?
              </h3>
            </div>
            <div className="modal-body" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              This will erase all recorded operation history from the local database. Saved snapshots will remain intact. This action cannot be undone.
            </div>
            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowClearConfirm(false)}>
                Cancel
              </button>
              <button className="btn btn-danger btn-sm" onClick={handleClearHistory}>
                Clear journal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
