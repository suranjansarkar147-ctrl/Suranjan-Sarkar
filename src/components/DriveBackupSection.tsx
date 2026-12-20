import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FolderPlus,
  HardDrive,
  RefreshCw,
} from 'lucide-react';
import { BackupRecord } from '../types';
import { formatBytes, formatShortDate } from '../lib/format';
import {
  connectGoogleDriveOAuth,
  getCachedDriveAccessToken,
  clearCachedDriveAccessToken,
} from '../lib/firebase';

interface DriveFolder {
  id: string;
  name: string;
}

interface DriveBackupSectionProps {
  adminToken: string;
  onNotify: (msg: string) => void;
}

export const DriveBackupSection: React.FC<DriveBackupSectionProps> = ({
  adminToken,
  onNotify,
}) => {
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [driveConnected, setDriveConnected] = useState(Boolean(getCachedDriveAccessToken()));
  const [driveEmail, setDriveEmail] = useState<string>('');
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [newFolderName, setNewFolderName] = useState('NEXORA Backups');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadBackups = async () => {
    setLoadingList(true);
    try {
      const res = await fetch('/api/admin/backup/list', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setBackups(data.backups || []);
      }
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    void loadBackups();
  }, [adminToken]);

  const fetchDriveFolders = async (token: string) => {
    try {
      const q = encodeURIComponent("mimeType = 'application/vnd.google-apps.folder' and trashed = false");
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=30&orderBy=modifiedTime desc`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.status === 401) {
        clearCachedDriveAccessToken();
        setDriveConnected(false);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setFolders(data.files || []);
      }
    } catch {
      // silent
    }
  };

  const handleConnectDrive = async () => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const { user, accessToken } = await connectGoogleDriveOAuth();
      setDriveConnected(true);
      setDriveEmail(user.email || 'Google Account');
      await fetchDriveFolders(accessToken);
      onNotify('Google Drive connected securely.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Google Drive connection cancelled or blocked. Allow pop-ups and try again.'
      );
    }
  };

  const handleCreateDriveFolder = async () => {
    const token = getCachedDriveAccessToken();
    if (!token) {
      setErrorMsg('Connect Google Drive first.');
      return;
    }
    const name = newFolderName.trim() || 'NEXORA Backups';
    setErrorMsg('');
    try {
      const res = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      });
      const created = await res.json();
      if (!res.ok || !created.id) {
        setErrorMsg(created?.error?.message || 'Unable to create folder in Google Drive.');
        return;
      }
      setFolders((prev) => [{ id: created.id, name: created.name }, ...prev]);
      setSelectedFolderId(created.id);
      onNotify(`Created Drive folder “${created.name}”.`);
    } catch {
      setErrorMsg('Failed to communicate with Google Drive.');
    }
  };

  const handleCreateBackup = async (): Promise<BackupRecord | null> => {
    setCreatingBackup(true);
    setErrorMsg('');
    setStatusMsg('Packaging complete NEXORA source code, configs, rules, assets & docs into ZIP...');
    try {
      const res = await fetch('/api/admin/backup/create', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok || !data.backup) {
        throw new Error(data.error || 'Failed to create backup archive.');
      }
      setBackups((prev) => [data.backup, ...prev.filter((b) => b.id !== data.backup.id)]);
      setStatusMsg(`Backup created: ${data.backup.fileName} (${formatBytes(data.backup.sizeBytes)}, ${data.backup.fileCount} files).`);
      onNotify('New complete app ZIP backup created.');
      return data.backup as BackupRecord;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup creation failed.');
      return null;
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadZip = async (backup?: BackupRecord) => {
    setErrorMsg('');
    let target = backup || backups[0];
    if (!target) {
      const created = await handleCreateBackup();
      if (!created) return;
      target = created;
    }
    try {
      const res = await fetch(`/api/admin/backup/download/${target.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Unable to download backup ZIP.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = target.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Downloading ${target.fileName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ZIP download failed.');
    }
  };

  const handleSaveToDrive = async (specific?: BackupRecord) => {
    setErrorMsg('');
    let token = getCachedDriveAccessToken();
    if (!token) {
      try {
        const res = await connectGoogleDriveOAuth();
        token = res.accessToken;
        setDriveConnected(true);
        setDriveEmail(res.user.email || 'Google Account');
        await fetchDriveFolders(token);
      } catch {
        setErrorMsg('Please connect Google Drive to upload backups.');
        return;
      }
    }

    setUploadingDrive(true);
    setProgress(20);
    setStatusMsg('Preparing complete source-code ZIP archive (excluding secrets)...');
    try {
      let target = specific || backups[0];
      if (!target) {
        const created = await handleCreateBackup();
        if (!created) {
          setUploadingDrive(false);
          setProgress(0);
          return;
        }
        target = created;
      }
      setProgress(55);
      setStatusMsg(`Uploading ${target.fileName} to Google Drive...`);
      const folderObj = folders.find((f) => f.id === selectedFolderId);

      const uploadRes = await fetch('/api/admin/backup/upload-drive', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          googleAccessToken: token,
          backupId: target.id,
          folderId: selectedFolderId || undefined,
          folderName: folderObj?.name || 'My Drive',
        }),
      });
      const data = await uploadRes.json();
      if (!uploadRes.ok || !data.verified) {
        if (uploadRes.status === 401) {
          clearCachedDriveAccessToken();
          setDriveConnected(false);
        }
        throw new Error(data.error || 'Google Drive upload could not be verified.');
      }

      setProgress(100);
      setStatusMsg(`Verified upload complete in Google Drive: ${data.driveFile?.name}`);
      setBackups((prev) => prev.map((b) => (b.id === data.backup.id ? data.backup : b)));
      onNotify('Complete NEXORA app backup saved & verified in Google Drive.');
    } catch (err) {
      setProgress(0);
      setErrorMsg(err instanceof Error ? err.message : 'Drive upload failed.');
    } finally {
      setUploadingDrive(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E5E1D8] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#F0EDE6] pb-5">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#0B0B0C]">
              Save Complete App to Google Drive
            </h2>
            <p className="text-xs text-[#57544E] mt-1 max-w-2xl leading-relaxed">
              Exports the complete NEXORA source code: React & TypeScript frontend, Express backend, Tailwind & configs, package.json, Firestore blueprint & security rules, Cloud Functions source, public assets/SVG/images, PWA manifest, and setup guide. Secrets (`.env`, private keys, credentials) are automatically excluded and replaced with `.env.example`.
            </p>
          </div>
          <div className="shrink-0">
            {driveConnected ? (
              <div className="text-xs text-[#166534] border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>Connected {driveEmail ? `· ${driveEmail}` : ''}</span>
              </div>
            ) : (
              <button
                onClick={() => void handleConnectDrive()}
                className="inline-flex items-center gap-2 border border-[#D8D3C8] bg-white hover:border-[#0B0B0C] px-4 py-2.5 text-xs font-semibold text-[#0B0B0C] cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-[#A68646]" />
                Connect Google Drive
              </button>
            )}
          </div>
        </div>

        {/* Folder Selector */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#0B0B0C]">Destination Google Drive Folder</label>
            <select
              value={selectedFolderId}
              onChange={(e) => setSelectedFolderId(e.target.value)}
              disabled={!driveConnected}
              className="w-full h-10 px-3 text-xs border border-[#D8D3C8] bg-[#F8F7F4] disabled:opacity-60"
            >
              <option value="">My Drive (Root folder)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#0B0B0C]">Create New Backup Folder</label>
            <div className="flex gap-2">
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="NEXORA Backups"
                disabled={!driveConnected}
                className="flex-1 h-10 px-3 text-xs border border-[#D8D3C8] bg-[#F8F7F4] disabled:opacity-60"
              />
              <button
                onClick={() => void handleCreateDriveFolder()}
                disabled={!driveConnected}
                className="inline-flex items-center gap-1.5 px-3.5 h-10 border border-[#D8D3C8] bg-white text-xs font-semibold hover:border-[#0B0B0C] disabled:opacity-50 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#A68646]" />
                Create
              </button>
            </div>
          </div>
        </div>

        {/* The 3 Exact Required Buttons */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => void handleSaveToDrive()}
            disabled={uploadingDrive || creatingBackup}
            className="h-12 bg-[#0B0B0C] text-[#F8F7F4] hover:bg-[#1E1E20] disabled:opacity-50 inline-flex items-center justify-center gap-2 text-[11px] font-semibold tracking-wider px-4 cursor-pointer"
          >
            <CloudUpload className="w-4 h-4 text-[#C6A769]" />
            SAVE COMPLETE APP TO GOOGLE DRIVE
          </button>
          <button
            onClick={() => void handleDownloadZip()}
            disabled={creatingBackup}
            className="h-12 border border-[#0B0B0C] bg-white text-[#0B0B0C] hover:bg-[#F2F0EB] disabled:opacity-50 inline-flex items-center justify-center gap-2 text-[11px] font-semibold tracking-wider px-4 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#A68646]" />
            DOWNLOAD COMPLETE APP ZIP
          </button>
          <button
            onClick={() => void handleCreateBackup()}
            disabled={creatingBackup}
            className="h-12 border border-[#C6A769] bg-[#FAF8F3] text-[#0B0B0C] hover:bg-[#F2EBDC] disabled:opacity-50 inline-flex items-center justify-center gap-2 text-[11px] font-semibold tracking-wider px-4 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 text-[#A68646] ${creatingBackup ? 'animate-spin' : ''}`} />
            CREATE NEW BACKUP
          </button>
        </div>

        {/* Upload progress */}
        {progress > 0 && (
          <div className="space-y-1.5">
            <div className="h-2 bg-[#EFECE6] overflow-hidden">
              <div
                className="h-full bg-[#C6A769] transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-[11px] text-[#57544E] font-mono">{progress}%</p>
          </div>
        )}

        {statusMsg && (
          <p className="text-xs text-[#166534] bg-emerald-50 border border-emerald-200 p-3">{statusMsg}</p>
        )}
        {errorMsg && (
          <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 p-3">{errorMsg}</p>
        )}
      </div>

      {/* Backup History Table */}
      <div className="bg-white border border-[#E5E1D8] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#E5E1D8] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0B0B0C]">Backup Archives ({backups.length})</h3>
          <button onClick={() => void loadBackups()} className="text-xs text-[#A68646] cursor-pointer">
            Refresh
          </button>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-[#F8F7F4] border-b border-[#E5E1D8] text-[#6E6C66] text-left">
            <tr>
              <th className="p-3">Backup File Name</th>
              <th className="p-3">Created Date</th>
              <th className="p-3 text-right">Size</th>
              <th className="p-3">Google Drive Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EDE6]">
            {loadingList ? (
              <tr><td colSpan={5} className="p-8 text-center text-[#6E6C66]">Loading backups...</td></tr>
            ) : backups.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-[#6E6C66]">No backup archives created yet. Click <strong>CREATE NEW BACKUP</strong> above.</td></tr>
            ) : (
              backups.map((b) => (
                <tr key={b.id} className="hover:bg-[#FAF8F3]">
                  <td className="p-3 font-mono font-medium text-[#0B0B0C]">{b.fileName}</td>
                  <td className="p-3 text-[#57544E]">{formatShortDate(b.createdAt)}</td>
                  <td className="p-3 text-right font-mono tabular-nums">{formatBytes(b.sizeBytes)}</td>
                  <td className="p-3">
                    {b.driveFileId ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={b.driveWebViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#166534] font-medium hover:underline"
                        >
                          Saved to {b.driveFolderName || 'Drive'}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={`https://drive.google.com/uc?export=download&id=${encodeURIComponent(b.driveFileId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-[#166534] hover:bg-emerald-100"
                        >
                          <Download className="w-2.5 h-2.5" />
                          Drive DL
                        </a>
                      </div>
                    ) : (
                      <span className="text-[#8E8A82]">Local ZIP ready</span>
                    )}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-3">
                    <button
                      onClick={() => void handleDownloadZip(b)}
                      className="text-[#0B0B0C] hover:text-[#A68646] font-medium cursor-pointer"
                    >
                      Download ZIP
                    </button>
                    <button
                      onClick={() => void handleSaveToDrive(b)}
                      className="text-[#A68646] hover:text-[#0B0B0C] font-medium cursor-pointer"
                    >
                      Upload Drive
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
