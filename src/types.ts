export type Language = 'en' | 'bn' | 'hi';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type PaymentMethod =
  | 'upi'
  | 'razorpay'
  | 'credit_card'
  | 'debit_card'
  | 'net_banking'
  | 'cod'
  | 'manual_upi_qr';

export type PaymentStatus =
  | 'pending'
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'refunded'
  | 'cod_due';

export interface Category {
  id: string;
  name: string;
  nameBn: string;
  nameHi: string;
  slug: string;
  description: string;
  iconKey: string;
  subcategories: string[];
  sortOrder: number;
  active: boolean;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  brand: string;
  categoryId: string;
  subcategory: string;
  description: string;
  mrp: number;
  price: number;
  gstRate: number;
  stock: number;
  images: string[];
  videoUrl?: string;
  sizes: string[];
  colors: { name: string; hex: string }[];
  specs: ProductSpec[];
  rating: number;
  reviewCount: number;
  tags: string[]; // 'trending', 'bestseller', 'new', 'deal', 'featured'
  active: boolean;
  accentTone?: string;
}

export interface CartItem {
  productId: string;
  name: string;
  brand: string;
  sku: string;
  image: string;
  price: number;
  mrp: number;
  gstRate: number;
  quantity: number;
  selectedSize: string;
  selectedColor: string;
}

export interface Address {
  id: string;
  userId: string;
  label: string;
  fullName: string;
  mobile: string;
  email: string;
  houseFlat: string;
  street: string;
  area: string;
  landmark: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  isDefault?: boolean;
}

export interface OrderTimelineStep {
  status: OrderStatus;
  label: string;
  timestamp: string;
  note?: string;
}

export interface Order {
  orderId: string;
  invoiceNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: CartItem[];
  address: Address;
  subtotal: number;
  couponCode?: string;
  couponDiscount: number;
  shippingCharge: number;
  gstRate: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  upiRefNumber?: string;
  trackingId?: string;
  courierName?: string;
  estimatedDelivery?: string;
  timeline: OrderTimelineStep[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  paymentId: string;
  orderId: string;
  userId: string;
  customerName?: string;
  method: PaymentMethod;
  amount: number;
  upiRefNumber?: string;
  screenshotUrl?: string;
  status: 'pending' | 'pending_verification' | 'verified' | 'rejected' | 'refunded';
  adminNote?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Coupon {
  code: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderAmount: number;
  maxDiscount?: number;
  description: string;
  active: boolean;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  verifiedPurchase?: boolean;
  createdAt: string;
}

export interface Banner {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetCategoryId?: string;
  imageUrl: string;
  active: boolean;
}

export interface StoreSettings {
  brandName: string;
  slogan: string;
  sellerName: string;
  sellerGstin: string;
  sellerState: string;
  sellerAddress: string;
  supportEmail: string;
  supportPhone: string;
  defaultGstRate: number;
  gstInclusive: boolean;
  shippingCharge: number;
  freeShippingThreshold: number;
  codEnabled: boolean;
  codMaxOrder: number;
  manualUpiEnabled: boolean;
  upiId: string;
  upiDisplayName: string;
  upiQrImageUrl: string;
  upiInstructions: string;
  emailNotifications: boolean;
  smsNotifications: boolean;
  whatsappNotifications: boolean;
}

export interface UserNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'order' | 'payment' | 'shipping' | 'delivery' | 'cancellation' | 'refund';
  orderId?: string;
  read: boolean;
  createdAt: string;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  userId: string;
  reason: string;
  status: 'requested' | 'approved' | 'picked_up' | 'refunded' | 'rejected';
  refundAmount: number;
  adminNote?: string;
  createdAt: string;
}

export interface CustomerProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  role: 'customer' | 'admin';
  photoURL?: string;
  preferredLanguage?: Language;
  createdAt: string;
}

export interface QuoteBreakdown {
  subtotal: number;
  couponCode: string | null;
  couponDiscount: number;
  shippingCharge: number;
  freeShippingApplied: boolean;
  freeShippingThreshold: number;
  taxableValue: number;
  gstRate: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  isInterState: boolean;
  totalAmount: number;
}

export interface BackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  sizeBytes: number;
  fileCount: number;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveFolderName?: string;
  driveUploadedAt?: string;
}

export type ApkSourceType = 'uploaded' | 'drive' | 'github_release';

export interface LatestApkRecord {
  available: boolean;
  fileName?: string;
  sizeBytes?: number;
  sourceType?: ApkSourceType;
  downloadUrl?: string;
  downloadPath?: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveDownloadUrl?: string;
  uploadedAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type AppView =
  | 'home'
  | 'catalog'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'order_confirmed'
  | 'track'
  | 'account'
  | 'admin';
