import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  Bug,
  Check,
  Copy,
  Cpu,
  Database,
  Lock,
  Monitor,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { DatasetStats } from '../types';
import { isTauriRuntime } from '../utils/tauri';

type SurfaceMode = 'cli' | 'mcp';
type OverviewTab = 'architecture' | 'safety' | 'stack';

const OVERVIEW_TABS: Array<{ id: OverviewTab; label: string }> = [
  { id: 'architecture', label: 'Architecture' },
  { id: 'safety', label: 'Safety model' },
  { id: 'stack', label: 'Tech stack' },
];

const CORE_STACK = [
  { id: 'tauri', name: 'Tauri v2', role: 'Cross-platform desktop runtime', tag: 'Shell' },
  { id: 'rust', name: 'Rust', role: 'Native engine, policy locks, and CLI binary', tag: 'Engine' },
  { id: 'adb', name: 'Android Debug Bridge (ADB)', role: 'USB and Wi-Fi device communication', tag: 'Transport' },
  { id: 'react', name: 'React 19', role: 'Desktop console interface runtime', tag: 'App' },
  { id: 'ts', name: 'TypeScript', role: 'Static typing across app and IPC payloads', tag: 'Language' },
  { id: 'vite', name: 'Vite', role: 'Development server and production bundling', tag: 'Build' },
  { id: 'cli', name: 'tz-debloater CLI', role: '11 headless commands with JSON output', tag: 'CLI' },
  { id: 'mcp', name: 'MCP JSON-RPC 2.0', role: '9 typed tools and 2 safety resources', tag: 'Protocol' },
  { id: 'gateway', name: 'TZ AI Gateway', role: 'OpenAI-compatible model routing', tag: 'AI' },
];

const SAFETY_GUARDS = [
  {
    id: 'modem',
    title: 'Modem & telephony locks',
    desc: 'Core cellular, IMS, and emergency packages stay hard-locked against removal.',
    state: 'Locked',
  },
  {
    id: 'roles',
    title: 'Launcher & IME verification',
    desc: 'Checks active home launcher and keyboard roles per user before applying changes.',
    state: 'Verified',
  },
  {
    id: 'journal',
    title: 'Atomic pre-change snapshots',
    desc: 'Every batch records prior package state locally for targeted one-click rollback.',
    state: 'Active',
  },
  {
    id: 'gate',
    title: 'Serial-locked dry-run default',
    desc: 'CLI plans and MCP calls simulate first and require matching serial confirmation.',
    state: 'Guarded',
  },
];

const PIPELINE_NODES = [
  {
    id: 'console',
    label: 'Console · CLI · MCP',
    title: 'Command surface',
    desc: 'Typed requests from the desktop window, terminal commands, or connected AI agents.',
    icon: Monitor,
  },
  {
    id: 'engine',
    label: 'Rust core',
    title: 'Safety engine',
    desc: 'Validates action plans against 5,399 catalog rules, active roles, and device serial.',
    icon: ShieldCheck,
  },
  {
    id: 'device',
    label: 'USB · Wi-Fi ADB',
    title: 'Android device',
    desc: 'Applies scoped per-user operations directly and writes an atomic recovery record.',
    icon: Smartphone,
  },
];

const SURFACE_CONTENT: Record<
  SurfaceMode,
  {
    title: string;
    caption: string;
    command: string;
    summary: string;
    metrics: Array<{ k: string; v: string }>;
  }
> = {
  cli: {
    title: 'Terminal CLI',
    caption: 'tz-debloater',
    command: 'tz-debloater scan --json --user 0',
    summary:
      'Operates directly from any shell with deterministic exit codes (0–5), device serial locking, and interactive confirmation before every state change.',
    metrics: [
      { k: 'Commands', v: '11' },
      { k: 'Output', v: 'JSON' },
      { k: 'Exit codes', v: '0–5' },
    ],
  },
  mcp: {
    title: 'MCP Server',
    caption: 'tz-debloater-mcp',
    command: 'node mcp/tz-debloater-mcp.mjs',
    summary:
      'Connects external AI agents over stdio JSON-RPC 2.0 with dry-run defaults, typed tool schemas, and explicit serial match verification.',
    metrics: [
      { k: 'Tools', v: '9' },
      { k: 'Resources', v: '2' },
      { k: 'Default', v: 'Dry-run' },
    ],
  },
};

