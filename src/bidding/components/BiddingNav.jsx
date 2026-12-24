import { useEffect, useState } from 'react';
import { RouteTabs } from '../../components/ui/Tabs';
import { useApp } from '../../context/AppContext';
import { biddingApi, subscribeToData } from '../api/biddingApi';
import { FOLLOW_UP_AFTER_DAYS } from '../constants';
import { BIDDING_PATH, followUpsPath, insightsPath, reportsPath, templatesPath } from '../paths';

const DUE_MS = FOLLOW_UP_AFTER_DAYS * 24 * 60 * 60 * 1000;

// Quotes whose follow-up is due now (no client feedback since the quote, and the last contact is old enough).
const dueCount = (rows, now = Date.now()) => rows.filter((r) => !r.feedback && now - new Date(r.lastContactAt).getTime() >= DUE_MS).length;

// The Bidding module's pages: the bid queue, the follow-up tracker, CPI / IR references, the management reports and
// the email templates. The Follow-ups tab shows how many follow-ups are due.
export default function BiddingNav() {
  const { currentUser } = useApp();
  const [due, setDue] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () =>
      biddingApi
        .followUpList(currentUser.name)
        .then((rows) => live && setDue(dueCount(rows)))
        .catch(() => {});
    load();
    const off = subscribeToData(load);
    return () => {
      live = false;
      off();
    };
  }, [currentUser.name]);

  const items = [
    { to: BIDDING_PATH, label: 'Bids Q', end: true },
    { to: followUpsPath(), label: 'Follow-ups', count: due || undefined },
    { to: insightsPath(), label: 'CPI & IR Insights' },
    { to: reportsPath(), label: 'Reports' },
    { to: templatesPath(), label: 'Templates' },
  ];
  return (
    <div className="dx-bidding-nav">
      <RouteTabs items={items} label="Bidding pages" />
    </div>
  );
}
