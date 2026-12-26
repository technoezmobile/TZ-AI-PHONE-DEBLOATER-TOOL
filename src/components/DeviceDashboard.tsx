import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Smartphone,
  Wifi,
  RefreshCw,
  AlertTriangle,
  Download,
  Info,
  User,
  X,
  Lock,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { AdbStatus, AndroidUser, DeviceInfo } from '../types';
import { CellColumnTrend, type TrendMetric } from './ui/CellColumnTrend';

const LEDGER_LABELS = [
  'Check 1', 'Check 2', 'Check 3', 'Check 4', 'Check 5', 'Check 6', 'Check 7',
  'Check 8', 'Check 9', 'Check 10', 'Check 11', 'Check 12', 'Check 13', 'Check 14',
];

const LEDGER_METRICS: TrendMetric[] = [
  {
    key: 'catalog',
    label: 'Catalog',
    values: [1400, 1950, 2320, 2890, 3180, 3640, 3920, 4210, 4480, 4760, 4950, 5120, 5280, 5399],
    summary: '5,399',
    format: (n) => `${Math.round(n).toLocaleString()} pkgs`,
  },
  {
    key: 'protected',
    label: 'Safety Locks',
    values: [18, 22, 26, 29, 34, 38, 41, 45, 48, 52, 56, 59, 62, 64],
    summary: '64',
    format: (n) => `${n} locked`,
  },
  {
    key: 'cli',
    label: 'CLI Commands',
    values: [2, 3, 4, 5, 6, 7, 7, 8, 9, 9, 10, 10, 11, 11],
    summary: '11',
    format: (n) => `${n} cmds`,
  },
  {
    key: 'mcp',
    label: 'MCP Tools',
    values: [1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9, 9],
    summary: '9',
    format: (n) => `${n} tools`,
  },
];

const SAFEGUARDS = [
  { title: 'Modem & IMS lock', sub: 'Core telephony protected', icon: Lock },
  { title: 'Launcher & IME check', sub: 'Active roles verified', icon: ShieldCheck },
  { title: 'Dry-run default', sub: 'Confirm + serial match', icon: Terminal },
  { title: 'Atomic snapshots', sub: 'Local rollback journal', icon: ShieldCheck },
  { title: 'Zero telemetry', sub: 'Local ADB & OS keyring', icon: Lock },
];

interface Props {
  adbStatus: AdbStatus | null;
  devices: DeviceInfo[];
  selectedDevice: DeviceInfo | null;
  users: AndroidUser[];
  selectedUser: AndroidUser | null;
  packageCount?: number;
  onOpenHistory?: () => void;
  onSelectDevice: (device: DeviceInfo) => void;
  onSelectUser: (user: AndroidUser) => void;
  onRefresh: () => void;
}

