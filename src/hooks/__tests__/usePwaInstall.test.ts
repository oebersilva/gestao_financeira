import { describe, expect, it } from 'vitest';
import { detectPwaPlatform } from '../usePwaInstall';

describe('detectPwaPlatform', () => {
  it('identifica Safari no iPhone 16', () => {
    const info = detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'iPhone',
      5,
      false,
    );
    expect(info).toEqual({
      isStandalone: false,
      isIOS: true,
      isIOSSafari: true,
      isIOSChrome: false,
      isIOSInApp: false,
    });
  });

  it('identifica Chrome (CriOS) no iPhone', () => {
    const info = detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
      'iPhone',
      5,
      false,
    );
    expect(info).toEqual({
      isStandalone: false,
      isIOS: true,
      isIOSSafari: false,
      isIOSChrome: true,
      isIOSInApp: false,
    });
  });

  it('identifica navegador interno (in-app) do Instagram/WhatsApp no iPhone', () => {
    const insta = detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0',
      'iPhone',
      5,
      false,
    );
    expect(insta.isIOS).toBe(true);
    expect(insta.isIOSInApp).toBe(true);
    expect(insta.isIOSSafari).toBe(false);

    const whatsapp = detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1 WhatsApp/2.24',
      'iPhone',
      5,
      false,
    );
    expect(whatsapp.isIOS).toBe(true);
    expect(whatsapp.isIOSInApp).toBe(true);
    expect(whatsapp.isIOSSafari).toBe(false);
  });

  it('identifica iPadOS em modo desktop (MacIntel com touch)', () => {
    const info = detectPwaPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      'MacIntel',
      5,
      false,
    );
    expect(info.isIOS).toBe(true);
    expect(info.isIOSSafari).toBe(true);
  });

  it('não classifica Android Chrome como iOS', () => {
    const info = detectPwaPlatform(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      'Linux armv8l',
      5,
      false,
    );
    expect(info).toEqual({
      isStandalone: false,
      isIOS: false,
      isIOSSafari: false,
      isIOSChrome: false,
      isIOSInApp: false,
    });
  });

  it('preserva flag isStandalone = true quando já instalado', () => {
    const info = detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      'iPhone',
      5,
      true,
    );
    expect(info.isStandalone).toBe(true);
    expect(info.isIOS).toBe(true);
  });
});
