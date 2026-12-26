import React, { useState, useRef, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  ArrowUp,
  Square,
  AlertTriangle,
  ArrowRight,
  Trash2,
  ShieldCheck,
  Package,
  ListFilter,
  BatteryCharging,
  Gamepad2,
  EyeOff,
  RotateCcw,
  Copy,
  Check,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { MessageText } from './MessageText';
import { CandidateListModal } from './CandidateListModal';
import { ApiKeyMenu, ModelMenu } from './AiMenus';
import { isTauriRuntime } from '../utils/tauri';
import {
  ActionPlan,
  AndroidUser,
  AppConfig,
  ChatMessage,
  ClassifiedError,
  DeviceInfo,
  DevicePackage,
  DiscoveredModel,
  ModelDiscoveryResult,
  OperationOutcome,
  ShortcutIntent,
  StreamChunkPayload,
  StreamDonePayload,
  StreamErrorPayload,
} from '../types';

interface Props {
  device: DeviceInfo | null;
  user: AndroidUser | null;
  packages: DevicePackage[];
  config: AppConfig;
  lastExecutionReport?: { plan: ActionPlan; outcomes: OperationOutcome[] } | null;
  onOpenPlanReview: (plan: ActionPlan) => void;
  onSelectPackage?: (pkgId: string) => void;
  onUpdateConsent: (consent: boolean) => void;
  onUpdateConfig: (updated: AppConfig) => Promise<void>;
}

type ScriptGroup = 'all' | 'bloat' | 'privacy' | 'perf';

interface PromptScript {
  id: string;
  group: Exclude<ScriptGroup, 'all'>;
  label: string;
  desc: string;
  intent: ShortcutIntent | null;
  prompt: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  action?: 'candidates';
}

const SCRIPT_TABS: Array<{ id: ScriptGroup; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'bloat', label: 'Bloat & Ads' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'perf', label: 'Performance' },
];

const PROMPT_SCRIPTS: PromptScript[] = [
  {
    id: 'bloatware',
    group: 'bloat',
    label: 'Review bloatware',
    desc: 'OEM, carrier, and preinstalled promo candidates with reasons.',
    intent: 'ReviewBloatware',
    prompt:
      'Review bloatware: show recommended debloat candidates across OEM, carrier, and promotional packages with reasons and a structured plan for review.',
    icon: ShieldCheck,
  },
  {
    id: 'promos',
    group: 'bloat',
    label: 'Uninstall promos',
    desc: 'Per-user removal plan for eligible promotional apps.',
    intent: 'UninstallPromos',
    prompt:
      'Uninstall promos: propose Uninstall for this user only for eligible promotional apps installed for this profile. Keep explicit confirmation.',
    icon: Trash2,
  },
  {
    id: 'trackers',
    group: 'privacy',
    label: 'Review trackers',
    desc: 'Catalog-verified telemetry, analytics, and ad SDKs only.',
    intent: 'ReviewTrackers',
    prompt:
      'Review trackers: restrict candidates strictly to catalog-supported tracking, telemetry, and analytics packages. Leave unrelated promotional apps out.',
    icon: EyeOff,
  },
  {
    id: 'privacy',
    group: 'privacy',
    label: 'Privacy hardening',
    desc: 'Diagnostic uploaders, feedback agents, and ad-ID services.',
    intent: null,
    prompt:
      'Identify non-essential diagnostic uploaders, feedback agents, and advertising-ID packages eligible for disabling. Preserve Play Protect, security updates, and banking compatibility.',
    icon: ShieldAlert,
  },
  {
    id: 'battery',
    group: 'perf',
    label: 'Battery & wake locks',
    desc: 'Background sync, push hubs, and idle drainers.',
    intent: null,
    prompt:
      'Audit eligible background services, push hubs, and preinstalled sync agents that may drain battery while keeping notifications, alarms, and calling intact.',
    icon: BatteryCharging,
  },
  {
    id: 'gaming',
    group: 'perf',
    label: 'Gaming & overlays',
    desc: 'Game hubs, boosters, and ad-supported app launchers.',
    intent: null,
    prompt:
      'Inspect preinstalled game centers, overlay boosters, and ad-supported app stores. Recommend safe disables without touching GPU drivers or thermal services.',
    icon: Gamepad2,
  },
  {
    id: 'candidates',
    group: 'bloat',
    label: 'List candidates',
    desc: 'Read-only inventory check for the active profile.',
    intent: null,
    prompt: '',
    icon: ListFilter,
    action: 'candidates',
  },
  {
    id: 'restore',
    group: 'perf',
    label: 'Restore safety audit',
    desc: 'Review previously disabled or removed packages for rollback.',
    intent: null,
    prompt:
      'Review any previously disabled or uninstalled packages for this user profile and flag any entries recommended to restore for stability or OTA updates.',
    icon: RotateCcw,
  },
];

