export const MAX_EXPORT_BYTES = 1024 * 1024;
export const MAX_MESSAGE_CHARS = MAX_EXPORT_BYTES + 8192;

/** The app connects to a deployed HTTPS site, never a phone's localhost. */
export function normalizeDeploymentUrl(input: string): string {
  const url = new URL(input.trim());
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('인증 정보가 없는 HTTPS 주소만 사용할 수 있습니다.');
  }
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local') || host.endsWith('.internal') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    throw new Error('localhost 또는 IP 주소가 아닌 배포된 웹 도메인을 입력하세요.');
  }
  if (input.length > 2048) throw new Error('주소가 너무 깁니다.');
  url.hash = '';
  return url.toString();
}

export function isTrustedNavigation(candidate: string, deploymentUrl: string): boolean {
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' && !url.username && !url.password &&
      url.origin === new URL(deploymentUrl).origin;
  } catch { return false; }
}

export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}

export function safeFilename(input: string): string {
  const filename = input.split(/[\\/]/).pop()!
    .replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 100);
  if (!filename) return 'blockc-source.c';
  return /\.(c|h|js|json|txt)$/i.test(filename) ? filename : `${filename}.txt`;
}

export type BridgeMessage =
  | { type: 'blockc:export'; filename: string; content: string }
  | { type: 'blockc:status'; status?: string; message?: string };

export function parseBridgeMessage(raw: string): BridgeMessage | null {
  if (raw.length > MAX_MESSAGE_CHARS) throw new Error('메시지 크기 제한을 초과했습니다.');
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const data = parsed as Record<string, unknown>;
  if (data.type === 'blockc:export') {
    if (typeof data.filename !== 'string' || data.filename.length > 256 ||
        typeof data.content !== 'string') throw new Error('잘못된 파일 내보내기 요청입니다.');
    if (utf8Length(data.content) > MAX_EXPORT_BYTES) throw new Error('소스 파일은 1 MiB 이하여야 합니다.');
    return { type: 'blockc:export', filename: safeFilename(data.filename), content: data.content };
  }
  if (data.type === 'blockc:status') {
    return {
      type: 'blockc:status',
      status: typeof data.status === 'string' ? data.status.slice(0, 80) : undefined,
      message: typeof data.message === 'string' ? data.message.slice(0, 240) : undefined,
    };
  }
  return null;
}
