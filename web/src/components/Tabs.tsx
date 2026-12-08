// A row of tabs over a screen's panels, and the panels: on the Formats
// screen, and on a list's edit screen.

import { type ReactNode } from 'react';

import './Tabs.css';

/** The row of tabs: the one shown is underlined */
export function Tabs<T extends string>({
  tabs,
  shown,
  onShow,
}: {
  tabs: readonly { tab: T; label: string }[];
  shown: T;
  onShow: (tab: T) => void;
}) {
  return (
    <div role="tablist" className="tabs">
      {tabs.map((each) => (
        <button
          key={each.tab}
          role="tab"
          id={`${each.tab}-tab`}
          aria-controls={`${each.tab}-panel`}
          aria-selected={each.tab === shown}
          onClick={() => onShow(each.tab)}
        >
          {each.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A tab's panel. When another tab is shown it is hidden, not taken off
 * the page, so what was chosen on it is still there when the player
 * comes back to it.
 */
export function TabPanel({
  tab,
  shown,
  children,
}: {
  tab: string;
  shown: string;
  children: ReactNode;
}) {
  return (
    <div role="tabpanel" id={`${tab}-panel`} aria-labelledby={`${tab}-tab`} hidden={tab !== shown}>
      {children}
    </div>
  );
}
