import React from 'react';

export type WorkspaceTab =
  | 'mission_control'
  | 'documents'
  | 'job_requirements'
  | 'candidate_explorer'
  | 'reports'
  | 'settings';

interface TopNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  candidateCount: number;
  reviewShortlistCount: number;
  isRunning: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'mission_control', label: 'Mission Control' },
  { id: 'documents', label: 'Documents' },
  { id: 'job_requirements', label: 'Job Requirements' },
  { id: 'candidate_explorer', label: 'Candidate Explorer' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  candidateCount,
  reviewShortlistCount,
  isRunning,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#05060A]/95">
      <div className="mx-auto flex h-[54px] max-w-[1920px] items-center justify-between gap-6 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectTab('mission_control')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
        >
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.85)]"
          />
          <span className="font-display text-sm font-semibold tracking-[0.16em] text-white uppercase">
            TALENT NEXUS
          </span>
        </button>

        <nav
          aria-label="Primary workspace navigation"
          className="flex items-center gap-5 overflow-x-auto sm:gap-6"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-4 text-xs font-medium tracking-wide transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'documents' && candidateCount > 0 && (
                  <span className="ml-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                    {candidateCount}
                  </span>
                )}
                {item.id === 'candidate_explorer' && reviewShortlistCount > 0 && (
                  <span className="ml-1.5 font-mono text-[10px] text-amber-300 tabular-nums">
                    ★{reviewShortlistCount}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-2 font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              isRunning ? 'bg-cyan-400' : 'bg-emerald-400'
            }`}
          />
          <span>{isRunning ? 'Pipeline Active' : 'Neural Core Ready'}</span>
        </div>
      </div>
    </header>
  );
};
