import React, { useMemo, useState } from 'react';
import {
  CloudUpload,
  Grid2X2,
  Home,
  LayoutDashboard,
  Menu,
  Search,
  Share2,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  User,
  X,
} from 'lucide-react';
import { AppView, Language, Product } from '../types';
import { t } from '../lib/i18n';
import { formatINR } from '../lib/format';
import { NexoraLogo, SmartImage } from './BrandMark';
import { PWAInstallButton } from './PWAControls';

interface HeaderProps {
  view: AppView;
  lang: Language;
  products: Product[];
  cartCount: number;
  wishlistCount: number;
  freeShippingThreshold: number;
  onNavigate: (view: AppView, categoryId?: string) => void;
  onSelectProduct: (product: Product) => void;
  onChangeLang: (lang: Language) => void;
  onOpenShare: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  view,
  lang,
  products,
  cartCount,
  onNavigate,
  onSelectProduct,
  onChangeLang,
  onOpenShare,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 6);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [products, query]);

  const navLinks: { label: string; target: AppView }[] = [
    { label: t(lang, 'home'), target: 'home' },
    { label: t(lang, 'navShop'), target: 'catalog' },
    { label: t(lang, 'navTrack'), target: 'track' },
    { label: t(lang, 'navAccount'), target: 'account' },
    { label: t(lang, 'navAdmin'), target: 'admin' },
  ];

  return (
    <>
      <header className="no-print sticky top-0 z-40 bg-white border-b border-[#F1F1F4]">
        <div className="max-w-[1280px] mx-auto px-4 md:px-8 h-15 flex items-center justify-between gap-3">
          {/* Left: Hamburger (mobile) + Logo */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-9 h-9 rounded-full hover:bg-[#F5F5F7] flex items-center justify-center text-[#111827] cursor-pointer"
            >
              <Menu className="w-5 h-5 stroke-[2]" />
            </button>
            <button
              onClick={() => onNavigate('home')}
              className="hidden lg:inline-flex cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F97316]"
              aria-label="NEXORA Home"
            >
              <NexoraLogo variant="dark" />
            </button>
          </div>

          {/* Centered mobile wordmark matching SHOPLY reference */}
          <button
            onClick={() => onNavigate('home')}
            className="lg:hidden cursor-pointer"
            aria-label="NEXORA Home"
          >
            <NexoraLogo variant="dark" />
          </button>

          {/* Desktop single-line nav */}
          <nav className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-[#6B7280]">
            {navLinks.map((item) => (
              <button
                key={item.target}
                onClick={() => onNavigate(item.target)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  view === item.target
                    ? 'text-[#111827] border-[#111827] font-semibold'
                    : 'border-transparent hover:text-[#111827]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right utility actions */}
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => onChangeLang(e.target.value as Language)}
              className="hidden sm:block text-xs font-medium bg-[#F5F5F7] rounded-full px-3 py-1.5 text-[#111827] focus:outline-none cursor-pointer"
            >
              <option value="en">EN</option>
              <option value="bn">বাংলা</option>
              <option value="hi">हिन्दी</option>
            </select>

            <div className="hidden md:block">
              <PWAInstallButton label={t(lang, 'installApp')} compact />
            </div>

            <button
              onClick={onOpenShare}
              aria-label="Share App"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#FED7AA] text-[#EA580C] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t(lang, 'shareBtn')}</span>
            </button>

            <button
              onClick={() => setSearchOpen(true)}
              aria-label="Search products"
              className="hidden md:flex w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-[#EAECEF] items-center justify-center text-[#111827] cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              onClick={() => onNavigate('cart')}
              aria-label="Shopping cart"
              className="relative w-9 h-9 rounded-full hover:bg-[#F5F5F7] flex items-center justify-center text-[#111827] cursor-pointer"
            >
              <ShoppingBag className="w-5 h-5 stroke-[1.9]" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mobile rounded pill search bar matching Reference #1 */}
        {(view === 'home' || view === 'catalog') && (
          <div className="md:hidden px-4 pb-3 pt-1">
            <button
              onClick={() => setSearchOpen(true)}
              className="w-full h-11 rounded-full bg-[#F5F5F7] px-4 flex items-center justify-between text-xs text-[#9CA3AF]"
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Search className="w-4 h-4 text-[#9CA3AF] shrink-0" />
                {t(lang, 'searchPlaceholder')}
              </span>
              <SlidersHorizontal className="w-4 h-4 text-[#111827] shrink-0" />
            </button>
          </div>
        )}
      </header>

      {/* Mobile Slide-Out Menu Drawer with prominent Share / Drive App section */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-80 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col p-5 space-y-5 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F1F1F4]">
              <NexoraLogo variant="dark" />
              <button
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="w-8 h-8 rounded-full bg-[#F5F5F7] flex items-center justify-center text-[#111827] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              {[
                { label: t(lang, 'home'), target: 'home' as AppView, icon: Home },
                { label: 'Categories', target: 'catalog' as AppView, icon: Grid2X2 },
                { label: t(lang, 'navTrack'), target: 'track' as AppView, icon: Truck },
                { label: t(lang, 'navAccount'), target: 'account' as AppView, icon: User },
                { label: 'Admin Dashboard', target: 'admin' as AppView, icon: LayoutDashboard },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.target}
                    onClick={() => {
                      onNavigate(item.target);
                      setMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                      view === item.target
                        ? 'bg-[#FFF7ED] text-[#EA580C] font-semibold'
                        : 'text-[#374151] hover:bg-[#F5F5F7]'
                    }`}
                  >
                    <Icon className="w-4.5 h-4.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Direct Share App CTA card inside Menu */}
            <div className="rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#9A3412]">
                <CloudUpload className="w-4 h-4 text-[#F97316]" />
                {t(lang, 'shareMenuTitle')}
              </div>
              <p className="text-xs text-[#7C2D12] leading-relaxed">
                {t(lang, 'shareMenuDesc')}
              </p>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onOpenShare();
                }}
                className="w-full h-10 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t(lang, 'shareMenuCta')}
              </button>
            </div>

            <div className="pt-2 border-t border-[#F1F1F4] flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#6B7280]">Language</span>
              <select
                value={lang}
                onChange={(e) => onChangeLang(e.target.value as Language)}
                className="text-xs font-semibold bg-[#F5F5F7] rounded-full px-3 py-1.5 text-[#111827] cursor-pointer"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-14 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden animate-nexora-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-5 py-3.5 border-b border-[#F1F1F4]">
              <Search className="w-5 h-5 text-[#F97316] shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(lang, 'searchPlaceholder')}
                className="flex-1 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
              />
              <button
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="w-8 h-8 rounded-full bg-[#F5F5F7] flex items-center justify-center text-[#374151] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#F3F4F6]">
              {suggestions.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6B7280]">
                  No products matched “{query}”.
                </div>
              ) : (
                suggestions.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectProduct(item);
                      setSearchOpen(false);
                      setQuery('');
                    }}
                    className="w-full flex items-center gap-4 px-5 py-3 hover:bg-[#F9FAFB] text-left cursor-pointer"
                  >
                    <SmartImage
                      src={item.images[0]}
                      alt={item.name}
                      accentTone={item.accentTone}
                      className="w-13 h-13 rounded-xl object-cover shrink-0 bg-[#F5F5F7]"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#111827] truncate">{item.name}</p>
                      <p className="text-xs text-[#6B7280] truncate">{item.brand}</p>
                    </div>
                    <span className="text-sm font-bold text-[#111827] tabular-nums shrink-0">
                      {formatINR(item.price)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Mobile Bottom Navigation Bar matching Reference #2 — Elevated orange center button is DIRECT SHARE */}
      {view !== 'admin' && (
        <nav
          aria-label="Mobile navigation"
          className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 rounded-t-3xl bg-white border-t border-[#F1F1F4] shadow-[0_-6px_28px_rgba(17,24,39,0.08)] flex items-center justify-around px-2"
        >
          <button
            onClick={() => onNavigate('home')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-semibold cursor-pointer ${
              view === 'home' ? 'text-[#F97316]' : 'text-[#9CA3AF]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>{t(lang, 'home')}</span>
          </button>

          <button
            onClick={() => onNavigate('cart')}
            className={`relative flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-semibold cursor-pointer ${
              view === 'cart' ? 'text-[#F97316]' : 'text-[#9CA3AF]'
            }`}
          >
            <span className="relative">
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] rounded-full bg-[#EF4444] text-white text-[9px] font-bold flex items-center justify-center px-0.5">
                  {cartCount}
                </span>
              )}
            </span>
            <span>{t(lang, 'cart')}</span>
          </button>

          {/* Elevated center orange action button = Direct Share (WhatsApp & Google Drive) */}
          <button
            onClick={onOpenShare}
            aria-label="Share app to WhatsApp and Google Drive"
            className="flex flex-col items-center justify-center -mt-6 cursor-pointer"
          >
            <span className="w-13 h-13 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white shadow-[0_8px_20px_rgba(249,115,22,0.4)] border-4 border-white flex items-center justify-center">
              <Share2 className="w-5 h-5" />
            </span>
            <span className="text-[9px] font-bold text-[#F97316] mt-0.5">{t(lang, 'shareBtn')}</span>
          </button>

          <button
            onClick={() => onNavigate('catalog')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-semibold cursor-pointer ${
              view === 'catalog' || view === 'product' ? 'text-[#F97316]' : 'text-[#9CA3AF]'
            }`}
          >
            <Grid2X2 className="w-5 h-5" />
            <span>Categories</span>
          </button>

          <button
            onClick={() => onNavigate('account')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-semibold cursor-pointer ${
              view === 'account' || view === 'track' ? 'text-[#F97316]' : 'text-[#9CA3AF]'
            }`}
          >
            <User className="w-5 h-5" />
            <span>Profile</span>
          </button>
        </nav>
      )}
    </>
  );
};
