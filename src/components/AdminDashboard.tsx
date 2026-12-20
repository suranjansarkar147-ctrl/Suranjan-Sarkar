import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  CloudUpload,
  FolderTree,
  Layers,
  LogOut,
  Mail,
  MoreHorizontal,
  Package,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  Category,
  Coupon,
  Language,
  Order,
  OrderStatus,
  PaymentRecord,
  Product,
  StoreSettings,
} from '../types';
import { formatINR, formatShortDate, INDIAN_STATES, ORDER_STATUS_SEQUENCE } from '../lib/format';
import { signInCustomerWithGoogle } from '../lib/firebase';
import {
  adminCreateNotification,
  adminDeleteCategory,
  adminDeleteProduct,
  adminSaveCategory,
  adminSaveCoupon,
  adminSaveProduct,
  adminSaveSettings,
  adminUpdateOrder,
  adminUpdatePayment,
  loadAllPaymentsAdmin,
  seedInitialCatalogToFirestore,
  subscribeAllOrdersAdmin,
} from '../lib/store-data';
import { NexoraLogo, SmartImage } from './BrandMark';
import { DriveBackupSection } from './DriveBackupSection';
import { AdminApkManager } from './AdminApkManager';

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'orders'
  | 'payments'
  | 'coupons'
  | 'settings'
  | 'emails'
  | 'backup';

interface AdminSessionState {
  token: string;
  username: string;
  mustChangePassword: boolean;
  authMethod: 'password' | 'google';
  exp: number;
}

