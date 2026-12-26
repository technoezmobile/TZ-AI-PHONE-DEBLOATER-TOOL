import React, { useState, useRef, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiProtocol,
  AppConfig,
  ConnectionMode,
  ConnectionPreset,
  ConnectionProfile,
  DiscoveredModel,
  GenerationTestResult,
} from '../types';
import { isTauriRuntime } from '../utils/tauri';

export const PROVIDER_QUICK_PRESETS: Array<{
  id: string;
  label: string;
  protocolLabel: string;
  keyHint: string;
  mode: ConnectionMode;
  preset: ConnectionPreset;
  base_url: string;
  protocol: ApiProtocol;
  defaultModel: string;
}> = [
  {
    id: 'gemini',
    label: 'Gemini',
    protocolLabel: 'Gemini Native',
    keyHint: 'AIza…',
    mode: 'DirectApi',
    preset: 'GoogleGemini',
    base_url: 'https://generativelanguage.googleapis.com/v1beta',
    protocol: 'GeminiNative',
    defaultModel: 'gemini-3.5-flash',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    protocolLabel: 'Chat Completions',
    keyHint: 'sk-…',
    mode: 'DirectApi',
    preset: 'OpenAi',
    base_url: 'https://api.openai.com/v1',
    protocol: 'OpenAiChatCompletions',
    defaultModel: 'gpt-4.1-mini',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    protocolLabel: 'Messages API',
    keyHint: 'sk-ant-…',
    mode: 'DirectApi',
    preset: 'Anthropic',
    base_url: 'https://api.anthropic.com/v1',
    protocol: 'AnthropicMessages',
    defaultModel: 'claude-sonnet-4-20250514',
  },
  {
    id: 'local',
    label: 'Local',
    protocolLabel: 'OpenAI Compatible',
    keyHint: 'Optional bearer token',
    mode: 'Gateway',
    preset: 'CustomGateway',
    base_url: 'http://localhost:8000/v1',
    protocol: 'OpenAiChatCompletions',
    defaultModel: '',
  },
];

interface ModelEntry {
  id: string;
  label: string;
  group: string;
  tier: string;
}

