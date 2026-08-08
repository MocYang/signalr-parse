// 字节 ↔ base64。注入脚本（编码）与侧边栏（解码）都要用，故放在 shared。

// 分块大小：一次展开太多参数会让 String.fromCharCode 爆栈
const CHUNK_SIZE = 0x8000;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** 取前若干字节的十六进制预览，用于展示无法解析的帧 */
export function bytesToHex(bytes: Uint8Array, limit = 64): string {
  const shown = bytes.subarray(0, limit);
  let hex = '';
  for (let i = 0; i < shown.length; i++) {
    hex += shown[i].toString(16).padStart(2, '0');
    if (i !== shown.length - 1) hex += ' ';
  }
  return bytes.length > limit ? `${hex} …` : hex;
}
