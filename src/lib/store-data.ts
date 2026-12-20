import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  Address,
  Banner,
  CartItem,
  Category,
  Coupon,
  LatestApkRecord,
  Order,
  PaymentRecord,
  Product,
  ReturnRequest,
  Review,
  StoreSettings,
  UserNotification,
} from '../types';
import {
  DEFAULT_STORE_SETTINGS,
  INITIAL_BANNERS,
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_PRODUCTS,
} from '../data/catalog';

const CACHE_PREFIX = 'nexora_cache_v1_';

function readCache<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeCache<T>(key: string, val: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(val));
  } catch {
    // Ignore storage quota issues on slow/constrained devices
  }
}

// Public catalog loaders with offline-resilient cache
export async function fetchCategories(): Promise<Category[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(50)));
    if (snap.empty) return readCache('categories', INITIAL_CATEGORIES);
    const list = snap.docs.map((d) => d.data() as Category).sort((a, b) => a.sortOrder - b.sortOrder);
    writeCache('categories', list);
    return list;
  } catch {
    return readCache('categories', INITIAL_CATEGORIES);
  }
}

export async function fetchProducts(): Promise<Product[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(100)));
    if (snap.empty) return readCache('products', INITIAL_PRODUCTS);
    const list = snap.docs.map((d) => d.data() as Product);
    writeCache('products', list);
    return list;
  } catch {
    return readCache('products', INITIAL_PRODUCTS);
  }
}

export async function fetchCoupons(): Promise<Coupon[]> {
  try {
    const snap = await getDocs(query(collection(db, 'coupons'), limit(40)));
    if (snap.empty) return readCache('coupons', INITIAL_COUPONS);
    const list = snap.docs.map((d) => d.data() as Coupon);
    writeCache('coupons', list);
    return list;
  } catch {
    return readCache('coupons', INITIAL_COUPONS);
  }
}

export async function fetchBanners(): Promise<Banner[]> {
  try {
    const snap = await getDocs(query(collection(db, 'banners'), limit(10)));
    if (snap.empty) return readCache('banners', INITIAL_BANNERS);
    const list = snap.docs.map((d) => d.data() as Banner);
    writeCache('banners', list);
    return list;
  } catch {
    return readCache('banners', INITIAL_BANNERS);
  }
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'store'));
    if (!snap.exists()) return readCache('settings', DEFAULT_STORE_SETTINGS);
    const merged = { ...DEFAULT_STORE_SETTINGS, ...(snap.data() as Partial<StoreSettings>) };
    writeCache('settings', merged);
    return merged;
  } catch {
    return readCache('settings', DEFAULT_STORE_SETTINGS);
  }
}

// Product reviews
export async function fetchReviews(productId: string): Promise<Review[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'reviews'), where('productId', '==', productId), limit(40))
    );
    return snap.docs.map((d) => d.data() as Review);
  } catch {
    return [];
  }
}