const WELCOME_MSG: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Describe what you want removed or preserved on your Android device. I will inspect the package catalog and generate an explicit, reviewable action plan before anything changes.',
  timestamp: Date.now(),
};

export const AiAssistant: React.FC<Props> = ({
  device,
  user,
  packages,
  config,
  lastExecutionReport,
  onOpenPlanReview,
  onSelectPackage,
  onUpdateConfig,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentRequestId, setCurrentRequestId] = useState<string | null>(null);
  const [showCandidateModal, setShowCandidateModal] = useState(false);
  const [scriptGroup, setScriptGroup] = useState<ScriptGroup>('all');
  const [showScriptsMenu, setShowScriptsMenu] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeConn = config.connections.find((c) => c.id === config.active_connection_id) || config.connections[0];
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [isDiscoveringModels, setIsDiscoveringModels] = useState(false);

  const [activeError, setActiveError] = useState<ClassifiedError | null>(null);
  const [showErrorDiagnostics, setShowErrorDiagnostics] = useState(false);

  const activeRequestRef = useRef<string | null>(null);
  const listenersReady = useRef<Promise<unknown>>(Promise.resolve());
  const discoverySequence = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const hasConversation = messages.length > 1;
  const canExecuteLive = Boolean(activeConn && device?.state === 'Ready' && user && config.ai_consent_given && isTauriRuntime());

  const visibleScripts = useMemo(
    () => (scriptGroup === 'all' ? PROMPT_SCRIPTS : PROMPT_SCRIPTS.filter((s) => s.group === scriptGroup)),
    [scriptGroup]
  );
  const activeTabIdx = Math.max(0, SCRIPT_TABS.findIndex((t) => t.id === scriptGroup));

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (hasConversation || isStreaming) scrollToBottom();
  }, [messages, isStreaming, hasConversation]);

  // Bounded auto-growing textarea
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(Math.max(ta.scrollHeight, 28), 140)}px`;
  }, [input]);

  // Post execution report into thread
  useEffect(() => {
    if (!lastExecutionReport) return;
    const { plan, outcomes } = lastExecutionReport;

    const alreadyRemoved = outcomes.filter(
      (o) =>
        o.message?.toLowerCase().includes('already uninstalled') ||
        o.message?.toLowerCase().includes('already disabled') ||
        o.message?.toLowerCase().includes('already removed') ||
        o.message?.toLowerCase().includes('redundant') ||
        o.message?.toLowerCase().includes('already in requested state')
    );
    const newlyExecuted = outcomes.filter((o) => !alreadyRemoved.includes(o));
    const newlySucc = newlyExecuted.filter((o) => o.success).length;
    const newlyFail = newlyExecuted.filter((o) => !o.success).length;
    const selectedCount = plan.actions.filter((a) => a.selected && !a.is_protected && a.is_executable !== false).length;
    const skipped = selectedCount > outcomes.length ? selectedCount - outcomes.length : 0;

    let summaryText =
      `### Plan Execution Report\n\n` +
      `**Target Device**: \`${plan.target_device_serial}\` · **User Profile**: \`User ${plan.target_user_id}\`\n\n` +
      `**Summary**: **${newlySucc}** newly succeeded, **${alreadyRemoved.length}** already in requested state, **${newlyFail}** failed, **${skipped}** skipped (${selectedCount} total requested).\n\n` +
      `| Package | Action | Result | Details |\n` +
      `| :--- | :--- | :--- | :--- |\n`;

    for (const o of outcomes) {
      const isAlready = alreadyRemoved.includes(o);
      const statusLabel = isAlready ? 'ℹ Already Removed' : o.success ? '✓ Success' : '✕ Failed';
      const cleanMsg = (o.message || '').replace(/\|/g, '\\|');
      summaryText += `| \`${o.package_id}\` | ${o.action} | ${statusLabel} | ${cleanMsg} |\n`;
    }

    if (newlyFail > 0 || skipped > 0) {
      summaryText += `\n> [!NOTE]\n> Failed or skipped actions can be retried using **Create retry plan** in the review modal or by asking below.`;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `exec-report-${Date.now()}`,
        role: 'assistant',
        content: summaryText,
        timestamp: Date.now(),
      },
    ]);
  }, [lastExecutionReport]);

  // Setup streaming event listeners (guarded outside Tauri)
  useEffect(() => {
    if (!isTauriRuntime()) {
      listenersReady.current = Promise.resolve();
      return;
    }

    const unlistenChunk = listen<StreamChunkPayload>('ai-stream-chunk', (event) => {
      if (event.payload.request_id === activeRequestRef.current && activeRequestRef.current !== null) {
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'assistant') {
            return [...prev.slice(0, -1), { ...last, content: last.content + event.payload.text }];
          }
          return [
            ...prev,
            {
              id: Date.now().toString(),
              role: 'assistant',
              content: event.payload.text,
              timestamp: Date.now(),
            },
          ];
        });
      }
    });

    const unlistenPlan = listen<{ request_id: string; plan: ActionPlan; validation: any }>('ai-plan-generated', (event) => {
      if (event.payload.request_id !== activeRequestRef.current || !activeRequestRef.current) return;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant') {
          return [...prev.slice(0, -1), { ...last, plan_id: event.payload.plan.id, plan: event.payload.plan }];
        }
        return prev;
      });
    });

    const unlistenDone = listen<StreamDonePayload>('ai-stream-done', (event) => {
      if (event.payload.request_id === activeRequestRef.current && activeRequestRef.current !== null) {
        setIsStreaming(false);
        activeRequestRef.current = null;
        setCurrentRequestId(null);
        if (event.payload.served_model) {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant' && !last.served_model) {
              return [...prev.slice(0, -1), { ...last, served_model: event.payload.served_model }];
            }
            return prev;
          });
        }
      }
    });

    const unlistenError = listen<StreamErrorPayload>('ai-stream-error', (event) => {
      if (event.payload.request_id === activeRequestRef.current && activeRequestRef.current !== null) {
        setIsStreaming(false);
        activeRequestRef.current = null;
        setCurrentRequestId(null);
        setActiveError(event.payload.error);
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === 'assistant' && !last.content.trim()) {
            return [
              ...prev.slice(0, -1),
              {
                ...last,
                content: `> [!WARNING]\n> Request failed: **${event.payload.error.error_type}**\n> ${event.payload.error.message}\n> Next step: ${event.payload.error.suggested_action}`,
              },
            ];
          }
          return prev;
        });
      }
    });

    listenersReady.current = Promise.all([unlistenChunk, unlistenPlan, unlistenDone, unlistenError]);
    return () => {
      const id = activeRequestRef.current;
      activeRequestRef.current = null;
      if (id) void invoke('cancel_ai_request', { requestId: id });
      unlistenChunk.then((f) => f());
      unlistenPlan.then((f) => f());
      unlistenDone.then((f) => f());
      unlistenError.then((f) => f());
    };
  }, []);

  const handleDiscoverModels = async () => {
    if (!activeConn) return;
    const sequence = ++discoverySequence.current;
    setIsDiscoveringModels(true);
    try {
      const all: DiscoveredModel[] = [];
      const seen = new Set<string>();
      let token: string | null = null;
      do {
        const res: ModelDiscoveryResult = await invoke('discover_models', {
          connectionId: activeConn.id,
          pageToken: token,
        });
        if (sequence !== discoverySequence.current) return;
        all.push(...res.models);
        token = res.next_page_token;
        if (token && seen.has(token)) throw new Error('Repeated model pagination token');
        if (token) seen.add(token);
      } while (token && seen.size < 100);

      setDiscoveredModels(Array.from(new Map(all.map((m) => [m.id, m])).values()));
      setActiveError(null);
    } catch (e: any) {
      setActiveError({
        error_type: 'ModelUnavailable',
        message: e.message || 'Model discovery failed',
        suggested_action: 'Check connection credentials or enter manual model ID in Settings',
        diagnostic_details: JSON.stringify(e),
        http_status: null,
      });
    } finally {
      setIsDiscoveringModels(false);
    }
  };

  const handleSelectModel = async (modelId: string) => {
    if (!activeConn) return;
    const updated = config.connections.map((c) =>
      c.id === activeConn.id ? { ...c, selected_model: modelId, manual_model_id: null } : c
    );
    await onUpdateConfig({ ...config, connections: updated });
  };

  const handleStopGeneration = async () => {
    if (!currentRequestId) return;
    const stoppedId = currentRequestId;
    activeRequestRef.current = null;
    try {
      await invoke('cancel_ai_request', { requestId: stoppedId });
    } catch (e) {
      console.error('Cancel request error:', e);
    }
    setIsStreaming(false);
    setCurrentRequestId(null);
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === 'assistant') {
        const finalContent = last.content.trim()
          ? `${last.content}\n\n> [!NOTE]\n> Generation stopped by operator.`
          : `> [!NOTE]\n> Generation stopped by operator.`;
        return [...prev.slice(0, -1), { ...last, content: finalContent }];
      }
      return prev;
    });
  };

  const handleSelectConnection = async (connId: string) => {
    await handleStopGeneration();
    await onUpdateConfig({ ...config, active_connection_id: connId });
    setDiscoveredModels([]);
    setActiveError(null);
  };

  const handleClearChat = () => {
    if (isStreaming) return;
    setMessages([WELCOME_MSG]);
    setActiveError(null);
  };

  const copyText = (key: string, text: string) => {
    if (!text.trim() || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(text.trim())
      .then(() => {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1500);
      })
      .catch(() => {});
  };

  const handleSendPrompt = async (promptText?: string, intent?: ShortcutIntent | null) => {
    const textToSend = (promptText ?? input).trim();
    if (!textToSend || isStreaming) return;

    if (!activeConn) {
      setActiveError({
        error_type: 'ModelUnavailable',
        message: isTauriRuntime()
          ? 'No AI connection profile configured yet'
          : 'Live streaming requires the desktop app or MCP server',
        suggested_action: isTauriRuntime()
          ? 'Add a provider profile in Settings'
          : 'Copy your prompt or start the local server with npm run mcp',
        diagnostic_details: null,
        http_status: null,
      });
      return;
    }

    if (!device || device.state !== 'Ready') {
      setActiveError({
        error_type: 'Unknown',
        message: 'No ready Android device selected',
        suggested_action: 'Connect your device via USB or Wireless ADB in Dashboard',
        diagnostic_details: null,
        http_status: null,
      });
      return;
    }

    if (!user) {
      setActiveError({
        error_type: 'Unknown',
        message: 'No Android user profile selected',
        suggested_action: 'Select an active user profile in the top bar',
        diagnostic_details: null,
        http_status: null,
      });
      return;
    }

    if (!config.ai_consent_given) {
      setActiveError({
        error_type: 'PermissionAccess',
        message: 'AI cloud analysis consent has not been granted',
        suggested_action: 'Enable cloud AI consent in Settings before sending requests',
        diagnostic_details: null,
        http_status: null,
      });
      return;
    }

    const effectiveModel =
      activeConn.manual_model_id ||
      activeConn.selected_model ||
      (activeConn.protocol === 'GeminiNative' ? 'gemini-3.5-flash' : '');

    if (!effectiveModel) {
      setActiveError({
        error_type: 'ModelUnavailable',
        message: 'No model selected for the active connection',
        suggested_action: 'Click Refresh models in the composer or pick a model in Settings',
        diagnostic_details: null,
        http_status: null,
      });
      return;
    }

    const reqId = `req-${Date.now()}`;
    activeRequestRef.current = reqId;
    setCurrentRequestId(reqId);
    setActiveError(null);

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: textToSend,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg, { id: `assistant-${reqId}`, role: 'assistant', content: '', timestamp: Date.now() }]);
    setInput('');
    if (taRef.current) taRef.current.style.height = '28px';
    setIsStreaming(true);

    try {
      await listenersReady.current;
      await invoke('stream_ai_chat', {
        requestId: reqId,
        connectionId: activeConn.id,
        userPrompt: textToSend,
        deviceSerial: device.serial,
        userId: user.id,
        conversationHistory: intent
          ? []
          : messages
              .filter((m) => m.id !== 'welcome' && !m.plan && m.content.trim())
              .slice(-20),
        shortcutIntent: intent ?? null,
      });
    } catch (e: any) {
      if (activeRequestRef.current !== reqId) return;
      activeRequestRef.current = null;
      setIsStreaming(false);
      setCurrentRequestId(null);
      setActiveError(
        typeof e === 'object' && e.error_type
          ? e
          : {
              error_type: 'Unknown',
              message: String(e?.message || e),
              suggested_action: 'Check connection settings and endpoint credentials',
              diagnostic_details: null,
              http_status: null,
            }
      );
    }
  };

  const handleScriptClick = (script: PromptScript) => {
    setShowScriptsMenu(false);
    if (script.action === 'candidates') {
      setShowCandidateModal(true);
      return;
    }
    if (canExecuteLive) {
      void handleSendPrompt(script.prompt, script.intent);
    } else {
      setInput(script.prompt);
      setActiveError(null);
      window.setTimeout(() => taRef.current?.focus(), 40);
    }
  };

  const currentEffectiveModel = activeConn
    ? activeConn.manual_model_id ||
      activeConn.selected_model ||
      (activeConn.protocol === 'GeminiNative' ? 'gemini-3.5-flash' : '')
    : '';

  return (
    <div className="ai2-wrap">
      <section className="ai2-shell glass-mold" aria-label="AI debloat assistant">
        {/* Minimal Single-Row Header */}
        <header className="ai2-head">
          <div className="ai2-head-right" style={{ marginLeft: 'auto' }}>
            {hasConversation && (
              <div className="ai2-menu-wrap">
                <button
                  type="button"
                  className="ai2-btn-quiet"
                  onClick={() => setShowScriptsMenu((v) => !v)}
                  aria-expanded={showScriptsMenu}
                >
                  <SlidersHorizontal size={12} strokeWidth={1.75} />
                  <span>Scripts</span>
                </button>
                {showScriptsMenu && (
                  <div className="ai2-scripts-pop glass-mold" role="menu">
                    {PROMPT_SCRIPTS.map((script) => {
                      const Icon = script.icon;
                      return (
                        <button
                          key={script.id}
                          type="button"
                          className="ai2-pop-item"
                          onClick={() => handleScriptClick(script)}
                        >
                          <Icon size={13} strokeWidth={1.75} />
                          <span>{script.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="ai2-btn-quiet"
              onClick={() => setShowCandidateModal(true)}
            >
              <ListFilter size={12} strokeWidth={1.75} />
              <span>Candidates</span>
            </button>

            {hasConversation && (
              <button
                type="button"
                className="ai2-btn-quiet"
                onClick={handleClearChat}
                disabled={isStreaming}
              >
                <Trash2 size={12} strokeWidth={1.75} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </header>

        {/* Error Alert */}
        {activeError && (
          <div className="ai2-error" role="alert">
            <div className="ai2-error-row">
              <AlertTriangle size={14} strokeWidth={1.9} />
              <strong>{activeError.error_type}</strong>
              <span>{activeError.message}</span>
            </div>
            <div className="ai2-error-sub">
              <span>{activeError.suggested_action}</span>
              {activeError.diagnostic_details && (
                <button
                  type="button"
                  className="ai2-link-btn"
                  onClick={() => setShowErrorDiagnostics((v) => !v)}
                >
                  {showErrorDiagnostics ? 'Hide details' : 'Details'}
                </button>
              )}
            </div>
            {showErrorDiagnostics && activeError.diagnostic_details && (
              <pre className="ai2-error-pre">{activeError.diagnostic_details}</pre>
            )}
          </div>
        )}

        {/* Calm, Full-Width Reading & Prompt Workspace */}
        <div className="ai2-canvas">
          {!hasConversation ? (
            <div className="ai2-stage">
              <div className="ai2-intro">
                <div className="ai2-signal" aria-hidden="true">
                  <span className="ai2-signal-line" />
                  <span className="ai2-signal-pulse" />
                </div>
                <h2 className="ai2-heading">Scope a debloat plan</h2>
                <p className="ai2-lead">
                  Describe your goal below or pick a starter script. Nothing changes on your device until you review and approve the generated plan.
                </p>
              </div>

              {/* Clean Category Filter Underline */}
              <div className="ai2-filter-bar">
                <div className="ai2-filter-tabs" role="tablist" aria-label="Script categories">
                  {SCRIPT_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={scriptGroup === tab.id}
                      className={`ai2-tab ${scriptGroup === tab.id ? 'is-active' : ''}`}
                      onClick={() => setScriptGroup(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                  <span
                    className="ai2-tab-line"
                    style={{
                      width: `${100 / SCRIPT_TABS.length}%`,
                      transform: `translateX(${activeTabIdx * 100}%)`,
                    }}
                    aria-hidden="true"
                  />
                </div>
              </div>

              {/* Flat Hairline-Ruled Script Index (NO duplicate rail, NO card soup, NO arrows) */}
              <div key={scriptGroup} className="ai2-index">
                {visibleScripts.map((script, idx) => {
                  const Icon = script.icon;
                  return (
                    <button
                      key={script.id}
                      type="button"
                      className="ai2-row"
                      style={{ animationDelay: `${Math.min(idx * 22, 160)}ms` }}
                      onClick={() => handleScriptClick(script)}
                    >
                      <Icon size={15} strokeWidth={1.75} className="ai2-row-ico" />
                      <span className="ai2-row-text">
                        <strong>{script.label}</strong>
                        <span>{script.desc}</span>
                      </span>
                      <span className="ai2-row-act">
                        {script.action === 'candidates' ? 'Open' : canExecuteLive ? 'Run' : 'Load'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="ai2-thread">
              {messages.map((msg) => (
                <div key={msg.id} className={`ai2-msg is-${msg.role}`}>
                  <div className="ai2-msg-meta">
                    <span>{msg.role === 'user' ? 'Operator' : 'Assistant'}</span>
                    <span className="ai2-mono">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {msg.served_model && <span className="ai2-status-pill">{msg.served_model}</span>}
                  </div>
                  <div className="ai2-bubble">
                    {isStreaming && msg.role === 'assistant' && !msg.content ? (
                      <div className="ai-thinking">
                        <span className="ai-dot" />
                        <span className="ai-dot" />
                        <span className="ai-dot" />
                        <span>Inspecting catalog &amp; policy…</span>
                      </div>
                    ) : (
                      <MessageText text={msg.content} />
                    )}

                    {msg.plan && (
                      <div className="ai-plan-card">
                        <div className="ai-plan-head">
                          <div className="ai-plan-title">
                            <ShieldCheck size={15} strokeWidth={1.85} />
                            <strong>Structured action plan</strong>
                          </div>
                          <span className="ai2-status-pill">{msg.plan.actions.length} actions</span>
                        </div>
                        <p className="ai-plan-desc">{msg.plan.explanation}</p>
                        <div className="ai-plan-pkgs">
                          {msg.plan.actions.map((act) => (
                            <button
                              key={act.package_id}
                              type="button"
                              className={`badge ${
                                act.proposed_action === 'UninstallUser'
                                  ? 'badge-rose'
                                  : act.proposed_action === 'Disable'
                                  ? 'badge-amber'
                                  : 'badge-teal'
                              }`}
                              style={{ cursor: onSelectPackage ? 'pointer' : 'default', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
                              onClick={() => onSelectPackage?.(act.package_id)}
                            >
                              <Package size={10} />
                              <span>{act.package_id}</span>
                              <span style={{ opacity: 0.78 }}>({act.proposed_action})</span>
                            </button>
                          ))}
                        </div>
                        <div className="ai-plan-foot">
                          <button type="button" className="ai2-send" onClick={() => onOpenPlanReview(msg.plan!)}>
                            <span>Review &amp; execute</span>
                            <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Centered Floating Sculpted Liquid-Glass Composer */}
        <div className="ai2-dock">
          <div className={`ai2-composer ${input.trim() ? 'has-text' : ''}`}>
            <span className="ai2-glint-clip" aria-hidden="true">
              <span className="ai2-comp-glint" />
            </span>
            <textarea
              ref={taRef}
              className="ai2-textarea"
              placeholder="Describe what to remove or keep on your device..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendPrompt();
                }
              }}
              disabled={isStreaming}
              rows={1}
            />

            <div className="ai2-comp-bar">
              <div className="ai2-comp-left">
                <ApiKeyMenu
                  config={config}
                  activeConn={activeConn}
                  disabled={isStreaming}
                  onUpdateConfig={onUpdateConfig}
                  onSelectConnection={(id) => void handleSelectConnection(id)}
                />
                <ModelMenu
                  activeConn={activeConn}
                  currentModel={currentEffectiveModel}
                  discoveredModels={discoveredModels}
                  isDiscovering={isDiscoveringModels}
                  disabled={isStreaming}
                  onSelectModel={(modelId) => void handleSelectModel(modelId)}
                  onDiscover={() => void handleDiscoverModels()}
                />
                <span className="ai2-bar-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="ai2-mod-chip"
                  onClick={() => {
                    setInput((prev) =>
                      prev.trim()
                        ? `${prev.trim().replace(/[.,;]+$/, '')}; keep camera, banking, and OTA updates intact.`
                        : 'Keep camera, banking, telephony, and OTA updates intact while inspecting debloat candidates.'
                    );
                    taRef.current?.focus();
                  }}
                >
                  + Keep safe
                </button>
              </div>

              <div className="ai2-comp-right">
                {input.length > 0 && (
                  <>
                    <span className="ai2-char-count">{input.length}</span>
                    <button
                      type="button"
                      className="ai2-ico-btn"
                      onClick={() => copyText('prompt', input)}
                      title="Copy prompt"
                      aria-label="Copy prompt"
                    >
                      {copiedKey === 'prompt' ? <Check size={12} strokeWidth={2.2} /> : <Copy size={12} strokeWidth={1.75} />}
                    </button>
                  </>
                )}
                {isStreaming ? (
                  <button
                    type="button"
                    className="ai2-circle-stop"
                    onClick={() => void handleStopGeneration()}
                    title="Stop generation"
                    aria-label="Stop generation"
                  >
                    <Square size={12} strokeWidth={2.2} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`ai2-circle-send ${input.trim() ? 'is-ready' : ''}`}
                    onClick={() => void handleSendPrompt()}
                    disabled={!input.trim()}
                    title="Send (Enter)"
                    aria-label="Send prompt"
                  >
                    <ArrowUp size={16} strokeWidth={2.25} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Minimal Footer — Shivam Singh */}
      <footer className="ab-footer">
        <span className="ab-footer-name">Shivam Singh</span>
        <span className="ab-footer-ver">TZ AI Debloater Tool · v2.0.0</span>
      </footer>

      <CandidateListModal
        isOpen={showCandidateModal}
        onClose={() => setShowCandidateModal(false)}
        device={device}
        user={user}
        packages={packages}
      />
    </div>
  );
};
