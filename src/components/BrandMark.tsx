import React, { useState } from 'react';
import { Package } from 'lucide-react';
import { safeUrl } from '../lib/format';

export const NexoraLogo: React.FC<{
  variant?: 'dark' | 'light' | 'admin';
  className?: string;
}> = ({ variant = 'dark', className = '' }) => {
  const text = variant === 'light' ? 'text-white' : 'text-[#111827]';
  const dotColor = variant === 'admin' ? '#00B87C' : '#F97316';
  return (
    <span
      className={`inline-flex items-center gap-2 select-none whitespace-nowrap shrink-0 ${className}`}
    >
      {variant === 'admin' && (
        <span className="w-8 h-8 rounded-xl bg-[#00B87C] text-white inline-flex items-center justify-center font-extrabold text-sm shadow-sm">
          N
        </span>
      )}
      <span
        className={`font-sans text-[21px] font-extrabold tracking-[0.06em] leading-none inline-flex items-baseline ${text}`}
      >
        NEXORA
        <span
          aria-hidden="true"
          className="inline-block w-1.5 h-1.5 rounded-full ml-0.5 mb-[1px]"
          style={{ backgroundColor: dotColor }}
        />
      </span>
    </span>
  );
};

export const NexoraLoader: React.FC<{ message?: string }> = ({
  message = 'Loading store...',
}) => (
  <div className="min-h-[60vh] bg-white flex flex-col items-center justify-center gap-4 px-6">
    <NexoraLogo variant="dark" />
    <div className="w-36 h-1 rounded-full bg-[#F3F4F6] overflow-hidden">
      <div className="w-full h-full bg-[#F97316] animate-nexora-line" />
    </div>
    <p className="text-xs font-medium text-[#6B7280]">{message}</p>
  </div>
);

interface SmartImageProps {
  src?: string;
  alt: string;
  className?: string;
  accentTone?: string;
  loading?: 'lazy' | 'eager';
}

export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  alt,
  className = '',
  accentTone = '#F5F5F7',
  loading = 'lazy',
}) => {
  const [failed, setFailed] = useState(false);
  const cleaned = safeUrl(src);

  if (!cleaned || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center text-[#6B7280] ${className}`}
        style={{ backgroundColor: accentTone || '#F5F5F7' }}
        role="img"
        aria-label={alt}
      >
        <Package className="w-7 h-7 stroke-[1.4] text-[#F97316] mb-1.5" />
        <span className="text-[11px] font-medium px-3 text-center line-clamp-2 opacity-80">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={cleaned}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
