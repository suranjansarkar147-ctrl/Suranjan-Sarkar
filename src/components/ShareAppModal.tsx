import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FolderOpen,
  HardDrive,
  MessageCircle,
  RefreshCw,
  Share2,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { Language, LatestApkRecord } from '../types';
import { t } from '../lib/i18n';
import {
  clearCachedDriveAccessToken,
  connectGoogleDriveOAuth,
  getCachedDriveAccessToken,
} from '../lib/firebase';
import {
  adminSaveLatestApkRecord,
  fetchLatestApkRecord,
  subscribeLatestApkRecord,
} from '../lib/store-data';
import { formatBytes, formatShortDate } from '../lib/format';
import { NexoraLogo } from './BrandMark';
import { usePWAInstall } from './PWAControls';

interface ShareAppModalProps {
  open: boolean;
  lang?: Language;
  onClose: () => void;
  onNotify: (msg: string) => void;
  inline?: boolean;
}

interface SavedDriveFile {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  webViewLink?: string;
  downloadUrl: string;
}

const DEFAULT_SHARED_URL =
  typeof window !== 'undefined' ? window.location.origin : 'https://nexora.in';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeDriveDownloadUrl(id: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
}

async function isValidApkFile(file: File): Promise<boolean> {
  if (!file.name.toLowerCase().endsWith('.apk') || file.size < 22) return false;
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
}

