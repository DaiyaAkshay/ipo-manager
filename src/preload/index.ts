import { contextBridge, ipcRenderer } from 'electron';
// Type-only (erased at build): the shapes main sends over these channels.
import type { BalanceObservation } from '../main/history/observations';
import type { MainUiPrefs } from '../main/uiPrefs';
import type { UserTurnPayload as UserTurnAlert } from '../main/userTurnAlerts';

export type { BalanceObservation, MainUiPrefs, UserTurnAlert };

const api = {
  vault: {
    status: () => ipcRenderer.invoke('vault:status'),
    unlock: (password: string) => ipcRenderer.invoke('vault:unlock', password),
    lock: () => ipcRenderer.invoke('vault:lock'),
    changePassword: (currentPassword: string, newPassword: string) =>
      ipcRenderer.invoke('vault:changePassword', { currentPassword, newPassword }),
    reset: (confirmation: string, password?: string) =>
      ipcRenderer.invoke('vault:reset', { confirmation, password })
  },
  gmail: {
    /** `force` skips main's 30s status cache (use after a user action). */
    status: (opts?: { force?: boolean }) => ipcRenderer.invoke('gmail:status', opts),
    connect: () => ipcRenderer.invoke('gmail:connect'),
    setCredentials: (rawJson: string) => ipcRenderer.invoke('gmail:setCredentials', rawJson),
    clearCredentials: () => ipcRenderer.invoke('gmail:clearCredentials'),
    /** Push event: Gmail access failed mid-login (e.g. token expired). Returns a cleanup function. */
    onStatusChanged: (cb: () => void): (() => void) => {
      const handler = () => cb();
      ipcRenderer.on('gmail:statusChanged', handler);
      return () => ipcRenderer.off('gmail:statusChanged', handler);
    },
  },
  families: {
    list: () => ipcRenderer.invoke('families:list'),
    create: (family_name: string, min_balance?: number) => ipcRenderer.invoke('families:create', { family_name, min_balance }),
    update: (id: number, family_name: string, notes?: string, min_balance?: number) => ipcRenderer.invoke('families:update', { id, family_name, notes, min_balance }),
    delete: (id: number) => ipcRenderer.invoke('families:delete', { id }),
    reorder: (ids: number[]) => ipcRenderer.invoke('families:reorder', { ids }),
    members: (familyId: number) => ipcRenderer.invoke('members:byFamily', familyId)
  },
  member: {
    fullDetail: (memberId: number) => ipcRenderer.invoke('member:fullDetail', memberId),
    create: (payload: any) => ipcRenderer.invoke('members:create', payload),
    update: (payload: any) => ipcRenderer.invoke('members:update', payload),
    delete: (id: number) => ipcRenderer.invoke('members:delete', { id }),
    reorder: (family_id: number, ids: number[]) => ipcRenderer.invoke('members:reorder', { family_id, ids })
  },
  documents: {
    pick: (docType: 'PAN' | 'AADHAAR' | 'BIRTH_CERTIFICATE' | 'CHEQUE') =>
      ipcRenderer.invoke('documents:pick', { docType }),
    download: (memberId: number, docType: 'PAN' | 'AADHAAR' | 'BIRTH_CERTIFICATE' | 'CHEQUE') =>
      ipcRenderer.invoke('documents:download', { memberId, docType })
  },
  importer: {
    pickAndRun: () => ipcRenderer.invoke('import:pickAndRun')
  },
  exporter: {
    pickAndRun: () => ipcRenderer.invoke('export:pickAndRun')
  },
  automation: {
    cancelCurrent: () => ipcRenderer.invoke('automation:cancelCurrent'),
    clearBrowserSessions: () => ipcRenderer.invoke('automation:clearBrowserSessions')
  },
  login: {
    bank: (memberId: number, bankId: number, options?: { closeAfterFetch?: boolean }) =>
      ipcRenderer.invoke('login:bank', { memberId, bankId, closeAfterFetch: !!options?.closeAfterFetch }),
    broker: (memberId: number, brokerId: number, fetchBalance = false, options?: { closeAfterFetch?: boolean }) =>
      ipcRenderer.invoke('login:broker', { memberId, brokerId, fetchBalance, closeAfterFetch: !!options?.closeAfterFetch })
  },
  reports: {
    downloadBrokerPortfolio: (memberId: number, brokerId: number) =>
      ipcRenderer.invoke('broker:downloadPortfolio', { memberId, brokerId }),
    latestBrokerPortfolio: (memberId: number, brokerId: number) =>
      ipcRenderer.invoke('broker:getLatestPortfolio', { memberId, brokerId }),
    openLatestBrokerPortfolioFolder: (memberId: number, brokerId: number) =>
      ipcRenderer.invoke('broker:openLatestPortfolioFolder', { memberId, brokerId })
  },
  market: {
    getSnapshot: (force = false) =>
      ipcRenderer.invoke('market:getSnapshot', { force }),
    getSettings: () =>
      ipcRenderer.invoke('market:getSettings'),
    setGmpEnabled: (enabled: boolean) =>
      ipcRenderer.invoke('market:setGmpEnabled', { enabled }),
    addQuotaWatch: (entry: { parentSymbol: string; ipoName: string; cutoffDate?: string | null; note?: string }) =>
      ipcRenderer.invoke('market:addQuotaWatch', entry),
    removeQuotaWatch: (id: string) =>
      ipcRenderer.invoke('market:removeQuotaWatch', { id }),
  },
  ipo: {
    getMemberDraftOptions: (memberId: number) =>
      ipcRenderer.invoke('ipo:getMemberDraftOptions', { memberId }),
    listCatalog: () =>
      ipcRenderer.invoke('ipo:listCatalog'),
    refreshCatalog: () =>
      ipcRenderer.invoke('ipo:refreshCatalog'),
    prepareAuBid: (payload: {
      memberId: number;
      bankId: number;
      brokerId?: number | null;
      issueName: string;
      quantity: number;
      lotSize?: number | null;
      bidType: 'CUTOFF' | 'LIMIT';
      bidPrice: number;
    }) => ipcRenderer.invoke('ipo:prepareAuBid', payload),
    confirmAuBid: (bidRunId: number) =>
      ipcRenderer.invoke('ipo:confirmAuBid', { bidRunId }),
    listMemberBids: (memberId: number) =>
      ipcRenderer.invoke('ipo:listMemberBids', { memberId }),
    /** Push event: fires when the AU IPO browser window is closed by the user.
     *  Returns a cleanup function — call it inside useEffect's return. */
    onWindowClosed: (cb: (payload: { memberId: number }) => void): (() => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: { memberId: number }) => cb(data);
      ipcRenderer.on('ipo:ipoWindowClosed', handler);
      return () => ipcRenderer.off('ipo:ipoWindowClosed', handler);
    },
  },
  totp: {
    listZerodhaMembers: () => ipcRenderer.invoke('totp:listZerodhaMembers'),
    generate: (brokerAccountId: number) => ipcRenderer.invoke('totp:generate', { brokerAccountId }),
  },
  recharge: {
    list: () => ipcRenderer.invoke('recharge:list'),
    create: (payload: { name: string; mobile_number: string; mobile_model?: string; recharge_date?: string; validity_days?: number; notes?: string }) =>
      ipcRenderer.invoke('recharge:create', payload),
    update: (payload: { id: number; name: string; mobile_number: string; mobile_model?: string; recharge_date?: string; validity_days?: number; notes?: string }) =>
      ipcRenderer.invoke('recharge:update', payload),
    delete: (id: number) => ipcRenderer.invoke('recharge:delete', { id }),
    reorder: (ids: number[]) => ipcRenderer.invoke('recharge:reorder', { ids }),
  },
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url)
  },
  history: {
    /** Balance / broker-report observations, ascending by `at`: every one in the
     *  last `sinceDays` days (clamped 1–400) plus each account's latest one
     *  before that window. Rebuilt from the audit log; [] if the vault is locked. */
    observations: (sinceDays: number): Promise<BalanceObservation[]> =>
      ipcRenderer.invoke('history:observations', { sinceDays }),
  },
  uiPrefs: {
    get: (): Promise<MainUiPrefs> => ipcRenderer.invoke('uiPrefs:get'),
    /** Saves the patch and returns the prefs now in effect. */
    set: (patch: { desktopAlerts?: boolean }): Promise<MainUiPrefs> =>
      ipcRenderer.invoke('uiPrefs:set', patch),
  },
  backup: {
    status: () => ipcRenderer.invoke('backup:status'),
    getConfig: () => ipcRenderer.invoke('backup:getConfig'),
    setConfig: (patch: { enabled?: boolean; folder?: string | null; mirrorFolder?: string | null; target?: 'folder' }) =>
      ipcRenderer.invoke('backup:setConfig', patch),
    /** Check Cloudflare R2 credentials (list, write, read back, delete). Omit `secret` to use the saved one. */
    testR2: (r2: { accountId: string; bucket: string; accessKeyId: string; secret?: string; prefix?: string }) =>
      ipcRenderer.invoke('backup:testR2', r2),
    /** Switch backups to Cloudflare R2; `seedFromFolder` uploads the current folder's history first. */
    enableR2: (r2: { accountId: string; bucket: string; accessKeyId: string; secret?: string; prefix?: string; seedFromFolder?: boolean }) =>
      ipcRenderer.invoke('backup:enableR2', r2),
    pickFolder: () => ipcRenderer.invoke('backup:pickFolder'),
    runNow: () => ipcRenderer.invoke('backup:runNow'),
    listSnapshots: () => ipcRenderer.invoke('backup:listSnapshots'),
    listSnapshotsFromFolder: (folder: string) =>
      ipcRenderer.invoke('backup:listSnapshotsFromFolder', folder),
    restore: (snapshotId: string, sourceFolder?: string) =>
      ipcRenderer.invoke('backup:restore', { snapshotId, sourceFolder }),
    latestSnapshotId: (sourceFolder?: string) =>
      ipcRenderer.invoke('backup:latestSnapshotId', sourceFolder),
    /** Settle a sync conflict: keep this PC's data, or take the other PC's. */
    resolveConflict: (choice: 'keep-local' | 'use-remote') =>
      ipcRenderer.invoke('backup:resolveConflict', choice),
  },
  events: {
    onLocked: (cb: () => void): (() => void) => {
      const handler = () => cb();
      ipcRenderer.on('vault:locked', handler);
      return () => ipcRenderer.off('vault:locked', handler);
    },
    /** Push event: the vault was replaced by another PC's newer data — reload everything. */
    onAutoSynced: (cb: (data: { snapshotTimestamp: string; sourceHost?: string | null }) => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: { snapshotTimestamp: string; sourceHost?: string | null }) => cb(data);
      ipcRenderer.on('vault:autoSynced', handler);
      return () => ipcRenderer.off('vault:autoSynced', handler);
    },
    /** Push event: both PCs changed data; the user must choose which copy to keep. */
    onSyncConflict: (cb: (conflict: any) => void): (() => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: any) => cb(data);
      ipcRenderer.on('backup:syncConflict', handler);
      return () => ipcRenderer.off('backup:syncConflict', handler);
    },
    /** Push event: sync pushed/pulled/failed — refresh the backup pill. */
    onBackupStatusChanged: (cb: () => void): (() => void) => {
      const handler = () => cb();
      ipcRenderer.on('backup:statusChanged', handler);
      return () => ipcRenderer.off('backup:statusChanged', handler);
    },
    /** Push event: fires when the user re-fetches a balance via the in-browser
     *  "↻ Balance" button. Returns a cleanup function — call it in useEffect. */
    onBalanceUpdated: (
      cb: (data: {
        kind: 'BANK' | 'BROKER';
        accountId: number;
        memberId: number;
        balance: string | null;
        balanceFetchedAt: string;
      }) => void,
    ): (() => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: any) => cb(data);
      ipcRenderer.on('account:balanceUpdated', handler);
      return () => ipcRenderer.off('account:balanceUpdated', handler);
    },
    /** Push event: a bank/broker window is waiting for the user (OTP, CAPTCHA,
     *  security step). Main already showed the Windows notification if desktop
     *  alerts are on; the renderer plays the sound. Returns a cleanup function. */
    onUserTurn: (cb: (e: UserTurnAlert) => void): (() => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: UserTurnAlert) => cb(data);
      ipcRenderer.on('automation:userTurn', handler);
      return () => ipcRenderer.off('automation:userTurn', handler);
    },
  },
  updater: {
    /** Subscribe to update lifecycle events. Returns a cleanup function. */
    onStatus: (
      cb: (payload: {
        kind: 'checking' | 'available' | 'up-to-date' | 'downloading' | 'downloaded' | 'error';
        version?: string;
        percent?: number;
        message?: string;
      }) => void,
    ): (() => void) => {
      const handler = (_: Electron.IpcRendererEvent, data: any) => cb(data);
      ipcRenderer.on('updater:status', handler);
      return () => ipcRenderer.off('updater:status', handler);
    },
    /** Get the last known update status — call on mount to catch up with
     *  any events that fired before the renderer subscribed. */
    getStatus: () => ipcRenderer.invoke('updater:getStatus'),
    checkNow: () => ipcRenderer.invoke('updater:checkNow'),
    installNow: () => ipcRenderer.invoke('updater:installNow'),
    currentVersion: () => ipcRenderer.invoke('updater:currentVersion'),
  },
};

contextBridge.exposeInMainWorld('api', api);
export type Api = typeof api;
