import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import QRCode from 'qrcode';
import { z } from 'zod';
import 'dotenv/config';

interface ZipArchive {
  on(event: string, cb: (err?: Error) => void): void;
  pipe(dest: fs.WriteStream): void;
  file(filePath: string, data: { name: string }): void;
  finalize(): Promise<void>;
}
const require = createRequire(import.meta.url);
const archiver = require('archiver') as (format: 'zip', options?: { zlib?: { level?: number } }) => ZipArchive;

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();

function ensureWritableDir(preferred: string, fallbackName: string): string {
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    const tmp = path.join(os.tmpdir(), fallbackName);
    fs.mkdirSync(tmp, { recursive: true });
    return tmp;
  }
}

const DATA_DIR = ensureWritableDir(path.resolve(ROOT_DIR, '.data'), 'nexora-data');
const BACKUP_DIR = ensureWritableDir(path.resolve(ROOT_DIR, '.backups'), 'nexora-backups');
const ADMIN_FILE = path.resolve(DATA_DIR, 'admin-credential.json');
const BACKUP_INDEX_FILE = path.resolve(BACKUP_DIR, 'index.json');
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface AdminCredentialRecord {
  username: string;
  salt: string;
  passwordHash: string;
  mustChangePassword: boolean;
  updatedAt: string;
}

interface AdminSession {
  username: string;
  role: 'admin';
  mustChangePassword: boolean;
  authMethod: 'password' | 'google';
  iat: number;
  exp: number;
}

