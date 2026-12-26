import React, { useState, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Save,
  Lock,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Terminal,
  Copy,
  Check,
  Shield,
  SlidersHorizontal,
  Plug,
  Cpu,
  Bot,
  KeyRound,
} from 'lucide-react';
import {
  AppConfig,
  ConnectionProfile,
  ConnectionMode,
  ApiProtocol,
  GenerationTestResult,
  GatewayReadinessInfo,
  ModelDiscoveryResult,
  ClassifiedError,
} from '../types';

interface Props {
  config: AppConfig;
  onSaveConfig: (updated: AppConfig) => Promise<void>;
  onRefreshDevices: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  reduceMotion?: boolean;
  onToggleReduceMotion?: () => void;
}

const PROVIDER_PRESETS: Array<{
  id: string;
  label: string;
  sub: string;
  mode: ConnectionMode;
  preset: ConnectionProfile['preset'];
  base_url: string;
  protocol: ApiProtocol;
  defaultModel: string;
}> = [
  {
    id: 'gemini',
    label: 'Gemini Direct',
    sub: 'Native API',
    mode: 'DirectApi',
    preset: 'GoogleGemini',
    base_url: 'https://generativelanguage.googleapis.com/v1beta',
    protocol: 'GeminiNative',
    defaultModel: 'gemini-3.5-flash',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    sub: 'Chat Completions',
    mode: 'DirectApi',
    preset: 'OpenAi',
    base_url: 'https://api.openai.com/v1',
    protocol: 'OpenAiChatCompletions',
    defaultModel: '',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    sub: 'Messages API',
    mode: 'DirectApi',
    preset: 'Anthropic',
    base_url: 'https://api.anthropic.com/v1',
    protocol: 'AnthropicMessages',
    defaultModel: '',
  },
  {
    id: 'local',
    label: 'Local Gateway',
    sub: 'localhost:8000',
    mode: 'Gateway',
    preset: 'CustomGateway',
    base_url: 'http://localhost:8000/v1',
    protocol: 'OpenAiChatCompletions',
    defaultModel: '',
  },
];

const MCP_SNIPPET = JSON.stringify(
  {
    mcpServers: {
      'tz-debloater': {
        command: 'node',
        args: ['<PATH_TO_REPO>/mcp/tz-debloater-mcp.mjs'],
      },
    },
  },
  null,
  2
);

const CLI_SNIPPET = `# Inspect connected device & list packages as JSON
tz-debloater devices --json
tz-debloater scan --json --user 0`;

