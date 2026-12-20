import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  CreditCard,
  Landmark,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import {
  Address,
  CartItem,
  Coupon,
  Order,
  PaymentMethod,
  PaymentRecord,
  QuoteBreakdown,
  StoreSettings,
} from '../types';
import { formatINR, formatShortDate, INDIAN_STATES } from '../lib/format';
import { SmartImage, NexoraLogo } from './BrandMark';

interface CartViewProps {
  items: CartItem[];
  coupons: Coupon[];
  settings: StoreSettings;
  onUpdateQty: (idx: number, delta: number) => void;
  onRemoveItem: (idx: number) => void;
  onContinue: () => void;
  onProceedCheckout: (couponCode: string) => void;
}

export const CartView: React.FC<CartViewProps> = ({
  items,
  coupons,
  settings,
  onUpdateQty,
  onRemoveItem,
  onContinue,
  onProceedCheckout,
}) => {
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [quote, setQuote] = useState<QuoteBreakdown | null>(null);
  const [couponMsg, setCouponMsg] = useState('');

  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      return;
    }
    const fetchQuote = async () => {
      try {
        const res = await fetch('/api/checkout/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map((i) => ({
              productId: i.productId,
              price: i.price,
              gstRate: i.gstRate,
              quantity: i.quantity,
            })),
            couponCode: appliedCoupon || undefined,
            settings: {
              sellerState: settings.sellerState,
              defaultGstRate: settings.defaultGstRate,
              gstInclusive: settings.gstInclusive,
              shippingCharge: settings.shippingCharge,
              freeShippingThreshold: settings.freeShippingThreshold,
            },
            coupons,
          }),
        });
        if (res.ok) {
          setQuote((await res.json()) as QuoteBreakdown);
        }
      } catch {
        // leave null
      }
    };
    void fetchQuote();
  }, [items, appliedCoupon, settings, coupons]);

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    const match = coupons.find((c) => c.code.toUpperCase() === code && c.active);
    if (!match) {
      setCouponMsg('Coupon code not found or inactive.');
      return;
    }
    const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    if (subtotal < match.minOrderAmount) {
      setCouponMsg(`Minimum order of ${formatINR(match.minOrderAmount)} required for ${code}.`);
      return;
    }
    setAppliedCoupon(code);
    setCouponMsg(`Applied ${code} — ${match.description}`);
  };

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-4xl font-semibold text-[#0B0B0C]">Your shopping bag is empty</h1>
        <p className="mt-3 text-sm text-[#6E6C66]">
          Explore curated luxury fashion, electronics, horology, and essentials across India.
        </p>
        <button
          onClick={onContinue}
          className="mt-8 bg-[#0B0B0C] text-[#F8F7F4] px-8 py-3.5 text-xs font-semibold tracking-wider hover:bg-[#222224] cursor-pointer"
        >
          Explore Collection
        </button>
      </div>
    );
  }

  const fallbackSubtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);

  return (
    <div className="max-w-[1100px] mx-auto px-4 md:px-8 py-6 pb-28 md:pb-16 bg-[#FAF8F5] md:bg-transparent animate-nexora-in">
      <div className="flex items-center justify-between gap-4 mb-6">
        <button
          onClick={onContinue}
          aria-label="Continue shopping"
          className="w-10 h-10 rounded-full bg-white border border-[#EFECE6] shadow-xs flex items-center justify-center text-[#111827] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <h1 className="text-xl md:text-2xl font-extrabold text-[#111827]">My Cart</h1>
          <p className="text-[11px] text-[#6B7280]">
            {items.reduce((s, i) => s + i.quantity, 0)} item(s)
          </p>
        </div>
        <div className="w-10" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {items.map((item, idx) => (
            <div
              key={`${item.productId}-${item.selectedSize}-${item.selectedColor}`}
              className="bg-white rounded-2xl border border-[#F1F1F4] p-3.5 md:p-4 flex gap-3.5 shadow-[0_2px_10px_rgba(17,24,39,0.03)]"
            >
              <SmartImage
                src={item.image}
                alt={item.name}
                className="w-22 h-22 rounded-xl object-cover bg-[#F5F5F7] shrink-0"
              />
              <div className="flex-1 min-w-0 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#111827] truncate">{item.name}</h3>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                      Size: {item.selectedSize} · Color: {item.selectedColor}
                    </p>
                  </div>
                  <button
                    onClick={() => onRemoveItem(idx)}
                    aria-label="Remove item"
                    className="w-7 h-7 rounded-full hover:bg-red-50 flex items-center justify-center text-[#9CA3AF] hover:text-[#DC2626] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-auto pt-3 flex items-center justify-between gap-3">
                  <span className="text-base font-extrabold text-[#111827] tabular-nums">
                    {formatINR(item.price * item.quantity)}
                  </span>
                  <div className="inline-flex items-center gap-2.5">
                    <button
                      onClick={() => onUpdateQty(idx, -1)}
                      className="w-7 h-7 rounded-full bg-[#F5F5F7] hover:bg-[#EAECEF] text-sm font-bold text-[#111827] flex items-center justify-center cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-4 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                    <button
                      onClick={() => onUpdateQty(idx, 1)}
                      className="w-7 h-7 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-bold flex items-center justify-center cursor-pointer transition-colors"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <aside className="lg:col-span-5 bg-white rounded-3xl border border-[#F1F1F4] p-6 space-y-5 shadow-[0_4px_20px_rgba(17,24,39,0.04)]">
          <div className="flex items-center gap-2 rounded-full bg-[#F5F5F7] p-1 pl-4">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="Enter Discount Code"
              className="flex-1 bg-transparent text-xs font-medium focus:outline-none"
            />
            <button
              onClick={handleApplyCoupon}
              className="rounded-full px-5 h-9 bg-white text-[#111827] border border-[#E5E7EB] text-xs font-bold hover:bg-[#111827] hover:text-white transition-colors cursor-pointer"
            >
              Apply
            </button>
          </div>
          {couponMsg && <p className="px-2 -mt-2 text-[11px] font-medium text-[#EA580C]">{couponMsg}</p>}

          <div className="space-y-3 text-sm pt-2">
            <div className="flex justify-between text-[#6B7280]">
              <span>Sub Total :</span>
              <span className="font-bold tabular-nums text-[#111827]">
                {formatINR(quote?.subtotal ?? fallbackSubtotal)}
              </span>
            </div>
            {(quote?.couponDiscount ?? 0) > 0 && (
              <div className="flex justify-between text-[#059669]">
                <span>Discount ({quote?.couponCode}) :</span>
                <span className="font-bold tabular-nums">−{formatINR(quote!.couponDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#6B7280]">
              <span>Shipping :</span>
              <span className="font-bold tabular-nums text-[#111827]">
                {quote?.freeShippingApplied ? 'Free' : formatINR(quote?.shippingCharge ?? settings.shippingCharge)}
              </span>
            </div>
            <div className="flex justify-between text-[#6B7280]">
              <span>GST ({quote?.gstRate ?? settings.defaultGstRate}%) :</span>
              <span className="font-bold tabular-nums text-[#111827]">
                {formatINR(quote?.gstAmount ?? 0)}
              </span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-[#111827] pt-3 border-t border-[#F1F1F4]">
              <span>Total :</span>
              <span className="tabular-nums">
                {formatINR(quote?.totalAmount ?? fallbackSubtotal)}
              </span>
            </div>
          </div>

          <button
            onClick={() => onProceedCheckout(appliedCoupon)}
            className="w-full h-12 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-bold shadow-[0_8px_20px_rgba(249,115,22,0.3)] transition-colors cursor-pointer"
          >
            Checkout
          </button>
          <p className="text-[11px] text-[#9CA3AF] text-center">
            Supports UPI QR, GPay / PhonePe, Razorpay, Cards &amp; COD
          </p>
        </aside>
      </div>
    </div>
  );
};

interface CheckoutViewProps {
  items: CartItem[];
  initialCoupon: string;
  coupons: Coupon[];
  settings: StoreSettings;
  savedAddresses: Address[];
  currentUser: { uid: string; displayName: string | null; email: string | null } | null;
  onBack: () => void;
  onRequireSignIn: () => void;
  onOrderCreated: (order: Order, payment?: PaymentRecord) => void;
}

const PAYMENT_OPTIONS: { id: PaymentMethod; title: string; subtitle: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'manual_upi_qr', title: 'Personal UPI QR Payment', subtitle: 'Scan QR & submit UTR · Admin verified', icon: QrCode },
  { id: 'upi', title: 'UPI App (GPay / PhonePe / Paytm)', subtitle: 'Instant UPI collect or intent', icon: Smartphone },
  { id: 'razorpay', title: 'Razorpay Secure Gateway', subtitle: 'Verified webhook capture', icon: ShieldCheck },
  { id: 'credit_card', title: 'Credit Card', subtitle: 'Visa, Mastercard, RuPay, Amex', icon: CreditCard },
  { id: 'debit_card', title: 'Debit Card', subtitle: 'All Indian bank debit cards', icon: CreditCard },
  { id: 'net_banking', title: 'Net Banking', subtitle: 'HDFC, ICICI, SBI, Axis & 40+ banks', icon: Landmark },
  { id: 'cod', title: 'Cash on Delivery (COD)', subtitle: 'Pay in cash or UPI at your doorstep', icon: Truck },
];

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  items,
  initialCoupon,
  coupons,
  settings,
  savedAddresses,
  currentUser,
  onBack,
  onRequireSignIn,
  onOrderCreated,
}) => {
  const [selectedAddrId, setSelectedAddrId] = useState<string>(savedAddresses[0]?.id || 'new');
  const [addr, setAddr] = useState<Address>({
    id: `addr-${Date.now()}`,
    userId: currentUser?.uid || '',
    label: 'Home',
    fullName: savedAddresses[0]?.fullName || currentUser?.displayName || '',
    mobile: savedAddresses[0]?.mobile || '',
    email: savedAddresses[0]?.email || currentUser?.email || '',
    houseFlat: savedAddresses[0]?.houseFlat || '',
    street: savedAddresses[0]?.street || '',
    area: savedAddresses[0]?.area || '',
    landmark: savedAddresses[0]?.landmark || '',
    city: savedAddresses[0]?.city || '',
    state: savedAddresses[0]?.state || 'West Bengal',
    pinCode: savedAddresses[0]?.pinCode || '',
    country: 'India',
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    settings.manualUpiEnabled ? 'manual_upi_qr' : 'cod'
  );
  const [upiRef, setUpiRef] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [generatedQr, setGeneratedQr] = useState<string>('');
  const [razorpayConfigured, setRazorpayConfigured] = useState<boolean | null>(null);
  const [quote, setQuote] = useState<QuoteBreakdown | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetch('/api/payments/razorpay/status')
      .then((r) => r.json())
      .then((d) => setRazorpayConfigured(Boolean(d.configured)))
      .catch(() => setRazorpayConfigured(false));
  }, []);

  useEffect(() => {
    const loadQuote = async () => {
      try {
        const res = await fetch('/api/checkout/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map((i) => ({
              productId: i.productId,
              price: i.price,
              gstRate: i.gstRate,
              quantity: i.quantity,
            })),
            couponCode: initialCoupon || undefined,
            buyerState: addr.state,
            settings: {
              sellerState: settings.sellerState,
              defaultGstRate: settings.defaultGstRate,
              gstInclusive: settings.gstInclusive,
              shippingCharge: settings.shippingCharge,
              freeShippingThreshold: settings.freeShippingThreshold,
            },
            coupons,
          }),
        });
        if (res.ok) {
          setQuote((await res.json()) as QuoteBreakdown);
        }
      } catch {
        // ignore
      }
    };
    void loadQuote();
  }, [items, initialCoupon, addr.state, settings, coupons]);

  useEffect(() => {
    if (paymentMethod !== 'manual_upi_qr' || !quote || !settings.upiId) return;
    if (settings.upiQrImageUrl) return;
    fetch('/api/upi/qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        upiId: settings.upiId,
        displayName: settings.upiDisplayName || 'NEXORA India',
        amount: quote.totalAmount,
        orderRef: 'CHECKOUT',
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.qrDataUrl) setGeneratedQr(d.qrDataUrl);
      })
      .catch(() => {});
  }, [paymentMethod, quote, settings.upiId, settings.upiDisplayName, settings.upiQrImageUrl]);

  const handleScreenshotUpload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 180 * 1024) {
      setErrorMsg('Please upload a payment screenshot under 180 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setScreenshotDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (!addr.fullName.trim() || !/^[6-9]\d{9}$/.test(addr.mobile.trim())) {
      setErrorMsg('Enter a valid full name and 10-digit Indian mobile number.');
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(addr.pinCode.trim())) {
      setErrorMsg('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (!addr.houseFlat.trim() || !addr.street.trim() || !addr.city.trim()) {
      setErrorMsg('Please complete House/Flat, Street, and City fields.');
      return;
    }
    if (paymentMethod === 'manual_upi_qr' && upiRef.trim().length < 6) {
      setErrorMsg('Please enter your UPI Transaction Reference / UTR number (minimum 6 characters).');
      return;
    }
    if (paymentMethod === 'razorpay' && !razorpayConfigured) {
      setErrorMsg('Razorpay credentials are not yet configured on the server. Choose Personal UPI QR or Cash on Delivery to complete this order.');
      return;
    }

    setSubmitting(true);
    try {
      // Final authoritative server calculation right before order creation
      const qRes = await fetch('/api/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({
            productId: i.productId,
            price: i.price,
            gstRate: i.gstRate,
            quantity: i.quantity,
          })),
          couponCode: initialCoupon || undefined,
          buyerState: addr.state,
          settings: {
            sellerState: settings.sellerState,
            defaultGstRate: settings.defaultGstRate,
            gstInclusive: settings.gstInclusive,
            shippingCharge: settings.shippingCharge,
            freeShippingThreshold: settings.freeShippingThreshold,
          },
          coupons,
        }),
      });
      const finalQuote = (await qRes.json()) as QuoteBreakdown;
      const now = new Date().toISOString();
      const orderNum = `NXR-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const estDate = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      // Manual UPI QR is ALWAYS 'pending_verification' — NEVER auto-verified
      const paymentStatus =
        paymentMethod === 'cod'
          ? 'cod_due'
          : paymentMethod === 'manual_upi_qr'
            ? 'pending_verification'
            : 'pending';

      const order: Order = {
        orderId: orderNum,
        invoiceNumber: `INV/${new Date().getFullYear()}/${String(Date.now()).slice(-5)}`,
        userId: currentUser.uid,
        customerName: addr.fullName.trim(),
        customerEmail: addr.email.trim() || currentUser.email || '',
        customerPhone: addr.mobile.trim(),
        items,
        address: { ...addr, userId: currentUser.uid },
        subtotal: finalQuote.subtotal,
        couponCode: finalQuote.couponCode || undefined,
        couponDiscount: finalQuote.couponDiscount,
        shippingCharge: finalQuote.shippingCharge,
        gstRate: finalQuote.gstRate,
        gstAmount: finalQuote.gstAmount,
        cgstAmount: finalQuote.cgstAmount,
        sgstAmount: finalQuote.sgstAmount,
        igstAmount: finalQuote.igstAmount,
        totalAmount: finalQuote.totalAmount,
        paymentMethod,
        paymentStatus,
        orderStatus: 'placed',
        upiRefNumber: upiRef.trim() || undefined,
        estimatedDelivery: estDate,
        timeline: [
          {
            status: 'placed',
            label: 'Order Placed',
            timestamp: now,
            note:
              paymentMethod === 'manual_upi_qr'
                ? 'Awaiting manual UPI payment verification by admin.'
                : paymentMethod === 'cod'
                  ? 'Cash on Delivery confirmed.'
                  : 'Order created — awaiting gateway confirmation.',
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      const paymentRecord: PaymentRecord | undefined =
        paymentMethod !== 'cod'
          ? {
              paymentId: `pay-${Date.now()}`,
              orderId: orderNum,
              userId: currentUser.uid,
              customerName: addr.fullName.trim(),
              method: paymentMethod,
              amount: finalQuote.totalAmount,
              upiRefNumber: upiRef.trim() || undefined,
              screenshotUrl: screenshotDataUrl || undefined,
              status: paymentMethod === 'manual_upi_qr' ? 'pending_verification' : 'pending',
              createdAt: now,
            }
          : undefined;

      onOrderCreated(order, paymentRecord);
    } catch {
      setErrorMsg('Unable to place order. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeQr = settings.upiQrImageUrl || generatedQr;

  return (
    <form
      onSubmit={handleSubmitOrder}
      className="max-w-[1180px] mx-auto px-4 md:px-8 py-6 pb-28 md:pb-16 bg-white md:bg-transparent animate-nexora-in"
    >
      <div className="flex items-center justify-between gap-3 mb-5 pb-4 border-b border-[#EFEFEF]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151] hover:text-[#111827] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to cart
        </button>
        <NexoraLogo variant="dark" />
        <span className="text-sm font-extrabold text-[#111827] tabular-nums">
          {formatINR(quote?.totalAmount ?? 0)}
        </span>
      </div>

      {!currentUser && (
        <div className="mb-5 rounded-2xl bg-[#111827] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs">Sign in to save your delivery address and track orders live.</p>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="rounded-full bg-[#F97316] text-white px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* VALORÉ-style Express Checkout row */}
          <section className="space-y-3">
            <p className="text-center text-xs font-medium text-[#6B7280]">Express checkout</p>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setPaymentMethod('upi')}
                className="h-11 rounded-lg bg-[#5A31F4] hover:bg-[#4C24DF] text-white text-xs font-bold cursor-pointer"
              >
                UPI Pay
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('manual_upi_qr')}
                className="h-11 rounded-lg bg-[#FFC439] hover:bg-[#F5B724] text-[#111827] text-xs font-bold cursor-pointer"
              >
                QR Pay
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('cod')}
                className="h-11 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold cursor-pointer"
              >
                G Pay / COD
              </button>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <span className="h-[1px] flex-1 bg-[#E5E7EB]" />
              <span className="text-[11px] font-medium text-[#9CA3AF]">OR</span>
              <span className="h-[1px] flex-1 bg-[#E5E7EB]" />
            </div>
          </section>

          {/* Contact */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#111827]">Contact</h2>
              {!currentUser && (
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="text-xs font-medium text-[#111827] underline cursor-pointer"
                >
                  Sign in
                </button>
              )}
            </div>
            <input
              required
              type="email"
              placeholder="Email"
              value={addr.email}
              onChange={(e) => setAddr({ ...addr, email: e.target.value })}
              className="w-full h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
            />
          </section>

          {/* Delivery Address (VALORÉ clean stacked rounded inputs) */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[#111827]">Delivery</h2>
            {savedAddresses.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {savedAddresses.map((sa) => (
                  <button
                    type="button"
                    key={sa.id}
                    onClick={() => {
                      setSelectedAddrId(sa.id);
                      setAddr(sa);
                    }}
                    className={`rounded-full px-3.5 py-1.5 text-xs border cursor-pointer ${
                      selectedAddrId === sa.id
                        ? 'border-[#111827] bg-[#111827] text-white font-semibold'
                        : 'border-[#E5E7EB] bg-white'
                    }`}
                  >
                    {sa.label || sa.city} ({sa.pinCode})
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                value="India"
                readOnly
                className="sm:col-span-2 h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-[#F9FAFB] text-[#4B5563]"
              />
              <input
                required
                placeholder="Full name"
                value={addr.fullName}
                onChange={(e) => setAddr({ ...addr, fullName: e.target.value })}
                className="h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
              <input
                required
                placeholder="Phone number (10-digit)"
                maxLength={10}
                value={addr.mobile}
                onChange={(e) => setAddr({ ...addr, mobile: e.target.value.replace(/\D/g, '') })}
                className="h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
              <input
                required
                placeholder="Address (House / Flat Number)"
                value={addr.houseFlat}
                onChange={(e) => setAddr({ ...addr, houseFlat: e.target.value })}
                className="sm:col-span-2 h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
              <input
                required
                placeholder="Street / Road"
                value={addr.street}
                onChange={(e) => setAddr({ ...addr, street: e.target.value })}
                className="sm:col-span-2 h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
              <input
                placeholder="Apartment, area, landmark (optional)"
                value={addr.area}
                onChange={(e) => setAddr({ ...addr, area: e.target.value })}
                className="sm:col-span-2 h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
              <input
                required
                placeholder="City"
                value={addr.city}
                onChange={(e) => setAddr({ ...addr, city: e.target.value })}
                className="h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
              <select
                value={addr.state}
                onChange={(e) => setAddr({ ...addr, state: e.target.value })}
                className="h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="PIN code (6-digit)"
                maxLength={6}
                value={addr.pinCode}
                onChange={(e) => setAddr({ ...addr, pinCode: e.target.value.replace(/\D/g, '') })}
                className="sm:col-span-2 h-11 rounded-lg px-3.5 text-sm border border-[#D1D5DB] bg-white focus:outline-none focus:border-[#111827]"
              />
            </div>
          </section>

          {/* VALORÉ Stacked Payment Radio-Card Accordion */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-[#111827]">Payment</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">All transactions are secured and encrypted.</p>
            </div>
            <div className="rounded-xl border border-[#D1D5DB] overflow-hidden divide-y divide-[#E5E7EB]">
              {PAYMENT_OPTIONS.filter((opt) =>
                opt.id === 'manual_upi_qr' ? settings.manualUpiEnabled : true
              ).map((opt) => {
                const Icon = opt.icon;
                const active = paymentMethod === opt.id;
                return (
                  <div
                    key={opt.id}
                    className={active ? 'bg-[#F5F7FA]' : 'bg-white'}
                  >
                    <button
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className="w-full flex items-center gap-3 p-3.5 text-left cursor-pointer"
                    >
                      <span
                        className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          active ? 'border-[#111827] bg-[#111827]' : 'border-[#D1D5DB] bg-white'
                        }`}
                      >
                        {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-[#111827]">{opt.title}</p>
                        <p className="text-[11px] text-[#6B7280]">{opt.subtitle}</p>
                      </div>
                      <Icon className="w-4.5 h-4.5 text-[#4B5563] shrink-0" />
                    </button>

                    {active && opt.id === 'manual_upi_qr' && (
                      <div className="px-4 pb-4 pt-1 border-t border-[#E5E7EB] space-y-3">
                        <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start pt-2">
                          {activeQr ? (
                            <img
                              src={activeQr}
                              alt="NEXORA UPI Payment QR Code"
                              className="w-36 h-36 rounded-xl border border-[#E5E7EB] bg-white p-2 object-contain shrink-0"
                            />
                          ) : (
                            <div className="w-36 h-36 rounded-xl border border-[#E5E7EB] bg-white flex items-center justify-center text-xs text-[#6B7280]">
                              Loading QR...
                            </div>
                          )}
                          <div className="space-y-2 text-xs text-[#374151]">
                            <p className="font-semibold text-[#111827]">
                              Pay Exact: <span className="font-bold text-[#F97316]">{formatINR(quote?.totalAmount ?? 0)}</span>
                            </p>
                            <div className="inline-flex items-center gap-2 rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-1.5 font-mono">
                              <span>{settings.upiId}</span>
                              <button
                                type="button"
                                onClick={() => void navigator.clipboard?.writeText(settings.upiId)}
                                className="text-[#F97316] cursor-pointer"
                                aria-label="Copy UPI ID"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="leading-relaxed text-[#6B7280]">{settings.upiInstructions}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            required
                            value={upiRef}
                            onChange={(e) => setUpiRef(e.target.value)}
                            placeholder="Enter 12-digit UPI UTR / Ref"
                            className="h-10 rounded-lg px-3 text-xs font-mono border border-[#D1D5DB] bg-white"
                          />
                          <label className="h-10 rounded-lg px-3 border border-dashed border-[#D1D5DB] bg-white flex items-center justify-center gap-2 text-xs text-[#4B5563] cursor-pointer hover:border-[#111827]">
                            <Upload className="w-3.5 h-3.5 text-[#F97316]" />
                            <span className="truncate">{screenshotDataUrl ? 'Screenshot attached' : 'Upload Screenshot'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleScreenshotUpload(e.target.files?.[0])}
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {active && opt.id === 'razorpay' && razorpayConfigured === false && (
                      <div className="mx-4 mb-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-900">
                        Live Razorpay requires server keys. Choose <strong>Personal UPI QR</strong> or <strong>Cash on Delivery</strong>.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Sticky Order & GST Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-[#F9FAFB] rounded-2xl border border-[#E5E7EB] p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#111827]">Order &amp; GST Summary</h2>
          <div className="max-h-56 overflow-y-auto divide-y divide-[#E5E7EB]">
            {items.map((item) => (
              <div key={`${item.productId}-${item.selectedSize}`} className="py-2.5 flex justify-between gap-3 text-xs">
                <span className="text-[#374151] truncate">
                  {item.name} × {item.quantity}
                </span>
                <span className="font-bold tabular-nums shrink-0">{formatINR(item.price * item.quantity)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-3 border-t border-[#E5E7EB] text-xs">
            <div className="flex justify-between text-[#6B7280]">
              <span>Subtotal</span>
              <span className="font-semibold tabular-nums text-[#111827]">{formatINR(quote?.subtotal ?? 0)}</span>
            </div>
            {(quote?.couponDiscount ?? 0) > 0 && (
              <div className="flex justify-between text-[#059669]">
                <span>Coupon ({quote?.couponCode})</span>
                <span className="font-semibold tabular-nums">−{formatINR(quote!.couponDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#6B7280]">
              <span>Shipping</span>
              <span className="font-semibold tabular-nums text-[#111827]">
                {quote?.freeShippingApplied ? 'Free' : formatINR(quote?.shippingCharge ?? settings.shippingCharge)}
              </span>
            </div>
            {quote?.isInterState ? (
              <div className="flex justify-between text-[#6B7280]">
                <span>IGST ({quote.gstRate}%)</span>
                <span className="font-semibold tabular-nums text-[#111827]">{formatINR(quote.igstAmount)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-[#6B7280]">
                  <span>CGST ({((quote?.gstRate ?? settings.defaultGstRate) / 2).toFixed(1)}%)</span>
                  <span className="font-semibold tabular-nums text-[#111827]">{formatINR(quote?.cgstAmount ?? 0)}</span>
                </div>
                <div className="flex justify-between text-[#6B7280]">
                  <span>SGST ({((quote?.gstRate ?? settings.defaultGstRate) / 2).toFixed(1)}%)</span>
                  <span className="font-semibold tabular-nums text-[#111827]">{formatINR(quote?.sgstAmount ?? 0)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-base font-extrabold text-[#111827] pt-3 border-t border-[#E5E7EB]">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(quote?.totalAmount ?? 0)}</span>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-lg text-xs text-[#B91C1C] bg-red-50 border border-red-200 p-3">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 rounded-full bg-[#111827] hover:bg-[#F97316] text-white disabled:opacity-50 text-sm font-bold transition-colors cursor-pointer"
          >
            {submitting
              ? 'Placing Order...'
              : paymentMethod === 'manual_upi_qr'
                ? 'Submit & Place Order'
                : 'Pay Now'}
          </button>
          <p className="text-[11px] text-[#9CA3AF] text-center">
            Sold by {settings.sellerName} · GSTIN {settings.sellerGstin}
          </p>
        </aside>
      </div>
    </form>
  );
};

interface OrderConfirmedProps {
  order: Order;
  settings: StoreSettings;
  onTrack: () => void;
  onContinue: () => void;
}

export const OrderConfirmedView: React.FC<OrderConfirmedProps> = ({
  order,
  settings,
  onTrack,
  onContinue,
}) => (
  <div className="max-w-3xl mx-auto px-4 md:px-8 py-10 pb-24 animate-nexora-in">
    <div className="bg-white border border-[#E5E1D8] p-6 md:p-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E1D8] pb-6">
        <div>
          <NexoraLogo variant="dark" />
          <div className="mt-4 flex items-center gap-2 text-[#166534]">
            <CheckCircle2 className="w-5 h-5" />
            <h1 className="font-display text-3xl font-semibold text-[#0B0B0C]">Thank you — order received</h1>
          </div>
          <p className="text-xs text-[#6E6C66] mt-1">
            Order ID <span className="font-mono text-[#0B0B0C]">{order.orderId}</span> · Invoice {order.invoiceNumber}
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-2 border border-[#D8D3C8] px-4 py-2 text-xs font-semibold hover:border-[#0B0B0C] cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Print GST Invoice
        </button>
      </div>

      {/* GST Invoice Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
        <div>
          <p className="text-[#6E6C66] mb-1">Billed & Shipped To</p>
          <p className="font-semibold text-[#0B0B0C]">{order.address.fullName}</p>
          <p className="text-[#4A4843]">
            {order.address.houseFlat}, {order.address.street}, {order.address.area}
          </p>
          <p className="text-[#4A4843]">
            {order.address.city}, {order.address.state} — {order.address.pinCode}, India
          </p>
          <p className="text-[#4A4843] font-mono mt-1">{order.customerPhone}</p>
        </div>
        <div className="sm:text-right">
          <p className="text-[#6E6C66] mb-1">Seller & Payment</p>
          <p className="font-semibold text-[#0B0B0C]">{settings.sellerName}</p>
          <p className="font-mono text-[#4A4843]">GSTIN: {settings.sellerGstin}</p>
          <p className="text-[#4A4843] mt-1">Date: {formatShortDate(order.createdAt)}</p>
          <p className="text-[#0B0B0C] font-medium mt-1">
            Payment Status:{' '}
            <span className="capitalize">
              {order.paymentStatus.replace(/_/g, ' ')}
            </span>
          </p>
        </div>
      </div>

      <table className="w-full text-xs border-t border-b border-[#E5E1D8]">
        <thead>
          <tr className="text-left text-[#6E6C66] border-b border-[#F0EDE6]">
            <th className="py-2.5">Item</th>
            <th className="py-2.5 text-center">Qty</th>
            <th className="py-2.5 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F0EDE6]">
          {order.items.map((item) => (
            <tr key={`${item.productId}-${item.selectedSize}`}>
              <td className="py-2.5">
                <p className="font-medium text-[#0B0B0C]">{item.name}</p>
                <p className="text-[#6E6C66]">{item.sku} · GST {item.gstRate}%</p>
              </td>
              <td className="py-2.5 text-center font-mono tabular-nums">{item.quantity}</td>
              <td className="py-2.5 text-right font-mono tabular-nums">{formatINR(item.price * item.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col items-end space-y-1.5 text-xs">
        <div className="flex justify-between w-64 text-[#57544E]">
          <span>Subtotal</span>
          <span className="font-mono tabular-nums">{formatINR(order.subtotal)}</span>
        </div>
        {order.couponDiscount > 0 && (
          <div className="flex justify-between w-64 text-[#166534]">
            <span>Discount ({order.couponCode})</span>
            <span className="font-mono tabular-nums">−{formatINR(order.couponDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between w-64 text-[#57544E]">
          <span>Shipping</span>
          <span className="font-mono tabular-nums">{formatINR(order.shippingCharge)}</span>
        </div>
        <div className="flex justify-between w-64 text-[#57544E]">
          <span>GST ({order.gstRate}%)</span>
          <span className="font-mono tabular-nums">{formatINR(order.gstAmount)}</span>
        </div>
        <div className="flex justify-between w-64 text-sm font-semibold text-[#0B0B0C] pt-2 border-t border-[#E5E1D8]">
          <span>Total Payable</span>
          <span className="font-mono tabular-nums">{formatINR(order.totalAmount)}</span>
        </div>
      </div>

      <div className="no-print pt-4 flex flex-wrap gap-3">
        <button
          onClick={onTrack}
          className="px-6 py-3 bg-[#0B0B0C] text-white text-xs font-semibold tracking-wider cursor-pointer"
        >
          Track Order Live
        </button>
        <button
          onClick={onContinue}
          className="px-6 py-3 border border-[#D8D3C8] text-[#0B0B0C] text-xs font-semibold tracking-wider hover:border-[#0B0B0C] cursor-pointer"
        >
          Continue Shopping
        </button>
      </div>
    </div>
  </div>
);
