// Route builders for the Orders module.
export const ORDERS_PATH = '/admin/orders';
// Orders page with one order's details open; `orderId` is the Order ID (DXD-…). A query parameter rather than a
// sub-path, so the list (filters, page) stays mounted while the details are open.
export const orderPath = (orderId) => `${ORDERS_PATH}?order=${encodeURIComponent(orderId)}`;