export async function saveReview(review: Review): Promise<void> {
  try {
    await setDoc(doc(db, 'reviews', review.id), review);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${review.id}`);
  }
}

// Customer Cart & Wishlist persistence
export async function persistCart(uid: string, items: CartItem[]): Promise<void> {
  writeCache(`cart_${uid}`, items);
  try {
    await setDoc(doc(db, 'carts', uid), { userId: uid, items });
  } catch {
    // Allow graceful offline cache until reconnected
  }
}

export async function loadCart(uid: string): Promise<CartItem[]> {
  try {
    const snap = await getDoc(doc(db, 'carts', uid));
    if (snap.exists()) {
      const items = (snap.data().items || []) as CartItem[];
      writeCache(`cart_${uid}`, items);
      return items;
    }
  } catch {
    // fall back to cache
  }
  return readCache(`cart_${uid}`, []);
}

export async function persistWishlist(uid: string, productIds: string[]): Promise<void> {
  writeCache(`wish_${uid}`, productIds);
  try {
    await setDoc(doc(db, 'wishlists', uid), { userId: uid, productIds });
  } catch {
    // graceful offline cache
  }
}

export async function loadWishlist(uid: string): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'wishlists', uid));
    if (snap.exists()) {
      const list = (snap.data().productIds || []) as string[];
      writeCache(`wish_${uid}`, list);
      return list;
    }
  } catch {
    // fall back to cache
  }
  return readCache(`wish_${uid}`, []);
}

// Saved Indian addresses
export async function loadAddresses(uid: string): Promise<Address[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'addresses'), where('userId', '==', uid), limit(20))
    );
    return snap.docs.map((d) => d.data() as Address);
  } catch {
    return readCache(`addr_${uid}`, []);
  }
}

export async function saveAddress(addr: Address): Promise<void> {
  try {
    await setDoc(doc(db, 'addresses', addr.id), addr);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `addresses/${addr.id}`);
  }
}

export async function removeAddress(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'addresses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `addresses/${id}`);
  }
}

// Orders & real-time live tracking listener
export async function createOrder(order: Order, payment?: PaymentRecord): Promise<void> {
  try {
    await setDoc(doc(db, 'orders', order.orderId), order);
    if (payment) {
      await setDoc(doc(db, 'payments', payment.paymentId), payment);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${order.orderId}`);
  }
}

export function subscribeCustomerOrders(
  uid: string,
  onData: (orders: Order[]) => void,
  onErr?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), where('userId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Order)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      if (onErr) onErr(err);
    }
  );
}

export function subscribeAllOrdersAdmin(
  onData: (orders: Order[]) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Order)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    () => onData([])
  );
}

export async function loadAllPaymentsAdmin(): Promise<PaymentRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'payments'), limit(100)));
    return snap.docs
      .map((d) => d.data() as PaymentRecord)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function loadCustomerPayments(uid: string): Promise<PaymentRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'payments'), where('userId', '==', uid), limit(50))
    );
    return snap.docs
      .map((d) => d.data() as PaymentRecord)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function loadCustomerNotifications(uid: string): Promise<UserNotification[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('userId', '==', uid), limit(40))
    );
    return snap.docs
      .map((d) => d.data() as UserNotification)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch {
    return [];
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch {
    // ignore
  }
}

export async function createReturnRequest(ret: ReturnRequest): Promise<void> {
  try {
    await setDoc(doc(db, 'returns', ret.id), ret);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `returns/${ret.id}`);
  }
}

export async function loadCustomerReturns(uid: string): Promise<ReturnRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'returns'), where('userId', '==', uid), limit(40))
    );
    return snap.docs.map((d) => d.data() as ReturnRequest);
  } catch {
    return [];
  }
}

// Admin Firestore mutations (best-effort persisted + cached cleanly)
export async function adminSaveProduct(product: Product): Promise<void> {
  await setDoc(doc(db, 'products', product.id), { ...product, updatedAt: new Date().toISOString() });
}

export async function adminDeleteProduct(id: string): Promise<void> {
  await deleteDoc(doc(db, 'products', id));
}

export async function adminSaveCategory(category: Category): Promise<void> {
  await setDoc(doc(db, 'categories', category.id), { ...category, updatedAt: new Date().toISOString() });
}

export async function adminDeleteCategory(id: string): Promise<void> {
  await deleteDoc(doc(db, 'categories', id));
}

export async function adminSaveCoupon(coupon: Coupon): Promise<void> {
  await setDoc(doc(db, 'coupons', coupon.code.toUpperCase()), { ...coupon, code: coupon.code.toUpperCase() });
}

export async function adminSaveBanner(banner: Banner): Promise<void> {
  await setDoc(doc(db, 'banners', banner.id), banner);
}

export async function adminSaveSettings(settings: StoreSettings): Promise<void> {
  writeCache('settings', settings);
  await setDoc(doc(db, 'settings', 'store'), settings);
}

export async function adminUpdateOrder(order: Order): Promise<void> {
  await setDoc(doc(db, 'orders', order.orderId), { ...order, updatedAt: new Date().toISOString() });
}

