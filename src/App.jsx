import { Navigate, RouterProvider, createHashRouter } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import AdminLayout from './components/layout/AdminLayout';
import SurveyListPage from './pages/surveys/SurveyListPage';
import SurveyCreatePage from './pages/surveys/SurveyCreatePage';
import SurveyWorkspace from './pages/surveys/workspace/SurveyWorkspace';
import OverviewTab from './pages/surveys/workspace/OverviewTab';
import SetupTab from './pages/surveys/workspace/SetupTab';
import MarketsTab from './pages/surveys/workspace/MarketsTab';
import PartnersTab from './pages/surveys/workspace/PartnersTab';
import PartnerFormPage from './pages/surveys/workspace/PartnerFormPage';
import TestingTab from './pages/surveys/workspace/TestingTab';
import FieldworkTab from './pages/surveys/workspace/FieldworkTab';
import ActivityTab from './pages/surveys/workspace/ActivityTab';
import ScheduleTab from './pages/surveys/workspace/ScheduleTab';
import EmailTemplateFormPage from './pages/surveys/workspace/EmailTemplateFormPage';
import EmailScheduleFormPage from './pages/surveys/workspace/EmailScheduleFormPage';
import { biddingRoutes } from './bidding/biddingRoutes';
import { ordersRoutes } from './orders/ordersRoutes';

// Tabs shared by the parent survey workspace and the child project (one market) workspace.
const sharedTabs = [
  { index: true, element: <Navigate to="overview" replace /> },
  { path: 'overview', element: <OverviewTab /> },
  { path: 'setup', element: <SetupTab /> },
  { path: 'markets', element: <MarketsTab /> },
  { path: 'partners', element: <PartnersTab /> },
  { path: 'partners/new', element: <PartnerFormPage /> },
  { path: 'partners/:partnerId', element: <PartnerFormPage /> },
  { path: 'testing', element: <TestingTab /> },
  { path: 'fieldwork', element: <FieldworkTab /> },
  { path: 'activity', element: <ActivityTab /> },
  { path: '*', element: <Navigate to="overview" replace /> },
];

// Data router (createHashRouter) so pages can block navigation while they hold unsaved changes.
const router = createHashRouter([
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <Navigate to="surveys" replace /> },
      { path: 'surveys', element: <SurveyListPage /> },
      { path: 'surveys/new', element: <SurveyCreatePage /> },
      {
        path: 'surveys/:surveyId',
        element: <SurveyWorkspace />,
        children: [...sharedTabs, { path: 'markets/:code', element: <MarketsTab /> }],
      },
      {
        // Child project: same workspace scoped to one market, plus the Schedule tab.
        path: 'surveys/:surveyId/child/:childCode',
        element: <SurveyWorkspace />,
        children: [
          ...sharedTabs,
          { path: 'schedule', element: <ScheduleTab /> },
          { path: 'schedule/templates/new', element: <EmailTemplateFormPage /> },
          { path: 'schedule/templates/:templateId', element: <EmailTemplateFormPage /> },
          { path: 'schedule/emails/new', element: <EmailScheduleFormPage /> },
          { path: 'schedule/emails/:scheduleId', element: <EmailScheduleFormPage /> },
        ],
      },
      // Bidding module: Bids Q, Create Bid and the bid detail workspace.
      ...biddingRoutes,
      // Orders module: orders raised from Bidding, PM assignment and time to assign.
      ...ordersRoutes,
      // Legacy entry point: Schedule Survey is now part of Surveys.
      { path: 'schedule-survey', element: <Navigate to="/admin/surveys" replace /> },
      { path: '*', element: <Navigate to="surveys" replace /> },
    ],
  },
  { path: '*', element: <Navigate to="/admin/surveys" replace /> },
]);

export default function App() {
  return (
    <AppProvider>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </AppProvider>
  );
}
