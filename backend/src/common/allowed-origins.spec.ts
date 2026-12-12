import { corsOrigin, extraOrigins, isOriginAllowed, originGuard } from './allowed-origins';

describe('allowed-origins', () => {
  it('acepta orígenes locales en cualquier puerto', () => {
    for (const o of ['http://localhost:4200', 'http://127.0.0.1:3001', 'http://localhost', 'https://localhost:8443', 'http://[::1]:4200']) {
      expect(isOriginAllowed(o, undefined, {})).toBe(true);
    }
  });

  it('rechaza orígenes ajenos y los que solo se parecen a localhost', () => {
    for (const o of ['http://evil.example', 'http://localhost.evil.example', 'http://evil.example:4200', 'http://127.0.0.1.evil.example', 'null', 'file://']) {
      expect(isOriginAllowed(o, undefined, {})).toBe(false);
    }
  });

  it('sin Origin no está "permitido" (la ausencia se trata aparte)', () => {
    expect(isOriginAllowed(undefined, 'localhost:3001', {})).toBe(false);
  });

  it('acepta los orígenes de ALLOWED_ORIGINS', () => {
    const env = { ALLOWED_ORIGINS: 'http://mi-equipo:3001/, https://otro.lan' };
    expect(extraOrigins(env)).toEqual(['http://mi-equipo:3001', 'https://otro.lan']);
    expect(isOriginAllowed('http://mi-equipo:3001', undefined, env)).toBe(true);
    expect(isOriginAllowed('http://mi-equipo:3002', undefined, env)).toBe(false);
  });

  it('acepta un origen cuyo host coincide con el Host de la petición (mismo origen)', () => {
    expect(isOriginAllowed('http://mi-equipo:3001', 'mi-equipo:3001', {})).toBe(true);
    expect(isOriginAllowed('http://evil.example', 'mi-equipo:3001', {})).toBe(false);
  });

  it('corsOrigin deja pasar peticiones sin Origin y rechaza las ajenas', () => {
    const run = (o?: string) => { let r: boolean | undefined; corsOrigin(o, (_e, allow) => { r = allow; }); return r; };
    expect(run(undefined)).toBe(true);
    expect(run('http://localhost:4200')).toBe(true);
    expect(run('http://evil.example')).toBe(false);
  });

  describe('originGuard', () => {
    const call = (headers: Record<string, string>) => {
      const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
      const next = jest.fn();
      originGuard({ headers } as any, res, next);
      return { res, next };
    };

    it('deja pasar sin Origin', () => {
      const { next, res } = call({ host: 'localhost:3001' });
      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it('deja pasar un origen local', () => {
      expect(call({ origin: 'http://localhost:4200', host: 'localhost:3001' }).next).toHaveBeenCalled();
    });

    it('responde 403 a un origen ajeno', () => {
      const { next, res } = call({ origin: 'http://evil.example', host: 'localhost:3001' });
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });
});
