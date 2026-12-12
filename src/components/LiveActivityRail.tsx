import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  AGENT_LABELS,
  AgentId,
  CandidateRecord,
  ExecutionEvent,
  ExecutionEventType,
} from '../shared/types';

interface LiveActivityRailProps {
  events: ExecutionEvent[];
  candidates: CandidateRecord[];
  sseConnected: boolean;
  isRunning: boolean;
  onClearEvents: () => Promise<void>;
}

const ORDERED_AGENTS: AgentId[] = [
  'resume_extraction',
  'skill_matching',
  'evidence_comparison',
  'report_validation',
];

const EVENT_TYPE_LABELS: Record<ExecutionEventType, string> = {
  agent_activation: 'Agent Activation',
  document_processing: 'Document',
  model_call: 'Model Call',
  tool_execution: 'Tool Execution',
  agent_handoff: 'Handoff',
  validation: 'Validation',
  completion: 'Completed',
  failure: 'Failure',
};

export const LiveActivityRail: React.FC<LiveActivityRailProps> = ({
  events,
  candidates,
  sseConnected,
  isRunning,
  onClearEvents,
}) => {
  const [filterType, setFilterType] = useState<'all' | ExecutionEventType>('all');

  const activeAgents = useMemo(() => {
    const set = new Set<AgentId>();
    for (const c of candidates) {
      if (c.activeAgent) set.add(c.activeAgent);
    }
    return set;
  }, [candidates]);

  const filteredEvents = useMemo(() => {
    const list =
      filterType === 'all'
        ? events
        : events.filter((ev) => ev.type === filterType);
    return [...list].reverse().slice(0, 80);
  }, [events, filterType]);

  return (
    <aside className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0D1018]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-violet-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-white">
            Live Agent Activity
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`text-[11px] font-medium ${
              sseConnected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {sseConnected
              ? isRunning
                ? 'Streaming'
                : 'SSE Connected'
              : 'Reconnecting'}
          </span>
          {events.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearEvents()}
              aria-label="Clear execution log"
              title="Clear log"
              className="rounded p-1 text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* 4 LangGraph Specialized Agents topology status */}
      <div className="border-b border-white/[0.08] p-3.5">
        <div className="text-[11px] font-medium text-slate-400">
          LangGraph Orchestration Pipeline (4 Agents)
        </div>
        <div className="mt-2.5 space-y-1.5">
          {ORDERED_AGENTS.map((agentId, idx) => {
            const isActive = activeAgents.has(agentId);
            return (
              <div
                key={agentId}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                  isActive
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-white'
                    : 'border-white/[0.06] bg-[#07080D] text-slate-400'
                }`}
              >
                <span className="truncate font-medium">
                  {idx + 1}. {AGENT_LABELS[agentId]}
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    isActive ? 'text-cyan-300' : 'text-slate-500'
                  }`}
                >
                  {isActive ? 'Active' : 'Ready'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter */}
      <div className="border-b border-white/[0.08] px-4 py-2.5">
        <select
          aria-label="Filter execution events"
          value={filterType}
          onChange={(e) =>
            setFilterType(e.target.value as 'all' | ExecutionEventType)
          }
          className="w-full rounded-md border border-white/10 bg-[#07080D] px-2.5 py-1.5 text-xs text-slate-300 focus:border-violet-400 focus:outline-none"
        >
          <option value="all">All Event Types ({events.length})</option>
          {(Object.keys(EVENT_TYPE_LABELS) as ExecutionEventType[]).map((t) => (
            <option key={t} value={t}>
              {EVENT_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {/* Event Stream */}
      <div className="max-h-[540px] flex-1 divide-y divide-white/[0.05] overflow-y-auto">
        {filteredEvents.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            Execution events from LangGraph agents, tools, and model calls will stream here in real time.
          </div>
        ) : (
          filteredEvents.map((ev) => {
            const timeStr = new Date(ev.timestamp).toLocaleTimeString([], {
              hour12: false,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });

            return (
              <div key={ev.id} className="px-4 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium">
                    {ev.status === 'failed' ? (
                      <XCircle
                        className="h-3.5 w-3.5 text-rose-400"
                        aria-hidden="true"
                      />
                    ) : ev.type === 'tool_execution' ? (
                      <Wrench
                        className="h-3.5 w-3.5 text-amber-300"
                        aria-hidden="true"
                      />
                    ) : ev.type === 'model_call' ? (
                      <Cpu
                        className="h-3.5 w-3.5 text-cyan-300"
                        aria-hidden="true"
                      />
                    ) : ev.type === 'agent_handoff' ? (
                      <ArrowRight
                        className="h-3.5 w-3.5 text-violet-300"
                        aria-hidden="true"
                      />
                    ) : (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={
                        ev.status === 'failed'
                          ? 'text-rose-300'
                          : 'text-slate-200'
                      }
                    >
                      {EVENT_TYPE_LABELS[ev.type]}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {timeStr}
                  </span>
                </div>

                <p className="mt-1 break-words leading-snug text-slate-300">
                  {ev.message}
                </p>

                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-500 tabular-nums">
                  {ev.fileName && <span className="truncate">{ev.fileName}</span>}
                  {ev.model && <span>{ev.model}</span>}
                  {typeof ev.latencyMs === 'number' && (
                    <span>{ev.latencyMs}ms</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