export const ShareAppPanel: React.FC<{
  lang?: Language;
  onNotify: (msg: string) => void;
  compact?: boolean;
}> = ({ lang = 'en', onNotify, compact = false }) => {
  const shareUrl = DEFAULT_SHARED_URL;
  const safeShareUrl = escapeHtml(shareUrl);
  const shareText = `Check out NEXORA — The Future of Shopping. Premium Indian marketplace for fashion, electronics, watches, beauty & home:\n${shareUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Persistent hosted + optional local attached APK state
  const [hostedApk, setHostedApk] = useState<LatestApkRecord>({ available: false });
  const [localApk, setLocalApk] = useState<File | null>(null);
  const [apkBusy, setApkBusy] = useState(false);
  const [apkMsg, setApkMsg] = useState('');
  const [apkErr, setApkErr] = useState('');
  const [apkDriveLink, setApkDriveLink] = useState<{
    name: string;
    viewUrl: string;
    downloadUrl: string;
  } | null>(null);

  // General share & Drive state
  const [copied, setCopied] = useState(false);
  const [driveUploading, setDriveUploading] = useState(false);
  const [driveListing, setDriveListing] = useState(false);
  const [driveConnected, setDriveConnected] = useState(Boolean(getCachedDriveAccessToken()));
  const [savedFiles, setSavedFiles] = useState<SavedDriveFile[]>([]);
  const [driveResult, setDriveResult] = useState<{
    name: string;
    link: string;
    downloadUrl: string;
    kind: 'zip' | 'card' | 'apk';
    folderName?: string;
  } | null>(null);
  const [driveError, setDriveError] = useState('');
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const applyHostedInfo = (info: LatestApkRecord) => {
    setHostedApk(info);
    if (info.driveFileId && info.driveWebViewLink) {
      setApkDriveLink({
        name: info.fileName || 'NEXORA-app.apk',
        viewUrl: info.driveWebViewLink,
        downloadUrl: info.driveDownloadUrl || makeDriveDownloadUrl(info.driveFileId),
      });
    }
  };

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      try {
        const [serverRes, fsRecord] = await Promise.all([
          fetch('/api/apk/info').then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetchLatestApkRecord(),
        ]);
        if (!active) return;
        const serverInfo = serverRes as LatestApkRecord | null;
        if (serverInfo?.available) {
          applyHostedInfo(serverInfo);
        } else if (fsRecord?.available) {
          applyHostedInfo(fsRecord);
        }
      } catch {
        // offline fallback
      }
    };
    void loadAll();
    const unsub = subscribeLatestApkRecord((record) => {
      if (!active) return;
      if (record.available) {
        applyHostedInfo(record);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const ensureDriveToken = async (): Promise<string | null> => {
    let token = getCachedDriveAccessToken();
    if (token) {
      setDriveConnected(true);
      return token;
    }
    try {
      const res = await connectGoogleDriveOAuth();
      token = res.accessToken;
      setDriveConnected(true);
      return token;
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : t(lang, 'apkErrDrivePopup'));
      return null;
    }
  };

  const findOrCreateFolderClient = async (token: string, folderName: string): Promise<string | undefined> => {
    const safeName = folderName.replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `mimeType = 'application/vnd.google-apps.folder' and name = '${safeName}' and trashed = false`
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (listRes.ok) {
      const data = (await listRes.json()) as { files?: Array<{ id: string }> };
      if (data.files?.[0]?.id) return data.files[0].id;
    }
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    if (createRes.ok) {
      const created = (await createRes.json()) as { id?: string };
      return created.id;
    }
    return undefined;
  };

  const loadDriveFiles = async (existingToken?: string) => {
    setDriveError('');
    const token = existingToken || (await ensureDriveToken());
    if (!token) return;

    setDriveListing(true);
    try {
      const q = encodeURIComponent("name contains 'NEXORA' and trashed = false");
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=12`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.status === 401) {
        clearCachedDriveAccessToken();
        setDriveConnected(false);
        setDriveError(t(lang, 'apkErrDriveExpired'));
        return;
      }
      const data = (await res.json()) as {
        files?: Array<{
          id: string;
          name: string;
          mimeType?: string;
          modifiedTime?: string;
          webViewLink?: string;
        }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message || 'Unable to list files from Google Drive.');
      }
      const mapped: SavedDriveFile[] = (data.files || [])
        .filter((f) => f.mimeType !== 'application/vnd.google-apps.folder')
        .map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          modifiedTime: f.modifiedTime,
          webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
          downloadUrl: makeDriveDownloadUrl(f.id),
        }));
      setSavedFiles(mapped);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Failed to load Drive files.');
    } finally {
      setDriveListing(false);
    }
  };

  const handleSelectApkFile = async (file: File | undefined) => {
    setApkErr('');
    setApkMsg('');
    if (!file) return;
    const valid = await isValidApkFile(file);
    if (!valid) {
      setApkErr(t(lang, 'apkErrInvalidFile'));
      return;
    }
    setLocalApk(file);
    setApkMsg(`${t(lang, 'apkMsgReady')} ${file.name} (${formatBytes(file.size)})`);

    const cachedToken = getCachedDriveAccessToken();
    if (cachedToken) {
      try {
        const upRes = await fetch('/api/apk/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/vnd.android.package-archive',
            'X-Google-Access-Token': cachedToken,
            'X-Apk-Filename': file.name,
          },
          body: file,
        });
        if (upRes.ok) {
          const info = (await upRes.json()) as LatestApkRecord;
          applyHostedInfo(info);
          try {
            await adminSaveLatestApkRecord({
              available: true,
              fileName: info.fileName || file.name,
              sizeBytes: info.sizeBytes || file.size,
              sourceType: info.sourceType || 'uploaded',
              downloadUrl: info.downloadUrl || '/api/apk/download',
            });
          } catch {
            // server metadata still active
          }
          onNotify(t(lang, 'apkMsgHosted'));
          return;
        }
      } catch {
        // local file remains available
      }
    }
    onNotify(`${t(lang, 'apkMsgReady')} ${file.name}`);
  };

  const handleUploadLocalApkToServer = async () => {
    if (!localApk) return;
    setApkErr('');
    const token = await ensureDriveToken();
    if (!token) return;
    setApkBusy(true);
    try {
      const upRes = await fetch('/api/apk/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/vnd.android.package-archive',
          'X-Google-Access-Token': token,
          'X-Apk-Filename': localApk.name,
        },
        body: localApk,
      });
      const data = (await upRes.json()) as LatestApkRecord & { error?: string };
      if (!upRes.ok) {
        throw new Error(data.error || 'Could not host APK on server.');
      }
      applyHostedInfo(data);
      try {
        await adminSaveLatestApkRecord({
          available: true,
          fileName: data.fileName || localApk.name,
          sizeBytes: data.sizeBytes || localApk.size,
          sourceType: 'uploaded',
          downloadUrl: data.downloadUrl || '/api/apk/download',
        });
      } catch {
        // server metadata still active
      }
      setApkMsg(t(lang, 'apkMsgHosted'));
      onNotify(t(lang, 'apkMsgHosted'));
    } catch (err) {
      setApkErr(err instanceof Error ? err.message : 'APK upload failed.');
    } finally {
      setApkBusy(false);
    }
  };

  const handleSaveApkToGoogleDrive = async () => {
    setApkErr('');
    setDriveError('');
    const token = await ensureDriveToken();
    if (!token) return;

    setApkBusy(true);
    try {
      // Upload local attached .apk binary OR fetched hosted .apk binary to Drive v3
      let blobToUpload: Blob | null = localApk;
      let targetName = localApk?.name || hostedApk.fileName || 'NEXORA-app.apk';

      if (!blobToUpload && hostedApk.available) {
        // Try server-side Drive upload first when server holds the binary
        const serverRes = await fetch('/api/apk/save-drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ googleAccessToken: token }),
        });

        if (serverRes.ok) {
          const data = (await serverRes.json()) as {
            verified?: boolean;
            apkInfo?: LatestApkRecord;
            driveFile?: { id?: string; name?: string; webViewLink?: string; downloadUrl?: string };
          };
          if (data.verified && data.driveFile?.id) {
            const viewUrl =
              data.driveFile.webViewLink || `https://drive.google.com/file/d/${data.driveFile.id}/view`;
            const downloadUrl =
              data.driveFile.downloadUrl || makeDriveDownloadUrl(data.driveFile.id);
            setApkDriveLink({ name: data.driveFile.name || targetName, viewUrl, downloadUrl });
            if (data.apkInfo) applyHostedInfo(data.apkInfo);
            setApkMsg(t(lang, 'apkMsgDriveSaved'));
            onNotify(t(lang, 'apkMsgDriveSaved'));
            await loadDriveFiles(token);
            return;
          }
        }

        // If already hosted on Google Drive/Release link, surface verified Drive link immediately
        if (hostedApk.driveFileId && hostedApk.driveWebViewLink) {
          setApkDriveLink({
            name: targetName,
            viewUrl: hostedApk.driveWebViewLink,
            downloadUrl: hostedApk.driveDownloadUrl || makeDriveDownloadUrl(hostedApk.driveFileId),
          });
          setApkMsg(t(lang, 'apkMsgDriveSaved'));
          onNotify(t(lang, 'apkMsgDriveSaved'));
          return;
        }

        // Fallback: fetch the hosted download URL client-side to save directly into user's Drive
        if (hostedApk.downloadPath) {
          const dlRes = await fetch(hostedApk.downloadPath);
          if (dlRes.ok) {
            blobToUpload = await dlRes.blob();
          }
        }
      }

      if (!blobToUpload) {
        setApkErr(t(lang, 'apkErrNoFile'));
        return;
      }

      const folderId = await findOrCreateFolderClient(token, 'NEXORA App');
      const meta: { name: string; mimeType: string; description: string; parents?: string[] } = {
        name: targetName,
        mimeType: 'application/vnd.android.package-archive',
        description: 'NEXORA Android App (.apk) installer.',
      };
      if (folderId) meta.parents = [folderId];

      const boundary = `-------nexoraApk${Date.now()}`;
      const formBlob = new Blob(
        [
          `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
            `--${boundary}\r\nContent-Type: application/vnd.android.package-archive\r\n\r\n`,
          blobToUpload,
          `\r\n--${boundary}--`,
        ],
        { type: `multipart/related; boundary=${boundary}` }
      );

      const res = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: formBlob,
        }
      );

      if (res.status === 401) {
        clearCachedDriveAccessToken();
        setDriveConnected(false);
        throw new Error(t(lang, 'apkErrDriveExpired'));
      }

      const data = (await res.json()) as {
        id?: string;
        name?: string;
        webViewLink?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.id) {
        throw new Error(data.error?.message || 'Unable to upload APK to Google Drive.');
      }
      const viewUrl = data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`;
      const downloadUrl = makeDriveDownloadUrl(data.id);
      setApkDriveLink({ name: data.name || targetName, viewUrl, downloadUrl });
      setApkMsg(t(lang, 'apkMsgDriveSaved'));
      onNotify(t(lang, 'apkMsgDriveSaved'));
      await loadDriveFiles(token);
    } catch (err) {
      setApkErr(err instanceof Error ? err.message : 'Google Drive APK upload failed.');
    } finally {
      setApkBusy(false);
    }
  };

  const handleShareApkViaWhatsApp = async () => {
    setApkErr('');
    try {
      let fileToShare: File | null = localApk;
      if (!fileToShare && hostedApk.available && hostedApk.downloadPath) {
        setApkBusy(true);
        const res = await fetch(hostedApk.downloadPath);
        if (res.ok) {
          const blob = await res.blob();
          fileToShare = new File([blob], hostedApk.fileName || 'NEXORA-app.apk', {
            type: 'application/vnd.android.package-archive',
          });
        }
        setApkBusy(false);
      }

      // Native Android Web Share API Level 2 with real .apk file attachment
      if (
        fileToShare &&
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [fileToShare] })
      ) {
        await navigator.share({
          title: 'NEXORA Android App (.apk)',
          text: 'Install NEXORA — The Future of Shopping',
          files: [fileToShare],
        });
        return;
      }

      // Automatic fallback guidance when browser does not support file attachment in share sheet
      setApkMsg(t(lang, 'apkErrBrowserAttach'));
      onNotify(t(lang, 'apkErrBrowserAttach'));
    } catch {
      // user dismissed share sheet
    } finally {
      setApkBusy(false);
    }
  };

  const uploadShareCardToDrive = async (token: string) => {
    const htmlCard = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>NEXORA — Install & Share Card</title></head>
<body style="font-family:sans-serif;background:#F8F7F4;color:#0B0B0C;padding:32px;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E5E1D8;border-radius:16px;padding:28px;">
    <h1 style="margin:0;letter-spacing:4px;">NEXORA</h1>
    <p style="color:#F97316;font-size:12px;letter-spacing:2px;margin:4px 0 18px;">THE FUTURE OF SHOPPING</p>
    <p style="font-size:14px;line-height:1.6;">Open NEXORA on Android, iPhone or desktop using the link below:</p>
    <p><a href="${safeShareUrl}" style="display:inline-block;background:#F97316;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:700;">Open &amp; Install NEXORA</a></p>
    <p style="font-size:12px;color:#6E6C66;margin-top:20px;word-break:break-all;">${safeShareUrl}</p>
  </div>
</body>
</html>`;

    const fileName = `NEXORA-App-Share-${new Date().toISOString().slice(0, 10)}.html`;
    const metadata = {
      name: fileName,
      mimeType: 'text/html',
      description: `Install & share link to NEXORA (${shareUrl})`,
    };
    const boundary = `-------nexoraShare${Date.now()}`;
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n` +
      `${htmlCard}\r\n` +
      `--${boundary}--`;

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );

    if (res.status === 401) {
      clearCachedDriveAccessToken();
      setDriveConnected(false);
      throw new Error(t(lang, 'apkErrDriveExpired'));
    }

    const data = (await res.json()) as {
      id?: string;
      name?: string;
      webViewLink?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.id) {
      throw new Error(data.error?.message || 'Unable to save share card to Google Drive.');
    }
    const link = data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`;
    setDriveResult({
      name: data.name || fileName,
      link,
      downloadUrl: makeDriveDownloadUrl(data.id),
      kind: 'card',
    });
    onNotify(t(lang, 'apkMsgDriveSaved'));
    await loadDriveFiles(token);
  };

  const handleSaveAppZipToDrive = async () => {
    setDriveError('');
    setDriveResult(null);
    const token = await ensureDriveToken();
    if (!token) return;

    setDriveUploading(true);
    try {
      const res = await fetch('/api/drive/save-app-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ googleAccessToken: token }),
      });

      if (res.status === 403) {
        await uploadShareCardToDrive(token);
        return;
      }

      if (res.status === 401) {
        clearCachedDriveAccessToken();
        setDriveConnected(false);
        throw new Error(t(lang, 'apkErrDriveExpired'));
      }

      const data = (await res.json()) as {
        verified?: boolean;
        folderName?: string;
        driveFile?: { id?: string; name?: string; webViewLink?: string; downloadUrl?: string };
        error?: string;
      };

      if (!res.ok || !data.verified || !data.driveFile?.id) {
        throw new Error(data.error || 'Google Drive upload could not be verified.');
      }

      setDriveResult({
        name: data.driveFile.name || 'NEXORA-Complete-App.zip',
        link:
          data.driveFile.webViewLink ||
          `https://drive.google.com/file/d/${data.driveFile.id}/view`,
        downloadUrl: data.driveFile.downloadUrl || makeDriveDownloadUrl(data.driveFile.id),
        kind: 'zip',
        folderName: data.folderName || 'NEXORA App',
      });
      onNotify(t(lang, 'apkMsgDriveSaved'));
      await loadDriveFiles(token);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Google Drive save failed.');
    } finally {
      setDriveUploading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify(t(lang, 'apkMsgLinkCopied'));
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify('Copy failed — please copy manually.');
    }
  };

  const hasApkReady = Boolean(localApk || hostedApk.available);
  const activeApkName = localApk?.name || hostedApk.fileName || 'NEXORA-app.apk';
  const activeApkDownloadUrl =
    apkDriveLink?.downloadUrl ||
    (hostedApk.downloadUrl && hostedApk.downloadUrl.startsWith('https://')
      ? hostedApk.downloadUrl
      : hostedApk.available
        ? `${shareUrl}/api/apk/download`
        : '');
  const apkWhatsappLinkHref = activeApkDownloadUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `Download NEXORA Android App (.apk):\n${activeApkDownloadUrl}`
      )}`
    : whatsappHref;

  const sourceLabel =
    hostedApk.sourceType === 'drive'
      ? t(lang, 'apkSourceDrive')
      : hostedApk.sourceType === 'github_release'
        ? t(lang, 'apkSourceGithub')
        : t(lang, 'apkSourceUploaded');

  return (
    <div className={compact ? 'space-y-4' : 'space-y-4'}>
      {/* DEDICATED ANDROID APK SHARE CARD (WhatsApp & Google Drive) */}
      <div className="rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[#111827] flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-[#F97316]" />
              {t(lang, 'apkCardTitle')}
            </h3>
            <p className="text-[11px] text-[#7C2D12] mt-0.5 leading-relaxed">
              {t(lang, 'apkCardDesc')}
            </p>
          </div>
          {hasApkReady && (
            <span className="rounded-full bg-[#DCFCE7] text-[#15803D] px-2.5 py-0.5 text-[10px] font-bold shrink-0">
              {t(lang, 'apkReadyLabel')}
            </span>
          )}
        </div>

        {/* Ready single-latest APK metadata row & One-Tap Actions */}
        {hasApkReady ? (
          <div className="space-y-2.5">
            <div className="bg-white rounded-xl border border-[#FED7AA] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-semibold text-[#111827] truncate">{activeApkName}</span>
              <span className="text-[#6B7280] shrink-0">
                {localApk
                  ? formatBytes(localApk.size)
                  : [
                      sourceLabel,
                      hostedApk.sizeBytes ? formatBytes(hostedApk.sizeBytes) : '',
                      hostedApk.updatedAt || hostedApk.uploadedAt
                        ? formatShortDate(hostedApk.updatedAt || hostedApk.uploadedAt || '')
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                onClick={() => void handleShareApkViaWhatsApp()}
                disabled={apkBusy}
                className="h-11 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white px-3.5 inline-flex items-center justify-center gap-2 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(lang, 'apkShareWhatsappBtn')}</span>
              </button>

              <button
                onClick={() => void handleSaveApkToGoogleDrive()}
                disabled={apkBusy}
                className="h-11 rounded-full bg-[#111827] hover:bg-[#1F2937] text-white px-3.5 inline-flex items-center justify-center gap-2 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {apkBusy ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-[#F97316] shrink-0" />
                ) : (
                  <CloudUpload className="w-4 h-4 text-[#F97316] shrink-0" />
                )}
                <span className="truncate">{t(lang, 'apkSaveDriveBtn')}</span>
              </button>
            </div>

            {activeApkDownloadUrl && (
              <div className="flex flex-wrap gap-2">
                <a
                  href={apkWhatsappLinkHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#16A34A] text-[#15803D] hover:bg-emerald-50 px-3 py-1.5 text-[11px] font-bold"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  {t(lang, 'apkSendLinkWhatsappBtn')}
                </a>
                <a
                  href={activeApkDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#D1D5DB] text-[#111827] hover:border-[#111827] px-3 py-1.5 text-[11px] font-bold"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  {t(lang, 'apkDownloadBtn')}
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl bg-white/90 border border-[#FED7AA] p-3 text-[11px] text-[#7C2D12] space-y-1.5">
            <p className="font-bold text-[#9A3412]">{t(lang, 'apkNotHostedTitle')}</p>
            <p className="leading-relaxed">{t(lang, 'apkNotHostedDesc')}</p>
            <p className="text-[#9A3412]/80">{t(lang, 'apkNotHostedAdminHint')}</p>
          </div>
        )}

        {/* Owner/Admin quick replace or attach local APK */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <label className="h-9 rounded-full bg-white border border-[#FDBA74] hover:border-[#EA580C] px-3.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#EA580C] cursor-pointer">
            <Upload className="w-3.5 h-3.5 shrink-0" />
            {hasApkReady ? t(lang, 'apkReplaceBtn') : t(lang, 'apkChooseBtn')}
            <input
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              className="hidden"
              onChange={(e) => {
                void handleSelectApkFile(e.target.files?.[0]);
                e.currentTarget.value = '';
              }}
            />
          </label>
          {localApk && (
            <button
              onClick={() => void handleUploadLocalApkToServer()}
              disabled={apkBusy}
              className="h-9 rounded-full bg-[#111827] hover:bg-[#374151] text-white px-3.5 text-[11px] font-bold cursor-pointer disabled:opacity-60"
            >
              {t(lang, 'apkHostBtn')}
            </button>
          )}
        </div>

        {apkDriveLink && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-[11px] text-[#166534] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold truncate">
              {t(lang, 'apkSavedDriveLabel')}: {apkDriveLink.name}
            </span>
            <div className="flex items-center gap-2.5">
              <a
                href={apkDriveLink.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-bold"
              >
                {t(lang, 'apkDownloadBtn')}
              </a>
              <a
                href={apkDriveLink.viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 underline font-bold"
              >
                {t(lang, 'apkOpenLabel')} <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {apkMsg && <p className="text-[11px] font-semibold text-[#166534]">{apkMsg}</p>}
        {apkErr && <p className="text-[11px] font-semibold text-[#B91C1C]">{apkErr}</p>}
      </div>

      {/* QUICK SHARE APP LINK (WhatsApp) + SAVE FULL APP PACKAGE (.zip) TO DRIVE */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="h-11 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white px-4 inline-flex items-center justify-center gap-2 text-xs font-bold whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">{t(lang, 'apkShareLinkWhatsappBtn')}</span>
        </a>

        <button
          onClick={() => void handleSaveAppZipToDrive()}
          disabled={driveUploading}
          className="h-11 rounded-full bg-[#111827] hover:bg-[#1F2937] disabled:opacity-60 text-white px-4 inline-flex items-center justify-center gap-2 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          {driveUploading ? (
            <RefreshCw className="w-4 h-4 text-[#F97316] animate-spin shrink-0" />
          ) : (
            <FileArchive className="w-4 h-4 text-[#F97316] shrink-0" />
          )}
          <span className="truncate">
            {driveUploading ? t(lang, 'apkSavingLabel') : t(lang, 'apkSaveZipDriveBtn')}
          </span>
        </button>
      </div>

      {driveResult && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-[#166534] space-y-2">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold">
                {t(lang, 'apkSavedDriveLabel')} ({driveResult.folderName || 'NEXORA App'})
              </p>
              <p className="font-mono text-[11px] break-all">{driveResult.name}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={driveResult.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#166534] text-white px-3.5 py-1.5 text-[11px] font-bold"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              {t(lang, 'apkDownloadBtn')}
            </a>
            <a
              href={driveResult.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-emerald-300 text-[#166534] px-3.5 py-1.5 text-[11px] font-bold"
            >
              {t(lang, 'apkOpenLabel')}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}

      {/* List & Download Previously Saved NEXORA Files (.apk / .zip / cards) from Google Drive */}
      <div className="rounded-2xl bg-[#F9FAFB] border border-[#E5E7EB] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#111827]">
            <HardDrive className="w-4 h-4 text-[#F97316]" />
            {t(lang, 'apkSavedFilesTitle')}
          </div>
          <button
            onClick={() => void loadDriveFiles()}
            disabled={driveListing}
            className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E5E7EB] hover:border-[#111827] px-3 py-1 text-[11px] font-bold text-[#111827] cursor-pointer disabled:opacity-60"
          >
            {driveListing ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <FolderOpen className="w-3 h-3 text-[#F97316]" />
            )}
            {driveConnected ? t(lang, 'apkRefreshBtn') : t(lang, 'apkViewDriveBtn')}
          </button>
        </div>

        {savedFiles.length > 0 ? (
          <ul className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {savedFiles.map((file) => (
              <li
                key={file.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#E5E7EB] px-3 py-2"
              >
                <span className="text-[11px] font-mono text-[#111827] truncate flex-1">
                  {file.name}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={file.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-[#111827] text-white px-2.5 py-1 text-[10px] font-bold hover:bg-[#F97316]"
                  >
                    <Download className="w-3 h-3" />
                    DL
                  </a>
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t(lang, 'apkOpenLabel')}
                    className="w-6 h-6 rounded-full border border-[#E5E7EB] flex items-center justify-center text-[#4B5563]"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11px] text-[#6B7280]">
            {driveConnected
              ? t(lang, 'apkDriveEmptyConnected')
              : t(lang, 'apkDriveEmptyDisconnected')}
          </p>
        )}
      </div>

      {/* Direct PWA Install */}
      {!isInstalled && (isInstallable || isIOS) && (
        <div className="rounded-2xl bg-[#F5F5F7] p-3 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#111827]">
            {t(lang, 'apkInstallPhoneTitle')}
          </span>
          {isInstallable ? (
            <button
              onClick={() => void install()}
              className="rounded-full bg-[#F97316] text-white px-3.5 py-1.5 text-[11px] font-bold cursor-pointer shrink-0"
            >
              {t(lang, 'installApp')}
            </button>
          ) : (
            <button
              onClick={() => setShowIOSGuide((s) => !s)}
              className="rounded-full bg-[#111827] text-white px-3.5 py-1.5 text-[11px] font-bold cursor-pointer shrink-0"
            >
              {t(lang, 'apkIphoneGuideBtn')}
            </button>
          )}
        </div>
      )}
      {showIOSGuide && (
        <p className="text-[11px] text-[#4B5563] bg-white rounded-xl border border-[#E5E7EB] p-2.5">
          {t(lang, 'apkIphoneGuideText')}
        </p>
      )}

      {/* Copy Link */}
      <div className="flex items-center gap-2 rounded-full bg-[#F5F5F7] p-1.5 pl-4">
        <span className="text-[11px] font-mono text-[#4B5563] truncate flex-1">{shareUrl}</span>
        <button
          onClick={() => void handleCopy()}
          className="rounded-full bg-white border border-[#E5E7EB] hover:border-[#111827] px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1 text-[#111827] shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? t(lang, 'apkCopiedBtn') : t(lang, 'apkCopyBtn')}
        </button>
      </div>

      {driveError && (
        <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-[#B91C1C]">
          {driveError}
        </p>
      )}
    </div>
  );
};

export const ShareAppModal: React.FC<ShareAppModalProps> = ({
  open,
  lang = 'en',
  onClose,
  onNotify,
}) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl p-5 sm:p-6 space-y-4 animate-nexora-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <NexoraLogo variant="dark" />
            <h2 className="mt-2.5 text-lg font-extrabold text-[#111827] flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#F97316]" />
              {t(lang, 'shareAppTitle')}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {t(lang, 'shareAppSubtitle')}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-[#EAECEF] flex items-center justify-center text-[#111827] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ShareAppPanel lang={lang} onNotify={onNotify} />
      </div>
    </div>
  );
};
