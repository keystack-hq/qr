/**
 * Builders for common QR payload formats. Each returns a plain string to pass
 * to `encodeQR`, with the escaping each format requires.
 */

/** Backslash-escape the given special characters. */
function escape(value: string, specials: string): string {
  let out = '';
  for (const c of value) out += specials.includes(c) ? `\\${c}` : c;
  return out;
}

export type WifiSecurity = 'WPA' | 'WEP' | 'nopass';

export interface WifiOptions {
  ssid: string;
  password?: string;
  /** Default `'WPA'` when a password is given (covers WPA2/WPA3), otherwise `'nopass'`. */
  security?: WifiSecurity;
  hidden?: boolean;
}

/** Wi-Fi network credentials (`WIFI:` format, read by iOS and Android cameras). */
export function wifi(options: WifiOptions): string {
  if (!options.ssid) throw new TypeError('wifi: ssid is required');
  const security = options.security ?? (options.password ? 'WPA' : 'nopass');
  const esc = (s: string) => escape(s, '\\;,:"');
  let out = `WIFI:T:${security};S:${esc(options.ssid)};`;
  if (security !== 'nopass') {
    if (!options.password) throw new TypeError(`wifi: password is required for ${security}`);
    out += `P:${esc(options.password)};`;
  }
  if (options.hidden) out += 'H:true;';
  return `${out};`;
}

/** Normalise a phone number: keep a leading `+` and digits only. */
function phone(number: string): string {
  const cleaned = number.trim().replace(/(?!^\+)[^\d]/g, '');
  if (!/^\+?\d+$/.test(cleaned)) throw new TypeError(`Invalid phone number "${number}"`);
  return cleaned;
}

/** A phone number to call (`tel:`). */
export function tel(number: string): string {
  return `tel:${phone(number)}`;
}

/** A text message (`SMSTO:` format, widely supported by phone cameras). */
export function sms(number: string, message?: string): string {
  return `SMSTO:${phone(number)}${message ? `:${message}` : ''}`;
}

export interface EmailOptions {
  to: string | string[];
  subject?: string;
  body?: string;
  cc?: string | string[];
  bcc?: string | string[];
}

/**
 * Percent-encode an address for a `mailto:` URI, leaving the domain-separating
 * `@` literal (RFC 6068): some scanners do not decode `%40` there.
 */
function address(addr: string): string {
  const at = addr.lastIndexOf('@');
  if (at < 0) return encodeURIComponent(addr);
  return `${encodeURIComponent(addr.slice(0, at))}@${encodeURIComponent(addr.slice(at + 1))}`;
}

/** An email draft (`mailto:` URI). */
export function email(options: EmailOptions): string {
  const list = (v: string | string[]) => (Array.isArray(v) ? v : [v]).map(address).join(',');
  const params: string[] = [];
  if (options.cc) params.push(`cc=${list(options.cc)}`);
  if (options.bcc) params.push(`bcc=${list(options.bcc)}`);
  if (options.subject) params.push(`subject=${encodeURIComponent(options.subject)}`);
  if (options.body) params.push(`body=${encodeURIComponent(options.body)}`);
  return `mailto:${list(options.to)}${params.length ? `?${params.join('&')}` : ''}`;
}

