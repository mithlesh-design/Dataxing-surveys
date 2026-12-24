import { Navigate, useParams } from 'react-router-dom';
import BidListPage from './pages/BidListPage';
import BidCreatePage from './pages/BidCreatePage';
import BidWorkspace from './pages/BidWorkspace';
import BidEmailTab from './pages/BidEmailTab';
import BidSpecsTab from './pages/BidSpecsTab';
import BidProjectTab from './pages/BidProjectTab';
import FollowUpsPage from './pages/FollowUpsPage';
import InsightsPage from './pages/InsightsPage';
import ReportsPage from './pages/ReportsPage';
import TemplatesPage from './pages/TemplatesPage';
import { BIDDING_PATH } from './paths';
import './bidding.css';

// A fresh workspace per bid, so drafts never carry over when moving from one bid to another.
function BidWorkspaceRoute() {
  const { bidId } = useParams();
  return <BidWorkspace key={bidId} />;
}

// Child routes of /admin (see App.jsx).
export const biddingRoutes = [
  { path: 'bidding', element: <BidListPage /> },
  { path: 'bidding/new', element: <BidCreatePage /> },
  { path: 'bidding/follow-ups', element: <FollowUpsPage /> },
  { path: 'bidding/insights', element: <InsightsPage /> },
  { path: 'bidding/reports', element: <ReportsPage /> },
  { path: 'bidding/templates', element: <TemplatesPage /> },
  {
    path: 'bidding/details/:bidId',
    element: <BidWorkspaceRoute />,
    children: [
      { index: true, element: <Navigate to="email" replace /> },
      { path: 'email', element: <BidEmailTab /> },
      { path: 'specs', element: <BidSpecsTab /> },
      { path: 'project', element: <BidProjectTab /> },
      { path: '*', element: <Navigate to="email" replace /> },
    ],
  },
  { path: 'bidding/*', element: <Navigate to={BIDDING_PATH} replace /> },
];