interface AdminDashboardProps {
  lang?: Language;
  products: Product[];
  categories: Category[];
  coupons: Coupon[];
  settings: StoreSettings;
  onUpdateProducts: (list: Product[]) => void;
  onUpdateCategories: (list: Category[]) => void;
  onUpdateCoupons: (list: Coupon[]) => void;
  onUpdateSettings: (s: StoreSettings) => void;
  onExitStore: () => void;
  onNotify: (msg: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  lang = 'en',
  products,
  categories,
  coupons,
  settings,
  onUpdateProducts,
  onUpdateCategories,
  onUpdateCoupons,
  onUpdateSettings,
  onExitStore,
  onNotify,
}) => {
  // In-memory Admin Session (NEVER stored in localStorage/sessionStorage)
  const [session, setSession] = useState<AdminSessionState | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Forced password change state
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');

  // Dashboard tabs & data
  const [tab, setTab] = useState<AdminTab>('overview');
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<{ id: string; name: string; subject: string; html: string }[]>([]);
  const [previewEmail, setPreviewEmail] = useState<string>('');

  // Product editor modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodModalOpen, setProdModalOpen] = useState(false);

  // Category editor
  const [newCatName, setNewCatName] = useState('');
  const [newCatBn, setNewCatBn] = useState('');
  const [newCatHi, setNewCatHi] = useState('');

  // Coupon editor
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponVal, setNewCouponVal] = useState('10');

  // Orders filter
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');

  // Local settings draft
  const [draftSettings, setDraftSettings] = useState<StoreSettings>(settings);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  useEffect(() => {
    fetch('/api/admin/bootstrap-status')
      .then((r) => r.json())
      .then((d) => setNeedsSetup(Boolean(d.needsSetup)))
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, []);

  // Session expiration watcher
  useEffect(() => {
    if (!session) return;
    const msLeft = session.exp - Date.now();
    if (msLeft <= 0) {
      setSession(null);
      return;
    }
    const timer = setTimeout(() => {
      setSession(null);
      onNotify('Admin session expired. Please sign in again.');
    }, msLeft);
    return () => clearTimeout(timer);
  }, [session, onNotify]);

  // Live Orders & Payments when signed in
  useEffect(() => {
    if (!session || session.mustChangePassword) return;
    const unsub = subscribeAllOrdersAdmin((list) => setOrders(list));
    void loadAllPaymentsAdmin().then(setPayments);
    fetch('/api/admin/email-templates', {
      headers: { Authorization: `Bearer ${session.token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        setEmailTemplates(d.templates || []);
        if (d.templates?.[0]) setPreviewEmail(d.templates[0].id);
      })
      .catch(() => {});
    return unsub;
  }, [session]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        if (data.needsSetup) setNeedsSetup(true);
        throw new Error(data.error || 'Authentication failed.');
      }
      setNeedsSetup(false);
      setSession({
        token: data.token,
        username: data.session.username,
        mustChangePassword: Boolean(data.session.mustChangePassword),
        authMethod: data.session.authMethod,
        exp: data.session.exp,
      });
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleOwnerLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const user = await signInCustomerWithGoogle();
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Google owner verification failed.');
      }
      setSession({
        token: data.token,
        username: data.session.username,
        mustChangePassword: false,
        authMethod: 'google',
        exp: data.session.exp,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Owner Google Sign-In failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleForceChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ currentPassword: curPass, newPassword: newPass }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update password.');
      setSession({
        token: data.token,
        username: data.session.username,
        mustChangePassword: false,
        authMethod: 'password',
        exp: data.session.exp,
      });
      setCurPass('');
      setNewPass('');
      onNotify('Admin password changed securely.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Analytics derived strictly from real orders & products
  const metrics = useMemo(() => {
    const totalRevenue = orders
      .filter((o) => o.orderStatus !== 'cancelled')
      .reduce((s, o) => s + o.totalAmount, 0);
    const pendingPayments = payments.filter((p) => p.status === 'pending_verification').length;
    const delivered = orders.filter((o) => o.orderStatus === 'delivered').length;
    const cancelled = orders.filter((o) => o.orderStatus === 'cancelled').length;
    const lowStock = products.filter((p) => p.stock <= 10).length;
    const customers = new Set(orders.map((o) => o.userId)).size;
    return { totalRevenue, pendingPayments, delivered, cancelled, lowStock, customers };
  }, [orders, payments, products]);

  const chartSeries = useMemo(() => {
    const days = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI'];
    const dayIdxMap = [6, 0, 1, 2, 3, 4, 5];
    return days.map((day, i) => {
      const targetDay = dayIdxMap[i];
      const dayOrders = orders.filter((o) => new Date(o.createdAt).getDay() === targetDay);
      const deliveredCount = dayOrders.filter((o) => o.orderStatus === 'delivered').length;
      return {
        day,
        received: dayOrders.length,
        delivered: deliveredCount,
        revenue: Math.round(
          dayOrders
            .filter((o) => o.orderStatus !== 'cancelled')
            .reduce((s, o) => s + o.totalAmount, 0)
        ),
      };
    });
  }, [orders]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; orders: number; spend: number }>();
    for (const o of orders) {
      const cur = map.get(o.userId) || { name: o.customerName || 'Customer', orders: 0, spend: 0 };
      cur.orders += 1;
      cur.spend += o.totalAmount;
      map.set(o.userId, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 5);
  }, [orders]);

  const activeCouponsCount = useMemo(
    () => coupons.filter((c) => c.active).length,
    [coupons]
  );

  // CSV Export for Products
  const handleExportProductsCsv = () => {
    const headers = ['id', 'sku', 'name', 'brand', 'categoryId', 'mrp', 'price', 'gstRate', 'stock'];
    const rows = products.map((p) =>
      headers.map((h) => `"${String((p as unknown as Record<string, unknown>)[h] ?? '').replace(/"/g, '""')}"`).join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexora-products.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // CSV Import for Products
  const handleImportProductsCsv = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) return;
      const imported: Product[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        if (cols.length < 9) continue;
        const p: Product = {
          id: cols[0] || `nx-csv-${Date.now()}-${i}`,
          sku: cols[1] || `SKU-${i}`,
          name: cols[2] || 'Imported Item',
          brand: cols[3] || 'NEXORA',
          categoryId: cols[4] || 'fashion',
          subcategory: 'Imported',
          description: 'Imported via bulk CSV upload.',
          mrp: Number(cols[5]) || 1999,
          price: Number(cols[6]) || 1499,
          gstRate: Number(cols[7]) || 18,
          stock: Number(cols[8]) || 10,
          images: [],
          sizes: ['Standard'],
          colors: [{ name: 'Obsidian', hex: '#0B0B0C' }],
          specs: [],
          rating: 4.5,
          reviewCount: 0,
          tags: ['new'],
          active: true,
        };
        imported.push(p);
        try { await adminSaveProduct(p); } catch { /* cache locally */ }
      }
      if (imported.length > 0) {
        onUpdateProducts([...imported, ...products]);
        onNotify(`Imported ${imported.length} products from CSV.`);
      }
    };
    reader.readAsText(file);
  };

  // Update Order Status + push real notification
  const handleOrderUpdate = async (
    order: Order,
    nextStatus: OrderStatus,
    trackingId?: string,
    courierName?: string
  ) => {
    const updated: Order = {
      ...order,
      orderStatus: nextStatus,
      trackingId: trackingId !== undefined ? trackingId : order.trackingId,
      courierName: courierName !== undefined ? courierName : order.courierName,
      timeline: [
        ...order.timeline,
        {
          status: nextStatus,
          label: nextStatus.replace(/_/g, ' '),
          timestamp: new Date().toISOString(),
          note: trackingId ? `Tracking ID ${trackingId} (${courierName || 'Courier'})` : 'Updated by Admin.',
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    setOrders((prev) => prev.map((o) => (o.orderId === order.orderId ? updated : o)));
    try {
      await adminUpdateOrder(updated);
      await adminCreateNotification({
        id: `ntf-${Date.now()}`,
        userId: order.userId,
        orderId: order.orderId,
        title: `Order ${order.orderId} updated`,
        message: `Status changed to ${nextStatus.replace(/_/g, ' ')}.`,
        type: nextStatus === 'delivered' ? 'delivery' : nextStatus === 'shipped' ? 'shipping' : nextStatus === 'cancelled' ? 'cancellation' : 'order',
        read: false,
        createdAt: new Date().toISOString(),
      });
    } catch {
      // handled gracefully
    }
    onNotify(`Order ${order.orderId} updated to ${nextStatus.replace(/_/g, ' ')}.`);
  };

  // Verify / Reject / Refund Manual UPI Payment
  const handlePaymentDecision = async (
    pay: PaymentRecord,
    decision: 'verified' | 'rejected' | 'refunded'
  ) => {
    const updatedPay: PaymentRecord = { ...pay, status: decision, updatedAt: new Date().toISOString() };
    setPayments((prev) => prev.map((p) => (p.paymentId === pay.paymentId ? updatedPay : p)));
    try {
      await adminUpdatePayment(updatedPay);
      const ord = orders.find((o) => o.orderId === pay.orderId);
      if (ord) {
        const updatedOrder: Order = {
          ...ord,
          paymentStatus: decision,
          orderStatus: decision === 'verified' && ord.orderStatus === 'placed' ? 'confirmed' : ord.orderStatus,
          updatedAt: new Date().toISOString(),
        };
        await adminUpdateOrder(updatedOrder);
        setOrders((prev) => prev.map((o) => (o.orderId === ord.orderId ? updatedOrder : o)));
      }
      await adminCreateNotification({
        id: `ntf-${Date.now()}`,
        userId: pay.userId,
        orderId: pay.orderId,
        title: `Payment ${decision}`,
        message: `Your payment for order ${pay.orderId} has been marked ${decision}.`,
        type: decision === 'refunded' ? 'refund' : 'payment',
        read: false,
        createdAt: new Date().toISOString(),
      });
    } catch {
      // graceful fallback
    }
    onNotify(`Payment ${pay.orderId} marked ${decision}.`);
  };

  if (checkingAuth) {
    return <div className="p-16 text-center text-sm text-[#6E6C66]">Verifying admin security state...</div>;
  }

  // Gate 1: Login or One-Time First-Run Setup
  if (!session) {
    return (
      <div className="min-h-[80vh] bg-[#0B0B0C] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#C6A769]/60 p-8 space-y-6">
          <div className="text-center">
            <NexoraLogo variant="dark" />
            <h1 className="mt-4 font-display text-3xl font-semibold text-[#0B0B0C]">
              {needsSetup ? 'Initialize Admin Account' : 'Admin Console Sign-In'}
            </h1>
            <p className="text-xs text-[#6E6C66] mt-1">
              {needsSetup
                ? 'One-time secure setup: credentials are hashed with scrypt on the server and locked after creation.'
                : 'Authorized NEXORA administrators only. Sessions expire automatically after 2 hours.'}
            </p>
          </div>

          <button
            onClick={() => void handleGoogleOwnerLogin()}
            disabled={authBusy}
            className="w-full h-11 border border-[#D8D3C8] hover:border-[#0B0B0C] flex items-center justify-center gap-2 text-xs font-semibold text-[#0B0B0C] cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#A68646]" />
            Continue as Verified Owner (Google)
          </button>

          <div className="flex items-center gap-3 text-[11px] text-[#8E8A82]">
            <span className="h-[1px] flex-1 bg-[#E5E1D8]" />
            <span>or admin credentials</span>
            <span className="h-[1px] flex-1 bg-[#E5E1D8]" />
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            <input
              required
              autoComplete="username"
              placeholder="Admin Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full h-11 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]"
            />
            <input
              required
              type="password"
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              placeholder={needsSetup ? 'Set Initial Admin Password' : 'Password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-11 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]"
            />
            {authError && <p className="text-xs text-[#B91C1C]">{authError}</p>}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 bg-[#0B0B0C] text-[#F8F7F4] text-xs font-semibold tracking-wider hover:bg-[#1E1E20] cursor-pointer"
            >
              {authBusy ? 'Verifying...' : needsSetup ? 'Claim & Secure Admin Account' : 'Sign In to Dashboard'}
            </button>
          </form>

          <button
            onClick={onExitStore}
            className="w-full text-center text-xs text-[#6E6C66] hover:text-[#0B0B0C] cursor-pointer"
          >
            Return to NEXORA Storefront
          </button>
        </div>
      </div>
    );
  }

  // Gate 2: Mandatory Password Change after Initial Login
  if (session.mustChangePassword) {
    return (
      <div className="min-h-[80vh] bg-[#0B0B0C] flex items-center justify-center p-4">
        <form onSubmit={handleForceChangePassword} className="w-full max-w-md bg-white border border-[#C6A769] p-8 space-y-4">
          <h1 className="font-display text-3xl font-semibold text-[#0B0B0C]">Change Initial Password</h1>
          <p className="text-xs text-[#57544E]">
            For security, you must replace the initial administrator password before accessing the NEXORA Admin Dashboard.
          </p>
          <input required type="password" placeholder="Current Initial Password" value={curPass} onChange={(e) => setCurPass(e.target.value)} className="w-full h-11 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]" />
          <input required minLength={6} type="password" placeholder="New Strong Password (min 6 chars)" value={newPass} onChange={(e) => setNewPass(e.target.value)} className="w-full h-11 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]" />
          {authError && <p className="text-xs text-[#B91C1C]">{authError}</p>}
          <button type="submit" disabled={authBusy} className="w-full h-11 bg-[#0B0B0C] text-white text-xs font-semibold tracking-wider cursor-pointer">
            Update Password & Enter
          </button>
        </form>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'overview', label: 'Dashboard', icon: BarChart3 },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'categories', label: 'Categories', icon: FolderTree },
    { id: 'orders', label: 'Orders', icon: ShoppingCart },
    { id: 'payments', label: 'UPI QR & Payments', icon: QrCode },
    { id: 'coupons', label: 'Coupons', icon: Tag },
    { id: 'settings', label: 'GST & Shipping', icon: Settings },
    { id: 'emails', label: 'Email Templates', icon: Mail },
    { id: 'backup', label: 'APK & Drive Backup', icon: CloudUpload },
  ];

  const filteredOrders = orders.filter((o) => {
    const q = orderSearch.toLowerCase();
    const matchQ = !q || o.orderId.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q);
    const matchS = orderStatusFilter === 'all' || o.orderStatus === orderStatusFilter;
    return matchQ && matchS;
  });

  const pendingOrdersCount = orders.filter(
    (o) => o.orderStatus === 'placed' || o.orderStatus === 'confirmed'
  ).length;
  const statusPillClass = (st: OrderStatus) => {
    if (st === 'delivered') return 'bg-[#DCFCE7] text-[#15803D]';
    if (st === 'cancelled' || st === 'returned') return 'bg-[#FEE2E2] text-[#B91C1C]';
    if (st === 'shipped' || st === 'out_for_delivery') return 'bg-[#F3E8FF] text-[#7E22CE]';
    if (st === 'packed') return 'bg-[#FCE7F3] text-[#BE185D]';
    return 'bg-[#DBEAFE] text-[#1D4ED8]';
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col lg:flex-row text-[#111827]">
      {/* Left White Sidebar matching Reference #4 (fresh ora) */}
      <aside className="lg:w-60 bg-white border-r border-[#EAECF0] flex flex-col shrink-0">
        <div className="px-5 h-16 border-b border-[#F2F4F7] flex items-center justify-between">
          <NexoraLogo variant="admin" />
        </div>
        <nav className="flex lg:flex-col overflow-x-auto no-scrollbar p-2.5 lg:p-3 gap-1 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#00B87C] text-white shadow-[0_6px_14px_rgba(0,184,124,0.28)]'
                    : 'text-[#667085] hover:bg-[#F2F4F7] hover:text-[#111827]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="hidden lg:block p-4 border-t border-[#F2F4F7] space-y-2 text-[11px]">
          <button
            onClick={() => { setSession(null); onExitStore(); }}
            className="w-full rounded-xl flex items-center justify-center gap-2 border border-[#EAECF0] py-2 text-[#475467] font-semibold hover:bg-[#F9FAFB] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top White Search Header Bar matching Reference #4 */}
        <header className="h-16 bg-white border-b border-[#EAECF0] px-4 md:px-7 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search anything..."
              className="w-full h-9 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] pl-9 pr-3 text-xs text-[#111827] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#00B87C]"
            />
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setTab('backup')}
              title="Google Drive Backup"
              className="w-9 h-9 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#475467] cursor-pointer"
            >
              <CloudUpload className="w-4 h-4 text-[#00B87C]" />
            </button>
            <button
              onClick={() => setTab('orders')}
              title="Order Notifications"
              className="w-9 h-9 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#475467] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2.5 pl-2 border-l border-[#EAECF0]">
              <span className="w-8 h-8 rounded-full bg-[#00B87C] text-white font-bold text-xs flex items-center justify-center">
                {(session.username[0] || 'A').toUpperCase()}
              </span>
              <div className="leading-tight">
                <p className="text-xs font-bold text-[#111827] max-w-[120px] truncate">{session.username}</p>
                <p className="text-[10px] text-[#667085]">Store Admin</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-4 md:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl md:text-2xl font-bold text-[#101828]">
              {tab === 'overview' ? 'Ecommerce Dashboard' : navItems.find((n) => n.id === tab)?.label}
            </h1>
            <div className="flex items-center gap-2">
              <button
                onClick={async () => {
                  try {
                    await seedInitialCatalogToFirestore();
                    onNotify('Synced all 17 categories, products, coupons & settings to Firestore.');
                  } catch {
                    onNotify('Catalog sync requires verified owner admin auth in Firestore.');
                  }
                }}
                className="rounded-lg border border-[#EAECF0] bg-white px-3 py-1.5 text-xs font-semibold text-[#344054] hover:border-[#00B87C] cursor-pointer"
              >
                Sync Catalog
              </button>
              <button
                onClick={() => setTab('backup')}
                className="rounded-lg bg-[#00B87C] hover:bg-[#009F6B] text-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Save to Drive
              </button>
            </div>
          </div>

          {/* OVERVIEW matching Reference #4 (fresh ora) */}
          {tab === 'overview' && (
            <div className="space-y-5">
              {/* 5 KPI Cards Row */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
                {[
                  { label: 'Pending Orders', val: String(pendingOrdersCount), icon: ShoppingCart, tint: 'bg-[#E6F9F2] text-[#00B87C]' },
                  { label: 'Total Products', val: String(products.length), icon: Package, tint: 'bg-[#E8F3FF] text-[#3B82F6]' },
                  { label: 'Total SKUs', val: String(products.reduce((s, p) => s + Math.max(1, p.sizes.length), 0)), icon: Layers, tint: 'bg-[#FFF3E6] text-[#F59E0B]' },
                  { label: 'Total Customers', val: String(metrics.customers), icon: Users, tint: 'bg-[#F3E8FF] text-[#A855F7]' },
                  { label: 'Active Coupon', val: String(activeCouponsCount), icon: Ticket, tint: 'bg-[#EBF2FF] text-[#4F46E5]' },
                ].map((kpi) => {
                  const KIcon = kpi.icon;
                  return (
                    <div key={kpi.label} className="bg-white rounded-2xl border border-[#EAECF0] p-4 shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${kpi.tint}`}>
                            <KIcon className="w-3.5 h-3.5" />
                          </span>
                          <p className="text-[11px] font-medium text-[#667085] truncate">{kpi.label}</p>
                        </div>
                        <MoreHorizontal className="w-3.5 h-3.5 text-[#98A2B3] shrink-0" />
                      </div>
                      <p className="mt-3 text-2xl font-extrabold text-[#101828] tabular-nums">{kpi.val}</p>
                    </div>
                  );
                })}
              </div>

              {/* Main 3-Column Row: Order Summary + Top Products + Recent Activity */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-6 bg-white rounded-2xl border border-[#EAECF0] p-5 shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h3 className="text-sm font-bold text-[#101828]">Order Summary</h3>
                    <div className="flex items-center gap-3 text-[11px] text-[#667085]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#3B82F6]" /> Received
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#10B981]" /> Delivered
                      </span>
                      <span className="rounded-lg border border-[#EAECF0] px-2 py-0.5 text-[10px] font-semibold">
                        This Week
                      </span>
                    </div>
                  </div>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartSeries}>
                        <defs>
                          <linearGradient id="nxBlue" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.01} />
                          </linearGradient>
                          <linearGradient id="nxGreen" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F2F4F7" vertical={false} />
                        <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#98A2B3' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#98A2B3' }} axisLine={false} tickLine={false} allowDecimals={false} />
                        <Tooltip />
                        <Area type="monotone" dataKey="received" name="Received" stroke="#3B82F6" fill="url(#nxBlue)" strokeWidth={2} />
                        <Area type="monotone" dataKey="delivered" name="Delivered" stroke="#10B981" fill="url(#nxGreen)" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Top Products */}
                <div className="xl:col-span-3 bg-white rounded-2xl border border-[#EAECF0] p-5 shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                  <h3 className="text-sm font-bold text-[#101828] mb-3.5">Top Products</h3>
                  <div className="space-y-3">
                    {products.slice(0, 5).map((p) => (
                      <div key={p.id} className="flex items-center gap-2.5">
                        <SmartImage src={p.images[0]} alt={p.name} className="w-9 h-9 rounded-lg object-cover shrink-0 border border-[#EAECF0]" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-[#101828] truncate">{p.name}</p>
                          <p className="text-[10px] font-mono text-[#98A2B3] truncate">{p.sku}</p>
                        </div>
                        <span className="rounded-md bg-[#F2F6FC] px-2 py-0.5 text-[10px] font-bold text-[#344054] tabular-nums shrink-0">
                          {formatINR(p.price)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Activity */}
                <div className="xl:col-span-3 bg-white rounded-2xl border border-[#EAECF0] p-5 shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                  <h3 className="text-sm font-bold text-[#101828] mb-3.5">Recent Activity</h3>
                  <div className="space-y-3">
                    {orders.length === 0 ? (
                      <p className="text-xs text-[#98A2B3] py-6 text-center">No recent activity yet.</p>
                    ) : (
                      orders.slice(0, 5).map((o) => (
                        <div key={`act-${o.orderId}`} className="flex items-start gap-2.5">
                          <span className="w-7 h-7 rounded-lg bg-[#E8F3FF] text-[#3B82F6] flex items-center justify-center shrink-0 mt-0.5">
                            <ShoppingCart className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-[#101828] truncate">
                              Order placed by {o.customerName}
                            </p>
                            <p className="text-[10px] text-[#98A2B3] truncate">
                              {o.orderId} · {formatShortDate(o.createdAt)}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom 2-Column Row: Top Customers + Recent Orders */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-4 bg-white rounded-2xl border border-[#EAECF0] p-5 shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                  <h3 className="text-sm font-bold text-[#101828] mb-3.5">Top Customers</h3>
                  <div className="space-y-3">
                    {topCustomers.length === 0 ? (
                      <p className="text-xs text-[#98A2B3] py-6 text-center">No customers yet.</p>
                    ) : (
                      topCustomers.map((c, idx) => (
                        <div key={`${c.name}-${idx}`} className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-full bg-[#E6F9F2] text-[#00B87C] text-xs font-bold flex items-center justify-center shrink-0">
                              {(c.name[0] || 'C').toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#101828] truncate">{c.name}</p>
                              <p className="text-[10px] text-[#98A2B3]">{c.orders} order(s)</p>
                            </div>
                          </div>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                              c.orders >= 5
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : c.orders >= 2
                                  ? 'bg-[#DCFCE7] text-[#15803D]'
                                  : 'bg-[#DBEAFE] text-[#1D4ED8]'
                            }`}
                          >
                            {c.orders >= 5 ? 'VIP' : c.orders >= 2 ? 'Regular' : 'New'}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="xl:col-span-8 bg-white rounded-2xl border border-[#EAECF0] overflow-hidden shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                  <div className="px-5 py-4 border-b border-[#F2F4F7] flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#101828]">Recent Orders</h3>
                    <span className="text-xs font-bold text-[#00B87C] tabular-nums">
                      Revenue: {formatINR(metrics.totalRevenue)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F9FAFB] text-[#667085] text-left">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Order</th>
                          <th className="px-4 py-2.5 font-semibold">Customer</th>
                          <th className="px-4 py-2.5 font-semibold">Items</th>
                          <th className="px-4 py-2.5 font-semibold text-right">Total</th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F2F4F7]">
                        {orders.length === 0 ? (
                          <tr><td colSpan={5} className="p-8 text-center text-[#98A2B3]">No live orders recorded yet.</td></tr>
                        ) : orders.slice(0, 6).map((o) => (
                          <tr key={o.orderId} className="hover:bg-[#F9FAFB]">
                            <td className="px-4 py-3 font-mono font-semibold text-[#101828]">{o.orderId}</td>
                            <td className="px-4 py-3 text-[#344054]">{o.customerName}</td>
                            <td className="px-4 py-3 tabular-nums text-[#667085]">{o.items.reduce((s, i) => s + i.quantity, 0)}</td>
                            <td className="px-4 py-3 text-right font-bold tabular-nums text-[#101828]">{formatINR(o.totalAmount)}</td>
                            <td className="px-4 py-3">
                              <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${statusPillClass(o.orderStatus)}`}>
                                {o.orderStatus.replace(/_/g, ' ')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Revenue Bar Chart */}
              <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 shadow-[0_1px_4px_rgba(16,24,40,0.03)]">
                <h3 className="text-sm font-bold text-[#101828] mb-4">Weekly Revenue (INR ₹)</h3>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F2F4F7" vertical={false} />
                      <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#98A2B3' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#98A2B3' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="revenue" fill="#00B87C" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

        {/* PRODUCTS */}
        {tab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  setEditingProduct({
                    id: `nx-${Date.now()}`,
                    sku: `NXR-${String(Date.now()).slice(-4)}`,
                    name: '',
                    brand: 'NEXORA',
                    categoryId: categories[0]?.id || 'fashion',
                    subcategory: '',
                    description: '',
                    mrp: 4999,
                    price: 3999,
                    gstRate: settings.defaultGstRate,
                    stock: 20,
                    images: [''],
                    sizes: ['Standard'],
                    colors: [{ name: 'Obsidian', hex: '#0B0B0C' }],
                    specs: [],
                    rating: 5.0,
                    reviewCount: 0,
                    tags: ['new'],
                    active: true,
                  });
                  setProdModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 bg-[#0B0B0C] text-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#C6A769]" />
                Add Product
              </button>
              <button
                onClick={handleExportProductsCsv}
                className="border border-[#D8D3C8] bg-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Export CSV
              </button>
              <label className="border border-[#D8D3C8] bg-white px-4 py-2 text-xs font-semibold cursor-pointer">
                Import CSV
                <input type="file" accept=".csv" className="hidden" onChange={(e) => handleImportProductsCsv(e.target.files?.[0])} />
              </label>
            </div>

            <div className="bg-white border border-[#E5E1D8] overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8F7F4] border-b border-[#E5E1D8] text-left text-[#6E6C66]">
                  <tr>
                    <th className="p-3">Product</th>
                    <th className="p-3">SKU</th>
                    <th className="p-3 text-right">Price</th>
                    <th className="p-3 text-right">Stock</th>
                    <th className="p-3 text-right">GST</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6]">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3 flex items-center gap-3">
                        <SmartImage src={p.images[0]} alt={p.name} className="w-10 h-10 object-cover border border-[#E5E1D8]" />
                        <div>
                          <p className="font-semibold text-[#0B0B0C]">{p.name}</p>
                          <p className="text-[#6E6C66]">{p.brand}</p>
                        </div>
                      </td>
                      <td className="p-3 font-mono">{p.sku}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{formatINR(p.price)}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{p.stock}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{p.gstRate}%</td>
                      <td className="p-3 text-right space-x-3 whitespace-nowrap">
                        <button
                          onClick={() => { setEditingProduct(p); setProdModalOpen(true); }}
                          className="text-[#A68646] font-medium cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          onClick={async () => {
                            try { await adminDeleteProduct(p.id); } catch { /* ignore */ }
                            onUpdateProducts(products.filter((item) => item.id !== p.id));
                            onNotify(`Deleted ${p.name}`);
                          }}
                          className="text-[#B91C1C] font-medium cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* CATEGORIES */}
        {tab === 'categories' && (
          <div className="space-y-4">
            <form
              className="bg-white border border-[#E5E1D8] p-4 grid grid-cols-1 md:grid-cols-4 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatName.trim()) return;
                const slug = newCatName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                const cat: Category = {
                  id: slug.slice(0, 40),
                  name: newCatName.trim(),
                  nameBn: newCatBn.trim() || newCatName.trim(),
                  nameHi: newCatHi.trim() || newCatName.trim(),
                  slug,
                  description: 'Marketplace category',
                  iconKey: 'tag',
                  subcategories: [],
                  sortOrder: categories.length + 1,
                  active: true,
                };
                try { await adminSaveCategory(cat); } catch { /* cache locally */ }
                onUpdateCategories([...categories, cat]);
                setNewCatName(''); setNewCatBn(''); setNewCatHi('');
                onNotify(`Added category ${cat.name}`);
              }}
            >
              <input required placeholder="Category Name (EN)" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="h-10 px-3 text-xs border border-[#D8D3C8]" />
              <input placeholder="বাংলা নাম (Optional)" value={newCatBn} onChange={(e) => setNewCatBn(e.target.value)} className="h-10 px-3 text-xs border border-[#D8D3C8]" />
              <input placeholder="हिन्दी नाम (Optional)" value={newCatHi} onChange={(e) => setNewCatHi(e.target.value)} className="h-10 px-3 text-xs border border-[#D8D3C8]" />
              <button type="submit" className="h-10 bg-[#0B0B0C] text-white text-xs font-semibold cursor-pointer">Add Category</button>
            </form>
            <div className="bg-white border border-[#E5E1D8] divide-y divide-[#F0EDE6]">
              {categories.map((cat) => (
                <div key={cat.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#0B0B0C]">{cat.sortOrder}. {cat.name}</p>
                    <p className="text-[#6E6C66]">{cat.nameBn} · {cat.nameHi}</p>
                  </div>
                  <button
                    onClick={async () => {
                      try { await adminDeleteCategory(cat.id); } catch { /* ignore */ }
                      onUpdateCategories(categories.filter((c) => c.id !== cat.id));
                    }}
                    className="text-[#8E8A82] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ORDERS */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <input
                placeholder="Search Order ID or Customer..."
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                className="h-10 px-3 text-xs border border-[#D8D3C8] bg-white w-64"
              />
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="h-10 px-3 text-xs border border-[#D8D3C8] bg-white"
              >
                <option value="all">All Statuses</option>
                {ORDER_STATUS_SEQUENCE.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="space-y-3">
              {filteredOrders.length === 0 ? (
                <div className="bg-white border border-[#E5E1D8] p-10 text-center text-xs text-[#6E6C66]">
                  No orders matched your filter.
                </div>
              ) : filteredOrders.map((ord) => (
                <div key={ord.orderId} className="bg-white border border-[#E5E1D8] p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EDE6] pb-3">
                    <div>
                      <span className="font-mono font-semibold text-[#0B0B0C]">{ord.orderId}</span>
                      <span className="mx-2 text-[#C8C3B8]">·</span>
                      <span>{ord.customerName} ({ord.customerPhone})</span>
                    </div>
                    <span className="font-mono font-semibold text-sm tabular-nums">{formatINR(ord.totalAmount)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={ord.orderStatus}
                      onChange={(e) => void handleOrderUpdate(ord, e.target.value as OrderStatus)}
                      className="h-9 px-2.5 border border-[#D8D3C8] bg-[#F8F7F4]"
                    >
                      {ORDER_STATUS_SEQUENCE.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      <option value="cancelled">Cancelled</option>
                      <option value="returned">Returned</option>
                    </select>
                    <input
                      placeholder="Courier Name (e.g. Delhivery)"
                      defaultValue={ord.courierName || ''}
                      onBlur={(e) => {
                        if (e.target.value !== (ord.courierName || '')) {
                          void handleOrderUpdate(ord, ord.orderStatus, ord.trackingId, e.target.value);
                        }
                      }}
                      className="h-9 px-2.5 border border-[#D8D3C8] bg-[#F8F7F4]"
                    />
                    <input
                      placeholder="Tracking Number"
                      defaultValue={ord.trackingId || ''}
                      onBlur={(e) => {
                        if (e.target.value !== (ord.trackingId || '')) {
                          void handleOrderUpdate(ord, ord.orderStatus, e.target.value, ord.courierName);
                        }
                      }}
                      className="h-9 px-2.5 font-mono border border-[#D8D3C8] bg-[#F8F7F4]"
                    />
                    <span className="text-[#6E6C66]">Payment: <strong className="capitalize">{ord.paymentStatus.replace(/_/g, ' ')}</strong></span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MANUAL UPI QR & PAYMENTS */}
        {tab === 'payments' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E1D8] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0B0B0C]">Personal UPI QR Payment Settings</h2>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSettings.manualUpiEnabled}
                    onChange={(e) => setDraftSettings({ ...draftSettings, manualUpiEnabled: e.target.checked })}
                  />
                  Enable Manual UPI QR at Checkout
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <input
                  placeholder="Merchant / Personal UPI ID"
                  value={draftSettings.upiId}
                  onChange={(e) => setDraftSettings({ ...draftSettings, upiId: e.target.value })}
                  className="h-10 px-3 text-sm font-mono border border-[#D8D3C8] bg-[#F8F7F4]"
                />
                <input
                  placeholder="Payee Display Name"
                  value={draftSettings.upiDisplayName}
                  onChange={(e) => setDraftSettings({ ...draftSettings, upiDisplayName: e.target.value })}
                  className="h-10 px-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4]"
                />
                <textarea
                  rows={3}
                  placeholder="Customer Payment Instructions"
                  value={draftSettings.upiInstructions}
                  onChange={(e) => setDraftSettings({ ...draftSettings, upiInstructions: e.target.value })}
                  className="md:col-span-2 p-3 text-xs border border-[#D8D3C8] bg-[#F8F7F4]"
                />
                <label className="md:col-span-2 border border-dashed border-[#C6A769] p-3 text-xs text-center cursor-pointer hover:bg-[#FAF8F3]">
                  Upload Custom UPI QR Image (Leave blank to auto-generate dynamic exact-amount UPI QR)
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => setDraftSettings({ ...draftSettings, upiQrImageUrl: String(reader.result || '') });
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
              </div>
              <button
                onClick={async () => {
                  onUpdateSettings(draftSettings);
                  try { await adminSaveSettings(draftSettings); } catch { /* local cache */ }
                  onNotify('UPI QR Payment Settings saved.');
                }}
                className="bg-[#0B0B0C] text-white px-5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                Save UPI Settings
              </button>
            </div>

            <div className="bg-white border border-[#E5E1D8] overflow-x-auto">
              <div className="px-5 py-4 border-b border-[#E5E1D8] text-sm font-semibold">Payment Verification Queue</div>
              <table className="w-full text-xs">
                <thead className="bg-[#F8F7F4] text-left text-[#6E6C66]">
                  <tr>
                    <th className="p-3">Order</th>
                    <th className="p-3">UTR / Reference</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6]">
                  {payments.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-[#6E6C66]">No payment submissions awaiting verification.</td></tr>
                  ) : payments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="p-3 font-mono">{p.orderId}</td>
                      <td className="p-3 font-mono">{p.upiRefNumber || '—'}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{formatINR(p.amount)}</td>
                      <td className="p-3 capitalize font-medium text-[#A68646]">{p.status.replace(/_/g, ' ')}</td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        <button onClick={() => void handlePaymentDecision(p, 'verified')} className="text-[#166534] font-semibold cursor-pointer">Verify</button>
                        <button onClick={() => void handlePaymentDecision(p, 'rejected')} className="text-[#B91C1C] font-semibold cursor-pointer">Reject</button>
                        <button onClick={() => void handlePaymentDecision(p, 'refunded')} className="text-[#57544E] font-semibold cursor-pointer">Refund</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* COUPONS */}
        {tab === 'coupons' && (
          <div className="space-y-4">
            <form
              className="bg-white border border-[#E5E1D8] p-4 flex flex-wrap gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCouponCode.trim()) return;
                const c: Coupon = {
                  code: newCouponCode.trim().toUpperCase(),
                  discountType: 'percent',
                  discountValue: Number(newCouponVal) || 10,
                  minOrderAmount: 1500,
                  description: `${newCouponVal}% off orders above ₹1,500`,
                  active: true,
                };
                try { await adminSaveCoupon(c); } catch { /* ignore */ }
                onUpdateCoupons([c, ...coupons.filter((x) => x.code !== c.code)]);
                setNewCouponCode('');
                onNotify(`Coupon ${c.code} created.`);
              }}
            >
              <input required placeholder="CODE (e.g. DIWALI20)" value={newCouponCode} onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())} className="h-10 px-3 text-xs font-mono border border-[#D8D3C8]" />
              <input required type="number" min={1} max={75} value={newCouponVal} onChange={(e) => setNewCouponVal(e.target.value)} className="h-10 px-3 w-28 text-xs font-mono border border-[#D8D3C8]" />
              <button type="submit" className="h-10 px-5 bg-[#0B0B0C] text-white text-xs font-semibold cursor-pointer">Create % Coupon</button>
            </form>
            <div className="bg-white border border-[#E5E1D8] divide-y divide-[#F0EDE6]">
              {coupons.map((c) => (
                <div key={c.code} className="p-4 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-mono font-semibold text-[#0B0B0C]">{c.code}</p>
                    <p className="text-[#6E6C66]">{c.description}</p>
                  </div>
                  <span className="text-[#166534] font-medium">{c.active ? 'Active' : 'Paused'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* GST & SHIPPING SETTINGS */}
        {tab === 'settings' && (
          <div className="bg-white border border-[#E5E1D8] p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#0B0B0C]">Indian GST, Shipping & Branding Configuration</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1">
                <span className="text-[#6E6C66]">Legal Seller Name</span>
                <input value={draftSettings.sellerName} onChange={(e) => setDraftSettings({ ...draftSettings, sellerName: e.target.value })} className="w-full h-10 px-3 border border-[#D8D3C8] bg-[#F8F7F4]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#6E6C66]">GSTIN</span>
                <input value={draftSettings.sellerGstin} onChange={(e) => setDraftSettings({ ...draftSettings, sellerGstin: e.target.value })} className="w-full h-10 px-3 font-mono border border-[#D8D3C8] bg-[#F8F7F4]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#6E6C66]">Seller Origin State (Determines CGST+SGST vs IGST)</span>
                <select value={draftSettings.sellerState} onChange={(e) => setDraftSettings({ ...draftSettings, sellerState: e.target.value })} className="w-full h-10 px-3 border border-[#D8D3C8] bg-[#F8F7F4]">
                  {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#6E6C66]">Default GST Rate (%)</span>
                <input type="number" min={0} max={28} value={draftSettings.defaultGstRate} onChange={(e) => setDraftSettings({ ...draftSettings, defaultGstRate: Number(e.target.value) })} className="w-full h-10 px-3 font-mono border border-[#D8D3C8] bg-[#F8F7F4]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#6E6C66]">Standard Shipping Charge (₹)</span>
                <input type="number" min={0} value={draftSettings.shippingCharge} onChange={(e) => setDraftSettings({ ...draftSettings, shippingCharge: Number(e.target.value) })} className="w-full h-10 px-3 font-mono border border-[#D8D3C8] bg-[#F8F7F4]" />
              </label>
              <label className="space-y-1">
                <span className="text-[#6E6C66]">Free Shipping Threshold (₹)</span>
                <input type="number" min={0} value={draftSettings.freeShippingThreshold} onChange={(e) => setDraftSettings({ ...draftSettings, freeShippingThreshold: Number(e.target.value) })} className="w-full h-10 px-3 font-mono border border-[#D8D3C8] bg-[#F8F7F4]" />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={draftSettings.gstInclusive} onChange={(e) => setDraftSettings({ ...draftSettings, gstInclusive: e.target.checked })} />
              Prices are GST Inclusive
            </label>
            <div>
              <button
                onClick={async () => {
                  onUpdateSettings(draftSettings);
                  try { await adminSaveSettings(draftSettings); } catch { /* cached locally */ }
                  onNotify('GST & Shipping configuration saved.');
                }}
                className="bg-[#0B0B0C] text-white px-6 py-2.5 text-xs font-semibold cursor-pointer"
              >
                Save Configuration
              </button>
            </div>
          </div>
        )}

        {/* BRANDED EMAIL TEMPLATES */}
        {tab === 'emails' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 bg-white border border-[#E5E1D8] divide-y divide-[#F0EDE6]">
              {emailTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => setPreviewEmail(tpl.id)}
                  className={`w-full p-4 text-left text-xs cursor-pointer ${previewEmail === tpl.id ? 'bg-[#FAF8F3] font-semibold text-[#0B0B0C]' : 'text-[#57544E]'}`}
                >
                  <p>{tpl.name}</p>
                  <p className="text-[11px] text-[#8E8A82] mt-0.5">{tpl.subject}</p>
                </button>
              ))}
            </div>
            <div className="lg:col-span-8 bg-white border border-[#E5E1D8] p-2 min-h-[420px]">
              <iframe
                title="NEXORA Email Template Preview"
                srcDoc={emailTemplates.find((e) => e.id === previewEmail)?.html || ''}
                className="w-full h-[400px] border-0"
              />
            </div>
          </div>
        )}

        {/* APK HOSTING & GOOGLE DRIVE BACKUP */}
        {tab === 'backup' && (
          <div className="space-y-5">
            <AdminApkManager
              lang={lang}
              adminToken={session.token}
              adminUsername={session.username}
              onNotify={onNotify}
            />
            <DriveBackupSection adminToken={session.token} onNotify={onNotify} />
          </div>
        )}
        </main>
      </div>

      {/* Product Editor Modal */}
      {prodModalOpen && editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            className="w-full max-w-xl bg-white border border-[#E5E1D8] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onSubmit={async (e) => {
              e.preventDefault();
              try { await adminSaveProduct(editingProduct); } catch { /* cached locally */ }
              const exists = products.some((p) => p.id === editingProduct.id);
              onUpdateProducts(
                exists
                  ? products.map((p) => (p.id === editingProduct.id ? editingProduct : p))
                  : [editingProduct, ...products]
              );
              setProdModalOpen(false);
              onNotify(`Saved ${editingProduct.name}`);
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold">Edit Product</h3>
              <button type="button" onClick={() => setProdModalOpen(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input required placeholder="Product Name" value={editingProduct.name} onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })} className="sm:col-span-2 h-10 px-3 border border-[#D8D3C8]" />
              <input required placeholder="Brand" value={editingProduct.brand} onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })} className="h-10 px-3 border border-[#D8D3C8]" />
              <input required placeholder="SKU" value={editingProduct.sku} onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })} className="h-10 px-3 font-mono border border-[#D8D3C8]" />
              <select value={editingProduct.categoryId} onChange={(e) => setEditingProduct({ ...editingProduct, categoryId: e.target.value })} className="h-10 px-3 border border-[#D8D3C8]">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input type="number" required placeholder="Stock" value={editingProduct.stock} onChange={(e) => setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })} className="h-10 px-3 font-mono border border-[#D8D3C8]" />
              <input type="number" required placeholder="MRP (₹)" value={editingProduct.mrp} onChange={(e) => setEditingProduct({ ...editingProduct, mrp: Number(e.target.value) })} className="h-10 px-3 font-mono border border-[#D8D3C8]" />
              <input type="number" required placeholder="Selling Price (₹)" value={editingProduct.price} onChange={(e) => setEditingProduct({ ...editingProduct, price: Number(e.target.value) })} className="h-10 px-3 font-mono border border-[#D8D3C8]" />
              <input placeholder="Image URL" value={editingProduct.images[0] || ''} onChange={(e) => setEditingProduct({ ...editingProduct, images: [e.target.value] })} className="sm:col-span-2 h-10 px-3 border border-[#D8D3C8]" />
              <input placeholder="Product Video URL (optional)" value={editingProduct.videoUrl || ''} onChange={(e) => setEditingProduct({ ...editingProduct, videoUrl: e.target.value })} className="sm:col-span-2 h-10 px-3 border border-[#D8D3C8]" />
              <textarea rows={3} placeholder="Description" value={editingProduct.description} onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })} className="sm:col-span-2 p-3 border border-[#D8D3C8]" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setProdModalOpen(false)} className="px-4 py-2 border border-[#D8D3C8] text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B0B0C] text-white text-xs font-semibold cursor-pointer">Save Product</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