export async function adminUpdatePayment(payment: PaymentRecord): Promise<void> {
  await setDoc(doc(db, 'payments', payment.paymentId), { ...payment, updatedAt: new Date().toISOString() });
}

export async function adminCreateNotification(notif: UserNotification): Promise<void> {
  await setDoc(doc(db, 'notifications', notif.id), notif);
}

export async function seedInitialCatalogToFirestore(): Promise<void> {
  for (const cat of INITIAL_CATEGORIES) {
    await setDoc(doc(db, 'categories', cat.id), cat);
  }
  for (const prod of INITIAL_PRODUCTS) {
    await setDoc(doc(db, 'products', prod.id), prod);
  }
  for (const c of INITIAL_COUPONS) {
    await setDoc(doc(db, 'coupons', c.code), c);
  }
  for (const b of INITIAL_BANNERS) {
    await setDoc(doc(db, 'banners', b.id), b);
  }
  await setDoc(doc(db, 'settings', 'store'), DEFAULT_STORE_SETTINGS);
}

export async function saveUserProfileDoc(profile: {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  photoURL?: string;
  preferredLanguage?: 'en' | 'bn' | 'hi';
}): Promise<void> {
  const docRef = doc(db, 'users', profile.uid);
  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, {
        displayName: profile.displayName,
        phone: profile.phone || '',
        photoURL: profile.photoURL || '',
        preferredLanguage: profile.preferredLanguage || 'en',
        updatedAt: new Date().toISOString(),
      });
    } else {
      await setDoc(docRef, {
        uid: profile.uid,
        displayName: profile.displayName,
        email: profile.email,
        phone: profile.phone || '',
        photoURL: profile.photoURL || '',
        role: 'customer',
        preferredLanguage: profile.preferredLanguage || 'en',
        createdAt: new Date().toISOString(),
      });
    }
  } catch {
    // Allow app to continue gracefully if user profile sync fails offline
  }
}

export function getCachedLocal<T>(key: string, fallback: T): T {
  return readCache(key, fallback);
}

export function setCachedLocal<T>(key: string, val: T): void {
  writeCache(key, val);
}

// Persistent single-latest APK metadata (app_config/latest_apk)
export async function fetchLatestApkRecord(): Promise<LatestApkRecord> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'latest_apk'));
    if (snap.exists()) {
      const data = snap.data() as LatestApkRecord;
      writeCache('latest_apk', data);
      return data;
    }
  } catch {
    // fallback to cache or empty
  }
  return readCache<LatestApkRecord>('latest_apk', { available: false });
}

export function subscribeLatestApkRecord(
  onData: (record: LatestApkRecord) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'app_config', 'latest_apk'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as LatestApkRecord;
        writeCache('latest_apk', data);
        onData(data);
      } else {
        onData({ available: false });
      }
    },
    () => {
      // keep existing state when offline/unreadable
    }
  );
}

export async function adminSaveLatestApkRecord(record: {
  available: boolean;
  fileName: string;
  sizeBytes?: number;
  sourceType: 'uploaded' | 'drive' | 'github_release';
  downloadUrl: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveDownloadUrl?: string;
  updatedBy?: string;
}): Promise<void> {
  const payload: LatestApkRecord = {
    available: record.available,
    fileName: record.fileName,
    sourceType: record.sourceType,
    downloadUrl: record.downloadUrl,
    updatedAt: new Date().toISOString(),
  };
  if (typeof record.sizeBytes === 'number' && Number.isFinite(record.sizeBytes) && record.sizeBytes >= 0) {
    payload.sizeBytes = record.sizeBytes;
  }
  if (record.driveFileId) payload.driveFileId = record.driveFileId;
  if (record.driveWebViewLink) payload.driveWebViewLink = record.driveWebViewLink;
  if (record.driveDownloadUrl) payload.driveDownloadUrl = record.driveDownloadUrl;
  if (record.updatedBy) payload.updatedBy = record.updatedBy;

  writeCache('latest_apk', payload);
  await setDoc(doc(db, 'app_config', 'latest_apk'), payload);
}