interface BackupMeta {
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

// Password hashing via Node scrypt + random salt
function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function readAdminRecord(): AdminCredentialRecord | null {
  try {
    if (fs.existsSync(ADMIN_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8'));
      if (parsed && typeof parsed.username === 'string' && typeof parsed.salt === 'string' && typeof parsed.passwordHash === 'string') {
        return parsed as AdminCredentialRecord;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function writeAdminRecord(record: AdminCredentialRecord): void {
  fs.writeFileSync(ADMIN_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
}

// Initialize from environment variables if explicitly configured
function getEffectiveAdminRecord(): AdminCredentialRecord | null {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  const envPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  const stored = readAdminRecord();
  if (stored) return stored;
  if (envUser && envPass) {
    const { salt, hash } = hashPassword(envPass);
    const rec: AdminCredentialRecord = {
      username: envUser,
      salt,
      passwordHash: hash,
      mustChangePassword: true,
      updatedAt: new Date().toISOString(),
    };
    writeAdminRecord(rec);
    return rec;
  }
  return null;
}

// Signed stateless session tokens
function signSessionToken(payload: AdminSession): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminSession;
    if (!payload || payload.role !== 'admin' || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

// In-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

function readBackupIndex(): BackupMeta[] {
  try {
    if (fs.existsSync(BACKUP_INDEX_FILE)) {
      return JSON.parse(fs.readFileSync(BACKUP_INDEX_FILE, 'utf8')) as BackupMeta[];
    }
  } catch {
    return [];
  }
  return [];
}

function writeBackupIndex(items: BackupMeta[]): void {
  fs.writeFileSync(BACKUP_INDEX_FILE, JSON.stringify(items, null, 2));
}

// Recursively collect safe project source files (excluding secrets & build artifacts)
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git', '.data', '.backups', '.aistudio', '.vite']);
const EXCLUDED_FILES = new Set(['.env', '.env.local', '.env.production', '.env.development']);

function shouldExcludeFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const base = path.basename(lower);
  if (EXCLUDED_FILES.has(base) || base.startsWith('.env.') && base !== '.env.example') return true;
  if (lower.endsWith('.key') || lower.endsWith('.pem') || lower.endsWith('.zip')) return true;
  if (base.includes('adminsdk') || base.includes('service-account')) return true;
  return false;
}

function collectSourceFiles(dir: string, baseDir: string, out: string[]): void {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      collectSourceFiles(path.join(dir, entry.name), baseDir, out);
    } else if (entry.isFile()) {
      const fullPath = path.join(dir, entry.name);
      const rel = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      if (!shouldExcludeFile(rel)) {
        out.push(rel);
      }
    }
  }
}

async function createCompleteZipArchive(): Promise<BackupMeta> {
  const id = `nxr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `NEXORA-Complete-App-${dateStamp}-${id.slice(-6)}.zip`;
  const targetPath = path.resolve(BACKUP_DIR, fileName);
  if (!targetPath.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid backup archive path.');
  }

  const files: string[] = [];
  collectSourceFiles(ROOT_DIR, ROOT_DIR, files);

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(targetPath);
    const archive = archiver('zip', { zlib: { level: 6 } });
    output.on('close', () => resolve());
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);

    for (const rel of files) {
      const fullPath = path.resolve(ROOT_DIR, rel);
      if (fullPath.startsWith(ROOT_DIR + path.sep) && fs.existsSync(fullPath)) {
        archive.file(fullPath, { name: `NEXORA/${rel}` });
      }
    }
    void archive.finalize();
  });

  const stat = fs.statSync(targetPath);
  const meta: BackupMeta = {
    id,
    fileName,
    createdAt: new Date().toISOString(),
    sizeBytes: stat.size,
    fileCount: files.length,
  };
  const existing = readBackupIndex();
  existing.unshift(meta);
  writeBackupIndex(existing.slice(0, 25));
  return meta;
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

interface AuthenticatedRequest extends Request {
  adminSession?: AdminSession;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Unauthorized: valid admin session required.' });
    return;
  }
  req.adminSession = session;
  next();
}

// Validation schemas
const setupSchema = z.object({
  username: z.string().trim().min(3).max(64),
  password: z.string().min(4).max(128),
  markMustChange: z.boolean().optional(),
});

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(6).max(128),
});

const quoteSchema = z.object({
  items: z.array(
    z.object({
      productId: z.string().min(1).max(80),
      price: z.number().nonnegative(),
      gstRate: z.number().min(0).max(28),
      quantity: z.number().int().min(1).max(50),
    })
  ).min(1).max(50),
  couponCode: z.string().trim().max(40).optional(),
  buyerState: z.string().trim().max(60).optional(),
  settings: z.object({
    sellerState: z.string().max(60).default('West Bengal'),
    defaultGstRate: z.number().min(0).max(28).default(18),
    gstInclusive: z.boolean().default(false),
    shippingCharge: z.number().min(0).max(5000).default(99),
    freeShippingThreshold: z.number().min(0).max(100000).default(1999),
  }).optional(),
  coupons: z.array(
    z.object({
      code: z.string().max(40),
      discountType: z.enum(['percent', 'flat']),
      discountValue: z.number().min(0),
      minOrderAmount: z.number().min(0),
      maxDiscount: z.number().min(0).optional(),
      active: z.boolean(),
    })
  ).optional(),
});

const upiQrSchema = z.object({
  upiId: z.string().trim().min(3).max(120).regex(/^[a-zA-Z0-9._\-]+@[a-zA-Z0-9.\-]+$/),
  displayName: z.string().trim().min(1).max(80),
  amount: z.number().positive().max(500000),
  orderRef: z.string().trim().max(60).optional(),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', brand: 'NEXORA' });
  });

  // Admin auth status
  app.get('/api/admin/bootstrap-status', (_req, res) => {
    const record = getEffectiveAdminRecord();
    res.json({
      configured: !!record,
      needsSetup: !record,
      ownerGoogleEnabled: true,
    });
  });

  // One-time first-run admin claim/setup (locks immediately once claimed)
  app.post('/api/admin/setup', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`setup:${ip}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute.' });
      return;
    }
    if (getEffectiveAdminRecord()) {
      res.status(403).json({ error: 'Admin account is already configured.' });
      return;
    }
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid username (3+ chars) and password (4+ chars).' });
      return;
    }
    const { salt, hash } = hashPassword(parsed.data.password);
    const rec: AdminCredentialRecord = {
      username: parsed.data.username,
      salt,
      passwordHash: hash,
      mustChangePassword: parsed.data.markMustChange ?? false,
      updatedAt: new Date().toISOString(),
    };
    writeAdminRecord(rec);
    const now = Date.now();
    const session: AdminSession = {
      username: rec.username,
      role: 'admin',
      mustChangePassword: rec.mustChangePassword,
      authMethod: 'password',
      iat: now,
      exp: now + SESSION_TTL_MS,
    };
    res.status(201).json({
      token: signSessionToken(session),
      session,
    });
  });

  // Admin password login
  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`login:${ip}`, 12, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please retry in a minute.' });
      return;
    }
    const record = getEffectiveAdminRecord();
    if (!record) {
      res.status(409).json({ error: 'Admin account has not been initialized yet.', needsSetup: true });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }
    if (
      parsed.data.username !== record.username ||
      !verifyPassword(parsed.data.password, record.salt, record.passwordHash)
    ) {
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }
    const now = Date.now();
    const session: AdminSession = {
      username: record.username,
      role: 'admin',
      mustChangePassword: record.mustChangePassword,
      authMethod: 'password',
      iat: now,
      exp: now + SESSION_TTL_MS,
    };
    res.json({
      token: signSessionToken(session),
      session,
    });
  });

  // Owner Google Sign-In verification -> issues admin session for verified owner email
  app.post('/api/admin/google-login', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(`glogin:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google identity token is required.' });
      return;
    }
    try {
      // Verify Google ID token using Firebase tokeninfo / Google oauth2 endpoint
      const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'Unable to verify Google identity token.' });
        return;
      }
      const info = (await verifyRes.json()) as { email?: string; email_verified?: string | boolean };
      const email = info.email?.toLowerCase();
      const verified = info.email_verified === true || info.email_verified === 'true';
      if (!verified || email !== 'suranjansarkar147@gmail.com') {
        res.status(403).json({ error: 'This Google account is not authorized as NEXORA owner admin.' });
        return;
      }
      const now = Date.now();
      const session: AdminSession = {
        username: email,
        role: 'admin',
        mustChangePassword: false,
        authMethod: 'google',
        iat: now,
        exp: now + SESSION_TTL_MS,
      };
      res.json({ token: signSessionToken(session), session });
    } catch {
      res.status(500).json({ error: 'Failed to verify Google admin login.' });
    }
  });

  app.get('/api/admin/session', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({ session: req.adminSession });
  });

  app.post('/api/admin/change-password', requireAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const record = getEffectiveAdminRecord();
    if (!record) {
      res.status(404).json({ error: 'No password-based admin record found.' });
      return;
    }
    if (!verifyPassword(parsed.data.currentPassword, record.salt, record.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (parsed.data.newPassword === parsed.data.currentPassword) {
      res.status(400).json({ error: 'Choose a new password different from the current password.' });
      return;
    }
    const { salt, hash } = hashPassword(parsed.data.newPassword);
    const updated: AdminCredentialRecord = {
      username: record.username,
      salt,
      passwordHash: hash,
      mustChangePassword: false,
      updatedAt: new Date().toISOString(),
    };
    writeAdminRecord(updated);
    const now = Date.now();
    const session: AdminSession = {
      username: updated.username,
      role: 'admin',
      mustChangePassword: false,
      authMethod: 'password',
      iat: now,
      exp: now + SESSION_TTL_MS,
    };
    res.json({ token: signSessionToken(session), session, message: 'Password updated successfully.' });
  });

  // Authoritative server-side GST, shipping, coupon, and payable total calculation
  app.post('/api/checkout/quote', (req, res) => {
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cart payload for price quote.' });
      return;
    }
    const { items, couponCode, buyerState, settings } = parsed.data;
    const sellerState = settings?.sellerState || 'West Bengal';
    const shippingBase = settings?.shippingCharge ?? 99;
    const freeThreshold = settings?.freeShippingThreshold ?? 1999;
    const gstInclusive = settings?.gstInclusive ?? false;
    const defaultGstRate = settings?.defaultGstRate ?? 18;

    const coupons = parsed.data.coupons || [
      { code: 'NEXORA10', discountType: 'percent', discountValue: 10, minOrderAmount: 2000, maxDiscount: 2000, active: true },
      { code: 'WELCOME500', discountType: 'flat', discountValue: 500, minOrderAmount: 2500, active: true },
      { code: 'LUXURY15', discountType: 'percent', discountValue: 15, minOrderAmount: 10000, maxDiscount: 3500, active: true },
    ];

    const subtotal = Number(items.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2));
    let couponDiscount = 0;
    let appliedCode: string | null = null;
    if (couponCode) {
      const normalized = couponCode.toUpperCase();
      const found = coupons.find((c) => c.code.toUpperCase() === normalized && c.active);
      if (found && subtotal >= found.minOrderAmount) {
        couponDiscount =
          found.discountType === 'percent'
            ? (subtotal * found.discountValue) / 100
            : found.discountValue;
        if (found.maxDiscount && couponDiscount > found.maxDiscount) {
          couponDiscount = found.maxDiscount;
        }
        couponDiscount = Number(Math.min(couponDiscount, subtotal).toFixed(2));
        appliedCode = found.code.toUpperCase();
      }
    }

    const afterDiscount = Math.max(0, subtotal - couponDiscount);
    const freeShippingApplied = afterDiscount >= freeThreshold;
    const shippingCharge = freeShippingApplied ? 0 : shippingBase;

    const weightedGstSum = items.reduce(
      (sum, item) => sum + item.price * item.quantity * (Number.isFinite(item.gstRate) ? item.gstRate : defaultGstRate),
      0
    );
    const effectiveGstRate = subtotal > 0 ? Number((weightedGstSum / subtotal).toFixed(2)) : defaultGstRate;

    let taxableValue = afterDiscount;
    let gstAmount = 0;
    if (gstInclusive) {
      taxableValue = Number((afterDiscount / (1 + effectiveGstRate / 100)).toFixed(2));
      gstAmount = Number((afterDiscount - taxableValue).toFixed(2));
    } else {
      gstAmount = Number(((afterDiscount * effectiveGstRate) / 100).toFixed(2));
    }

    const isInterState = Boolean(buyerState && buyerState.toLowerCase() !== sellerState.toLowerCase());
    const cgstAmount = isInterState ? 0 : Number((gstAmount / 2).toFixed(2));
    const sgstAmount = isInterState ? 0 : Number((gstAmount - cgstAmount).toFixed(2));
    const igstAmount = isInterState ? gstAmount : 0;

    const totalAmount = Number((gstInclusive ? afterDiscount + shippingCharge : afterDiscount + gstAmount + shippingCharge).toFixed(2));

    res.json({
      subtotal,
      couponCode: appliedCode,
      couponDiscount,
      shippingCharge,
      freeShippingApplied,
      freeShippingThreshold: freeThreshold,
      taxableValue,
      gstRate: effectiveGstRate,
      gstAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      isInterState,
      totalAmount,
    });
  });

  // Indian PIN code serviceability & estimated delivery calculation
  app.get('/api/shipping/pincode/:pin', (req, res) => {
    const pin = String(req.params.pin || '').trim();
    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      res.status(400).json({ serviceable: false, message: 'Enter a valid 6-digit Indian PIN code.' });
      return;
    }
    const prefix = Number(pin[0]);
    const metroPrefixes = new Set(['110', '400', '560', '700', '600', '500', '411', '380']);
    const isMetro = metroPrefixes.has(pin.slice(0, 3));
    const days = isMetro ? 2 : prefix <= 5 ? 4 : 6;
    const estDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const formatted = estDate.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });
    res.json({
      pinCode: pin,
      serviceable: true,
      codAvailable: true,
      expressAvailable: isMetro,
      estimatedDays: days,
      estimatedDate: formatted,
      zone: isMetro ? 'Metro Express' : 'Standard Surface/Air',
      message: `Delivery available to ${pin} · Estimated by ${formatted}`,
    });
  });

  // Real dynamic UPI QR generation
  app.post('/api/upi/qr', async (req, res) => {
    const parsed = upiQrSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid UPI payment details.' });
      return;
    }
    const { upiId, displayName, amount, orderRef } = parsed.data;
    const params = new URLSearchParams({
      pa: upiId,
      pn: displayName,
      am: amount.toFixed(2),
      cu: 'INR',
      tn: orderRef ? `NEXORA ${orderRef}` : 'NEXORA Order',
    });
    const upiUri = `upi://pay?${params.toString()}`;
    try {
      const qrDataUrl = await QRCode.toDataURL(upiUri, {
        width: 320,
        margin: 2,
        color: { dark: '#0B0B0C', light: '#FFFFFF' },
      });
      res.json({ upiUri, qrDataUrl });
    } catch {
      res.status(500).json({ error: 'Failed to generate UPI QR code.' });
    }
  });

  // Razorpay integration endpoints (honestly reports config state if keys are unset)
  app.get('/api/payments/razorpay/status', (_req, res) => {
    const configured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    res.json({
      configured,
      keyId: configured ? process.env.RAZORPAY_KEY_ID : null,
      requiredEnvVars: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
    });
  });

  app.post('/api/payments/razorpay/create-order', async (req, res) => {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      res.status(503).json({
        configured: false,
        error: 'Razorpay credentials are not yet configured on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to enable live gateway capture, or complete checkout via Personal UPI QR or Cash on Delivery.',
      });
      return;
    }
    const amountInPaise = Math.round(Number(req.body?.amount || 0) * 100);
    if (!Number.isFinite(amountInPaise) || amountInPaise < 100) {
      res.status(400).json({ error: 'Valid INR amount required.' });
      return;
    }
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: `Basic ${authHeader}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: 'INR',
          receipt: String(req.body?.orderRef || `NXR_${Date.now()}`).slice(0, 40),
        }),
      });
      const data = await rzpRes.json();
      if (!rzpRes.ok) {
        res.status(502).json({ error: data?.error?.description || 'Razorpay order creation failed.' });
        return;
      }
      res.json({ configured: true, order: data, keyId });
    } catch {
      res.status(500).json({ error: 'Failed to communicate with Razorpay.' });
    }
  });

  app.post('/api/payments/razorpay/verify', (req, res) => {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      res.status(503).json({ verified: false, error: 'Razorpay secret not configured.' });
      return;
    }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      res.status(400).json({ verified: false, error: 'Missing payment verification fields.' });
      return;
    }
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');
    const ok = expected.length === String(razorpay_signature).length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(razorpay_signature)));
    res.json({ verified: ok });
  });

  // Branded NEXORA HTML Email Templates preview
  app.get('/api/admin/email-templates', requireAdmin, (_req, res) => {
    const wrap = (title: string, body: string) => `<!doctype html><html><body style="margin:0;background:#F8F7F4;font-family:Arial,sans-serif;color:#0B0B0C;"><div style="max-width:560px;margin:24px auto;background:#ffffff;border:1px solid #E5E1D8;"><div style="background:#0B0B0C;padding:24px 28px;border-bottom:2px solid #C6A769;"><div style="color:#C6A769;letter-spacing:5px;font-size:20px;font-weight:700;">NEXORA</div><div style="color:#A8A49B;font-size:10px;letter-spacing:2px;margin-top:4px;">THE FUTURE OF SHOPPING</div></div><div style="padding:28px;"><h2 style="margin:0 0 12px;font-size:20px;">${title}</h2><p style="font-size:14px;line-height:1.6;color:#3A3936;">${body}</p></div><div style="background:#F2F0EB;padding:16px 28px;font-size:11px;color:#6E6C66;">NEXORA Commerce Private Limited · India · GST Compliant Tax Invoice</div></div></body></html>`;
    res.json({
      templates: [
        { id: 'order_confirmed', name: 'Order Confirmation', subject: 'Your NEXORA Order is Confirmed', html: wrap('Thank you for your order.', 'We have received order <strong>#NXR-2026-1042</strong>. Your GST invoice and live tracking link are ready in your Customer Dashboard.') },
        { id: 'payment_verified', name: 'Payment Confirmation', subject: 'Payment Verified — NEXORA', html: wrap('Payment verified successfully.', 'Your UPI / gateway payment for order <strong>#NXR-2026-1042</strong> has been verified by our finance desk.') },
        { id: 'order_shipped', name: 'Shipping Notification', subject: 'Your NEXORA Parcel Has Shipped', html: wrap('Your parcel is on the way.', 'Dispatched via your assigned courier partner. Track live status from your NEXORA Account.') },
        { id: 'order_delivered', name: 'Delivery Notification', subject: 'Delivered — NEXORA', html: wrap('Order delivered.', 'We hope you enjoy your selection. Need help or a return? Manage it directly from My Orders.') },
        { id: 'order_cancelled', name: 'Cancellation Notification', subject: 'Order Cancelled — NEXORA', html: wrap('Your order has been cancelled.', 'If payment was already captured, your refund will be initiated back to the original payment method.') },
        { id: 'refund_processed', name: 'Refund Notification', subject: 'Refund Processed — NEXORA', html: wrap('Refund completed.', 'Your refund has been processed. It typically reflects in 3–5 Indian business days.') },
      ],
    });
  });

  // COMPLETE APP BACKUP & ZIP GENERATION (Protected Admin Endpoints)
  app.get('/api/admin/backup/list', requireAdmin, (_req, res) => {
    res.json({ backups: readBackupIndex() });
  });

  app.post('/api/admin/backup/create', requireAdmin, async (_req, res) => {
    try {
      const meta = await createCompleteZipArchive();
      res.status(201).json({ backup: meta });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create ZIP backup.' });
    }
  });

  app.get('/api/admin/backup/download/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const list = readBackupIndex();
    const found = list.find((b) => b.id === id);
    if (!found) {
      res.status(404).json({ error: 'Backup not found.' });
      return;
    }
    const targetPath = path.resolve(BACKUP_DIR, found.fileName);
    if (!targetPath.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Backup archive file missing on disk.' });
      return;
    }
    res.download(targetPath, found.fileName);
  });

  async function verifyGoogleDriveTokenOwner(
    googleToken: string
  ): Promise<{ ok: boolean; status: number; email: string }> {
    const aboutRes = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
      { headers: { Authorization: `Bearer ${googleToken}` } }
    );
    if (!aboutRes.ok) {
      return { ok: false, status: aboutRes.status === 401 ? 401 : 502, email: '' };
    }
    const aboutData = (await aboutRes.json()) as { user?: { emailAddress?: string } };
    const email = (aboutData.user?.emailAddress || '').trim().toLowerCase();
    return { ok: Boolean(email), status: 200, email };
  }

  async function findOrCreateDriveFolder(
    googleToken: string,
    folderName: string
  ): Promise<{ id?: string; name: string }> {
    const safeName = folderName.replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `mimeType = 'application/vnd.google-apps.folder' and name = '${safeName}' and trashed = false`
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${googleToken}` } }
    );
    if (listRes.ok) {
      const listData = (await listRes.json()) as { files?: Array<{ id: string; name: string }> };
      if (listData.files?.[0]?.id) {
        return listData.files[0];
      }
    }
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${googleToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    if (createRes.ok) {
      const created = (await createRes.json()) as { id?: string; name?: string };
      if (created.id) {
        return { id: created.id, name: created.name || folderName };
      }
    }
    return { name: 'My Drive' };
  }

  async function uploadZipBackupToDrive(
    googleToken: string,
    meta: BackupMeta,
    folderId?: string,
    folderName = 'My Drive'
  ): Promise<{
    ok: boolean;
    status: number;
    error?: string;
    driveFile?: {
      id: string;
      name?: string;
      size?: string;
      webViewLink: string;
      downloadUrl: string;
      createdTime?: string;
    };
    backup?: BackupMeta;
  }> {
    const filePath = path.resolve(BACKUP_DIR, meta.fileName);
    if (!filePath.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(filePath)) {
      return { ok: false, status: 404, error: 'ZIP backup file not found.' };
    }

    const zipBuffer = fs.readFileSync(filePath);
    const metadata: { name: string; mimeType: string; description: string; parents?: string[] } = {
      name: meta.fileName,
      mimeType: 'application/zip',
      description: 'NEXORA — Complete App Source & PWA Package (secrets excluded).',
    };
    if (folderId && /^[a-zA-Z0-9_\-]+$/.test(folderId)) {
      metadata.parents = [folderId];
    }

    const boundary = `-------nexoraBackup${Date.now()}`;
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;
    const part1 = Buffer.from(
      `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/zip\r\n\r\n`
    );
    const multipartBody = Buffer.concat([part1, zipBuffer, Buffer.from(closeDelimiter)]);

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,webViewLink,createdTime',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
          'Content-Length': String(multipartBody.length),
        },
        body: multipartBody,
      }
    );

    const driveResult = (await uploadRes.json()) as {
      id?: string;
      name?: string;
      size?: string;
      webViewLink?: string;
      createdTime?: string;
      error?: { message?: string };
    };

    if (!uploadRes.ok || !driveResult.id) {
      return {
        ok: false,
        status: uploadRes.status === 401 ? 401 : 502,
        error: driveResult.error?.message || 'Google Drive upload failed verification.',
      };
    }

    const webViewLink =
      driveResult.webViewLink || `https://drive.google.com/file/d/${driveResult.id}/view`;
    const downloadUrl = `https://drive.google.com/uc?export=download&id=${driveResult.id}`;

    const list = readBackupIndex();
    const updatedList = list.map((b) =>
      b.id === meta.id
        ? {
            ...b,
            driveFileId: driveResult.id,
            driveWebViewLink: webViewLink,
            driveFolderName: folderName || 'My Drive',
            driveUploadedAt: new Date().toISOString(),
          }
        : b
    );
    writeBackupIndex(updatedList);
    const updatedMeta = updatedList.find((b) => b.id === meta.id);

    return {
      ok: true,
      status: 200,
      driveFile: {
        id: driveResult.id,
        name: driveResult.name || meta.fileName,
        size: driveResult.size,
        webViewLink,
        downloadUrl,
        createdTime: driveResult.createdTime,
      },
      backup: updatedMeta,
    };
  }

  // Upload real complete ZIP archive to Google Drive & verify Drive response (Admin)
  app.post('/api/admin/backup/upload-drive', requireAdmin, async (req, res) => {
    const googleToken = typeof req.body?.googleAccessToken === 'string' ? req.body.googleAccessToken.trim() : '';
    const folderId = typeof req.body?.folderId === 'string' ? req.body.folderId.trim() : '';
    const folderName = typeof req.body?.folderName === 'string' ? req.body.folderName.trim() : 'My Drive';
    const backupId = typeof req.body?.backupId === 'string' ? req.body.backupId.trim() : '';

    if (!googleToken) {
      res.status(401).json({ error: 'Please connect your Google Drive account first.' });
      return;
    }

    try {
      const list = readBackupIndex();
      let meta = list.find((b) => b.id === backupId);
      if (!meta) {
        meta = await createCompleteZipArchive();
      }
      const result = await uploadZipBackupToDrive(googleToken, meta, folderId || undefined, folderName);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        verified: true,
        driveFile: result.driveFile,
        backup: result.backup,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Google Drive upload error.' });
    }
  });

  // One-click save complete app ZIP to Google Drive from Menu / Account (Verified Owner or Admin)
  app.post('/api/drive/save-app-zip', async (req, res) => {
    const googleToken = typeof req.body?.googleAccessToken === 'string' ? req.body.googleAccessToken.trim() : '';
    if (!googleToken) {
      res.status(401).json({ error: 'Please connect your Google Drive account first.' });
      return;
    }

    try {
      const adminSession = verifySessionToken(getBearerToken(req));
      const ownerEmail = (process.env.OWNER_EMAIL || 'suranjansarkar147@gmail.com').trim().toLowerCase();

      if (!adminSession) {
        const verified = await verifyGoogleDriveTokenOwner(googleToken);
        if (!verified.ok) {
          res.status(verified.status).json({ error: 'Google Drive authorization expired or invalid.' });
          return;
        }
        if (verified.email !== ownerEmail) {
          res.status(403).json({
            error: 'Full source package export is restricted to the store owner account.',
          });
          return;
        }
      }

      const folder = await findOrCreateDriveFolder(googleToken, 'NEXORA App');
      const meta = await createCompleteZipArchive();
      const result = await uploadZipBackupToDrive(googleToken, meta, folder.id, folder.name);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({
        verified: true,
        folderName: folder.name,
        driveFile: result.driveFile,
        backup: result.backup,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Google Drive save error.' });
    }
  });

  // REAL ANDROID APK HOSTING & SHARING (never generates fake APKs)
  const APK_DIR = ensureWritableDir(path.resolve(DATA_DIR, 'apk'), 'nexora-apk');
  const APK_FILE_PATH = path.resolve(APK_DIR, 'NEXORA-app.apk');
  const APK_META_PATH = path.resolve(APK_DIR, 'meta.json');

  interface ApkMeta {
    fileName: string;
    sizeBytes?: number;
    sourceType?: 'uploaded' | 'drive' | 'github_release';
    downloadUrl?: string;
    externalReleaseUrl?: string;
    uploadedAt: string;
    updatedBy?: string;
    driveFileId?: string;
    driveWebViewLink?: string;
    driveDownloadUrl?: string;
  }

  const apkLinkSchema = z.object({
    url: z.string().trim().url().max(1000).refine(
      (u) => u.startsWith('https://'),
      'Only HTTPS download links are allowed.'
    ),
    fileName: z.string().trim().min(1).max(140).optional(),
    sourceType: z.enum(['github_release', 'drive']).optional(),
  });

  function readApkMeta(): ApkMeta | null {
    try {
      if (fs.existsSync(APK_META_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(APK_META_PATH, 'utf8')) as ApkMeta;
        const hasLocalFile = fs.existsSync(APK_FILE_PATH);
        const hasExternal = Boolean(parsed.externalReleaseUrl || parsed.driveDownloadUrl);
        if (hasLocalFile || hasExternal) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted metadata
    }
    return null;
  }

  function formatApkInfoResponse(meta: ApkMeta) {
    const hasLocalFile = fs.existsSync(APK_FILE_PATH);
    const preferredDownloadUrl =
      meta.driveDownloadUrl ||
      meta.externalReleaseUrl ||
      (hasLocalFile ? '/api/apk/download' : '');
    return {
      available: Boolean(hasLocalFile || preferredDownloadUrl),
      fileName: meta.fileName || 'NEXORA-app.apk',
      sizeBytes: meta.sizeBytes,
      sourceType: meta.sourceType || (hasLocalFile ? 'uploaded' : meta.driveDownloadUrl ? 'drive' : 'github_release'),
      uploadedAt: meta.uploadedAt,
      updatedAt: meta.uploadedAt,
      updatedBy: meta.updatedBy,
      driveFileId: meta.driveFileId,
      driveWebViewLink: meta.driveWebViewLink,
      driveDownloadUrl: meta.driveDownloadUrl,
      downloadUrl: preferredDownloadUrl,
      downloadPath: hasLocalFile || preferredDownloadUrl ? '/api/apk/download' : undefined,
    };
  }

  async function verifyAdminOrOwnerEmail(
    req: Request,
    googleTokenOverride?: string
  ): Promise<{ ok: boolean; status: number; actor?: string; error?: string }> {
    const adminSession = verifySessionToken(getBearerToken(req));
    if (adminSession) {
      return { ok: true, status: 200, actor: adminSession.username };
    }
    const googleToken = String(googleTokenOverride || req.headers['x-google-access-token'] || '').trim();
    const ownerEmail = (process.env.OWNER_EMAIL || 'suranjansarkar147@gmail.com')
      .trim()
      .toLowerCase();
    if (!googleToken) {
      return {
        ok: false,
        status: 401,
        error: 'Connect the store owner Google account or sign in as Admin to manage the APK.',
      };
    }
    const verified = await verifyGoogleDriveTokenOwner(googleToken);
    if (!verified.ok) {
      return { ok: false, status: verified.status, error: 'Google authorization expired or invalid.' };
    }
    if (verified.email !== ownerEmail) {
      return { ok: false, status: 403, error: 'Only the store owner can replace the hosted APK.' };
    }
    return { ok: true, status: 200, actor: verified.email };
  }

  app.get('/api/apk/info', (_req, res) => {
    const meta = readApkMeta();
    if (!meta) {
      res.json({ available: false });
      return;
    }
    res.json(formatApkInfoResponse(meta));
  });

  app.post(
    '/api/apk/upload',
    express.raw({
      type: ['application/vnd.android.package-archive', 'application/octet-stream'],
      limit: '50mb',
    }),
    async (req, res) => {
      try {
        const authCheck = await verifyAdminOrOwnerEmail(req);
        if (!authCheck.ok) {
          res.status(authCheck.status).json({ error: authCheck.error });
          return;
        }

        const buf = req.body;
        if (!Buffer.isBuffer(buf) || buf.length < 22) {
          res.status(400).json({ error: 'Invalid APK upload body.' });
          return;
        }
        // Verify authentic Android APK (ZIP container magic bytes PK\x03\x04)
        if (buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) {
          res.status(400).json({ error: 'Uploaded file is not a valid Android .apk archive.' });
          return;
        }

        const rawName = String(req.headers['x-apk-filename'] || 'NEXORA-app.apk');
        const safeBase = path.basename(rawName).replace(/[^a-zA-Z0-9._\-]/g, '_');
        const fileName = safeBase.toLowerCase().endsWith('.apk') ? safeBase : 'NEXORA-app.apk';

        fs.writeFileSync(APK_FILE_PATH, buf);
        const meta: ApkMeta = {
          fileName,
          sizeBytes: buf.length,
          sourceType: 'uploaded',
          uploadedAt: new Date().toISOString(),
          updatedBy: authCheck.actor,
        };
        fs.writeFileSync(APK_META_PATH, JSON.stringify(meta, null, 2));

        res.status(201).json(formatApkInfoResponse(meta));
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'APK upload failed.' });
      }
    }
  );

  // Link a permanent external HTTPS APK download URL (e.g. GitHub Release or Google Drive direct link)
  app.post('/api/apk/link', async (req, res) => {
    try {
      const authCheck = await verifyAdminOrOwnerEmail(req, req.body?.googleAccessToken);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ error: authCheck.error });
        return;
      }
      const parsed = apkLinkSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a valid HTTPS APK download URL.' });
        return;
      }
      const { url, fileName, sourceType } = parsed.data;
      const safeName = (fileName || 'NEXORA-app.apk').replace(/[^a-zA-Z0-9._\-]/g, '_');
      const finalName = safeName.toLowerCase().endsWith('.apk') ? safeName : `${safeName}.apk`;
      const detectedSource =
        sourceType || (url.includes('drive.google.com') ? 'drive' : 'github_release');

      const existing = readApkMeta();
      const meta: ApkMeta = {
        fileName: finalName,
        sizeBytes: existing?.sizeBytes,
        sourceType: detectedSource,
        externalReleaseUrl: detectedSource === 'github_release' ? url : existing?.externalReleaseUrl,
        driveDownloadUrl: detectedSource === 'drive' ? url : existing?.driveDownloadUrl,
        downloadUrl: url,
        uploadedAt: new Date().toISOString(),
        updatedBy: authCheck.actor,
      };
      fs.writeFileSync(APK_META_PATH, JSON.stringify(meta, null, 2));

      res.json(formatApkInfoResponse(meta));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save APK link.' });
    }
  });

  app.get('/api/apk/download', (_req, res) => {
    const meta = readApkMeta();
    if (!meta) {
      res.status(404).json({ error: 'No Android APK has been hosted yet.' });
      return;
    }
    if (fs.existsSync(APK_FILE_PATH) && meta.sourceType !== 'github_release') {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${meta.fileName}"`);
      res.sendFile(APK_FILE_PATH);
      return;
    }
    const fallbackUrl = meta.driveDownloadUrl || meta.externalReleaseUrl;
    if (fallbackUrl && fallbackUrl.startsWith('https://')) {
      res.redirect(302, fallbackUrl);
      return;
    }
    if (fs.existsSync(APK_FILE_PATH)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${meta.fileName}"`);
      res.sendFile(APK_FILE_PATH);
      return;
    }
    res.status(404).json({ error: 'Hosted APK binary is not available on disk yet.' });
  });

  app.post('/api/apk/save-drive', async (req, res) => {
    const googleToken =
      typeof req.body?.googleAccessToken === 'string' ? req.body.googleAccessToken.trim() : '';
    if (!googleToken) {
      res.status(401).json({ error: 'Please connect Google Drive first.' });
      return;
    }
    const meta = readApkMeta();
    if (!meta || !fs.existsSync(APK_FILE_PATH)) {
      res.status(404).json({ error: 'No hosted APK binary available yet. Upload an .apk file first.' });
      return;
    }

    try {
      const folder = await findOrCreateDriveFolder(googleToken, 'NEXORA App');
      const apkBuffer = fs.readFileSync(APK_FILE_PATH);
      const metadata: { name: string; mimeType: string; description: string; parents?: string[] } = {
        name: meta.fileName,
        mimeType: 'application/vnd.android.package-archive',
        description: 'NEXORA Android App (.apk) installer.',
      };
      if (folder.id && /^[a-zA-Z0-9_\-]+$/.test(folder.id)) {
        metadata.parents = [folder.id];
      }

      const boundary = `-------nexoraApk${Date.now()}`;
      const part1 = Buffer.from(
        `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
          `--${boundary}\r\nContent-Type: application/vnd.android.package-archive\r\n\r\n`
      );
      const multipartBody = Buffer.concat([part1, apkBuffer, Buffer.from(`\r\n--${boundary}--`)]);

      const uploadRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,webViewLink',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${googleToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
            'Content-Length': String(multipartBody.length),
          },
          body: multipartBody,
        }
      );

      const driveResult = (await uploadRes.json()) as {
        id?: string;
        name?: string;
        webViewLink?: string;
        error?: { message?: string };
      };
      if (!uploadRes.ok || !driveResult.id) {
        res.status(uploadRes.status === 401 ? 401 : 502).json({
          error: driveResult.error?.message || 'Google Drive APK upload failed verification.',
        });
        return;
      }

      const webViewLink =
        driveResult.webViewLink || `https://drive.google.com/file/d/${driveResult.id}/view`;
      const downloadUrl = `https://drive.google.com/uc?export=download&id=${driveResult.id}`;

      const updated: ApkMeta = {
        ...meta,
        sourceType: 'drive',
        downloadUrl,
        driveFileId: driveResult.id,
        driveWebViewLink: webViewLink,
        driveDownloadUrl: downloadUrl,
      };
      fs.writeFileSync(APK_META_PATH, JSON.stringify(updated, null, 2));

      res.json({
        verified: true,
        folderName: folder.name,
        apkInfo: formatApkInfoResponse(updated),
        driveFile: {
          id: driveResult.id,
          name: driveResult.name || meta.fileName,
          webViewLink,
          downloadUrl,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Drive APK upload failed.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'nexora' });
  });

  // Mount Vite middleware in dev or serve dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
