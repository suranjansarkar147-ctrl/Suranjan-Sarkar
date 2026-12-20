import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Heart,
  MapPin,
  Play,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { Language, Product, Review } from '../types';
import { discountPercent, formatINR, formatShortDate, safeUrl } from '../lib/format';
import { t } from '../lib/i18n';
import { fetchReviews, saveReview } from '../lib/store-data';
import { SmartImage } from './BrandMark';
import { ProductCard } from './ProductCard';

interface ProductDetailViewProps {
  product: Product;
  similarProducts: Product[];
  lang: Language;
  isWishlisted: boolean;
  currentUser: { uid: string; displayName: string | null; email: string | null } | null;
  onBack: () => void;
  onSelectProduct: (p: Product) => void;
  onToggleWishlist: (id: string) => void;
  onAddToCart: (p: Product, qty: number, size: string, color: string) => void;
  onBuyNow: (p: Product, qty: number, size: string, color: string) => void;
  onNotify: (msg: string) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  product,
  similarProducts,
  lang,
  isWishlisted,
  currentUser,
  onBack,
  onSelectProduct,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onNotify,
}) => {
  const [activeImage, setActiveImage] = useState(0);
  const [zoomPos, setZoomPos] = useState<{ x: number; y: number } | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || 'Standard');
  const [selectedColor, setSelectedColor] = useState(product.colors[0]?.name || 'Default');
  const [qty, setQty] = useState(1);

  // PIN code checker
  const [pinCode, setPinCode] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinResult, setPinResult] = useState<{ serviceable: boolean; message: string; zone?: string } | null>(null);

  // Reviews
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ratingInput, setRatingInput] = useState(5);
  const [commentInput, setCommentInput] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setActiveImage(0);
    setSelectedSize(product.sizes[0] || 'Standard');
    setSelectedColor(product.colors[0]?.name || 'Default');
    setQty(1);
    setPinResult(null);
    void fetchReviews(product.id).then(setReviews);
  }, [product.id]);

  const off = discountPercent(product.mrp, product.price);

  const handleCheckPin = async () => {
    const clean = pinCode.trim();
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      setPinResult({ serviceable: false, message: 'Enter a valid 6-digit Indian PIN code (e.g. 700016, 400001, 560001).' });
      return;
    }
    setPinLoading(true);
    try {
      const res = await fetch(`/api/shipping/pincode/${clean}`);
      const data = await res.json();
      setPinResult(data);
    } catch {
      setPinResult({ serviceable: false, message: 'Unable to check delivery serviceability right now.' });
    } finally {
      setPinLoading(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onNotify('Please sign in to submit a verified customer review.');
      return;
    }
    if (!commentInput.trim()) return;
    setSubmittingReview(true);
    const review: Review = {
      id: `rev-${Date.now()}`,
      productId: product.id,
      userId: currentUser.uid,
      authorName: currentUser.displayName || currentUser.email?.split('@')[0] || 'Verified Buyer',
      rating: ratingInput,
      comment: commentInput.trim().slice(0, 1000),
      verifiedPurchase: true,
      createdAt: new Date().toISOString(),
    };
    try {
      await saveReview(review);
      setReviews((prev) => [review, ...prev]);
      setCommentInput('');
      onNotify('Thank you — your review has been published.');
    } catch {
      setReviews((prev) => [review, ...prev]);
      setCommentInput('');
      onNotify('Review saved locally for preview.');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-6 md:py-10 pb-24 md:pb-16 animate-nexora-in">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-[#57544E] hover:text-[#0B0B0C] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to collection
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: High-res rounded Gallery */}
        <div className="lg:col-span-7 lg:sticky lg:top-24">
          <div
            className="relative aspect-[4/3] w-full rounded-3xl bg-[#F5F5F7] border border-[#F1F1F4] overflow-hidden cursor-crosshair"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setZoomPos({
                x: ((e.clientX - rect.left) / rect.width) * 100,
                y: ((e.clientY - rect.top) / rect.height) * 100,
              });
            }}
            onMouseLeave={() => setZoomPos(null)}
          >
            <SmartImage
              src={product.images[activeImage] || product.images[0]}
              alt={product.name}
              loading="eager"
              accentTone={product.accentTone}
              className="w-full h-full object-cover transition-transform duration-150"
            />
            {zoomPos && safeUrl(product.images[activeImage] || product.images[0]) && (
              <div
                aria-hidden="true"
                className="hidden md:block absolute inset-0 pointer-events-none bg-no-repeat"
                style={{
                  backgroundImage: `url(${safeUrl(product.images[activeImage] || product.images[0])})`,
                  backgroundSize: '210%',
                  backgroundPosition: `${zoomPos.x}% ${zoomPos.y}%`,
                }}
              />
            )}
            {off > 0 && (
              <span className="absolute top-4 left-4 rounded-full bg-[#FEE2E2] text-[#DC2626] text-xs font-bold px-3 py-1">
                -{off}%
              </span>
            )}
            {product.videoUrl && (
              <button
                onClick={() => setVideoOpen(true)}
                className="absolute bottom-4 right-4 rounded-full inline-flex items-center gap-2 bg-[#111827]/90 text-white px-4 py-2 text-xs font-semibold hover:bg-[#111827] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-[#F97316] text-[#F97316]" />
                Product Film
              </button>
            )}
          </div>

          <div className="mt-3 flex items-center justify-center gap-2">
            {product.images.map((_, i) => (
              <button
                key={`dot-${i}`}
                onClick={() => setActiveImage(i)}
                aria-label={`View image ${i + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  activeImage === i ? 'w-6 bg-[#111827]' : 'w-1.5 bg-[#D1D5DB]'
                }`}
              />
            ))}
          </div>

          <div className="mt-3 flex items-center gap-3 overflow-x-auto no-scrollbar">
            {product.images.map((img, i) => (
              <button
                key={`${img}-${i}`}
                onClick={() => setActiveImage(i)}
                className={`w-20 h-16 rounded-xl shrink-0 border-2 overflow-hidden cursor-pointer ${
                  activeImage === i ? 'border-[#111827]' : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                <SmartImage src={img} alt={`${product.name} view ${i + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-[#F1F1F4] p-6 space-y-5 shadow-[0_2px_16px_rgba(17,24,39,0.04)]">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-[#111827] leading-tight">
              {product.name}
            </h1>
            <p className="text-xs font-medium text-[#6B7280] mt-1">{product.brand} · SKU {product.sku}</p>
            <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151]">
              <span>{product.rating.toFixed(1)}</span>
              <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
              <span className="text-[#9CA3AF]">({product.reviewCount + reviews.length} reviews)</span>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <span className="text-2xl font-extrabold text-[#111827] tabular-nums">
                {formatINR(product.price)}
              </span>
              {product.mrp > product.price && (
                <span className="text-sm text-[#9CA3AF] line-through tabular-nums">
                  {formatINR(product.mrp)}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  product.stock > 0
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {product.stock > 0 ? t(lang, 'inStock') : t(lang, 'outOfStock')}
              </span>
            </div>
          </div>

          <div className="h-[1px] bg-[#F3F4F6]" />

          {/* Color Variants */}
          {product.colors.length > 0 && (
            <div>
              <p className="text-xs font-bold text-[#111827] mb-2.5">
                Select Color: <span className="font-medium text-[#6B7280]">{selectedColor}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((c) => (
                  <button
                    key={c.name}
                    onClick={() => setSelectedColor(c.name)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs border-2 transition-colors cursor-pointer ${
                      selectedColor === c.name
                        ? 'border-[#111827] bg-white text-[#111827] font-bold'
                        : 'border-[#F1F1F4] bg-[#F9FAFB] text-[#4B5563] hover:border-[#D1D5DB]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/20"
                      style={{ backgroundColor: c.hex }}
                    />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Size Variants */}
          {product.sizes.length > 0 && (
            <div>
              <p className="text-xs font-bold text-[#111827] mb-2.5">
                Select Size: <span className="font-medium text-[#6B7280]">{selectedSize}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSelectedSize(s)}
                    className={`min-w-[48px] h-10 rounded-xl px-3 text-xs font-semibold border transition-colors cursor-pointer ${
                      selectedSize === s
                        ? 'bg-[#111827] text-white border-[#111827]'
                        : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#111827]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quantity + CTAs */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-full bg-[#F5F5F7] p-1 gap-2">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-full bg-white text-sm font-bold shadow-xs cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span className="w-6 text-center text-sm font-bold tabular-nums">{qty}</span>
                <button
                  onClick={() => setQty((q) => Math.min(Math.max(1, product.stock), q + 1))}
                  className="w-8 h-8 rounded-full bg-[#F97316] text-white text-sm font-bold shadow-xs cursor-pointer"
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
              <button
                onClick={() => onToggleWishlist(product.id)}
                className="flex-1 h-10 rounded-full border border-[#E5E7EB] bg-white hover:border-[#EF4444] inline-flex items-center justify-center gap-2 text-xs font-semibold text-[#111827] cursor-pointer"
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#EF4444] text-[#EF4444]' : ''}`} />
                {isWishlisted ? 'Saved' : 'Wishlist'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                disabled={product.stock <= 0}
                onClick={() => onAddToCart(product, qty, selectedSize, selectedColor)}
                className="h-12 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#EA580C] hover:bg-[#FFEDD5] disabled:opacity-40 inline-flex items-center justify-center gap-2 text-xs font-bold cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                {t(lang, 'addToCart')}
              </button>
              <button
                disabled={product.stock <= 0}
                onClick={() => onBuyNow(product, qty, selectedSize, selectedColor)}
                className="h-12 rounded-full bg-[#F97316] text-white hover:bg-[#EA580C] disabled:opacity-40 text-xs font-bold shadow-[0_6px_16px_rgba(249,115,22,0.28)] cursor-pointer"
              >
                {t(lang, 'buyNow')}
              </button>
            </div>
          </div>

          {/* Delivery PIN Code Checker */}
          <div className="bg-white border border-[#E5E1D8] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0B0B0C]">
              <MapPin className="w-4 h-4 text-[#A68646]" />
              {t(lang, 'checkDelivery')}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
                placeholder={t(lang, 'enterPin')}
                className="flex-1 h-10 px-3 text-sm font-mono border border-[#D8D3C8] bg-[#F8F7F4] focus:outline-none focus:border-[#0B0B0C]"
              />
              <button
                onClick={() => void handleCheckPin()}
                disabled={pinLoading}
                className="px-4 h-10 bg-[#0B0B0C] text-white text-xs font-semibold hover:bg-[#222224] cursor-pointer"
              >
                {pinLoading ? 'Checking' : 'Check'}
              </button>
            </div>
            {pinResult && (
              <div className={`flex items-start gap-2 text-xs ${pinResult.serviceable ? 'text-[#166534]' : 'text-[#B91C1C]'}`}>
                {pinResult.serviceable && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                <div>
                  <p className="font-medium">{pinResult.message}</p>
                  {pinResult.serviceable && (
                    <p className="text-[#57544E] mt-0.5">
                      Zone: {pinResult.zone} · Cash on Delivery available
                    </p>
                  )}
                </div>
              </div>
            )}
            <div className="pt-2 border-t border-[#F0EDE6] flex items-center gap-5 text-[11px] text-[#57544E]">
              <span className="inline-flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#A68646]" /> Insured Dispatch
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#A68646]" /> GST Tax Invoice
              </span>
            </div>
          </div>

          {/* Description & Specs */}
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0B0B0C] mb-2">{t(lang, 'description')}</h2>
              <p className="text-sm text-[#4A4843] leading-relaxed">{product.description}</p>
            </div>
            {product.specs.length > 0 && (
              <div>
                <h2 className="text-sm font-semibold text-[#0B0B0C] mb-2">{t(lang, 'specifications')}</h2>
                <div className="border border-[#E5E1D8] bg-white divide-y divide-[#F0EDE6]">
                  {product.specs.map((spec) => (
                    <div key={spec.label} className="grid grid-cols-5 px-3.5 py-2.5 text-xs">
                      <span className="col-span-2 text-[#6E6C66]">{spec.label}</span>
                      <span className="col-span-3 text-[#0B0B0C] font-medium">{spec.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Customer Reviews */}
      <section className="mt-16 pt-10 border-t border-[#E5E1D8] grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          <h2 className="font-display text-3xl font-semibold text-[#0B0B0C]">{t(lang, 'reviews')}</h2>
          <p className="mt-1 text-sm text-[#6E6C66]">
            {product.rating.toFixed(1)} out of 5 based on {product.reviewCount + reviews.length} ratings
          </p>

          <form onSubmit={handleReviewSubmit} className="mt-6 bg-white border border-[#E5E1D8] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#0B0B0C]">Write a review</h3>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() => setRatingInput(n)}
                  aria-label={`Rate ${n} stars`}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={`w-5 h-5 ${
                      n <= ratingInput ? 'fill-[#C6A769] text-[#C6A769]' : 'text-[#D8D3C8]'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              rows={3}
              required
              placeholder="Share your experience with quality, fit, and delivery..."
              className="w-full p-3 text-sm border border-[#D8D3C8] bg-[#F8F7F4] focus:outline-none focus:border-[#0B0B0C]"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="px-5 py-2.5 bg-[#0B0B0C] text-white text-xs font-semibold tracking-wider hover:bg-[#222224] cursor-pointer"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {reviews.length === 0 ? (
            <div className="bg-white border border-[#E5E1D8] p-8 text-sm text-[#6E6C66]">
              No written reviews posted yet for this item. Be the first verified buyer to share feedback.
            </div>
          ) : (
            reviews.map((rev) => (
              <div key={rev.id} className="bg-white border border-[#E5E1D8] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0B0B0C]">
                    <span>{rev.authorName}</span>
                    {rev.verifiedPurchase && (
                      <span className="text-[11px] font-normal text-[#A68646]">· Verified Buyer</span>
                    )}
                  </div>
                  <span className="text-xs text-[#8E8A82]">{formatShortDate(rev.createdAt)}</span>
                </div>
                <div className="mt-1 flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < rev.rating ? 'fill-[#C6A769] text-[#C6A769]' : 'text-[#E5E1D8]'
                      }`}
                    />
                  ))}
                </div>
                <p className="mt-2.5 text-sm text-[#4A4843] leading-relaxed">{rev.comment}</p>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Similar Products */}
      {similarProducts.length > 0 && (
        <section className="mt-16 pt-10 border-t border-[#E5E1D8]">
          <h2 className="font-display text-3xl font-semibold text-[#0B0B0C] mb-6">
            {t(lang, 'similarProducts')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {similarProducts.slice(0, 4).map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                isWishlisted={false}
                onSelect={onSelectProduct}
                onToggleWishlist={onToggleWishlist}
                onQuickAdd={(item) => onAddToCart(item, 1, item.sizes[0] || 'Standard', item.colors[0]?.name || 'Default')}
              />
            ))}
          </div>
        </section>
      )}

      {/* Video Modal */}
      {videoOpen && product.videoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setVideoOpen(false)}
        >
          <div
            className="w-full max-w-3xl bg-[#0B0B0C] border border-[#C6A769]/40"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 text-white">
              <span className="text-xs tracking-wider">{product.name} — Product Film</span>
              <button onClick={() => setVideoOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                src={safeUrl(product.videoUrl)}
                title={product.name}
                className="w-full h-full"
                allow="autoplay; encrypted-media"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