export const SettingsView: React.FC<Props> = ({
  config,
  onSaveConfig,
  onRefreshDevices,
  theme = 'dark',
  onToggleTheme,
  reduceMotion = false,
  onToggleReduceMotion,
}) => {
  const [formData, setFormData] = useState<AppConfig>({ ...config });
  const [activeConnIndex, setActiveConnIndex] = useState<number>(() => {
    const idx = config.connections.findIndex((c) => c.id === config.active_connection_id);
    return idx >= 0 ? idx : 0;
  });

  // Credential input state (ephemeral, never stored in state permanently)
  const [enteredSecret, setEnteredSecret] = useState('');
  const [credOpStatus, setCredOpStatus] = useState<string | null>(null);

  const discoverySequence = useRef(0);
  const [modelSearch, setModelSearch] = useState('');

  // Testing & Discovery States
  const [isTestingCred, setIsTestingCred] = useState(false);
  const [testResult, setTestResult] = useState<GenerationTestResult | null>(null);
  const [testError, setTestError] = useState<ClassifiedError | null>(null);

  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryResult, setDiscoveryResult] = useState<ModelDiscoveryResult | null>(null);

  const [isCheckingReadiness, setIsCheckingReadiness] = useState(false);
  const [readinessInfo, setReadinessInfo] = useState<GatewayReadinessInfo | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const [agentTab, setAgentTab] = useState<'mcp' | 'cli'>('mcp');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeConn: ConnectionProfile | undefined = formData.connections[activeConnIndex];

  const updateActiveConn = (patch: Partial<ConnectionProfile>) => {
    setFormData((prev) => {
      const nextConnections = [...prev.connections];
      if (nextConnections[activeConnIndex]) {
        const invalidates = ['base_url', 'protocol', 'selected_model', 'manual_model_id'].some((k) => k in patch);
        nextConnections[activeConnIndex] = {
          ...nextConnections[activeConnIndex],
          ...patch,
          ...(invalidates ? { tested_for_generation: false, last_verified_at: null } : {}),
        };
      }
      return { ...prev, connections: nextConnections };
    });
  };

  // Add new profile (optional preset)
  const handleAddProfile = (presetOpt?: (typeof PROVIDER_PRESETS)[number]) => {
    const newId = `profile-${Date.now()}`;
    const newProfile: ConnectionProfile = {
      id: newId,
      name: presetOpt ? presetOpt.label : 'Custom Gateway Profile',
      mode: presetOpt ? presetOpt.mode : 'Gateway',
      preset: presetOpt ? presetOpt.preset : 'CustomGateway',
      base_url: presetOpt ? presetOpt.base_url : 'http://localhost:8000/v1',
      protocol: presetOpt ? presetOpt.protocol : 'OpenAiChatCompletions',
      credential_id: newId,
      selected_model: presetOpt ? presetOpt.defaultModel : '',
      manual_model_id: null,
      last_test_status: null,
      last_verified_at: null,
      supported_capabilities: ['chat', 'streaming', 'model_listing'],
      tested_for_generation: false,
      has_credential: false,
    };

    const nextIdx = formData.connections.length;
    setFormData((prev) => ({
      ...prev,
      active_connection_id: prev.active_connection_id || newId,
      connections: [...prev.connections, newProfile],
    }));
    setActiveConnIndex(nextIdx);
    setEnteredSecret('');
    setDiscoveryResult(null);
    setTestResult(null);
    setTestError(null);
  };

  // Delete profile
  const handleDeleteProfile = (index: number) => {
    if (formData.connections.length <= 1) {
      alert('At least one connection profile must be retained');
      return;
    }
    const target = formData.connections[index];
    if (confirm(`Remove connection profile "${target.name}"?`)) {
      setFormData((prev) => {
        const next = prev.connections.filter((_, i) => i !== index);
        return {
          ...prev,
          connections: next,
          active_connection_id: next[0].id,
        };
      });
      setActiveConnIndex(0);
    }
  };

  // OS Credential Actions
  const handleSaveCredential = async () => {
    if (!activeConn) return;
    if (!enteredSecret.trim()) {
      setCredOpStatus('Enter an API key or token first');
      return;
    }

    try {
      setCredOpStatus('Saving to Windows Credential Manager...');
      await invoke('save_credential', {
        connectionId: activeConn.credential_id,
        secret: enteredSecret.trim(),
      });
      setCredOpStatus('Saved securely in Windows Credential Manager');
      setEnteredSecret('');
      updateActiveConn({ has_credential: true });
    } catch (e: any) {
      setCredOpStatus(`Error saving credential: ${e}`);
    }
  };

  const handleRemoveCredential = async () => {
    if (!activeConn) return;
    if (confirm(`Remove saved credential for "${activeConn.name}" from Windows Credential Manager?`)) {
      try {
        await invoke('remove_credential', { connectionId: activeConn.credential_id });
        updateActiveConn({ has_credential: false });
        setCredOpStatus('Credential removed from Windows Credential Manager');
      } catch (e: any) {
        setCredOpStatus(`Error removing credential: ${e}`);
      }
    }
  };

  const handleTestSaved = async () => {
    if (!activeConn) return;
    setIsTestingCred(true);
    setTestResult(null);
    setTestError(null);

    try {
      await onSaveConfig(formData);
      const res: GenerationTestResult = await invoke('test_saved_credential', {
        connectionId: activeConn.id,
      });
      setTestResult(res);
      updateActiveConn({
        tested_for_generation: true,
        last_test_status: 'Verified',
        last_verified_at: new Date().toISOString(),
      });
    } catch (e: any) {
      setTestError(e);
    } finally {
      setIsTestingCred(false);
    }
  };

  const handleTestEntered = async () => {
    if (!activeConn) return;
    if (!enteredSecret.trim()) {
      alert('Enter a key to test');
      return;
    }

    setIsTestingCred(true);
    setTestResult(null);
    setTestError(null);

    try {
      await onSaveConfig(formData);
      const res: GenerationTestResult = await invoke('test_new_credential', {
        connectionId: activeConn.id,
        secret: enteredSecret.trim(),
      });
      setTestResult(res);
    } catch (e: any) {
      setTestError(e);
    } finally {
      setIsTestingCred(false);
    }
  };

  // Discover Models
  const handleDiscoverModels = async () => {
    if (!activeConn) return;
    const sequence = ++discoverySequence.current;
    setIsDiscovering(true);
    setDiscoveryResult(null);

    try {
      await onSaveConfig(formData);
      const all = [];
      let token: string | null = null;
      const seen = new Set<string>();
      do {
        const page: ModelDiscoveryResult = await invoke('discover_models', {
          connectionId: activeConn.id,
          pageToken: token,
        });
        if (sequence !== discoverySequence.current) return;
        all.push(...page.models);
        token = page.next_page_token;
        if (token && seen.has(token)) throw new Error('Repeated model pagination token');
        if (token) seen.add(token);
      } while (token && seen.size < 100);
      setDiscoveryResult({
        success: true,
        connection_id: activeConn.id,
        models: Array.from(new Map(all.map((m) => [m.id, m])).values()),
        next_page_token: null,
        error: null,
      });
    } catch (e: any) {
      alert(`Model discovery failed: ${e.message || JSON.stringify(e)}`);
    } finally {
      setIsDiscovering(false);
    }
  };

  // Check Readiness
  const handleCheckReadiness = async () => {
    if (!activeConn) return;
    setIsCheckingReadiness(true);
    setReadinessInfo(null);

    try {
      await onSaveConfig(formData);
      const info: GatewayReadinessInfo = await invoke('check_gateway_readiness', {
        connectionId: activeConn.id,
      });
      setReadinessInfo(info);
    } catch (e: any) {
      alert(`Readiness check failed: ${e.message || JSON.stringify(e)}`);
    } finally {
      setIsCheckingReadiness(false);
    }
  };

  // Save Settings atomically
  const handleSaveAll = async () => {
    setIsSaving(true);
    setSaveSuccessMsg(null);
    try {
      await onSaveConfig(formData);
      setSaveSuccessMsg('Settings saved');
      setTimeout(() => setSaveSuccessMsg(null), 3500);
    } catch (e: any) {
      alert(`Failed to save settings: ${e}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    } catch {
      setCredOpStatus('Clipboard unavailable — copy manually from docs/AI_AGENT_MCP.md.');
    }
  };

  const activeSnippet = agentTab === 'mcp' ? MCP_SNIPPET : CLI_SNIPPET;

  return (
    <div className="st-wrap">
      {/* Compact Top Control Bar (no duplicate H1 competing with Topbar) */}
      <div className="st-head">
        <div className="st-head-copy">
          <h2 className="st-title">Preferences &amp; Connections</h2>
          <p className="st-sub">Manage AI providers, OS keyring credentials, theme optics, ADB path, and agent integrations.</p>
        </div>
        <div className="st-head-actions">
          {saveSuccessMsg && (
            <span className="st-saved-toast" role="status">
              <CheckCircle2 size={13} strokeWidth={2} />
              {saveSuccessMsg}
            </span>
          )}
          <button
            type="button"
            className="st-save-btn"
            onClick={handleSaveAll}
            disabled={isSaving}
          >
            <Save size={14} strokeWidth={1.9} />
            <span>{isSaving ? 'Saving…' : 'Save settings'}</span>
          </button>
        </div>
      </div>

      {/* True 2-Column Asymmetric Bento Grid */}
      <div className="st-bento">
        {/* LEFT COLUMN — Profiles & Agent Integrations */}
        <div className="st-col">
          {/* AI Connection Profiles */}
          <section className="st-panel glass-mold" aria-label="AI connection profiles">
            <div className="st-panel-head">
              <div className="st-panel-title-wrap">
                <Plug size={15} strokeWidth={1.75} className="st-ico" />
                <div>
                  <h3 className="st-panel-title">AI connection profiles</h3>
                  <p className="st-panel-desc">Direct provider APIs and self-hosted local gateways</p>
                </div>
              </div>
              <button
                type="button"
                className="st-ghost-btn"
                onClick={() => handleAddProfile()}
              >
                <Plus size={13} strokeWidth={2} />
                <span>New profile</span>
              </button>
            </div>

            {formData.connections.length > 0 && (
              <div className="st-profile-bar" role="tablist" aria-label="Configured profiles">
                {formData.connections.map((conn, idx) => (
                  <button
                    key={conn.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeConnIndex}
                    className={`st-profile-tab ${idx === activeConnIndex ? 'is-active' : ''}`}
                    onClick={() => {
                      ++discoverySequence.current;
                      setIsDiscovering(false);
                      setActiveConnIndex(idx);
                      setEnteredSecret('');
                      setCredOpStatus(null);
                      setDiscoveryResult(null);
                      setTestResult(null);
                      setTestError(null);
                    }}
                  >
                    <span className={`st-prof-dot ${conn.has_credential ? 'is-set' : ''}`} aria-hidden="true" />
                    <span>{conn.name}</span>
                  </button>
                ))}
              </div>
            )}

            {!activeConn && (
              <div className="st-empty-profiles">
                <div className="st-empty-copy">
                  <KeyRound size={16} strokeWidth={1.75} className="st-ico" />
                  <div>
                    <strong>No provider configured yet</strong>
                    <p>Pick a preset below to pre-fill the endpoint and protocol, then save your API key in the OS keyring.</p>
                  </div>
                </div>
                <div className="st-preset-grid">
                  {PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="st-preset-card"
                      onClick={() => handleAddProfile(preset)}
                    >
                      <span className="st-preset-name">{preset.label}</span>
                      <span className="st-preset-sub">{preset.sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeConn && (
              <div className="st-form-stack">
                <div className="st-grid-2">
                  <div className="st-field">
                    <label className="st-label">Profile name</label>
                    <div className="st-inline-row">
                      <input
                        type="text"
                        className="st-input"
                        value={activeConn.name}
                        onChange={(e) => updateActiveConn({ name: e.target.value })}
                      />
                      {formData.connections.length > 1 && (
                        <button
                          type="button"
                          className="st-icon-danger"
                          onClick={() => handleDeleteProfile(activeConnIndex)}
                          title="Delete this connection profile"
                          aria-label="Delete this connection profile"
                        >
                          <Trash2 size={14} strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="st-field">
                    <label className="st-label">Connection mode</label>
                    <select
                      className="st-input st-select"
                      value={activeConn.mode}
                      onChange={(e) => updateActiveConn({ mode: e.target.value as ConnectionMode })}
                    >
                      <option value="DirectApi">Direct provider API</option>
                      <option value="Gateway">Local / Remote gateway</option>
                    </select>
                  </div>
                </div>

                <div className="st-grid-2">
                  <div className="st-field">
                    <label className="st-label">Base URL</label>
                    <input
                      type="text"
                      className="st-input st-mono"
                      value={activeConn.base_url}
                      onChange={(e) => updateActiveConn({ base_url: e.target.value })}
                      placeholder="https://api.openai.com/v1"
                    />
                    <span className="st-hint">Auto-normalized without duplicate /v1. Remote endpoints require HTTPS.</span>
                  </div>

                  <div className="st-field">
                    <label className="st-label">API protocol</label>
                    <select
                      className="st-input st-select"
                      value={activeConn.protocol}
                      onChange={(e) => updateActiveConn({ protocol: e.target.value as ApiProtocol })}
                    >
                      <option value="GeminiNative">Gemini Native</option>
                      <option value="OpenAiChatCompletions">OpenAI Chat Completions</option>
                      <option value="OpenAiResponses">OpenAI Responses</option>
                      <option value="AnthropicMessages">Anthropic Messages</option>
                    </select>
                  </div>
                </div>

                {activeConn.preset === 'FreeLlmApi' && (
                  <div className="st-subbox st-subbox-row">
                    <div>
                      <strong className="st-subbox-title">TZ AI Gateway readiness</strong>
                      <p className="st-hint">Multi-provider router failing over across configured credentials.</p>
                    </div>
                    <button
                      type="button"
                      className="st-ghost-btn"
                      onClick={handleCheckReadiness}
                      disabled={isCheckingReadiness}
                    >
                      <Activity size={13} strokeWidth={1.75} />
                      <span>{isCheckingReadiness ? 'Checking…' : 'Check status'}</span>
                    </button>
                  </div>
                )}

                {readinessInfo && (
                  <div className={`st-status-strip ${readinessInfo.is_ready ? 'is-ok' : 'is-warn'}`}>
                    <strong>Status:</strong> {readinessInfo.message}
                    {readinessInfo.served_model && <span className="st-mono"> · {readinessInfo.served_model}</span>}
                  </div>
                )}

                {/* OS-Backed Credential Vault */}
                <div className="st-subbox">
                  <div className="st-subbox-head">
                    <div className="st-inline-label">
                      <Lock size={14} strokeWidth={1.75} className="st-ico" />
                      <strong>OS credential vault</strong>
                    </div>
                    <span className={`st-state-pill ${activeConn.has_credential ? 'is-ok' : 'is-miss'}`}>
                      {activeConn.has_credential ? 'Stored in keyring' : 'Not stored'}
                    </span>
                  </div>

                  <div className="st-inline-row">
                    <input
                      type="password"
                      className="st-input st-mono"
                      placeholder={activeConn.has_credential ? 'Enter new key to replace saved credential' : 'Paste API key or Bearer token'}
                      value={enteredSecret}
                      onChange={(e) => setEnteredSecret(e.target.value)}
                    />
                    <button type="button" className="st-save-btn st-btn-sm" onClick={handleSaveCredential}>
                      Save key
                    </button>
                  </div>

                  <div className="st-action-strip">
                    {enteredSecret.trim() && (
                      <button type="button" className="st-ghost-btn" onClick={handleTestEntered} disabled={isTestingCred}>
                        Test entered key
                      </button>
                    )}
                    {activeConn.has_credential && (
                      <>
                        <button type="button" className="st-ghost-btn" onClick={handleTestSaved} disabled={isTestingCred}>
                          {isTestingCred ? 'Testing…' : 'Test saved key'}
                        </button>
                        <button type="button" className="st-danger-ghost" onClick={handleRemoveCredential}>
                          <Trash2 size={13} strokeWidth={1.75} />
                          Remove
                        </button>
                      </>
                    )}
                  </div>

                  {credOpStatus && <p className="st-hint">{credOpStatus}</p>}
                </div>

                {testResult && (
                  <div className="st-status-strip is-ok">
                    <CheckCircle2 size={14} strokeWidth={2} />
                    <span>{testResult.message}</span>
                  </div>
                )}

                {testError && (
                  <div className="error-banner">
                    <div className="error-banner-header">
                      <AlertTriangle size={15} />
                      <span>{testError.error_type}</span>
                    </div>
                    <div>{testError.message}</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
                      Next step: {testError.suggested_action}
                    </div>
                    {testError.diagnostic_details && (
                      <div className="error-details-expander">{testError.diagnostic_details}</div>
                    )}
                  </div>
                )}

                {/* Model Discovery */}
                <div className="st-field">
                  <div className="st-subbox-head">
                    <label className="st-label">Selected model</label>
                    <button
                      type="button"
                      className="st-ghost-btn"
                      onClick={handleDiscoverModels}
                      disabled={isDiscovering}
                    >
                      <RefreshCw size={12} className={isDiscovering ? 'spin' : ''} />
                      <span>{isDiscovering ? 'Discovering…' : 'Discover models'}</span>
                    </button>
                  </div>
                  <input
                    className="st-input"
                    placeholder="Filter discovered models"
                    aria-label="Search discovered models"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                  />
                  <div className="st-grid-2">
                    <select
                      className="st-input st-select"
                      value={activeConn.selected_model || (activeConn.protocol === 'GeminiNative' ? 'gemini-3.5-flash' : '')}
                      onChange={(e) => updateActiveConn({ selected_model: e.target.value, manual_model_id: null })}
                    >
                      <option value="">Choose discovered model</option>
                      {discoveryResult?.models
                        .filter((m) => `${m.display_name} ${m.id}`.toLowerCase().includes(modelSearch.toLowerCase()))
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.display_name} ({m.id})
                          </option>
                        ))}
                      {!discoveryResult && activeConn.selected_model && (
                        <option value={activeConn.selected_model}>{activeConn.selected_model}</option>
                      )}
                      {!discoveryResult && !activeConn.selected_model && activeConn.protocol === 'GeminiNative' && (
                        <option value="gemini-3.5-flash">Gemini 3.5 Flash (gemini-3.5-flash)</option>
                      )}
                    </select>
                    <input
                      type="text"
                      className="st-input st-mono"
                      placeholder="Or enter manual model ID"
                      value={activeConn.manual_model_id || ''}
                      onChange={(e) =>
                        updateActiveConn({
                          manual_model_id: e.target.value || null,
                          selected_model: e.target.value || activeConn.selected_model,
                        })
                      }
                    />
                  </div>
                  {activeConn.tested_for_generation && (
                    <div className="st-verified-note">
                      <CheckCircle2 size={13} strokeWidth={2} />
                      <span>Verified at {activeConn.last_verified_at?.slice(0, 19).replace('T', ' ')}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* CLI & MCP Agent Integration */}
          <section className="st-panel glass-mold" aria-label="CLI and MCP agent integration">
            <div className="st-panel-head">
              <div className="st-panel-title-wrap">
                <Terminal size={15} strokeWidth={1.75} className="st-ico" />
                <div>
                  <h3 className="st-panel-title">CLI &amp; MCP integration</h3>
                  <p className="st-panel-desc">Connect terminals, CI scripts, Claude Desktop, Cursor, or Antigravity</p>
                </div>
              </div>

              <div className="st-seg" role="tablist" aria-label="Snippet mode">
                <span
                  className="st-seg-thumb"
                  style={{ transform: `translateX(${agentTab === 'mcp' ? '0%' : '100%'})` }}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={agentTab === 'mcp'}
                  className={`st-seg-btn ${agentTab === 'mcp' ? 'is-active' : ''}`}
                  onClick={() => setAgentTab('mcp')}
                >
                  <Bot size={12} strokeWidth={1.75} />
                  MCP
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={agentTab === 'cli'}
                  className={`st-seg-btn ${agentTab === 'cli' ? 'is-active' : ''}`}
                  onClick={() => setAgentTab('cli')}
                >
                  <Terminal size={12} strokeWidth={1.75} />
                  CLI
                </button>
              </div>
            </div>

            <div key={agentTab} className="st-code-wrap">
              <div className="st-code-bar">
                <span className="st-code-label">
                  {agentTab === 'mcp' ? 'mcp-config.json' : 'shell'}
                </span>
                <button
                  type="button"
                  className="st-copy-btn"
                  onClick={() => handleCopySnippet(agentTab, activeSnippet)}
                >
                  {copiedKey === agentTab ? <Check size={12} strokeWidth={2.2} /> : <Copy size={12} strokeWidth={1.75} />}
                  <span>{copiedKey === agentTab ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="st-code-pre">
                <code>{activeSnippet}</code>
              </pre>
            </div>

            <div className="st-agent-meta">
              <div className="st-meta-cell">
                <span className="st-meta-k">Tools</span>
                <strong className="st-meta-v">9 typed</strong>
              </div>
              <div className="st-meta-cell">
                <span className="st-meta-k">Default mode</span>
                <strong className="st-meta-v">Dry-run</strong>
              </div>
              <div className="st-meta-cell">
                <span className="st-meta-k">Live gate</span>
                <strong className="st-meta-v">confirm + serial</strong>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN — Appearance, ADB, Privacy */}
        <div className="st-col">
          {/* Appearance & Motion */}
          <section className="st-panel glass-mold" aria-label="Appearance and motion">
            <div className="st-panel-head">
              <div className="st-panel-title-wrap">
                <SlidersHorizontal size={15} strokeWidth={1.75} className="st-ico" />
                <div>
                  <h3 className="st-panel-title">Appearance &amp; motion</h3>
                  <p className="st-panel-desc">Choose glass polarity and animation comfort</p>
                </div>
              </div>
            </div>

            <div className="st-theme-grid" role="radiogroup" aria-label="Color theme">
              <button
                type="button"
                role="radio"
                aria-checked={theme === 'dark'}
                className={`st-theme-card ${theme === 'dark' ? 'is-selected' : ''}`}
                onClick={() => {
                  if (theme !== 'dark') onToggleTheme?.();
                }}
              >
                <span className="st-swatch st-swatch-dark" aria-hidden="true">
                  <span className="st-sw-bar" />
                  <span className="st-sw-row"><i /><i /></span>
                </span>
                <span className="st-theme-label">
                  <strong>Obsidian Teal</strong>
                  <span>Dark</span>
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={theme === 'light'}
                className={`st-theme-card ${theme === 'light' ? 'is-selected' : ''}`}
                onClick={() => {
                  if (theme !== 'light') onToggleTheme?.();
                }}
              >
                <span className="st-swatch st-swatch-light" aria-hidden="true">
                  <span className="st-sw-bar" />
                  <span className="st-sw-row"><i /><i /></span>
                </span>
                <span className="st-theme-label">
                  <strong>Sea-Glass Mint</strong>
                  <span>Light</span>
                </span>
              </button>
            </div>

            <div className="st-divider" />

            <button
              type="button"
              role="switch"
              aria-checked={reduceMotion}
              className="st-switch-row"
              onClick={() => onToggleReduceMotion?.()}
            >
              <div className="st-switch-copy">
                <strong>Reduce motion</strong>
                <span>Pauses ambient drift, transitions, and stagger animations</span>
              </div>
              <span className={`st-switch ${reduceMotion ? 'is-on' : ''}`} aria-hidden="true">
                <span className="st-switch-thumb" />
              </span>
            </button>
          </section>

          {/* ADB Path */}
          <section className="st-panel glass-mold" aria-label="Android Debug Bridge path">
            <div className="st-panel-head">
              <div className="st-panel-title-wrap">
                <Cpu size={15} strokeWidth={1.75} className="st-ico" />
                <div>
                  <h3 className="st-panel-title">Android Debug Bridge (ADB)</h3>
                  <p className="st-panel-desc">Leave blank to auto-discover from system PATH or SDK</p>
                </div>
              </div>
            </div>

            <div className="st-field">
              <label className="st-label">Custom adb executable path</label>
              <div className="st-inline-row">
                <input
                  type="text"
                  className="st-input st-mono"
                  placeholder="Auto-discovered (PATH / Android SDK)"
                  value={formData.custom_adb_path || ''}
                  onChange={(e) => setFormData({ ...formData, custom_adb_path: e.target.value || null })}
                />
                <button type="button" className="st-ghost-btn" onClick={onRefreshDevices}>
                  <RefreshCw size={13} strokeWidth={1.75} />
                  <span>Test ADB</span>
                </button>
              </div>
              <span className="st-hint">Supports Windows <code>adb.exe</code> as well as macOS and Linux binaries.</span>
            </div>
          </section>

          {/* Privacy & Consent */}
          <section className="st-panel glass-mold" aria-label="Privacy and cloud consent">
            <div className="st-panel-head">
              <div className="st-panel-title-wrap">
                <Shield size={15} strokeWidth={1.75} className="st-ico" />
                <div>
                  <h3 className="st-panel-title">Privacy &amp; consent</h3>
                  <p className="st-panel-desc">Explicit approval before anything leaves your computer</p>
                </div>
              </div>
            </div>

            {activeConn && (
              <div className="st-subbox">
                <span className="st-label">Active AI destination</span>
                <code className="st-dest-code">{activeConn.base_url}</code>
                <div>
                  <button
                    type="button"
                    className="st-ghost-btn"
                    onClick={async () => {
                      const destination = activeConn.base_url.replace(/\/$/, '');
                      const next = {
                        ...formData,
                        approved_destinations: Array.from(new Set([...formData.approved_destinations, destination])),
                      };
                      try {
                        await onSaveConfig(next);
                        setFormData(next);
                        setSaveSuccessMsg('AI destination approved');
                        setTimeout(() => setSaveSuccessMsg(null), 3500);
                      } catch (e) {
                        setCredOpStatus(String(e));
                      }
                    }}
                  >
                    <CheckCircle2 size={13} strokeWidth={1.75} />
                    <span>Approve destination</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={formData.ai_consent_given}
              className="st-switch-row"
              onClick={() => setFormData({ ...formData, ai_consent_given: !formData.ai_consent_given })}
            >
              <div className="st-switch-copy">
                <strong>Allow cloud AI requests</strong>
                <span>Authorizes sending prompts, model, Android version, and package names to your chosen endpoint. Serial numbers, IMEIs, accounts, and personal files are redacted.</span>
              </div>
              <span className={`st-switch ${formData.ai_consent_given ? 'is-on' : ''}`} aria-hidden="true">
                <span className="st-switch-thumb" />
              </span>
            </button>
          </section>
        </div>
      </div>

      {/* Minimal Footer — Shivam Singh */}
      <footer className="ab-footer">
        <span className="ab-footer-name">Shivam Singh</span>
        <span className="ab-footer-ver">TZ AI Debloater Tool · v2.0.0</span>
      </footer>
    </div>
  );
};
