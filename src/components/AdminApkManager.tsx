import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Link2,
  RefreshCw,
  Smartphone,
  Upload,
} from 'lucide-react';
import { Language, LatestApkRecord } from '../types';
import { t } from '../lib/i18n';
import { formatBytes, formatShortDate } from '../lib/format';
import {
  clearCachedDriveAccessToken,
  connectGoogleDriveOAuth,
  getCachedDriveAccessToken,
} from '../lib/firebase';
import {
  adminSaveLatestApkRecord,
  fetchLatestApkRecord,
} from '../lib/store-data';

interface AdminApkManagerProps {
  lang: Language;
  adminToken: string;
  adminUsername: string;
  onNotify: (msg: string) => void;
}

async function isValidApkFile(file: File): Promise<boolean> {
  if (!file.name.toLowerCase().endsWith('.apk') || file.size < 22) return false;
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
}

export const AdminApkManager: React.FC<AdminApkManagerProps> = ({
  lang,
  adminToken,
  adminUsername,
  onNotify,
}) => {
  const [apkInfo, setApkInfo] = useState<LatestApkRecord>({ available: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const manifestUrl = `${origin}/manifest.webmanifest`;

  const loadInfo = async () => {
    setLoading(true);
    try {
      const [serverRes, fsRecord] = await Promise.all([
        fetch('/api/apk/info').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetchLatestApkRecord(),
      ]);
      const serverInfo = serverRes as LatestApkRecord | null;
      if (serverInfo?.available) {
        setApkInfo(serverInfo);
        if (serverInfo.downloadUrl && serverInfo.downloadUrl.startsWith('https://')) {
          setLinkUrl(serverInfo.downloadUrl);
        }
      } else if (fsRecord?.available) {
        setApkInfo(fsRecord);
        if (fsRecord.downloadUrl && fsRecord.downloadUrl.startsWith('https://')) {
          setLinkUrl(fsRecord.downloadUrl);
        }
      } else {
        setApkInfo({ available: false });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInfo();
  }, []);

  const persistMetadataBestEffort = async (info: LatestApkRecord) => {
    if (!info.available) return;
    try {
      await adminSaveLatestApkRecord({
        available: true,
        fileName: info.fileName || 'NEXORA-app.apk',
        sizeBytes: info.sizeBytes,
        sourceType: info.sourceType || 'uploaded',
        downloadUrl: info.downloadUrl || info.driveDownloadUrl || '/api/apk/download',
        driveFileId: info.driveFileId,
        driveWebViewLink: info.driveWebViewLink,
        driveDownloadUrl: info.driveDownloadUrl,
        updatedBy: adminUsername,
      });
    } catch {
      // Server metadata remains active if Firestore admin auth is not signed into Firebase Auth
    }
  };

  const handleReplaceApk = async (file: File | undefined) => {
    setErrorMsg('');
    setStatusMsg('');
    if (!file) return;
    const valid = await isValidApkFile(file);
    if (!valid) {
      setErrorMsg(t(lang, 'apkErrInvalidFile'));
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/apk/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/vnd.android.package-archive',
          'X-Apk-Filename': file.name,
        },
        body: file,
      });
      const data = (await res.json()) as LatestApkRecord & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'APK upload failed.');
      }
      setApkInfo(data);
      await persistMetadataBestEffort(data);
      setStatusMsg(`${t(lang, 'apkMsgHosted')} (${data.fileName || file.name})`);
      onNotify(t(lang, 'apkMsgHosted'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'APK upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncToDrive = async () => {
    setErrorMsg('');
    setStatusMsg('');
    let token = getCachedDriveAccessToken();
    if (!token) {
      try {
        const authRes = await connectGoogleDriveOAuth();
        token = authRes.accessToken;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t(lang, 'apkErrDrivePopup'));
        return;
      }
    }

    setBusy(true);
    try {
      const res = await fetch('/api/apk/save-drive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ googleAccessToken: token }),
      });
      if (res.status === 401) {
        clearCachedDriveAccessToken();
        throw new Error(t(lang, 'apkErrDriveExpired'));
      }
      const data = (await res.json()) as {
        verified?: boolean;
        apkInfo?: LatestApkRecord;
        driveFile?: { id?: string; name?: string; webViewLink?: string; downloadUrl?: string };
        error?: string;
      };
      if (!res.ok || !data.verified || !data.driveFile?.id) {
        throw new Error(data.error || 'Google Drive APK sync failed.');
      }

      const updated: LatestApkRecord = data.apkInfo || {
        ...apkInfo,
        available: true,
        sourceType: 'drive',
        driveFileId: data.driveFile.id,
        driveWebViewLink: data.driveFile.webViewLink,
        driveDownloadUrl: data.driveFile.downloadUrl,
        downloadUrl: data.driveFile.downloadUrl,
      };
      setApkInfo(updated);
      await persistMetadataBestEffort(updated);
      setStatusMsg(t(lang, 'apkMsgDriveSaved'));
      onNotify(t(lang, 'apkMsgDriveSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExternalLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const trimmed = linkUrl.trim();
    if (!trimmed.startsWith('https://')) {
      setErrorMsg('Please enter a valid HTTPS download link.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/apk/link', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: trimmed,
          fileName: 'NEXORA-app.apk',
          sourceType: trimmed.includes('drive.google.com') ? 'drive' : 'github_release',
        }),
      });
      const data = (await res.json()) as LatestApkRecord & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not save APK link.');
      }
      setApkInfo(data);
      await persistMetadataBestEffort(data);
      setStatusMsg(t(lang, 'apkMsgHosted'));
      onNotify(t(lang, 'apkMsgHosted'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save APK link.');
    } finally {
      setBusy(false);
    }
  };

  const sourceLabel =
    apkInfo.sourceType === 'drive'
      ? t(lang, 'apkSourceDrive')
      : apkInfo.sourceType === 'github_release'
        ? t(lang, 'apkSourceGithub')
        : t(lang, 'apkSourceUploaded');

  const activeDownloadUrl = apkInfo.driveDownloadUrl || apkInfo.downloadUrl || apkInfo.downloadPath || '';

  return (
    <div className="bg-white rounded-2xl border border-[#EAECF0] p-5 md:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#101828] flex items-center gap-2">
            <Smartphone className="w-4.5 h-4.5 text-[#00B87C]" />
            {t(lang, 'apkAdminTitle')}
          </h2>
          <p className="text-xs text-[#667085] max-w-2xl leading-relaxed">
            {t(lang, 'apkAdminDesc')}
          </p>
        </div>
        <button
          onClick={() => void loadInfo()}
          disabled={loading || busy}
          className="self-start inline-flex items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white hover:bg-[#F9FAFB] px-3 py-1.5 text-xs font-semibold text-[#344054] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t(lang, 'apkRefreshBtn')}
        </button>
      </div>

      {/* Single latest APK status row */}
      <div className="rounded-xl bg-[#F9FAFB] border border-[#EAECF0] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        {loading ? (
          <span className="text-xs text-[#667085]">Loading APK status...</span>
        ) : apkInfo.available ? (
          <>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#00B87C] shrink-0" />
                <span className="text-sm font-bold text-[#101828] font-mono truncate">
                  {apkInfo.fileName || 'NEXORA-app.apk'}
                </span>
              </div>
              <p className="text-[11px] text-[#667085]">
                {sourceLabel}
                {apkInfo.sizeBytes ? ` · ${formatBytes(apkInfo.sizeBytes)}` : ''}
                {(apkInfo.updatedAt || apkInfo.uploadedAt)
                  ? ` · ${formatShortDate(apkInfo.updatedAt || apkInfo.uploadedAt || '')}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeDownloadUrl && (
                <a
                  href={activeDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white hover:border-[#00B87C] px-3 py-1.5 text-xs font-semibold text-[#344054]"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t(lang, 'apkDownloadBtn')}
                </a>
              )}
              {apkInfo.driveWebViewLink && (
                <a
                  href={apkInfo.driveWebViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAECF0] bg-white hover:border-[#00B87C] px-3 py-1.5 text-xs font-semibold text-[#344054]"
                >
                  {t(lang, 'apkOpenLabel')}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 text-xs text-[#667085]">
            <span className="w-2 h-2 rounded-full bg-[#D0D5DD] shrink-0" />
            <span>{t(lang, 'apkAdminNoFile')}</span>
          </div>
        )}
      </div>

      {/* Primary Replace + Sync to Drive controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="h-10 rounded-xl bg-[#00B87C] hover:bg-[#009F6B] text-white px-4 inline-flex items-center gap-2 text-xs font-bold cursor-pointer transition-colors">
          <Upload className="w-4 h-4" />
          {apkInfo.available ? t(lang, 'apkReplaceBtn') : t(lang, 'apkChooseBtn')}
          <input
            type="file"
            accept=".apk,application/vnd.android.package-archive"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              void handleReplaceApk(e.target.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </label>

        {apkInfo.available && (
          <button
            onClick={() => void handleSyncToDrive()}
            disabled={busy}
            className="h-10 rounded-xl border border-[#EAECF0] bg-white hover:border-[#00B87C] text-[#101828] px-4 inline-flex items-center gap-2 text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {busy ? (
              <RefreshCw className="w-4 h-4 animate-spin text-[#00B87C]" />
            ) : (
              <CloudUpload className="w-4 h-4 text-[#00B87C]" />
            )}
            {t(lang, 'apkAdminSyncDrive')}
          </button>
        )}
      </div>

      {/* Optional permanent HTTPS URL (GitHub Release or Drive direct link) */}
      <form onSubmit={(e) => void handleSaveExternalLink(e)} className="pt-4 border-t border-[#F2F4F7] space-y-2">
        <label className="block text-xs font-semibold text-[#344054]">
          {t(lang, 'apkAdminOrLink')}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              placeholder="https://github.com/<owner>/<repo>/releases/download/apk-v1.0.0/NEXORA-app.apk"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              className="w-full h-10 rounded-xl border border-[#EAECF0] bg-[#F9FAFB] pl-9 pr-3 text-xs font-mono text-[#101828] focus:outline-none focus:border-[#00B87C]"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !linkUrl.trim()}
            className="h-10 rounded-xl bg-[#111827] hover:bg-[#374151] text-white px-4 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {t(lang, 'apkAdminSaveLink')}
          </button>
        </div>
      </form>

      {/* Collapsible GitHub Actions setup summary */}
      <div className="rounded-xl border border-[#EAECF0] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((s) => !s)}
          className="w-full px-4 py-3 bg-[#F9FAFB] flex items-center justify-between text-xs font-semibold text-[#344054] cursor-pointer"
        >
          <span>{t(lang, 'apkAdminBuildGuide')}</span>
          {showGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showGuide && (
          <div className="p-4 text-xs text-[#475467] space-y-2.5 bg-white">
            <p className="leading-relaxed">{t(lang, 'apkAdminBuildNote')}</p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono bg-[#F9FAFB] border border-[#EAECF0] rounded-lg px-3 py-2">
              <span className="text-[#667085]">Package:</span>
              <span className="font-semibold text-[#101828]">com.nexora.shopping</span>
              <span className="text-[#D0D5DD]">|</span>
              <span className="text-[#667085]">Manifest:</span>
              <span className="truncate max-w-xs text-[#101828]">{manifestUrl}</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(manifestUrl);
                    setCopiedManifest(true);
                    setTimeout(() => setCopiedManifest(false), 1800);
                  } catch {
                    // ignore clipboard refusal
                  }
                }}
                className="ml-auto inline-flex items-center gap-1 text-[#00B87C] font-sans font-semibold cursor-pointer"
              >
                {copiedManifest ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedManifest ? t(lang, 'apkCopiedBtn') : t(lang, 'apkCopyBtn')}
              </button>
            </div>
            <p className="text-[11px] text-[#667085]">
              Secrets: <code>SIGNING_KEY_BASE64</code>, <code>BUBBLEWRAP_KEYSTORE_PASSWORD</code>, <code>BUBBLEWRAP_KEY_PASSWORD</code>
            </p>
          </div>
        )}
      </div>

      {statusMsg && <p className="text-xs font-semibold text-[#027A48]">{statusMsg}</p>}
      {errorMsg && <p className="text-xs font-semibold text-[#B42318]">{errorMsg}</p>}
    </div>
  );
};