const SITE_BASE = import.meta.env.DEV ? 'http://127.0.0.1:4173' : 'https://technoezmobile.github.io/TZ-AI-PHONE-DEBLOATER-TOOL';

const CREATOR_LINKS = [
  {
    id: 'docs',
    label: 'Docs',
    desc: 'Guides, CLI & MCP setup',
    href: `${SITE_BASE}/docs/`,
    icon: BookOpen,
  },
  {
    id: 'privacy',
    label: 'Privacy',
    desc: 'Local-first data handling',
    href: `${SITE_BASE}/privacy/`,
    icon: ShieldCheck,
  },
  {
    id: 'issues',
    label: 'Issues',
    desc: 'Bug reports & diagnostics',
    href: `${SITE_BASE}/issues/`,
    icon: Bug,
  },
];

export const AboutNotices: React.FC = () => {
  const [stats, setStats] = useState<DatasetStats | null>(null);
  const [surface, setSurface] = useState<SurfaceMode>('cli');
  const [overviewTab, setOverviewTab] = useState<OverviewTab>('architecture');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    invoke<DatasetStats>('get_dataset_stats')
      .then((s) => setStats(s))
      .catch((e) => console.error(e));
  }, []);

  const activeSurface = SURFACE_CONTENT[surface];
  const activeTabIndex = OVERVIEW_TABS.findIndex((t) => t.id === overviewTab);

  const handleCopy = (key: string, text: string) => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
      })
      .catch(() => {});
  };

  const totalForBar = stats ? Math.max(stats.total_packages, 1) : 5399;
  const segments = stats
    ? [
        { label: 'Recommended', count: stats.recommended_count, cls: 'is-rec' },
        { label: 'Advanced', count: stats.advanced_count, cls: 'is-adv' },
        { label: 'Expert', count: stats.expert_count, cls: 'is-exp' },
        { label: 'Unsafe', count: stats.unsafe_count, cls: 'is-uns' },
      ]
    : null;

  return (
    <div className="ab-wrap">
      {/* 1. Editorial Hero Band with Orbital Telemetry Graphic */}
      <section className="ab-hero glass-mold" aria-label="Application overview">
        <div className="ab-hero-orbit" aria-hidden="true">
          <svg viewBox="0 0 260 260" fill="none" className="ab-orbit-svg">
            <circle cx="130" cy="130" r="118" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="3 7" className="ab-orbit-slow" />
            <circle cx="130" cy="130" r="90" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="18 10 4 10" className="ab-orbit-rev" />
            <circle cx="130" cy="130" r="62" stroke="currentColor" strokeOpacity="0.12" strokeWidth="1" />
            <circle cx="248" cy="130" r="3" fill="currentColor" fillOpacity="0.7" className="ab-orbit-slow" />
          </svg>
        </div>

        <div className="ab-hero-top">
          <div className="ab-hero-id">
            <div className="ab-mark-frame">
              <img src="/tz-debloater-mark.svg" alt="TZ AI Debloater Tool" className="ab-mark-img" />
            </div>
            <div className="ab-hero-titles">
              <h2 className="ab-title">TZ AI Debloater Tool</h2>
              <p className="ab-subtitle">
                Android maintenance workstation by <span className="ab-author-inline">Shivam Singh</span>
              </p>
            </div>
          </div>
        </div>

        <p className="ab-prose">
          A desktop workstation built for Android technicians, developers, and power users. Connects directly over USB
          debugging or Android 11+ wireless ADB to inspect packages, switch per-user states, capture atomic snapshots,
          and run policy-locked cleanup workflows.
        </p>

        <div className="ab-spec-rail">
          <div className="ab-spec-cell">
            <span className="ab-spec-k">Release revision</span>
            <strong className="ab-spec-v ab-mono">v2.0.0 · Dec 26, 2026</strong>
          </div>
          <div className="ab-spec-cell">
            <span className="ab-spec-k">Target architecture</span>
            <strong className="ab-spec-v">Win x64 · macOS ARM/x64 · Linux x64</strong>
          </div>
          <div className="ab-spec-cell">
            <span className="ab-spec-k">Runtime engine</span>
            <strong className="ab-spec-v">Tauri v2 · WebView2 · Rust</strong>
          </div>
        </div>
      </section>

      {/* 2. Asymmetric Bento Row: Interactive Console Surface + Creator / Catalog */}
      <div className="ab-bento">
        <section className="ab-panel glass-mold" aria-label="Automation interfaces">
          <div className="ab-panel-head">
            <div className="ab-panel-title-wrap">
              <Terminal size={15} strokeWidth={1.75} className="ab-ico" />
              <h3 className="ab-panel-title">Automation interfaces</h3>
            </div>

            <div className="ab-seg" role="tablist" aria-label="Select interface">
              <span
                className="ab-seg-thumb"
                style={{ transform: `translateX(${surface === 'cli' ? '0%' : '100%'})` }}
                aria-hidden="true"
              />
              <button
                type="button"
                role="tab"
                aria-selected={surface === 'cli'}
                className={`ab-seg-btn ${surface === 'cli' ? 'is-active' : ''}`}
                onClick={() => setSurface('cli')}
              >
                <Terminal size={12} strokeWidth={1.75} />
                CLI
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={surface === 'mcp'}
                className={`ab-seg-btn ${surface === 'mcp' ? 'is-active' : ''}`}
                onClick={() => setSurface('mcp')}
              >
                <Bot size={12} strokeWidth={1.75} />
                MCP
              </button>
            </div>
          </div>

          <div key={surface} className="ab-surface-body">
            <div className="ab-surface-head">
              <strong>{activeSurface.title}</strong>
            </div>

            <p className="ab-surface-desc">{activeSurface.summary}</p>

            <div className="ab-cmd-box">
              <span className="ab-cmd-prompt" aria-hidden="true">$</span>
              <code className="ab-cmd-text">{activeSurface.command}</code>
              <button
                type="button"
                className="ab-copy-btn"
                onClick={() => handleCopy(surface, activeSurface.command)}
                aria-label={`Copy ${activeSurface.title} command`}
              >
                {copiedKey === surface ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.75} />}
                <span>{copiedKey === surface ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="ab-metric-row">
              {activeSurface.metrics.map((m) => (
                <div key={m.k} className="ab-metric-cell">
                  <span className="ab-metric-k">{m.k}</span>
                  <strong className="ab-metric-v">{m.v}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="ab-right-col">
          <section className="ab-panel glass-mold ab-creator-card" aria-label="Creator">
            <div className="ab-creator-head">
              <div className="ab-creator-copy">
                <h3 className="ab-creator-sig">Shivam Singh</h3>
                <p className="ab-creator-role">Creator, designer &amp; maintainer</p>
              </div>
              <svg
                className="ab-creator-emblem"
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
              >
                <g className="ab-emblem-cw">
                  <circle cx="32" cy="32" r="27" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1" strokeDasharray="3 5" />
                  <circle cx="59" cy="32" r="2.2" fill="currentColor" fillOpacity="0.9" />
                </g>
                <g className="ab-emblem-ccw">
                  <circle cx="32" cy="32" r="18" stroke="currentColor" strokeOpacity="0.34" strokeWidth="1" strokeDasharray="16 8" />
                </g>
                <circle cx="32" cy="32" r="3.5" fill="currentColor" fillOpacity="0.78" />
              </svg>
            </div>

            <nav className="ab-res-list" aria-label="Project resources">
              {CREATOR_LINKS.map((link) => {
                const Icon = link.icon;
                return (
                  <a
                    key={link.id}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="ab-res-row"
                  >
                    <span className="ab-res-ico" aria-hidden="true">
                      <Icon size={15} strokeWidth={1.75} />
                    </span>
                    <span className="ab-res-copy">
                      <strong>{link.label}</strong>
                      <span>{link.desc}</span>
                    </span>
                    <ArrowUpRight size={15} strokeWidth={1.75} className="ab-res-arrow" aria-hidden="true" />
                  </a>
                );
              })}
            </nav>
          </section>

          <section className="ab-panel glass-mold ab-catalog-card" aria-label="Package catalog">
            <div className="ab-panel-head">
              <div className="ab-panel-title-wrap">
                <Database size={15} strokeWidth={1.75} className="ab-ico" />
                <h3 className="ab-panel-title">Package catalog</h3>
              </div>
              <span className="ab-catalog-count">
                {(stats ? stats.total_packages : 5399).toLocaleString()} entries
              </span>
            </div>

            {segments ? (
              <>
                <div className="ab-dist-bar" role="img" aria-label="Package safety tier distribution">
                  {segments.map((seg) => (
                    <span
                      key={seg.label}
                      className={`ab-dist-seg ${seg.cls}`}
                      style={{ width: `${(seg.count / totalForBar) * 100}%` }}
                      title={`${seg.label}: ${seg.count}`}
                    />
                  ))}
                </div>
                <div className="ab-dist-legend">
                  {segments.map((seg) => (
                    <div key={seg.label} className="ab-leg-item">
                      <span className={`ab-leg-dot ${seg.cls}`} aria-hidden="true" />
                      <span className="ab-leg-k">{seg.label}</span>
                      <strong className="ab-leg-v">{seg.count.toLocaleString()}</strong>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="ab-catalog-preview">
                <div className="ab-dist-bar is-preview" aria-hidden="true">
                  <span className="ab-dist-seg is-full" style={{ width: '100%' }} />
                </div>
                <p className="ab-catalog-note">
                  Embedded catalog ready for offline classification. Tier breakdowns populate inside the desktop runtime.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* 3. System Overview — Interactive Architecture Flow, Safety Model & Core Tech Stack */}
      <section className="ab-panel glass-mold ab-sys-panel" aria-label="System overview">
        <div className="ab-stack-head">
          <div className="ab-panel-title-wrap">
            <Cpu size={15} strokeWidth={1.75} className="ab-ico" />
            <div>
              <h3 className="ab-panel-title">System overview</h3>
              <p className="ab-stack-sub">Execution pipeline, built-in safeguards, and core runtime stack</p>
            </div>
          </div>

          <div className="ab-filter-tabs ab-tabs-3" role="tablist" aria-label="System overview sections">
            {OVERVIEW_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={overviewTab === tab.id}
                className={`ab-filter-btn ${overviewTab === tab.id ? 'is-active' : ''}`}
                onClick={() => setOverviewTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
            <span
              className="ab-filter-line"
              style={{
                width: `${100 / OVERVIEW_TABS.length}%`,
                transform: `translateX(${Math.max(0, activeTabIndex) * 100}%)`,
              }}
              aria-hidden="true"
            />
          </div>
        </div>

        {overviewTab === 'architecture' && (
          <div key="arch" className="ab-pipe">
            {PIPELINE_NODES.map((node, i) => {
              const Icon = node.icon;
              return (
                <React.Fragment key={node.id}>
                  <div className="ab-pipe-node" style={{ animationDelay: `${i * 55}ms` }}>
                    <div className="ab-pipe-top">
                      <span className="ab-pipe-ico" aria-hidden="true">
                        <Icon size={16} strokeWidth={1.75} />
                      </span>
                      <span className="ab-pipe-k">{node.label}</span>
                    </div>
                    <strong className="ab-pipe-title">{node.title}</strong>
                    <p className="ab-pipe-desc">{node.desc}</p>
                  </div>
                  {i < PIPELINE_NODES.length - 1 && (
                    <div className="ab-pipe-link" aria-hidden="true">
                      <span className="ab-pipe-track">
                        <span className="ab-pipe-pulse" style={{ animationDelay: `${i * 0.9}s` }} />
                      </span>
                      <ArrowRight size={13} strokeWidth={1.75} className="ab-pipe-arrow" />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {overviewTab === 'safety' && (
          <div key="safety" className="ab-guard-grid">
            {SAFETY_GUARDS.map((g, idx) => (
              <div key={g.id} className="ab-guard-row" style={{ animationDelay: `${idx * 35}ms` }}>
                <span className="ab-stack-ico" aria-hidden="true">
                  <Lock size={14} strokeWidth={1.75} />
                </span>
                <div className="ab-stack-meta">
                  <strong className="ab-stack-name">{g.title}</strong>
                  <span className="ab-stack-role">{g.desc}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {overviewTab === 'stack' && (
          <div key="stack" className="ab-core-grid">
            {CORE_STACK.map((item, idx) => (
              <div key={item.id} className="ab-core-cell" style={{ animationDelay: `${idx * 25}ms` }}>
                <strong className="ab-stack-name">{item.name}</strong>
                <span className="ab-stack-role">{item.role}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Minimal Footer — Shivam Singh */}
      <footer className="ab-footer">
        <span className="ab-footer-name">Shivam Singh</span>
        <span className="ab-footer-ver">TZ AI Debloater Tool · v2.0.0</span>
      </footer>
    </div>
  );
};
