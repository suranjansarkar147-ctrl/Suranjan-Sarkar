import React from 'react';
import { Heart, ShoppingCart, Star } from 'lucide-react';
import { Product } from '../types';
import { discountPercent, formatINR } from '../lib/format';
import { SmartImage } from './BrandMark';

interface ProductCardProps {
  product: Product;
  isWishlisted: boolean;
  onSelect: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isWishlisted,
  onSelect,
  onToggleWishlist,
  onQuickAdd,
}) => {
  const off = discountPercent(product.mrp, product.price);

  return (
    <article className="group flex flex-col bg-white rounded-2xl border border-[#F1F1F4] hover:border-[#FED7AA] shadow-[0_2px_10px_rgba(17,24,39,0.04)] hover:shadow-[0_10px_24px_rgba(17,24,39,0.08)] transition-all duration-200 hover:-translate-y-0.5 overflow-hidden">
      <div className="relative p-2 pb-0">
        <div className="relative aspect-square w-full rounded-xl bg-[#F5F5F7] overflow-hidden">
          <button
            onClick={() => onSelect(product)}
            className="w-full h-full block text-left cursor-pointer"
            aria-label={`View ${product.name}`}
          >
            <SmartImage
              src={product.images[0]}
              alt={product.name}
              accentTone={product.accentTone}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            />
          </button>

          {off > 0 && (
            <span className="absolute top-2 left-2 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[10px] font-bold tabular-nums px-2 py-0.5">
              -{off}%
            </span>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleWishlist(product.id);
            }}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className="absolute top-2 right-2 w-7.5 h-7.5 rounded-full bg-white shadow-sm flex items-center justify-center cursor-pointer"
          >
            <Heart
              className={`w-3.5 h-3.5 transition-colors ${
                isWishlisted ? 'fill-[#EF4444] text-[#EF4444]' : 'text-[#4B5563]'
              }`}
            />
          </button>

          {product.stock > 0 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd(product);
              }}
              className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white px-2.5 py-1 text-[10px] font-bold shadow-sm transition-colors cursor-pointer"
            >
              <ShoppingCart className="w-3 h-3" />
              Shop
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col flex-1 p-3 pt-2.5">
        <button
          onClick={() => onSelect(product)}
          className="text-left text-[13px] font-semibold text-[#111827] leading-snug line-clamp-1 hover:text-[#F97316] transition-colors cursor-pointer"
        >
          {product.name}
        </button>
        <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">{product.brand}</p>

        <div className="mt-auto pt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-[14px] font-extrabold text-[#111827] tabular-nums">
              {formatINR(product.price)}
            </span>
            {product.mrp > product.price && (
              <span className="text-[10px] text-[#9CA3AF] line-through tabular-nums truncate">
                {formatINR(product.mrp)}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FEF9C3] px-1.5 py-0.5 text-[10px] font-bold text-[#92400E] tabular-nums shrink-0">
            {product.rating.toFixed(1)}
            <Star className="w-2.5 h-2.5 fill-[#F59E0B] text-[#F59E0B]" />
          </span>
        </div>
      </div>
    </article>
  );
};
