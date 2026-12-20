import React, { useEffect, useMemo, useState } from 'react';
import {
  Armchair,
  ArrowRight,
  Baby,
  BookOpen,
  Briefcase,
  Droplets,
  Dumbbell,
  Footprints,
  Gamepad2,
  Headphones,
  Laptop,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Truck,
  User as UserIcon,
  Utensils,
  Watch,
} from 'lucide-react';
import {
  Address,
  AppView,
  Banner,
  CartItem,
  Category,
  Coupon,
  Language,
  Order,
  PaymentRecord,
  Product,
  ReturnRequest,
  StoreSettings,
  UserNotification,
} from './types';
import {
  DEFAULT_STORE_SETTINGS,
  HERO_CAMPAIGN_IMAGE,
  INITIAL_BANNERS,
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_PRODUCTS,
} from './data/catalog';
import { t } from './lib/i18n';
import { subscribeAuth, User } from './lib/firebase';
import {
  createOrder,
  fetchBanners,
  fetchCategories,
  fetchCoupons,
  fetchProducts,
  fetchStoreSettings,
  getCachedLocal,
  loadAddresses,
  loadCart,
  loadCustomerNotifications,
  loadCustomerPayments,
  loadCustomerReturns,
  loadWishlist,
  persistCart,
  persistWishlist,
  saveUserProfileDoc,
  setCachedLocal,
  subscribeCustomerOrders,
} from './lib/store-data';
import { NexoraLoader, NexoraLogo, SmartImage } from './components/BrandMark';
import { OfflineIndicator } from './components/PWAControls';
import { Header } from './components/Header';
import { ProductCard } from './components/ProductCard';
import { ProductDetailView } from './components/ProductDetailView';
import { CartView, CheckoutView, OrderConfirmedView } from './components/CartAndCheckout';
import { CustomerDashboard } from './components/CustomerDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { ShareAppModal } from './components/ShareAppModal';