export const DeviceDashboard: React.FC<Props> = ({
  adbStatus,
  devices,
  selectedDevice,
  users,
  selectedUser,
  packageCount = 0,
  onSelectDevice,
  onSelectUser,
  onRefresh,
}) => {
  const [showWirelessModal, setShowWirelessModal] = useState(false);
  const [wirelessHost, setWirelessHost] = useState('');
  const [pairingPort, setPairingPort] = useState('37000');
  const [pairingCode, setPairingCode] = useState('');
  const [connectPort, setConnectPort] = useState('5555');
  const [wirelessStatus, setWirelessStatus] = useState<string | null>(null);
  const [isPairing, setIsPairing] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isDownloadingTools, setIsDownloadingTools] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{ progress: number; message: string } | null>(null);
  const [showDevGuide, setShowDevGuide] = useState(false);

  const handleDownloadPlatformTools = async () => {
    setIsDownloadingTools(true);
    setErrorMessage(null);
    setDownloadProgress({ progress: 0, message: 'Downloading platform tools...' });

    const unlisten = await listen<{ progress: number; message: string }>(
      'platform-tools-progress',
      (event) => setDownloadProgress(event.payload)
    );

    try {
      await invoke('download_platform_tools');
      onRefresh();
    } catch (e: any) {
      setErrorMessage(`Platform-tools setup error: ${e?.message || e}`);
    } finally {
      unlisten();
      setIsDownloadingTools(false);
      setDownloadProgress(null);
    }
  };

  const handlePairWireless = async () => {
    if (!wirelessHost.trim() || !pairingPort.trim() || !pairingCode.trim()) {
      setWirelessStatus('Enter Host IP, Pairing Port, and 6-digit code');
      return;
    }
    setIsPairing(true);
    setWirelessStatus('Pairing...');
    try {
      const msg: string = await invoke('pair_wireless_adb', {
        host: wirelessHost.trim(),
        port: parseInt(pairingPort.trim(), 10),
        code: pairingCode.trim(),
      });
      setWirelessStatus(`Success: ${msg}`);
      onRefresh();
    } catch (e: any) {
      setWirelessStatus(`Pairing failed: ${e?.message || e}`);
    } finally {
      setIsPairing(false);
    }
  };

  const handleConnectWireless = async () => {
    if (!wirelessHost.trim() || !connectPort.trim()) {
      setWirelessStatus('Enter Host IP and Connection Port');
      return;
    }
    setIsConnecting(true);
    setWirelessStatus('Connecting...');
    try {
      const msg: string = await invoke('connect_wireless_adb', {
        host: wirelessHost.trim(),
        port: parseInt(connectPort.trim(), 10),
      });
      setWirelessStatus(`Connected: ${msg}`);
      setShowWirelessModal(false);
      onRefresh();
    } catch (e: any) {
      setWirelessStatus(`Connection failed: ${e?.message || e}`);
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <div className="ov2-wrap">
      {adbStatus && !adbStatus.found && (
        <div className="ov2-alert glass-mold">
          <div className="ov2-alert-left">
            <AlertTriangle size={16} />
            <div>
              <strong>ADB not found</strong>
              <p>Install official Android Platform Tools to connect devices.</p>
              {downloadProgress && (
                <div className="ov2-prog">
                  <span style={{ width: `${Math.round(downloadProgress.progress * 100)}%` }} />
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="ov-cta-solid"
            onClick={handleDownloadPlatformTools}
            disabled={isDownloadingTools}
          >
            <Download size={13} />
            {isDownloadingTools ? 'Downloading...' : 'Install ADB'}
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="error-banner">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Calm Header — zero duplicate buttons */}
      <div className="ov2-head">
        <div>
          <h2 className="ov2-title">Device Console</h2>
          <p className="ov2-sub">USB and wireless ADB maintenance console.</p>
        </div>
        <button
          type="button"
          className="tzd-top-circle-btn"
          onClick={onRefresh}
          title="Refresh devices"
          aria-label="Refresh devices"
        >
          <RefreshCw size={14} strokeWidth={1.75} />
        </button>
      </div>

      {/* Hero Bento: Target Device + Quiet Safeguards (zero pill spam) */}
      <div className="ov-bento ov-bento--hero">
        <section className="ov2-deck glass-mold" aria-label="Target device connection">
          <div className="ov2-card-head">
            <h3>Target device</h3>
            {selectedDevice?.state === 'Ready' && <span className="ov2-live-dot" aria-label="Connected" />}
          </div>

          {devices.length === 0 ? (
            <div className="ov2-empty">
              <div className="ov-radar" aria-hidden="true">
                <span className="ov-radar-ring" />
                <Smartphone size={22} strokeWidth={1.7} />
              </div>
              <h4>No device connected</h4>
              <p>Connect over USB with debugging enabled, or pair Android 11+ over Wi-Fi.</p>
              <div className="ov2-actions">
                <button type="button" className="ov-cta-solid" onClick={() => setShowWirelessModal(true)}>
                  <Wifi size={14} strokeWidth={1.8} />
                  Pair wireless ADB
                </button>
                <button type="button" className="ov-pill-btn" onClick={() => setShowDevGuide((v) => !v)}>
                  <Info size={13} strokeWidth={1.75} />
                  {showDevGuide ? 'Hide guide' : 'USB guide'}
                </button>
              </div>
            </div>
          ) : (
            <div className="ov-dev-list">
              {devices.map((dev) => {
                const isSelected = selectedDevice?.serial === dev.serial;
                return (
                  <button
                    key={dev.serial}
                    type="button"
                    className={`ov-dev-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => onSelectDevice(dev)}
                  >
                    <span className="ov-dev-ico"><Smartphone size={16} strokeWidth={1.75} /></span>
                    <span className="ov-dev-meta">
                      <strong>{dev.brand ? `${dev.brand} ${dev.model}` : dev.model}</strong>
                      <code>
                        {dev.serial}
                        {dev.android_version ? ` · Android ${dev.android_version}` : ''}
                      </code>
                      {dev.state === 'Unauthorized' && (
                        <span style={{ fontSize: 11.5, color: 'var(--status-warning)', marginTop: 2 }}>
                          Unlock your phone and tap Allow on the USB debugging prompt.
                        </span>
                      )}
                    </span>
                    <span className="ov2-state-text">{typeof dev.state === 'string' ? dev.state : 'Unknown'}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="ov2-guards glass-mold" aria-label="Active safeguards">
          <div className="ov2-card-head">
            <h3>Safeguards</h3>
          </div>
          <div className="ov2-guard-list">
            {SAFEGUARDS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="ov2-guard-row">
                  <Icon size={14} strokeWidth={1.75} className="ov2-guard-ico" />
                  <div className="ov2-guard-copy">
                    <strong>{item.title}</strong>
                    <span>{item.sub}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Minimal 4-Column Metrics Strip */}
      <section className="ov2-stats glass-mold" aria-label="Workspace telemetry">
        <div className="ov2-stat">
          <span className="ov2-stat-k">Devices</span>
          <strong className="ov2-stat-v">{devices.length}</strong>
          <div className="ov-meter"><span style={{ width: devices.length > 0 ? '100%' : '0%' }} /></div>
        </div>
        <div className="ov2-stat">
          <span className="ov2-stat-k">Packages</span>
          <strong className="ov2-stat-v">{packageCount.toLocaleString()}</strong>
          <div className="ov-meter"><span style={{ width: packageCount > 0 ? '72%' : '0%' }} /></div>
        </div>
        <div className="ov2-stat">
          <span className="ov2-stat-k">Catalog</span>
          <strong className="ov2-stat-v">5,399</strong>
          <div className="ov-meter is-full"><span style={{ width: '100%' }} /></div>
        </div>
        <div className="ov2-stat">
          <span className="ov2-stat-k">Automation</span>
          <strong className="ov2-stat-v ov2-stat-text">CLI + MCP</strong>
          <div className="ov-meter is-sky"><span style={{ width: '100%' }} /></div>
        </div>
      </section>

      {/* Stacked Brick Coverage Chart */}
      <CellColumnTrend
        title="Coverage"
        caption="Built-in safety layers and integration surface."
        metrics={LEDGER_METRICS}
        labels={LEDGER_LABELS}
        ticks={['Core', 'Policy', 'CLI', 'MCP']}
        rows={7}
      />

      {/* User Profile Selector (only when device is ready) */}
      {selectedDevice && selectedDevice.state === 'Ready' && (
        <section className="ov2-panel glass-mold">
          <div className="ov2-card-head">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <User size={14} strokeWidth={1.75} className="ov2-guard-ico" />
              User profile
            </h3>
          </div>
          <div className="ov2-user-row">
            {users.map((u) => {
              const active = selectedUser?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`ov2-user-btn ${active ? 'is-active' : ''}`}
                  onClick={() => onSelectUser(u)}
                >
                  <strong>{u.display_label}</strong>
                  <span>ID {u.id}{u.is_running ? ' · Running' : ''}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* USB Setup Guide (only shown when explicitly toggled!) */}
      {showDevGuide && (
        <section className="ov2-panel glass-mold">
          <div className="ov2-card-head">
            <h3>USB debugging setup</h3>
          </div>
          <div className="ov2-guide-grid">
            <div className="ov2-guide-step">
              <strong>1. Developer Options</strong>
              <span>Open Settings → About Phone and tap Build Number 7 times.</span>
            </div>
            <div className="ov2-guide-step">
              <strong>2. USB Debugging</strong>
              <span>Toggle on USB Debugging inside Developer Options.</span>
            </div>
            <div className="ov2-guide-step">
              <strong>3. Authorize</strong>
              <span>Plug in over USB, check Always allow, and tap Allow.</span>
            </div>
          </div>
        </section>
      )}

      {/* Minimal Footer — Shivam Singh */}
      <footer className="ab-footer">
        <span className="ab-footer-name">Shivam Singh</span>
        <span className="ab-footer-ver">TZ AI Debloater Tool · v2.0.0</span>
      </footer>

      {/* Wireless ADB Modal */}
      {showWirelessModal && (
        <div className="modal-overlay" onClick={() => setShowWirelessModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, width: '100%' }}>
            <div className="modal-header">
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Wifi size={16} style={{ color: 'var(--accent-teal)' }} />
                Wireless ADB Pairing
              </h3>
              <button
                type="button"
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                onClick={() => setShowWirelessModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>
                Open <em>Developer Options → Wireless Debugging → Pair with code</em> on Android 11+.
              </p>

              <div>
                <label className="st-label" style={{ display: 'block', marginBottom: 4 }}>Device IP</label>
                <input
                  type="text"
                  className="st-input st-mono"
                  placeholder="192.168.1.105"
                  value={wirelessHost}
                  onChange={(e) => setWirelessHost(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="st-label" style={{ display: 'block', marginBottom: 4 }}>Pairing port</label>
                  <input
                    type="text"
                    className="st-input st-mono"
                    placeholder="37123"
                    value={pairingPort}
                    onChange={(e) => setPairingPort(e.target.value)}
                  />
                </div>
                <div>
                  <label className="st-label" style={{ display: 'block', marginBottom: 4 }}>6-digit code</label>
                  <input
                    type="text"
                    className="st-input st-mono"
                    placeholder="849201"
                    maxLength={6}
                    value={pairingCode}
                    onChange={(e) => setPairingCode(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="st-ghost-btn" onClick={handlePairWireless} disabled={isPairing}>
                  {isPairing ? 'Pairing...' : 'Pair device'}
                </button>
              </div>

              <div className="st-divider" />

              <div>
                <label className="st-label" style={{ display: 'block', marginBottom: 4 }}>Connection port</label>
                <input
                  type="text"
                  className="st-input st-mono"
                  placeholder="5555"
                  value={connectPort}
                  onChange={(e) => setConnectPort(e.target.value)}
                />
              </div>

              {wirelessStatus && (
                <div className="st-status-strip is-ok" style={{ fontSize: 12 }}>
                  {wirelessStatus}
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="st-ghost-btn" onClick={() => setShowWirelessModal(false)}>
                Cancel
              </button>
              <button type="button" className="st-save-btn st-btn-sm" onClick={handleConnectWireless} disabled={isConnecting}>
                {isConnecting ? 'Connecting...' : 'Connect'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
