import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Heart,
  LogOut,
  MapPin,
  Package,
  RotateCcw,
  Share2,
  Trash2,
  Truck,
  User as UserIcon,
} from 'lucide-react';
import { ShareAppPanel } from './ShareAppModal';
import {
  Address,
  Language,
  Order,
  PaymentRecord,
  Product,
  ReturnRequest,
  UserNotification,
} from '../types';
import { t } from '../lib/i18n';
import { formatINR, formatShortDate, INDIAN_STATES, ORDER_STATUS_SEQUENCE } from '../lib/format';
import {
  loginCustomerWithEmail,
  registerCustomerWithEmail,
  resetCustomerPassword,
  signInCustomerWithGoogle,
  signOutUser,
  User,
} from '../lib/firebase';
import { createReturnRequest, markNotificationRead, removeAddress, saveAddress } from '../lib/store-data';
import { ProductCard } from './ProductCard';

interface CustomerDashboardProps {
  lang?: Language;
  user: User | null;
  orders: Order[];
  payments: PaymentRecord[];
  addresses: Address[];
  wishlistIds: string[];
  products: Product[];
  notifications: UserNotification[];
  returns: ReturnRequest[];
  defaultTab?: 'profile' | 'orders' | 'track' | 'addresses' | 'wishlist' | 'payments' | 'returns' | 'notifications' | 'share';
  onSelectProduct: (p: Product) => void;
  onToggleWishlist: (id: string) => void;
  onAddToCart: (p: Product) => void;
  onRefreshAddresses: () => void;
  onRefreshReturns: () => void;
  onRefreshNotifications: () => void;
  onNotify: (msg: string) => void;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  lang = 'en',
  user,
  orders,
  payments,
  addresses,
  wishlistIds,
  products,
  notifications,
  returns,
  defaultTab = 'orders',
  onSelectProduct,
  onToggleWishlist,
  onAddToCart,
  onRefreshAddresses,
  onRefreshReturns,
  onRefreshNotifications,
  onNotify,
}) => {
  const [tab, setTab] = useState(defaultTab);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset' | 'otp'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Tracking lookup
  const [trackQuery, setTrackQuery] = useState('');
  const selectedTrackOrder =
    orders.find((o) => o.orderId.toLowerCase() === trackQuery.trim().toLowerCase()) ||
    orders[0] ||
    null;

  // New Address
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [newAddr, setNewAddr] = useState({
    label: 'Home',
    fullName: '',
    mobile: '',
    houseFlat: '',
    street: '',
    area: '',
    landmark: '',
    city: '',
    state: 'West Bengal',
    pinCode: '',
  });

  // Return request form
  const [retOrderId, setRetOrderId] = useState('');
  const [retReason, setRetReason] = useState('');

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-8 pb-28 space-y-5 animate-nexora-in">
        {/* Direct Share & Save Card visible even without signing in */}
        <div className="bg-white rounded-3xl border border-[#FED7AA] p-5 space-y-3 shadow-[0_2px_12px_rgba(249,115,22,0.06)]">
          <div>
            <h2 className="text-sm font-extrabold text-[#111827]">{t(lang, 'shareMenuTitle')}</h2>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              {t(lang, 'shareMenuDesc')}
            </p>
          </div>
          <ShareAppPanel lang={lang} onNotify={onNotify} compact />
        </div>

        <div className="bg-white rounded-3xl border border-[#F1F1F4] p-7 space-y-5 shadow-[0_2px_14px_rgba(17,24,39,0.04)]">
          <div className="text-center">
            <h1 className="text-2xl font-extrabold text-[#111827]">NEXORA Account</h1>
            <p className="text-xs text-[#6B7280] mt-1">Sign in to view orders, live tracking, GST invoices, and saved addresses.</p>
          </div>

          <button
            onClick={async () => {
              setAuthErr('');
              setAuthBusy(true);
              try {
                await signInCustomerWithGoogle();
              } catch {
                setAuthErr('Google Sign-In was cancelled or blocked. Allow pop-ups and try again.');
              } finally {
                setAuthBusy(false);
              }
            }}
            disabled={authBusy}
            className="w-full h-11 border border-[#D8D3C8] bg-white hover:bg-[#F8F7F4] flex items-center justify-center gap-3 text-xs font-semibold text-[#0B0B0C] cursor-pointer"
          >
            <svg viewBox="0 0 48 48" className="w-4 h-4">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            Sign in with Google
          </button>

          <div className="flex items-center gap-3 text-[11px] text-[#8E8A82]">
            <span className="h-[1px] flex-1 bg-[#E5E1D8]" />
            <span>or continue with</span>
            <span className="h-[1px] flex-1 bg-[#E5E1D8]" />
          </div>

          <div className="flex border-b border-[#E5E1D8] text-xs">
            {[
              { id: 'login', label: 'Email Login' },
              { id: 'register', label: 'Register' },
              { id: 'otp', label: 'Phone OTP' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => { setAuthMode(m.id as typeof authMode); setAuthErr(''); }}
                className={`flex-1 py-2 font-medium border-b-2 cursor-pointer ${
                  authMode === m.id ? 'border-[#C6A769] text-[#0B0B0C]' : 'border-transparent text-[#6E6C66]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {authMode === 'otp' ? (
            <div className="text-xs text-[#4A4843] bg-[#FAF8F3] border border-[#C6A769]/50 p-4 space-y-2 leading-relaxed">
              <p className="font-semibold text-[#0B0B0C]">Phone OTP Authentication Setup</p>
              <p>
                Enable the <strong>Phone</strong> Sign-in provider inside your Firebase Console under Authentication → Sign-in method to activate SMS OTP login for Indian (+91) numbers.
              </p>
              <p>Google Sign-In works immediately above.</p>
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthErr('');
                setAuthBusy(true);
                try {
                  if (authMode === 'login') {
                    await loginCustomerWithEmail(email, password);
                  } else if (authMode === 'register') {
                    await registerCustomerWithEmail(fullName, email, password);
                  } else {
                    await resetCustomerPassword(email);
                    onNotify('Password reset email sent if that account exists.');
                  }
                } catch (err) {
                  setAuthErr(err instanceof Error ? err.message : 'Authentication failed. Enable Email/Password in Firebase Console or use Google Sign-In.');
                } finally {
                  setAuthBusy(false);
                }
              }}
            >
              {authMode === 'register' && (
                <input
                  required
                  placeholder="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]"
                />
              )}
              <input
                required
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]"
              />
              {authMode !== 'reset' && (
                <input
                  required
                  type="password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]"
                />
              )}
              {authErr && <p className="text-xs text-[#B91C1C]">{authErr}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full h-11 bg-[#0B0B0C] text-white text-xs font-semibold tracking-wider cursor-pointer"
              >
                {authBusy ? 'Please wait...' : authMode === 'login' ? 'Sign In' : authMode === 'register' ? 'Create Account' : 'Send Reset Link'}
              </button>
              {authMode === 'login' && (
                <button
                  type="button"
                  onClick={() => setAuthMode('reset')}
                  className="w-full text-center text-xs text-[#6E6C66] hover:text-[#0B0B0C] cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    );
  }

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));
  const navItems = [
    { id: 'orders', label: 'My Orders', icon: Package },
    { id: 'track', label: 'Order Tracking', icon: Truck },
    { id: 'addresses', label: 'My Addresses', icon: MapPin },
    { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})`, icon: Heart },
    { id: 'payments', label: 'Payment History', icon: CheckCircle2 },
    { id: 'returns', label: 'Returns & Refunds', icon: RotateCcw },
    { id: 'notifications', label: `Notifications (${notifications.filter((n) => !n.read).length})`, icon: Bell },
    { id: 'share', label: t(lang, 'shareBtn'), icon: Share2 },
    { id: 'profile', label: 'My Profile', icon: UserIcon },
  ] as const;

  const activeStepIndex = selectedTrackOrder
    ? ORDER_STATUS_SEQUENCE.findIndex((s) => s.key === selectedTrackOrder.orderStatus)
    : -1;

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-6 pb-28 md:pb-16 animate-nexora-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#EFEFEF]">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#111827]">
            {user.displayName || user.email?.split('@')[0] || 'My Account'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">{user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab('share')}
            className="inline-flex items-center gap-2 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white px-4 py-2 text-xs font-bold cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {t(lang, 'shareBtn')}
          </button>
          <button
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold hover:border-[#111827] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Prominent Direct Share & Save Card inside Account */}
      {tab !== 'share' && (
        <div className="bg-white rounded-3xl border border-[#FED7AA] p-5 shadow-[0_2px_12px_rgba(249,115,22,0.06)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-extrabold text-[#111827]">
              {t(lang, 'shareAccountBannerTitle')}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {t(lang, 'shareAccountBannerDesc')}
            </p>
          </div>
          <div className="shrink-0">
            <button
              onClick={() => setTab('share')}
              className="rounded-full bg-[#111827] hover:bg-[#F97316] text-white px-5 py-2.5 text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              {t(lang, 'shareAccountBannerBtn')}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar pb-2 lg:pb-0">
          {navItems.map((n) => {
            const Icon = n.icon;
            return (
              <button
                key={n.id}
                onClick={() => setTab(n.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 text-left border transition-colors cursor-pointer ${
                  tab === n.id
                    ? 'bg-[#0B0B0C] text-[#F8F7F4] border-[#0B0B0C]'
                    : 'bg-white text-[#4A4843] border-[#E5E1D8] hover:border-[#C6A769]'
                }`}
              >
                <Icon className={`w-4 h-4 ${tab === n.id ? 'text-[#C6A769]' : 'text-[#6E6C66]'}`} />
                {n.label}
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-9 min-w-0">
          {tab === 'orders' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-[#0B0B0C]">My Orders ({orders.length})</h2>
              {orders.length === 0 ? (
                <div className="bg-white border border-[#E5E1D8] p-10 text-center text-sm text-[#6E6C66]">
                  No orders yet. Once you place an order, your GST invoice and live tracking timeline appear here.
                </div>
              ) : (
                orders.map((ord) => (
                  <div key={ord.orderId} className="bg-white border border-[#E5E1D8] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0EDE6] pb-3">
                      <div className="text-xs">
                        <span className="font-mono font-semibold text-[#0B0B0C]">{ord.orderId}</span>
                        <span className="mx-2 text-[#C8C3B8]">·</span>
                        <span className="text-[#6E6C66]">{formatShortDate(ord.createdAt)}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="capitalize text-[#A68646] font-medium">
                          {ord.orderStatus.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono font-semibold text-[#0B0B0C] tabular-nums">
                          {formatINR(ord.totalAmount)}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#57544E]">
                      <span>{ord.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}</span>
                      <button
                        onClick={() => { setTrackQuery(ord.orderId); setTab('track'); }}
                        className="text-[#0B0B0C] underline underline-offset-4 cursor-pointer"
                      >
                        Track Live
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'track' && (
            <div className="bg-white border border-[#E5E1D8] p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-[#0B0B0C]">Live Order Tracking</h2>
                <input
                  placeholder="Enter Order ID (e.g. NXR-2026-...)"
                  value={trackQuery}
                  onChange={(e) => setTrackQuery(e.target.value)}
                  className="h-9 px-3 text-xs font-mono border border-[#D8D3C8] bg-[#F8F7F4] sm:w-64"
                />
              </div>

              {!selectedTrackOrder ? (
                <p className="text-sm text-[#6E6C66]">Place an order or enter a valid Order ID to view real-time status updates.</p>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs bg-[#F8F7F4] border border-[#E5E1D8] p-4">
                    <div>
                      <p className="text-[#6E6C66]">Order ID</p>
                      <p className="font-mono font-semibold text-[#0B0B0C] mt-0.5">{selectedTrackOrder.orderId}</p>
                    </div>
                    <div>
                      <p className="text-[#6E6C66]">Payment Status</p>
                      <p className="capitalize font-semibold text-[#0B0B0C] mt-0.5">
                        {selectedTrackOrder.paymentStatus.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6E6C66]">Courier & Tracking</p>
                      <p className="font-mono text-[#0B0B0C] mt-0.5">
                        {selectedTrackOrder.trackingId
                          ? `${selectedTrackOrder.courierName || 'Courier'} · ${selectedTrackOrder.trackingId}`
                          : 'Awaiting dispatch'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6E6C66]">Estimated Delivery</p>
                      <p className="font-semibold text-[#0B0B0C] mt-0.5">
                        {selectedTrackOrder.estimatedDelivery || 'Pending confirmation'}
                      </p>
                    </div>
                  </div>

                  {/* 7-Step Horizontal / Vertical Timeline */}
                  <div className="grid grid-cols-1 sm:grid-cols-7 gap-3">
                    {ORDER_STATUS_SEQUENCE.map((step, idx) => {
                      const done = activeStepIndex >= idx && activeStepIndex !== -1;
                      return (
                        <div key={step.key} className={`p-3 border text-center ${done ? 'border-[#0B0B0C] bg-[#0B0B0C] text-[#F8F7F4]' : 'border-[#E5E1D8] text-[#8E8A82]'}`}>
                          <p className="text-[11px] font-semibold leading-tight">{step.label}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'addresses' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[#0B0B0C]">Saved Indian Addresses</h2>
                <button
                  onClick={() => setShowAddrForm(!showAddrForm)}
                  className="bg-[#0B0B0C] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {showAddrForm ? 'Cancel' : 'Add Address'}
                </button>
              </div>
              {showAddrForm && (
                <form
                  className="bg-white border border-[#E5E1D8] p-5 grid grid-cols-1 sm:grid-cols-2 gap-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!/^[1-9][0-9]{5}$/.test(newAddr.pinCode)) {
                      onNotify('Enter a valid 6-digit Indian PIN code.');
                      return;
                    }
                    await saveAddress({
                      id: `addr-${Date.now()}`,
                      userId: user.uid,
                      email: user.email || '',
                      country: 'India',
                      ...newAddr,
                    });
                    setShowAddrForm(false);
                    onRefreshAddresses();
                    onNotify('Delivery address saved.');
                  }}
                >
                  <input placeholder="Label (Home / Office)" value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <input required placeholder="Full Name" value={newAddr.fullName} onChange={(e) => setNewAddr({ ...newAddr, fullName: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <input required placeholder="Mobile" value={newAddr.mobile} onChange={(e) => setNewAddr({ ...newAddr, mobile: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <input required placeholder="House / Flat" value={newAddr.houseFlat} onChange={(e) => setNewAddr({ ...newAddr, houseFlat: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <input required placeholder="Street" value={newAddr.street} onChange={(e) => setNewAddr({ ...newAddr, street: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <input placeholder="Area / Locality" value={newAddr.area} onChange={(e) => setNewAddr({ ...newAddr, area: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <input required placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]" />
                  <select value={newAddr.state} onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })} className="h-10 px-3 text-sm border border-[#D8D3C8]">
                    {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <input required maxLength={6} placeholder="PIN Code" value={newAddr.pinCode} onChange={(e) => setNewAddr({ ...newAddr, pinCode: e.target.value.replace(/\D/g, '') })} className="h-10 px-3 text-sm font-mono border border-[#D8D3C8]" />
                  <button type="submit" className="bg-[#0B0B0C] text-white h-10 text-xs font-semibold cursor-pointer">Save Address</button>
                </form>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {addresses.map((a) => (
                  <div key={a.id} className="bg-white border border-[#E5E1D8] p-4 flex justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-[#0B0B0C]">{a.label} · {a.fullName}</p>
                      <p className="text-[#4A4843]">{a.houseFlat}, {a.street}, {a.area}</p>
                      <p className="text-[#4A4843]">{a.city}, {a.state} — {a.pinCode}</p>
                      <p className="font-mono text-[#6E6C66]">{a.mobile}</p>
                    </div>
                    <button
                      onClick={async () => { await removeAddress(a.id); onRefreshAddresses(); }}
                      className="text-[#8E8A82] hover:text-[#B91C1C] cursor-pointer self-start"
                      aria-label="Delete address"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'wishlist' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-[#0B0B0C]">Saved Wishlist ({wishlistProducts.length})</h2>
              {wishlistProducts.length === 0 ? (
                <div className="bg-white border border-[#E5E1D8] p-10 text-center text-sm text-[#6E6C66]">
                  Your wishlist is empty. Tap the heart icon on any product to save it here.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {wishlistProducts.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      isWishlisted
                      onSelect={onSelectProduct}
                      onToggleWishlist={onToggleWishlist}
                      onQuickAdd={onAddToCart}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'payments' && (
            <div className="bg-white border border-[#E5E1D8] overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E1D8] text-[#6E6C66] text-left">
                  <tr>
                    <th className="p-3">Order</th>
                    <th className="p-3">Method</th>
                    <th className="p-3">UTR / Ref</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6]">
                  {payments.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-[#6E6C66]">No payment records yet.</td></tr>
                  ) : payments.map((pay) => (
                    <tr key={pay.paymentId}>
                      <td className="p-3 font-mono">{pay.orderId}</td>
                      <td className="p-3 capitalize">{pay.method.replace(/_/g, ' ')}</td>
                      <td className="p-3 font-mono">{pay.upiRefNumber || '—'}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{formatINR(pay.amount)}</td>
                      <td className="p-3 capitalize font-medium text-[#A68646]">{pay.status.replace(/_/g, ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'returns' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-[#0B0B0C]">Return & Refund Requests</h2>
              {orders.length > 0 && (
                <form
                  className="bg-white border border-[#E5E1D8] p-5 flex flex-col sm:flex-row gap-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const chosen = orders.find((o) => o.orderId === (retOrderId || orders[0].orderId));
                    if (!chosen || !retReason.trim()) return;
                    await createReturnRequest({
                      id: `ret-${Date.now()}`,
                      orderId: chosen.orderId,
                      userId: user.uid,
                      reason: retReason.trim(),
                      status: 'requested',
                      refundAmount: chosen.totalAmount,
                      createdAt: new Date().toISOString(),
                    });
                    setRetReason('');
                    onRefreshReturns();
                    onNotify('Return request submitted for review.');
                  }}
                >
                  <select
                    value={retOrderId || orders[0].orderId}
                    onChange={(e) => setRetOrderId(e.target.value)}
                    className="h-10 px-3 text-xs font-mono border border-[#D8D3C8]"
                  >
                    {orders.map((o) => <option key={o.orderId} value={o.orderId}>{o.orderId}</option>)}
                  </select>
                  <input
                    required
                    placeholder="Reason for return or refund..."
                    value={retReason}
                    onChange={(e) => setRetReason(e.target.value)}
                    className="flex-1 h-10 px-3 text-xs border border-[#D8D3C8]"
                  />
                  <button type="submit" className="h-10 px-5 bg-[#0B0B0C] text-white text-xs font-semibold cursor-pointer">
                    Request Return
                  </button>
                </form>
              )}
              <div className="bg-white border border-[#E5E1D8] divide-y divide-[#F0EDE6]">
                {returns.length === 0 ? (
                  <p className="p-8 text-center text-xs text-[#6E6C66]">No return requests submitted.</p>
                ) : returns.map((r) => (
                  <div key={r.id} className="p-4 flex justify-between text-xs">
                    <div>
                      <p className="font-mono font-semibold text-[#0B0B0C]">{r.orderId}</p>
                      <p className="text-[#57544E] mt-0.5">{r.reason}</p>
                    </div>
                    <div className="text-right">
                      <p className="capitalize font-semibold text-[#A68646]">{r.status}</p>
                      <p className="font-mono tabular-nums">{formatINR(r.refundAmount)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="bg-white border border-[#E5E1D8] divide-y divide-[#F0EDE6]">
              {notifications.length === 0 ? (
                <p className="p-10 text-center text-sm text-[#6E6C66]">You are all caught up — no notifications right now.</p>
              ) : notifications.map((n) => (
                <div key={n.id} className="p-4 flex items-start justify-between gap-4">
                  <div>
                    <p className={`text-sm font-semibold ${n.read ? 'text-[#6E6C66]' : 'text-[#0B0B0C]'}`}>{n.title}</p>
                    <p className="text-xs text-[#57544E] mt-1">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      onClick={async () => { await markNotificationRead(n.id); onRefreshNotifications(); }}
                      className="text-xs text-[#A68646] whitespace-nowrap cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'share' && (
            <div className="bg-white rounded-2xl border border-[#ECE8E0] p-6 space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-[#0B0B0C]">{t(lang, 'shareAppTitle')}</h2>
                <p className="text-xs text-[#6E6C66] mt-1">
                  {t(lang, 'shareAppSubtitle')}
                </p>
              </div>
              <ShareAppPanel lang={lang} onNotify={onNotify} />
            </div>
          )}

          {tab === 'profile' && (
            <div className="bg-white rounded-2xl border border-[#ECE8E0] p-6 space-y-3 text-sm">
              <h2 className="text-lg font-semibold text-[#0B0B0C]">My Profile</h2>
              <p><span className="text-[#6E6C66]">Name:</span> {user.displayName || '—'}</p>
              <p><span className="text-[#6E6C66]">Email:</span> {user.email || '—'}</p>
              <p><span className="text-[#6E6C66]">Account ID:</span> <span className="font-mono text-xs">{user.uid}</span></p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