const BUILTIN_MODELS: Array<ModelEntry & { protocols: ApiProtocol[] }> = [
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash', group: 'Google', tier: 'Fast', protocols: ['GeminiNative'] },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', group: 'Google', tier: 'Reasoning', protocols: ['GeminiNative'] },
  { id: 'gpt-4.1', label: 'GPT-4.1', group: 'OpenAI', tier: 'Balanced', protocols: ['OpenAiChatCompletions', 'OpenAiResponses'] },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', group: 'OpenAI', tier: 'Fast', protocols: ['OpenAiChatCompletions', 'OpenAiResponses'] },
  { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', group: 'Anthropic', tier: 'Balanced', protocols: ['AnthropicMessages'] },
  { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', group: 'Anthropic', tier: 'Fast', protocols: ['AnthropicMessages'] },
];

interface ModelMenuProps {
  activeConn?: ConnectionProfile;
  currentModel: string;
  discoveredModels: DiscoveredModel[];
  isDiscovering: boolean;
  disabled?: boolean;
  onSelectModel: (modelId: string) => void;
  onDiscover: () => void;
}

export const ModelMenu: React.FC<ModelMenuProps> = ({
  activeConn,
  currentModel,
  discoveredModels,
  isDiscovering,
  disabled = false,
  onSelectModel,
  onDiscover,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [customId, setCustomId] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const flatEntries = useMemo<ModelEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const list: ModelEntry[] =
      discoveredModels.length > 0
        ? discoveredModels.map((m) => ({ id: m.id, label: m.display_name || m.id, group: 'Discovered', tier: 'Live' }))
        : activeConn
        ? BUILTIN_MODELS.filter((m) => m.protocols.includes(activeConn.protocol)).map(({ id, label, group, tier }) => ({
            id,
            label,
            group,
            tier,
          }))
        : BUILTIN_MODELS.map(({ id, label, group, tier }) => ({ id, label, group, tier }));

    if (!q) return list;
    return list.filter((m) => `${m.label} ${m.id} ${m.group} ${m.tier}`.toLowerCase().includes(q));
  }, [discoveredModels, activeConn, query]);

  const groupedEntries = useMemo(() => {
    const map = new Map<string, Array<ModelEntry & { flatIndex: number }>>();
    flatEntries.forEach((entry, flatIndex) => {
      const bucket = map.get(entry.group) || [];
      bucket.push({ ...entry, flatIndex });
      map.set(entry.group, bucket);
    });
    return Array.from(map.entries());
  }, [flatEntries]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => searchRef.current?.focus(), 20);
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatEntries.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => (i + 1) % flatEntries.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => (i - 1 + flatEntries.length) % flatEntries.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatEntries[highlightIdx];
      if (target) {
        onSelectModel(target.id);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const displayLabel = useMemo(() => {
    if (!currentModel) return 'Select model';
    const live = discoveredModels.find((m) => m.id === currentModel);
    if (live?.display_name) return live.display_name;
    const builtin = BUILTIN_MODELS.find((m) => m.id === currentModel);
    return builtin?.label || currentModel;
  }, [currentModel, discoveredModels]);

  return (
    <div ref={wrapRef} className="am-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={`am-trigger ${open ? 'is-open' : ''}`}
        onClick={() => !disabled && setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <Sparkles size={12.5} strokeWidth={1.75} className="am-tri-ico" />
        <span className="am-tri-label">{displayLabel}</span>
        <ChevronDown size={12} strokeWidth={1.85} className={`am-tri-chev ${open ? 'is-open' : ''}`} />
      </button>

      {open && (
        <div className="am-pop am-pop-model" role="dialog" aria-label="Select AI model">
          <div className="am-pop-head">
            <strong>Select model</strong>
            {activeConn && (
              <button
                type="button"
                className="am-icon-btn"
                onClick={onDiscover}
                disabled={isDiscovering}
                title="Refresh models from endpoint"
                aria-label="Refresh models from endpoint"
              >
                <RefreshCw size={12} strokeWidth={1.8} className={isDiscovering ? 'spin' : ''} />
              </button>
            )}
          </div>

          <div className="am-search-box">
            <Search size={13} strokeWidth={1.75} className="am-search-ico" />
            <input
              ref={searchRef}
              type="text"
              className="am-search-inp"
              placeholder="Filter models…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            {query && (
              <button
                type="button"
                className="am-clear-btn"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={11.5} />
              </button>
            )}
          </div>

          <div className="am-list" role="listbox" aria-label="Available models">
            {groupedEntries.length === 0 ? (
              <div className="am-empty">No models match “{query}”.</div>
            ) : (
              groupedEntries.map(([group, items]) => (
                <div key={group} className="am-group-block">
                  <div className="am-group-head">{group}</div>
                  {items.map((item) => {
                    const selected = item.id === currentModel;
                    const highlighted = item.flatIndex === highlightIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`am-item ${selected ? 'is-selected' : ''} ${highlighted ? 'is-highlighted' : ''}`}
                        onMouseEnter={() => setHighlightIdx(item.flatIndex)}
                        onClick={() => {
                          onSelectModel(item.id);
                          setOpen(false);
                          triggerRef.current?.focus();
                        }}
                      >
                        <div className="am-item-copy">
                          <strong>{item.label}</strong>
                          <span>{item.id}</span>
                        </div>
                        <div className="am-item-end">
                          {selected && (
                            <span className="am-check-badge" aria-hidden="true">
                              <Check size={11.5} strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <form
            className="am-custom-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!customId.trim()) return;
              onSelectModel(customId.trim());
              setCustomId('');
              setOpen(false);
              triggerRef.current?.focus();
            }}
          >
            <input
              type="text"
              className="am-custom-inp"
              placeholder="Or enter custom model ID"
              value={customId}
              onChange={(e) => setCustomId(e.target.value)}
            />
            <button type="submit" className="am-apply-btn" disabled={!customId.trim()}>
              Use
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

interface ApiKeyMenuProps {
  config: AppConfig;
  activeConn?: ConnectionProfile;
  disabled?: boolean;
  onUpdateConfig: (updated: AppConfig) => Promise<void>;
  onSelectConnection: (connId: string) => void;
}

export const ApiKeyMenu: React.FC<ApiKeyMenuProps> = ({
  config,
  activeConn,
  disabled = false,
  onUpdateConfig,
  onSelectConnection,
}) => {
  const [open, setOpen] = useState(false);
  const [draftPresetId, setDraftPresetId] = useState<string>(() => {
    const matched = PROVIDER_QUICK_PRESETS.find((p) => p.preset === activeConn?.preset);
    return matched?.id || 'gemini';
  });
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [status, setStatus] = useState<{ text: string; tone: 'ok' | 'err' | 'muted' } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [baseUrlDraft, setBaseUrlDraft] = useState(activeConn?.base_url || PROVIDER_QUICK_PRESETS[0].base_url);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selectedPreset = useMemo(
    () => PROVIDER_QUICK_PRESETS.find((p) => p.id === draftPresetId) || PROVIDER_QUICK_PRESETS[0],
    [draftPresetId]
  );
  const activePresetIdx = Math.max(0, PROVIDER_QUICK_PRESETS.findIndex((p) => p.id === draftPresetId));

  useEffect(() => {
    const matched = PROVIDER_QUICK_PRESETS.find((p) => p.preset === activeConn?.preset);
    if (matched) {
      setDraftPresetId(matched.id);
      setBaseUrlDraft(activeConn?.base_url || matched.base_url);
    }
  }, [activeConn?.id, activeConn?.preset, activeConn?.base_url]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const matchedConn = config.connections.find((c) => c.preset === selectedPreset.preset);
  const hasKey = Boolean(matchedConn?.has_credential);

  const handleSelectPreset = async (preset: (typeof PROVIDER_QUICK_PRESETS)[number]) => {
    setStatus(null);
    setDraftPresetId(preset.id);
    const existing = config.connections.find((c) => c.preset === preset.preset);
    if (existing) {
      setBaseUrlDraft(existing.base_url);
      onSelectConnection(existing.id);
    } else {
      setBaseUrlDraft(preset.base_url);
    }
  };

  const ensureProfile = async (): Promise<ConnectionProfile> => {
    const existing = config.connections.find((c) => c.preset === selectedPreset.preset);
    if (existing) return existing;

    const id = `profile-${Date.now()}`;
    const created: ConnectionProfile = {
      id,
      name: selectedPreset.label,
      mode: selectedPreset.mode,
      preset: selectedPreset.preset,
      base_url: baseUrlDraft.trim() || selectedPreset.base_url,
      protocol: selectedPreset.protocol,
      credential_id: id,
      selected_model: selectedPreset.defaultModel,
      manual_model_id: null,
      last_test_status: null,
      last_verified_at: null,
      supported_capabilities: ['chat', 'streaming', 'model_listing'],
      tested_for_generation: false,
      has_credential: false,
    };
    await onUpdateConfig({
      ...config,
      active_connection_id: id,
      connections: [...config.connections, created],
    });
    return created;
  };

  const handleSaveKey = async () => {
    if (!secret.trim() && selectedPreset.id !== 'local') {
      setStatus({ text: `Paste a ${selectedPreset.label} API key first.`, tone: 'err' });
      return;
    }
    if (!isTauriRuntime()) {
      setStatus({ text: 'OS keyring saving requires the desktop app.', tone: 'muted' });
      return;
    }
    setIsBusy(true);
    try {
      const target = await ensureProfile();
      if (secret.trim()) {
        await invoke('save_credential', {
          connectionId: target.credential_id,
          secret: secret.trim(),
        });
      }
      const nextConns = (config.connections.some((c) => c.id === target.id)
        ? config.connections
        : [...config.connections, target]
      ).map((c) =>
        c.id === target.id
          ? { ...c, has_credential: Boolean(secret.trim()) || c.has_credential, base_url: baseUrlDraft.trim() || c.base_url }
          : c
      );
      await onUpdateConfig({ ...config, active_connection_id: target.id, connections: nextConns });
      setSecret('');
      setStatus({ text: secret.trim() ? 'Saved to OS keyring.' : `${selectedPreset.label} endpoint ready.`, tone: 'ok' });
    } catch (e: any) {
      setStatus({ text: String(e?.message || e), tone: 'err' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleTestKey = async () => {
    if (!isTauriRuntime()) {
      setStatus({ text: 'Live verification requires the desktop app.', tone: 'muted' });
      return;
    }
    setIsBusy(true);
    try {
      const target = await ensureProfile();
      const res: GenerationTestResult = secret.trim()
        ? await invoke('test_new_credential', { connectionId: target.id, secret: secret.trim() })
        : await invoke('test_saved_credential', { connectionId: target.id });
      setStatus({ text: res.message || 'Verified.', tone: 'ok' });
    } catch (e: any) {
      setStatus({ text: String(e?.message || e), tone: 'err' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemoveKey = async () => {
    if (!matchedConn || !isTauriRuntime()) return;
    setIsBusy(true);
    try {
      await invoke('remove_credential', { connectionId: matchedConn.credential_id });
      const updated = config.connections.map((c) =>
        c.id === matchedConn.id ? { ...c, has_credential: false, tested_for_generation: false } : c
      );
      await onUpdateConfig({ ...config, connections: updated });
      setStatus({ text: 'Key removed from OS keyring.', tone: 'muted' });
    } catch (e: any) {
      setStatus({ text: String(e?.message || e), tone: 'err' });
    } finally {
      setIsBusy(false);
    }
  };

  const canSave = Boolean(secret.trim() || selectedPreset.id === 'local');

  return (
    <div ref={wrapRef} className="am-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={`am-trigger ${open ? 'is-open' : ''}`}
        onClick={() => !disabled && setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span className={`am-key-dot ${hasKey ? 'is-set' : ''}`} aria-hidden="true" />
        <KeyRound size={12.5} strokeWidth={1.75} className="am-tri-ico" />
        <span className="am-tri-label">{activeConn ? activeConn.name : 'API Key'}</span>
        <ChevronDown size={12} strokeWidth={1.85} className={`am-tri-chev ${open ? 'is-open' : ''}`} />
      </button>

      {open && (
        <div className="am-pop am-pop-wide" role="dialog" aria-label="Provider and API key">
          <div className="am-pop-head">
            <strong>Provider &amp; key</strong>
          </div>

          {/* Sliding Segmented Provider Switcher */}
          <div className="am-seg" role="tablist" aria-label="AI provider">
            <span
              className="am-seg-thumb"
              style={{
                width: `calc((100% - 6px) / ${PROVIDER_QUICK_PRESETS.length})`,
                transform: `translateX(${activePresetIdx * 100}%)`,
              }}
              aria-hidden="true"
            />
            {PROVIDER_QUICK_PRESETS.map((p) => {
              const isAct = draftPresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={isAct}
                  className={`am-seg-btn ${isAct ? 'is-active' : ''}`}
                  onClick={() => void handleSelectPreset(p)}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="am-field">
            <div className="am-label-row">
              <label className="am-label">API key</label>
              <span className="am-local-hint">Stays in OS keyring</span>
            </div>
            <div className="am-secret-box">
              <input
                type={showSecret ? 'text' : 'password'}
                className="am-secret-inp"
                placeholder={hasKey ? 'Enter new key to replace' : selectedPreset.keyHint}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
              {secret && (
                <button
                  type="button"
                  className="am-eye-btn"
                  onClick={() => setSecret('')}
                  aria-label="Clear key input"
                >
                  <X size={12} />
                </button>
              )}
              <button
                type="button"
                className="am-eye-btn"
                onClick={() => setShowSecret((v) => !v)}
                aria-label={showSecret ? 'Hide key' : 'Show key'}
              >
                {showSecret ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
          </div>

          <div className="am-field">
            <label className="am-label">Endpoint</label>
            <input
              type="text"
              className="am-endpoint-inp"
              value={baseUrlDraft}
              onChange={(e) => setBaseUrlDraft(e.target.value)}
              onBlur={() => {
                if (!matchedConn || baseUrlDraft.trim() === matchedConn.base_url) return;
                const updated = config.connections.map((c) =>
                  c.id === matchedConn.id ? { ...c, base_url: baseUrlDraft.trim(), tested_for_generation: false } : c
                );
                void onUpdateConfig({ ...config, connections: updated });
              }}
            />
          </div>

          {status && <p className={`am-status is-${status.tone}`}>{status.text}</p>}

          <div className="am-pop-actions">
            <button
              type="button"
              className="am-mcp-mini"
              onClick={() => {
                if (!navigator.clipboard) return;
                navigator.clipboard
                  .writeText('npm run mcp')
                  .then(() => {
                    setCopiedMcp(true);
                    window.setTimeout(() => setCopiedMcp(false), 1400);
                  })
                  .catch(() => {});
              }}
              title="Copy MCP server command"
            >
              <Terminal size={11} />
              <span>{copiedMcp ? 'Copied' : 'Copy MCP'}</span>
              {copiedMcp ? <Check size={10} /> : <Copy size={10} />}
            </button>

            <div className="am-act-right">
              {hasKey && (
                <button
                  type="button"
                  className="am-del-btn"
                  onClick={() => void handleRemoveKey()}
                  disabled={isBusy}
                  title="Remove stored key"
                  aria-label="Remove stored key"
                >
                  <Trash2 size={12} />
                </button>
              )}
              {(hasKey || secret.trim()) && (
                <button type="button" className="am-sec-btn" onClick={() => void handleTestKey()} disabled={isBusy}>
                  Test
                </button>
              )}
              <button
                type="button"
                className="am-apply-btn"
                onClick={() => void handleSaveKey()}
                disabled={isBusy || !canSave}
              >
                {selectedPreset.id === 'local' && !secret.trim() ? 'Use local' : 'Save key'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
