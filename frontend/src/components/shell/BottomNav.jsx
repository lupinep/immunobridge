import { BookIcon, ChartIcon, ChatIcon, HomeIcon, ShieldIcon } from '../ui/Icons';

const ALL_TABS = {
  home: { label: 'Home', Icon: HomeIcon },
  talk: { label: 'Talk', Icon: ChatIcon },
  review: { label: 'Check', Icon: ShieldIcon },
  phrases: { label: 'Phrases', Icon: BookIcon },
  insights: { label: 'Insights', Icon: ChartIcon },
};

/** Each role only sees what it needs. */
export const TABS_FOR_ROLE = {
  worker: ['home', 'talk', 'phrases'],
  reviewer: ['home', 'review', 'phrases'],
  supervisor: ['home', 'talk', 'review', 'phrases', 'insights'],
};

export default function BottomNav({ tabs, active, onChange }) {
  return (
    <nav aria-label="Main" className="px-4 pt-2 pb-[max(12px,var(--safe-bottom))]">
      <div className="glass rounded-full p-1.5 flex gap-1">
        {tabs.map((id) => {
          const { label, Icon } = ALL_TABS[id];
          const selected = active === id;
          return (
            <button
              key={id}
              onClick={() => onChange(id)}
              aria-current={selected ? 'page' : undefined}
              className={`press flex-1 h-12 rounded-full flex items-center justify-center gap-2 text-[13px] font-medium transition-all duration-300 ${
                selected ? 'brand-fill flex-[1.6]' : 'text-muted'
              }`}
            >
              <Icon size={20} />
              <span className={selected ? '' : 'sr-only'}>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
