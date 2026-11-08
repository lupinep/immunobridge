'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useConnectivity } from '../../hooks/useConnectivity';
import HomeView from '../home/HomeView';
import ConversationView from '../conversation/ConversationView';
import PhrasebookView from '../phrasebook/PhrasebookView';
import InsightsView from '../insights/InsightsView';
import ReviewView from '../review/ReviewView';
import BottomNav, { TABS_FOR_ROLE } from './BottomNav';
import ProfileSheet from './ProfileSheet';

/**
 * Tabs stay mounted (hidden when inactive) so a conversation is not lost when
 * the worker checks the phrasebook mid-visit. `intent` lets one tab ask another
 * to do something, e.g. Home → "start listening as household" in Talk.
 */
export default function AppShell() {
  const [tab, setTab] = useState('home');
  const [intent, setIntent] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const connectivity = useConnectivity();
  const { role } = useAuth();
  const tabs = TABS_FOR_ROLE[role] || TABS_FOR_ROLE.worker;

  // If a supervisor changes this person's role, keep them on a screen they can use.
  useEffect(() => {
    if (!tabs.includes(tab)) setTab('home');
  }, [tabs, tab]);

  const navigate = useCallback((nextTab, nextIntent = null) => {
    setTab(nextTab);
    setIntent(nextIntent ? { ...nextIntent, at: Date.now() } : null);
  }, []);

  const shared = { connectivity, navigate, openProfile: () => setProfileOpen(true) };

  return (
    <div className="h-[100dvh] max-w-md mx-auto flex flex-col">
      <main className="flex-1 min-h-0">
        <div hidden={tab !== 'home'} className="h-full"><HomeView active={tab === 'home'} {...shared} /></div>
        {tabs.includes('talk') && (
          <div hidden={tab !== 'talk'} className="h-full"><ConversationView active={tab === 'talk'} intent={intent} {...shared} /></div>
        )}
        {tabs.includes('review') && (
          <div hidden={tab !== 'review'} className="h-full"><ReviewView active={tab === 'review'} {...shared} /></div>
        )}
        <div hidden={tab !== 'phrases'} className="h-full"><PhrasebookView active={tab === 'phrases'} intent={intent} {...shared} /></div>
        {tabs.includes('insights') && (
          <div hidden={tab !== 'insights'} className="h-full"><InsightsView active={tab === 'insights'} {...shared} /></div>
        )}
      </main>
      <BottomNav tabs={tabs} active={tab} onChange={(id) => navigate(id)} />
      <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} connectivity={connectivity} />
    </div>
  );
}
