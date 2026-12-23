export interface Page {
  errors: string[];
  logs: string[];
  send(method: string, params?: object, timeout?: number): Promise<any>;
  on(method: string, fn: (params: any) => void): void;
  eval(src: string | ((arg?: any) => unknown), arg?: unknown): Promise<any>;
  onNew(source: string): Promise<unknown>;
  goto(url: string): Promise<void>;
  shot(path: string, opts?: { quality?: number; clip?: { x: number; y: number; width: number; height: number } }): Promise<string>;
  mouse(type: string, x: number, y: number, extra?: object): Promise<unknown>;
  click(x: number, y: number): Promise<void>;
  key(type: 'keyDown' | 'keyUp', key: string, code?: string, keyCode?: number): Promise<unknown>;
  touch(type: string, points: { x: number; y: number; id?: number }[]): Promise<unknown>;
  close(): Promise<unknown>;
}
export const sleep: (ms: number) => Promise<void>;
export const launch: (opts?: { gpu?: string; args?: string[]; size?: [number, number] | number[]; own?: boolean }) => Promise<{
  send(method: string, params?: object, sessionId?: string, timeout?: number): Promise<any>;
  newPage(opts?: { width?: number; height?: number; dpr?: number; mobile?: boolean; reduced?: boolean }): Promise<Page>;
  close(): Promise<void>;
}>;