/** A geographic location (`geo:` URI, RFC 5870). */
/** Plain decimal notation (never exponent form), as RFC 5870 requires. */
function decimal(n: number): string {
  const s = n.toFixed(7).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

export function geo(latitude: number, longitude: number, altitude?: number): string {
  if (!(latitude >= -90 && latitude <= 90)) throw new RangeError('geo: latitude must be between -90 and 90');
  if (!(longitude >= -180 && longitude <= 180)) throw new RangeError('geo: longitude must be between -180 and 180');
  if (altitude !== undefined && !Number.isFinite(altitude)) throw new RangeError('geo: altitude must be a finite number');
  return `geo:${decimal(latitude)},${decimal(longitude)}${altitude !== undefined ? `,${decimal(altitude)}` : ''}`;
}

export interface ContactAddress {
  street?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
}

export interface ContactOptions {
  firstName?: string;
  lastName?: string;
  /** Display name. Default: first and last name joined. */
  name?: string;
  organization?: string;
  title?: string;
  phone?: string | string[];
  email?: string | string[];
  url?: string;
  address?: ContactAddress;
  note?: string;
}

const asList = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** A contact card in vCard 3.0 format (RFC 2426). */
export function vcard(c: ContactOptions): string {
  const esc = (s = '') => escape(s, '\\,;').replace(/\r\n|\r|\n/g, '\\n');
  const fullName = c.name ?? [c.firstName, c.lastName].filter(Boolean).join(' ');
  if (!fullName) throw new TypeError('vcard: a name is required');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(c.lastName)};${esc(c.firstName)};;;`, `FN:${esc(fullName)}`];
  if (c.organization) lines.push(`ORG:${esc(c.organization)}`);
  if (c.title) lines.push(`TITLE:${esc(c.title)}`);
  for (const p of asList(c.phone)) lines.push(`TEL:${esc(p)}`);
  for (const e of asList(c.email)) lines.push(`EMAIL:${esc(e)}`);
  if (c.url) lines.push(`URL:${esc(c.url)}`);
  if (c.address) {
    const a = c.address;
    lines.push(`ADR:;;${[a.street, a.city, a.region, a.postalCode, a.country].map(esc).join(';')}`);
  }
  if (c.note) lines.push(`NOTE:${esc(c.note)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

/** A contact card in the compact MECARD format (smaller codes than vCard). */
export function mecard(c: ContactOptions): string {
  const esc = (s: string) => escape(s, '\\;:,"');
  const name = c.lastName || c.firstName ? [c.lastName, c.firstName].filter(Boolean).join(',') : c.name;
  if (!name) throw new TypeError('mecard: a name is required');
  let out = `MECARD:N:${c.lastName && c.firstName ? `${esc(c.lastName)},${esc(c.firstName)}` : esc(name)};`;
  if (c.organization) out += `ORG:${esc(c.organization)};`;
  for (const p of asList(c.phone)) out += `TEL:${esc(p)};`;
  for (const e of asList(c.email)) out += `EMAIL:${esc(e)};`;
  if (c.url) out += `URL:${esc(c.url)};`;
  if (c.address) {
    const a = c.address;
    out += `ADR:${esc([a.street, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(', '))};`;
  }
  if (c.note) out += `NOTE:${esc(c.note)};`;
  return `${out};`;
}

export interface EventOptions {
  title: string;
  start: Date;
  end?: Date;
  /** Treat start/end as dates without times, taken from the local calendar date. */
  allDay?: boolean;
  location?: string;
  description?: string;
}

/** A calendar event (iCalendar VEVENT, RFC 5545). Times are written in UTC. */
export function event(e: EventOptions): string {
  const esc = (s: string) => escape(s, '\\,;').replace(/\r\n|\r|\n/g, '\\n');
  const fmt = (d: Date) => {
    if (Number.isNaN(d.getTime())) throw new RangeError('event: invalid date');
    if (e.allDay) {
      // All-day dates are calendar dates in the caller's local time zone.
      const ymd = `${d.getFullYear()}`.padStart(4, '0') + `${d.getMonth() + 1}`.padStart(2, '0') + `${d.getDate()}`.padStart(2, '0');
      return `;VALUE=DATE:${ymd}`;
    }
    return `:${d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`;
  };
  const lines = ['BEGIN:VEVENT', `SUMMARY:${esc(e.title)}`, `DTSTART${fmt(e.start)}`];
  if (e.end) lines.push(`DTEND${fmt(e.end)}`);
  if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
  if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
  lines.push('END:VEVENT');
  return lines.join('\r\n');
}
