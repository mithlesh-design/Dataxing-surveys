import { Navigate } from 'react-router-dom';
import OrderListPage from './pages/OrderListPage';
import { ORDERS_PATH } from './paths';
import '../bidding/bidding.css';
import './orders.css';

// Child routes of /admin (see App.jsx). An order's details open over the list via ?order=<Order ID>.
export const ordersRoutes = [
  { path: 'orders', element: <OrderListPage /> },
  { path: 'orders/*', element: <Navigate to={ORDERS_PATH} replace /> },
];