const CATEGORY_ICONS: Record<string, React.FC<{ className?: string }>> = {
  shirt: Shirt,
  user: UserIcon,
  sparkles: Sparkles,
  baby: Baby,
  headphones: Headphones,
  smartphone: Smartphone,
  laptop: Laptop,
  utensils: Utensils,
  armchair: Armchair,
  droplets: Droplets,
  watch: Watch,
  footprints: Footprints,
  dumbbell: Dumbbell,
  gamepad: Gamepad2,
  'shopping-bag': ShoppingBag,
  'book-open': BookOpen,
  briefcase: Briefcase,
  tag: Tag,
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6 text-center">
          <div className="max-w-md bg-white border border-[#E5E1D8] p-8 space-y-4">
            <NexoraLogo variant="dark" />
            <h1 className="font-display text-2xl font-semibold">Something went wrong</h1>
            <p className="text-xs text-[#6E6C66]">Please reload to continue shopping with NEXORA.</p>
            <button
              onClick={() => window.location.reload()}
              className="bg-[#0B0B0C] text-white px-6 py-2.5 text-xs font-semibold cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<AppView>('home');
  const [lang, setLang] = useState<Language>(() => getCachedLocal<Language>('lang', 'en'));

  // Catalog & Settings
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [coupons, setCoupons] = useState<Coupon[]>(INITIAL_COUPONS);
  const [banners, setBanners] = useState<Banner[]>(INITIAL_BANNERS);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);

  // Storefront interaction state
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [catalogSort, setCatalogSort] = useState<'featured' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [homeTab, setHomeTab] = useState<'trending' | 'bestseller' | 'new' | 'deal' | 'recent'>('trending');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>(() =>
    getCachedLocal<string[]>('recent', [])
  );

  // Cart & Wishlist
  const [cart, setCart] = useState<CartItem[]>(() => getCachedLocal<CartItem[]>('guest_cart', []));
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => getCachedLocal<string[]>('guest_wish', []));
  const [checkoutCoupon, setCheckoutCoupon] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  // Customer Auth & Realtime data
  const [user, setUser] = useState<User | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);

  // Toast, Share Modal & Newsletter
  const [toast, setToast] = useState<string>('');
  const [shareOpen, setShareOpen] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  // Initial load from Firestore (with seamless offline/initial fallback)
  useEffect(() => {
    let active = true;
    const boot = async () => {
      const [cats, prods, cps, bns, st] = await Promise.all([
        fetchCategories(),
        fetchProducts(),
        fetchCoupons(),
        fetchBanners(),
        fetchStoreSettings(),
      ]);
      if (!active) return;
      setCategories(cats);
      setProducts(prods);
      setCoupons(cps);
      setBanners(bns);
      setSettings(st);
      setLoading(false);
    };
    void boot();
    return () => {
      active = false;
    };
  }, []);

  // Auth listener + real-time customer orders
  useEffect(() => {
    let unsubOrders: (() => void) | undefined;
    const unsubAuth = subscribeAuth((signedIn) => {
      setUser(signedIn);
      if (unsubOrders) {
        unsubOrders();
        unsubOrders = undefined;
      }
      if (signedIn) {
        void saveUserProfileDoc({
          uid: signedIn.uid,
          displayName: signedIn.displayName || signedIn.email?.split('@')[0] || 'Customer',
          email: signedIn.email || '',
          photoURL: signedIn.photoURL || '',
          preferredLanguage: lang,
        });
        void loadCart(signedIn.uid).then((saved) => {
          if (saved.length > 0) setCart(saved);
        });
        void loadWishlist(signedIn.uid).then((saved) => {
          if (saved.length > 0) setWishlistIds(saved);
        });
        void loadAddresses(signedIn.uid).then(setAddresses);
        void loadCustomerPayments(signedIn.uid).then(setPayments);
        void loadCustomerNotifications(signedIn.uid).then(setNotifications);
        void loadCustomerReturns(signedIn.uid).then(setReturns);
        unsubOrders = subscribeCustomerOrders(signedIn.uid, setOrders);
      } else {
        setOrders([]);
        setPayments([]);
        setAddresses([]);
        setNotifications([]);
        setReturns([]);
      }
    });
    return () => {
      unsubAuth();
      if (unsubOrders) unsubOrders();
    };
  }, []);

  const handleNavigate = (target: AppView, catId?: string) => {
    setView(target);
    if (catId) setActiveCategoryId(catId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    setView('product');
    setRecentlyViewed((prev) => {
      const next = [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 8);
      setCachedLocal('recent', next);
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = (
    product: Product,
    qty = 1,
    size = product.sizes[0] || 'Standard',
    color = product.colors[0]?.name || 'Default'
  ) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (i) => i.productId === product.id && i.selectedSize === size && i.selectedColor === color
      );
      let next: CartItem[];
      if (idx >= 0) {
        next = prev.map((item, i) =>
          i === idx ? { ...item, quantity: Math.min(product.stock || 50, item.quantity + qty) } : item
        );
      } else {
        next = [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            brand: product.brand,
            sku: product.sku,
            image: product.images[0] || '',
            price: product.price,
            mrp: product.mrp,
            gstRate: product.gstRate,
            quantity: qty,
            selectedSize: size,
            selectedColor: color,
          },
        ];
      }
      setCachedLocal('guest_cart', next);
      if (user) void persistCart(user.uid, next);
      return next;
    });
    notify(`Added ${product.name} to bag.`);
  };

  const handleToggleWishlist = (productId: string) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(productId);
      const next = exists ? prev.filter((id) => id !== productId) : [productId, ...prev];
      setCachedLocal('guest_wish', next);
      if (user) void persistWishlist(user.uid, next);
      notify(exists ? 'Removed from wishlist.' : 'Saved to wishlist.');
      return next;
    });
  };

  const handleOrderCreated = async (order: Order, payment?: PaymentRecord) => {
    try {
      await createOrder(order, payment);
    } catch {
      // keep confirmation responsive even if offline
    }
    setOrders((prev) => [order, ...prev]);
    if (payment) setPayments((prev) => [payment, ...prev]);
    setConfirmedOrder(order);
    setCart([]);
    setCachedLocal('guest_cart', []);
    if (user) void persistCart(user.uid, []);
    setView('order_confirmed');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const homeProducts = useMemo(() => {
    if (homeTab === 'recent') {
      const list = recentlyViewed
        .map((id) => products.find((p) => p.id === id))
        .filter((x): x is Product => Boolean(x));
      return list.length > 0 ? list : products.slice(0, 4);
    }
    const tagged = products.filter((p) => p.tags.includes(homeTab));
    return (tagged.length > 0 ? tagged : products).slice(0, 8);
  }, [products, homeTab, recentlyViewed]);

  const catalogProducts = useMemo(() => {
    const base =
      activeCategoryId === 'all'
        ? products
        : products.filter((p) => p.categoryId === activeCategoryId);
    const list = [...base];
    if (catalogSort === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (catalogSort === 'price_desc') list.sort((a, b) => b.price - a.price);
    else if (catalogSort === 'rating') list.sort((a, b) => b.rating - a.rating);
    return list;
  }, [products, activeCategoryId, catalogSort]);

  const activeHero = banners.find((b) => b.active) || INITIAL_BANNERS[0];
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  if (loading) {
    return <NexoraLoader />;
  }

  const getCategoryLabel = (cat: Category) =>
    lang === 'bn' ? cat.nameBn : lang === 'hi' ? cat.nameHi : cat.name;

  return (
    <AppErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        {view !== 'admin' && (
          <Header
            view={view}
            lang={lang}
            products={products}
            cartCount={cartCount}
            wishlistCount={wishlistIds.length}
            freeShippingThreshold={settings.freeShippingThreshold}
            onNavigate={handleNavigate}
            onSelectProduct={handleSelectProduct}
            onChangeLang={(next) => {
              setLang(next);
              setCachedLocal('lang', next);
            }}
            onOpenShare={() => setShareOpen(true)}
          />
        )}

        <main className="flex-1">
          {/* HOMEPAGE */}
          {view === 'home' && (
            <div className="pb-24 md:pb-8 bg-white">
              {/* SHOPLY-style soft sky-blue rounded Hero Banner Card */}
              <section className="max-w-[1280px] mx-auto px-4 md:px-8 pt-4 md:pt-6">
                <div className="rounded-3xl bg-[#EEF4FB] border border-[#E2ECF7] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[260px] md:min-h-[380px]">
                  <div className="lg:col-span-5 relative z-10 px-6 md:px-10 py-7 md:py-12 flex flex-col justify-center">
                    <span className="inline-flex w-fit items-center rounded-full bg-white text-[#2563EB] px-3 py-1 text-[11px] font-bold shadow-xs">
                      New Collection
                    </span>
                    <h1
                      className="mt-3 text-3xl sm:text-4xl lg:text-[46px] font-extrabold text-[#111827] leading-[1.08] tracking-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      {lang === 'en' ? activeHero.title : t(lang, 'heroTitle')}
                    </h1>
                    <p className="mt-2.5 text-xs sm:text-sm text-[#4B5563] leading-relaxed max-w-md">
                      {lang === 'en' ? activeHero.subtitle : t(lang, 'heroSubtitle')}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-2.5">
                      <button
                        onClick={() => handleNavigate('catalog', 'all')}
                        className="inline-flex items-center gap-2 rounded-full bg-[#111827] text-white hover:bg-[#F97316] px-6 py-2.5 text-xs font-bold transition-colors cursor-pointer"
                      >
                        {t(lang, 'shopCollection')}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setShareOpen(true)}
                        className="rounded-full bg-white border border-[#D1D5DB] text-[#111827] hover:border-[#F97316] hover:text-[#F97316] px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer"
                      >
                        {t(lang, 'shareBtn')}
                      </button>
                    </div>
                  </div>
                  <div className="lg:col-span-7 relative min-h-[210px] lg:min-h-full">
                    <SmartImage
                      src={activeHero.imageUrl || HERO_CAMPAIGN_IMAGE}
                      alt="NEXORA Campaign Showcase"
                      loading="eager"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                </div>
              </section>

              {/* Circular "Shop by Category" Avatars (exact Reference #1) */}
              <section className="max-w-[1280px] mx-auto px-4 md:px-8 pt-8 pb-2">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <h2 className="text-lg md:text-xl font-extrabold text-[#111827]">
                    {t(lang, 'shopByCategory')}
                  </h2>
                  <button
                    onClick={() => handleNavigate('catalog', 'all')}
                    className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap cursor-pointer"
                  >
                    {t(lang, 'viewAll')}
                  </button>
                </div>

                <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                  {categories.map((cat) => {
                    const Icon = CATEGORY_ICONS[cat.iconKey] || Tag;
                    const thumb = products.find((p) => p.categoryId === cat.id && p.images[0])?.images[0];
                    return (
                      <button
                        key={cat.id}
                        onClick={() => handleNavigate('catalog', cat.id)}
                        className="group flex flex-col items-center gap-2 shrink-0 w-[72px] md:w-[86px] cursor-pointer"
                      >
                        <div className="w-16 h-16 md:w-18 md:h-18 rounded-full bg-[#F5F5F7] border border-[#EFEFEF] group-hover:border-[#F97316] overflow-hidden flex items-center justify-center transition-all">
                          {thumb ? (
                            <SmartImage
                              src={thumb}
                              alt={getCategoryLabel(cat)}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <Icon className="w-6 h-6 stroke-[1.7] text-[#374151] group-hover:text-[#F97316]" />
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-[#374151] text-center leading-tight line-clamp-1">
                          {getCategoryLabel(cat)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Best Selling / Curated Selections (exact Reference #1/#2 pills + 2-col grid) */}
              <section className="max-w-[1280px] mx-auto px-4 md:px-8 py-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                  <h2 className="text-lg md:text-xl font-extrabold text-[#111827]">
                    Best Selling
                  </h2>
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-xs font-semibold">
                    {[
                      { id: 'trending', label: t(lang, 'trendingNow') },
                      { id: 'bestseller', label: t(lang, 'bestSellers') },
                      { id: 'new', label: t(lang, 'newArrivals') },
                      { id: 'deal', label: t(lang, 'exclusiveDeals') },
                      { id: 'recent', label: t(lang, 'recentlyViewed') },
                    ].map((tabItem) => (
                      <button
                        key={tabItem.id}
                        onClick={() => setHomeTab(tabItem.id as typeof homeTab)}
                        className={`rounded-full px-4 py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          homeTab === tabItem.id
                            ? 'bg-[#F97316] text-white'
                            : 'bg-[#F5F5F7] text-[#4B5563] hover:bg-[#EAECEF]'
                        }`}
                      >
                        {tabItem.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
                  {homeProducts.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      isWishlisted={wishlistIds.includes(p.id)}
                      onSelect={handleSelectProduct}
                      onToggleWishlist={handleToggleWishlist}
                      onQuickAdd={(item) => handleAddToCart(item)}
                    />
                  ))}
                </div>
              </section>

              {/* Assurance Strip & Newsletter */}
              <section className="max-w-[1280px] mx-auto px-4 md:px-8 py-8">
                <div className="rounded-3xl bg-[#F9FAFB] border border-[#F1F1F4] p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#FFF7ED] text-[#F97316] flex items-center justify-center shrink-0">
                      <Truck className="w-4.5 h-4.5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#111827]">Pan-India Fast Delivery</p>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Free shipping above ₹{settings.freeShippingThreshold.toLocaleString('en-IN')} with live tracking.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4.5 h-4.5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#111827]">GST Invoice &amp; UPI QR</p>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        CGST/SGST/IGST compliant invoices with UPI QR, Razorpay &amp; COD.
                      </p>
                    </div>
                  </div>
                  <form
                    className="flex items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newsletterEmail.includes('@')) return;
                      setNewsletterEmail('');
                      notify('Subscribed to NEXORA updates.');
                    }}
                  >
                    <input
                      type="email"
                      required
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      placeholder={t(lang, 'newsletterTitle')}
                      className="flex-1 h-10 rounded-full px-4 text-xs border border-[#E5E7EB] bg-white focus:outline-none focus:border-[#F97316]"
                    />
                    <button
                      type="submit"
                      className="h-10 px-4 rounded-full bg-[#111827] hover:bg-[#F97316] text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                    >
                      {t(lang, 'subscribe')}
                    </button>
                  </form>
                </div>
              </section>
            </div>
          )}

          {/* MULTI-CATEGORY CATALOG (exact Reference #1 underline tabs + Filters/Sort bar) */}
          {view === 'catalog' && (
            <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-6 pb-24 bg-white md:bg-transparent animate-nexora-in">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h1 className="text-xl md:text-2xl font-extrabold text-[#111827]">
                  {activeCategoryId === 'all'
                    ? 'Categories'
                    : getCategoryLabel(
                        categories.find((c) => c.id === activeCategoryId) || categories[0]
                      )}
                </h1>
                <span className="text-xs font-medium text-[#6B7280] tabular-nums">
                  {catalogProducts.length} items
                </span>
              </div>

              {/* Horizontal underline category tabs */}
              <div className="flex gap-5 overflow-x-auto no-scrollbar border-b border-[#F1F1F4] mb-4">
                <button
                  onClick={() => setActiveCategoryId('all')}
                  className={`pb-2.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 cursor-pointer transition-colors ${
                    activeCategoryId === 'all'
                      ? 'border-[#111827] text-[#111827]'
                      : 'border-transparent text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategoryId(cat.id)}
                    className={`pb-2.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 cursor-pointer transition-colors ${
                      activeCategoryId === cat.id
                        ? 'border-[#111827] text-[#111827]'
                        : 'border-transparent text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {getCategoryLabel(cat)}
                  </button>
                ))}
              </div>

              {/* Filter & Sort Row */}
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setActiveCategoryId('all')}
                    className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] cursor-pointer"
                  >
                    All Filters
                  </button>
                  <select
                    value={catalogSort}
                    onChange={(e) => setCatalogSort(e.target.value as typeof catalogSort)}
                    className="h-9 px-3 text-xs font-semibold rounded-xl border border-[#E5E7EB] bg-white text-[#111827]"
                  >
                    <option value="featured">Sort by: Featured</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                    <option value="rating">Highest Rated</option>
                  </select>
                </div>
                <span className="hidden sm:inline text-xs text-[#9CA3AF]">
                  {catalogProducts.length} items
                </span>
              </div>

              {catalogProducts.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#F1F1F4] p-12 text-center space-y-3">
                  <p className="text-sm text-[#6B7280]">No products listed in this category yet.</p>
                  <button
                    onClick={() => setActiveCategoryId('all')}
                    className="rounded-full bg-[#F97316] text-white px-5 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    View All Products
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
                  {catalogProducts.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      isWishlisted={wishlistIds.includes(p.id)}
                      onSelect={handleSelectProduct}
                      onToggleWishlist={handleToggleWishlist}
                      onQuickAdd={(item) => handleAddToCart(item)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PRODUCT DETAIL PAGE */}
          {view === 'product' && selectedProduct && (
            <ProductDetailView
              product={selectedProduct}
              similarProducts={products.filter(
                (p) => p.id !== selectedProduct.id && (p.categoryId === selectedProduct.categoryId || p.tags.includes('featured'))
              )}
              lang={lang}
              isWishlisted={wishlistIds.includes(selectedProduct.id)}
              currentUser={user}
              onBack={() => handleNavigate('catalog')}
              onSelectProduct={handleSelectProduct}
              onToggleWishlist={handleToggleWishlist}
              onAddToCart={handleAddToCart}
              onBuyNow={(p, q, s, c) => {
                handleAddToCart(p, q, s, c);
                setView('checkout');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNotify={notify}
            />
          )}

          {/* CART */}
          {view === 'cart' && (
            <CartView
              items={cart}
              coupons={coupons}
              settings={settings}
              onUpdateQty={(idx, delta) => {
                setCart((prev) => {
                  const next = prev
                    .map((item, i) =>
                      i === idx ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item
                    )
                    .filter((i) => i.quantity > 0);
                  setCachedLocal('guest_cart', next);
                  if (user) void persistCart(user.uid, next);
                  return next;
                });
              }}
              onRemoveItem={(idx) => {
                setCart((prev) => {
                  const next = prev.filter((_, i) => i !== idx);
                  setCachedLocal('guest_cart', next);
                  if (user) void persistCart(user.uid, next);
                  return next;
                });
              }}
              onContinue={() => handleNavigate('catalog')}
              onProceedCheckout={(code) => {
                setCheckoutCoupon(code);
                handleNavigate('checkout');
              }}
            />
          )}

          {/* CHECKOUT */}
          {view === 'checkout' && (
            <CheckoutView
              items={cart}
              initialCoupon={checkoutCoupon}
              coupons={coupons}
              settings={settings}
              savedAddresses={addresses}
              currentUser={user}
              onBack={() => handleNavigate('cart')}
              onRequireSignIn={() => handleNavigate('account')}
              onOrderCreated={(order, payment) => void handleOrderCreated(order, payment)}
            />
          )}

          {/* ORDER CONFIRMATION */}
          {view === 'order_confirmed' && confirmedOrder && (
            <OrderConfirmedView
              order={confirmedOrder}
              settings={settings}
              onTrack={() => handleNavigate('track')}
              onContinue={() => handleNavigate('home')}
            />
          )}

          {/* CUSTOMER ACCOUNT & TRACKING */}
          {(view === 'account' || view === 'track') && (
            <CustomerDashboard
              lang={lang}
              user={user}
              orders={orders}
              payments={payments}
              addresses={addresses}
              wishlistIds={wishlistIds}
              products={products}
              notifications={notifications}
              returns={returns}
              defaultTab={view === 'track' ? 'track' : 'orders'}
              onSelectProduct={handleSelectProduct}
              onToggleWishlist={handleToggleWishlist}
              onAddToCart={(p) => handleAddToCart(p)}
              onRefreshAddresses={() => { if (user) void loadAddresses(user.uid).then(setAddresses); }}
              onRefreshReturns={() => { if (user) void loadCustomerReturns(user.uid).then(setReturns); }}
              onRefreshNotifications={() => { if (user) void loadCustomerNotifications(user.uid).then(setNotifications); }}
              onNotify={notify}
            />
          )}

          {/* ADMIN PANEL */}
          {view === 'admin' && (
            <AdminDashboard
              lang={lang}
              products={products}
              categories={categories}
              coupons={coupons}
              settings={settings}
              onUpdateProducts={setProducts}
              onUpdateCategories={setCategories}
              onUpdateCoupons={setCoupons}
              onUpdateSettings={setSettings}
              onExitStore={() => handleNavigate('home')}
              onNotify={notify}
            />
          )}
        </main>

        {/* Luxury Dark Obsidian Footer */}
        {view !== 'admin' && (
          <footer className="no-print bg-[#0B0B0C] text-[#C8C4BC] pb-20 md:pb-0">
            <div className="max-w-[1280px] mx-auto px-6 md:px-8 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
              <div className="space-y-3">
                <NexoraLogo variant="light" />
                <p className="text-[11px] tracking-[0.22em] text-[#C6A769]">{t(lang, 'slogan')}</p>
                <p className="text-xs text-[#9C988F] leading-relaxed">
                  {settings.sellerAddress}
                </p>
              </div>
              <div className="space-y-2.5 text-xs">
                <p className="text-white font-semibold mb-3">Marketplace</p>
                <button onClick={() => handleNavigate('catalog', 'all')} className="block hover:text-[#C6A769] cursor-pointer">All 17 Categories</button>
                <button onClick={() => handleNavigate('catalog', 'watches')} className="block hover:text-[#C6A769] cursor-pointer">Watches & Accessories</button>
                <button onClick={() => handleNavigate('catalog', 'electronics')} className="block hover:text-[#C6A769] cursor-pointer">Electronics & Audio</button>
                <button onClick={() => handleNavigate('catalog', 'beauty')} className="block hover:text-[#C6A769] cursor-pointer">Beauty & Personal Care</button>
              </div>
              <div className="space-y-2.5 text-xs">
                <p className="text-white font-semibold mb-3">Customer Care</p>
                <button onClick={() => handleNavigate('track')} className="block hover:text-[#C6A769] cursor-pointer">Live Order Tracking</button>
                <button onClick={() => handleNavigate('account')} className="block hover:text-[#C6A769] cursor-pointer">My Account & Invoices</button>
                <button onClick={() => handleNavigate('admin')} className="block hover:text-[#C6A769] cursor-pointer">Admin Console</button>
              </div>
              <div className="space-y-2 text-xs">
                <p className="text-white font-semibold mb-3">Contact India</p>
                <p>{settings.supportEmail}</p>
                <p className="font-mono">{settings.supportPhone}</p>
                <p className="font-mono text-[#8E8A82]">GSTIN: {settings.sellerGstin}</p>
              </div>
            </div>
            <div className="border-t border-white/10 py-5 px-6 text-center text-[11px] text-[#8E8A82]">
              © {new Date().getFullYear()} {settings.sellerName}. All rights reserved.
            </div>
          </footer>
        )}

        {/* Toast Feedback */}
        {toast && (
          <div
            role="status"
            className="no-print fixed bottom-20 md:bottom-6 right-4 z-50 bg-[#0B0B0C] text-[#F8F7F4] border border-[#C6A769]/70 px-4 py-3 text-xs font-medium shadow-lg animate-nexora-in"
          >
            {toast}
          </div>
        )}

        <ShareAppModal
          open={shareOpen}
          lang={lang}
          onClose={() => setShareOpen(false)}
          onNotify={notify}
        />

        <OfflineIndicator />
      </div>
    </AppErrorBoundary>
  );
}
