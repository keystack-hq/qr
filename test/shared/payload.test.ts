import { describe, expect, it } from 'vitest';
import { encodeQR } from '../../src/index.js';
import { email, event, geo, mecard, sms, tel, vcard, wifi } from '../../src/payload/index.js';
import { decodeSymbol } from '../decode.js';

describe('payload builders', () => {
  it('wifi escapes special characters', () => {
    expect(wifi({ ssid: 'Café;Net', password: String.raw`p:a"s\s,` })).toBe(
      String.raw`WIFI:T:WPA;S:Café\;Net;P:p\:a\"s\\s\,;;`,
    );
    expect(wifi({ ssid: 'Open' })).toBe('WIFI:T:nopass;S:Open;;');
    expect(wifi({ ssid: 'Hidden', password: 'x', security: 'WEP', hidden: true })).toBe('WIFI:T:WEP;S:Hidden;P:x;H:true;;');
    expect(() => wifi({ ssid: '' })).toThrow(TypeError);
    expect(() => wifi({ ssid: 'a', security: 'WPA' })).toThrow(/password/);
  });

  it('tel and sms normalise numbers', () => {
    expect(tel('+44 (0)131 496-0000')).toBe('tel:+4401314960000');
    expect(sms('07700 900123', 'Hi there')).toBe('SMSTO:07700900123:Hi there');
    expect(sms('123')).toBe('SMSTO:123');
    expect(() => tel('call me')).toThrow(TypeError);
  });

  it('email percent-encodes fields', () => {
    expect(email({ to: 'a@b.co', subject: 'Hello & welcome', body: 'Line 1\nLine 2' })).toBe(
      'mailto:a%40b.co?subject=Hello%20%26%20welcome&body=Line%201%0ALine%202',
    );
    expect(email({ to: ['a@b.co', 'c@d.co'], cc: 'e@f.co' })).toBe('mailto:a%40b.co,c%40d.co?cc=e%40f.co');
  });

  it('geo validates ranges', () => {
    expect(geo(55.9533, -3.1883)).toBe('geo:55.9533,-3.1883');
    expect(geo(0, 0, 120)).toBe('geo:0,0,120');
    expect(() => geo(91, 0)).toThrow(RangeError);
    expect(() => geo(0, Number.NaN)).toThrow(RangeError);
  });

  it('vcard builds RFC 2426 cards with escaping', () => {
    const card = vcard({
      firstName: 'Ada',
      lastName: 'Lovelace',
      organization: 'Analytical; Engines',
      phone: ['+44 1234', '+44 5678'],
      email: 'ada@example.com',
      address: { street: '1 Main St', city: 'London', country: 'UK' },
      note: 'Line 1\nLine 2',
    });
    expect(card.split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Lovelace;Ada;;;',
      'FN:Ada Lovelace',
      String.raw`ORG:Analytical\; Engines`,
      'TEL:+44 1234',
      'TEL:+44 5678',
      'EMAIL:ada@example.com',
      'ADR:;;1 Main St;London;;;UK',
      'NOTE:Line 1\\nLine 2',
      'END:VCARD',
    ]);
    expect(() => vcard({})).toThrow(TypeError);
  });

  it('mecard builds compact cards', () => {
    expect(mecard({ firstName: 'Ada', lastName: 'Lovelace', phone: '123', email: 'a@b.co' })).toBe(
      'MECARD:N:Lovelace,Ada;TEL:123;EMAIL:a@b.co;;',
    );
    expect(mecard({ name: 'Keystack: Support' })).toBe(String.raw`MECARD:N:Keystack\: Support;;`);
    expect(mecard({ name: String.raw`back\slash` })).toBe(String.raw`MECARD:N:back\\slash;;`);
    expect(
      mecard({
        name: 'Keystack',
        organization: 'Keystack LTD',
        url: 'https://keystack.org',
        address: { street: '1 High St', city: 'Edinburgh', country: 'UK' },
        note: 'Hi',
      }),
    ).toBe(String.raw`MECARD:N:Keystack;ORG:Keystack LTD;URL:https\://keystack.org;ADR:1 High St\, Edinburgh\, UK;NOTE:Hi;;`);
    expect(() => mecard({})).toThrow(TypeError);
  });

  it('event writes UTC iCalendar times and all-day dates', () => {
    const e = event({
      title: 'Launch, party',
      start: new Date(Date.UTC(2026, 11, 8, 17, 0, 0)),
      end: new Date(Date.UTC(2026, 11, 8, 19, 30, 0)),
      location: 'Edinburgh',
    });
    expect(e.split('\r\n')).toEqual([
      'BEGIN:VEVENT',
      'SUMMARY:Launch\\, party',
      'DTSTART:20261208T170000Z',
      'DTEND:20261208T193000Z',
      'LOCATION:Edinburgh',
      'END:VEVENT',
    ]);
    expect(event({ title: 'Day', start: new Date(2026, 0, 2), allDay: true })).toContain('DTSTART;VALUE=DATE:20260102');
    expect(() => event({ title: 'x', start: new Date('nope') })).toThrow(RangeError);
  });

  it('payloads survive a QR round trip', async () => {
    for (const text of [
      wifi({ ssid: 'Keystack Guest', password: 'secret;pass' }),
      vcard({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }),
      event({ title: 'Demo', start: new Date(Date.UTC(2026, 11, 8, 17)) }),
    ]) {
      expect((await decodeSymbol(encodeQR(text)))?.text).toBe(text);
    }
  });
});
