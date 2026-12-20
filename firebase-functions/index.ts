/**
 * NEXORA Firebase Cloud Functions Reference Source
 * Deploy via `firebase deploy --only functions` on a Blaze-plan Firebase project.
 *
 * Included functions:
 * - verifyRazorpayWebhook: Verifies HMAC-SHA256 signature from Razorpay webhook header
 *   before marking an order paymentStatus as 'verified'.
 * - onOrderStatusChanged: Sends Email/SMS/WhatsApp notification via configured provider
 *   whenever an order moves across the 7-step Indian delivery timeline.
 */

export interface OrderNotificationPayload {
  orderId: string;
  customerEmail: string;
  customerPhone: string;
  newStatus: string;
  trackingId?: string;
  courierName?: string;
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string,
  computeHmac: (secret: string, data: string) => string
): boolean {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = computeHmac(webhookSecret, rawBody);
  return expected.length === signature.length && expected === signature;
}

export function buildOrderStatusEmailSubject(payload: OrderNotificationPayload): string {
  const labels: Record<string, string> = {
    placed: 'Order Placed',
    confirmed: 'Order Confirmed',
    processing: 'Order Processing',
    packed: 'Order Packed',
    shipped: 'Order Shipped',
    out_for_delivery: 'Out for Delivery',
    delivered: 'Order Delivered',
    cancelled: 'Order Cancelled',
    returned: 'Return Initiated',
  };
  return `NEXORA — ${labels[payload.newStatus] || 'Order Update'} (${payload.orderId})`;
}
