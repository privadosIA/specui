import { parseSshDestination } from './ssh-destination';

describe('parseSshDestination', () => {
  it('trocea alias, DNS, IPv4, IPv6 entre corchetes, usuario y puerto', () => {
    expect(parseSshDestination('pi')).toEqual({ user: undefined, host: 'pi', port: undefined });
    expect(parseSshDestination('pi.example.lan')?.host).toBe('pi.example.lan');
    expect(parseSshDestination('192.0.2.20')?.host).toBe('192.0.2.20');
    expect(parseSshDestination('[fe80::1]')?.host).toBe('[fe80::1]');
    expect(parseSshDestination('ana@servidor:2222')).toEqual({ user: 'ana', host: 'servidor', port: 2222 });
    expect(parseSshDestination('  mi_host  ')?.host).toBe('mi_host');
  });

  it('rechaza lo que acabaría como opción de ssh o con caracteres de shell', () => {
    for (const raw of ['-oProxyCommand=touch /tmp/x', '-F/etc/passwd', 'a b', 'pi;rm -rf /', '$(id)', '', '`x`', 'pi\nx', '@pi', 'ana@', '-x@pi']) {
      expect(parseSshDestination(raw)).toBeNull();
    }
  });

  it('rechaza un puerto fuera de 1–65535', () => {
    for (const raw of ['pi:0', 'pi:65536', 'pi:99999999']) expect(parseSshDestination(raw)).toBeNull();
    expect(parseSshDestination('pi:65535')?.port).toBe(65535);
  });

  it('rechaza lo que no es una cadena', () => {
    for (const raw of [undefined, null, 5, {}, ['pi']]) expect(parseSshDestination(raw)).toBeNull();
  });
});
