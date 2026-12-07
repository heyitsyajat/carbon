import type {
  AIConnectionResult,
  AIChatRequest,
  AIErrorPayload,
  AIModelList,
  AppInfo,
  FileNode,
  HistoryEntry,
  LinkGraph,
  MenuCommand,
  NoteDoc,
  NoteMeta,
  ResolvedTheme,
  SearchHit,
  SearchOptions,
  SecretKey,
  SecretStatus,
  Settings,
  VaultInfo,
} from './types';
import type { ExportFormat } from './export';

/** Every IPC channel used between the renderer, preload and main process. */
export const IPC = {
  appInfo: 'app:info',
  appOpenExternal: 'app:open-external',
  appShowItemInFolder: 'app:show-item-in-folder',
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',

  themeSet: 'theme:set',
  themeChanged: 'theme:changed',

  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',

  secretsStatus: 'secrets:status',
  secretsSet: 'secrets:set',
  secretsClear: 'secrets:clear',

  vaultChoose: 'vault:choose',
  vaultCreate: 'vault:create',
  vaultOpen: 'vault:open',
  vaultClose: 'vault:close',
  vaultSnapshot: 'vault:snapshot',
  vaultRead: 'vault:read',
  vaultWrite: 'vault:write',
  vaultCreateNote: 'vault:create-note',
  vaultCreateFolder: 'vault:create-folder',
  vaultRename: 'vault:rename',
  vaultDelete: 'vault:delete',
  vaultWriteSync: 'vault:write:sync',
  vaultSearch: 'vault:search',
  historyList: 'history:list',
  historyRead: 'history:read',
  historyRestore: 'history:restore',
  vaultLinks: 'vault:links',
  vaultImport: 'vault:import',
  vaultSaveAttachment: 'vault:save-attachment',
  vaultChanged: 'vault:changed',

  exportNote: 'note:export',

  aiModels: 'ai:models',
  aiTest: 'ai:test',
  aiChat: 'ai:chat',
  aiCancel: 'ai:cancel',
  aiChunk: 'ai:chunk',
  aiDone: 'ai:done',
  aiError: 'ai:error',

  menuCommand: 'menu:command',
} as const;

export interface VaultSnapshot {
  vault: VaultInfo;
  notes: NoteMeta[];
  tree: FileNode;
  links: LinkGraph;
}

export interface WriteResult {
  path: string;
  mtime: number;
}

export interface RenameResult {
  oldPath: string;
  newPath: string;
  /** Notes whose wiki links were rewritten during the rename. */
  updatedNotes: string[];
}

export interface AIStreamChunk {
  streamId: string;
  delta: string;
}

export interface AIStreamDone {
  streamId: string;
  text: string;
}

export interface AIStreamError {
  streamId: string;
  error: AIErrorPayload;
}

export interface ImportResult {
  folder: string;
  imported: number;
}

export interface AttachmentResult {
  /** Vault-relative path, e.g. `Attachments/shot.png`. */
  path: string;
}

export interface ExportRequest {
  format: ExportFormat;
  title: string;
  markdown: string;
  html: string;
}

export interface ExportResult {
  path: string;
}

/** The API exposed on `window.carbon` by the preload script. */
export interface CarbonApi {
  platform: 'win32' | 'darwin' | 'linux' | string;
  getAppInfo(): Promise<AppInfo>;

  settings: {
    get(): Promise<Settings>;
    update(patch: DeepPartial<Settings>): Promise<Settings>;
  };

  secrets: {
    status(): Promise<SecretStatus>;
    set(key: SecretKey, value: string): Promise<SecretStatus>;
    clear(key: SecretKey): Promise<SecretStatus>;
  };

  vault: {
    choose(): Promise<VaultInfo | null>;
    create(name: string, createInside: string | null): Promise<VaultInfo | null>;
    open(path: string): Promise<VaultSnapshot>;
    close(): Promise<void>;
    snapshot(): Promise<VaultSnapshot | null>;
    read(path: string): Promise<NoteDoc>;
    /**
     * Saves a note. When `expectedMtime` is provided the save is rejected
     * with a `VAULT_CONFLICT …` error message if the file changed on disk
     * since the renderer last read it.
     */
    write(path: string, content: string, expectedMtime?: number): Promise<WriteResult>;
    /** Synchronous atomic save used by the beforeunload flush. */
    flushNoteSync(path: string, content: string): boolean;
    createNote(path: string, content?: string): Promise<WriteResult>;
    createFolder(path: string): Promise<void>;
    rename(oldPath: string, newPath: string): Promise<RenameResult>;
    delete(path: string): Promise<void>;
    search(options: SearchOptions): Promise<SearchHit[]>;
    links(): Promise<LinkGraph>;
    importMarkdown(): Promise<ImportResult | null>;
    /** Saves an attachment (base64) pasted or dropped into the editor. */
    saveAttachment(name: string | undefined, base64: string): Promise<AttachmentResult>;
    onChanged(cb: () => void): () => void;
  };

  /** Version history ("File recovery") stored inside the vault. */
  history: {
    list(path: string): Promise<HistoryEntry[]>;
    read(path: string, versionId: string): Promise<string | null>;
    /** Writes the chosen version back over the note (current state is snapshotted first). */
    restore(path: string, versionId: string): Promise<WriteResult>;
  };

  ai: {
    models(): Promise<AIModelList>;
    test(): Promise<AIConnectionResult>;
    chat(request: AIChatRequest): Promise<void>;
    cancel(streamId: string): Promise<void>;
    onChunk(cb: (chunk: AIStreamChunk) => void): () => void;
    onDone(cb: (done: AIStreamDone) => void): () => void;
    onError(cb: (err: AIStreamError) => void): () => void;
  };

  window: {
    setTheme(theme: ResolvedTheme): Promise<void>;
  };

  menu: {
    onCommand(cb: (command: MenuCommand) => void): () => void;
  };

  exportNote(request: ExportRequest): Promise<ExportResult | null>;

  openExternal(url: string): Promise<void>;
  showItemInFolder(path: string): Promise<void>;

  /** Frameless window controls used by the title bar's traffic lights. */
  windowControls: {
    minimize(): Promise<void>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
  };
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? (T[K] extends Array<unknown> ? T[K] : DeepPartial<T[K]>) : T[K];
};
