import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';

const blockedHostnames = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
]);

const blockedExactIps = new Set([
  '0.0.0.0',
  '169.254.169.254',
  '::',
  '::1',
]);

export type PublicHttpUrlValidation = {
  url: URL;
  hostname: string;
  addresses: string[];
};

function isIPv4InCidr(ip: string, base: string, prefixLength: number) {
  const toNumber = (value: string) =>
    value.split('.').reduce((result, octet) => (result << 8) + Number(octet), 0) >>> 0;

  const mask = prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
  return (toNumber(ip) & mask) === (toNumber(base) & mask);
}

function expandIPv6(address: string) {
  const normalized = address.toLowerCase();
  const [head = '', tail = ''] = normalized.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = 8 - headParts.length - tailParts.length;

  return [
    ...headParts,
    ...Array(Math.max(missing, 0)).fill('0'),
    ...tailParts,
  ].map((part) => part.padStart(4, '0'));
}

function isPrivateOrReservedIPv4(address: string) {
  return (
    isIPv4InCidr(address, '0.0.0.0', 8) ||
    isIPv4InCidr(address, '10.0.0.0', 8) ||
    isIPv4InCidr(address, '127.0.0.0', 8) ||
    isIPv4InCidr(address, '169.254.0.0', 16) ||
    isIPv4InCidr(address, '172.16.0.0', 12) ||
    isIPv4InCidr(address, '192.0.0.0', 24) ||
    isIPv4InCidr(address, '192.0.2.0', 24) ||
    isIPv4InCidr(address, '192.168.0.0', 16) ||
    isIPv4InCidr(address, '198.18.0.0', 15) ||
    isIPv4InCidr(address, '198.51.100.0', 24) ||
    isIPv4InCidr(address, '203.0.113.0', 24) ||
    isIPv4InCidr(address, '224.0.0.0', 4) ||
    isIPv4InCidr(address, '240.0.0.0', 4)
  );
}

function isPrivateOrReservedIPv6(address: string) {
  const parts = expandIPv6(address);
  const first = Number.parseInt(parts[0] ?? '0', 16);
  const firstByte = first >> 8;
  const secondByte = first & 0xff;

  return (
    blockedExactIps.has(address) ||
    address.toLowerCase().startsWith('::ffff:127.') ||
    address.toLowerCase().startsWith('::ffff:10.') ||
    address.toLowerCase().startsWith('::ffff:192.168.') ||
    parts.every((part) => part === '0000') ||
    parts.slice(0, 7).every((part) => part === '0000') && parts[7] === '0001' ||
    (first & 0xfe00) === 0xfc00 ||
    firstByte === 0xfe && (secondByte & 0xc0) === 0x80 ||
    firstByte === 0xff ||
    first === 0x2001 && parts[1] === '0db8'
  );
}

export function isPrivateOrReservedIp(address: string) {
  const version = isIP(address);

  if (blockedExactIps.has(address)) return true;
  if (version === 4) return isPrivateOrReservedIPv4(address);
  if (version === 6) return isPrivateOrReservedIPv6(address);

  return false;
}

function normalizeHostname(hostname: string) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

export async function validatePublicHttpUrl(rawUrl: string): Promise<PublicHttpUrlValidation> {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('URL invalida.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('URL bloqueada: somente HTTP(S) e permitido.');
  }

  if (url.username || url.password) {
    throw new Error('URL bloqueada: credenciais embutidas nao sao permitidas.');
  }

  const hostname = normalizeHostname(url.hostname);

  if (!hostname) {
    throw new Error('URL bloqueada: hostname ausente.');
  }

  if (blockedHostnames.has(hostname) || hostname.endsWith('.localhost')) {
    throw new Error('URL bloqueada: hostname local nao e permitido.');
  }

  if (isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('URL bloqueada: endereco IP privado/reservado nao e permitido.');
    }

    return { url, hostname, addresses: [hostname] };
  }

  const resolved = await lookup(hostname, { all: true, verbatim: false });
  const addresses = resolved.map((entry) => entry.address);

  if (addresses.length === 0) {
    throw new Error('URL bloqueada: hostname sem endereco resolvido.');
  }

  const blockedAddress = addresses.find(isPrivateOrReservedIp);
  if (blockedAddress) {
    throw new Error(`URL bloqueada: hostname resolve para endereco privado/reservado (${blockedAddress}).`);
  }

  return { url, hostname, addresses };
}
