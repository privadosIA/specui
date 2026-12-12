import { formatSshUri, parseTarget, posixJoin, quotePosix, remoteCd, sshDestination, sshPortArgs, SshTarget } from './remote-target';

describe('remote-target', () => {
  describe('parseTarget', () => {
    it('trata una ruta normal como local', () => {
      expect(parseTarget('/home/u/proyecto')).toEqual({ kind: 'local', path: '/home/u/proyecto' });
    });

    it('parsea usuario, host, puerto y ruta de un URI ssh://', () => {
      const t = parseTarget('ssh://ana@servidor:2222/srv/app') as SshTarget;
      expect(t).toMatchObject({ kind: 'ssh', user: 'ana', host: 'servidor', port: 2222, path: '/srv/app' });
      expect(t.raw).toBe('ssh://ana@servidor:2222/srv/app');
    });

    it('admite un URI sin usuario ni puerto', () => {
      const t = parseTarget('ssh://servidor/srv') as SshTarget;
      expect(t.user).toBeUndefined();
      expect(t.port).toBeUndefined();
      expect(t.path).toBe('/srv');
    });

    it('decodifica la ruta URL-encoded', () => {
      expect((parseTarget('ssh://h/mi%20carpeta') as SshTarget).path).toBe('/mi carpeta');
    });

    it('un URI ssh:// inválido cae a local', () => {
      expect(parseTarget('ssh://').kind).toBe('local');
    });
  });

  describe('helpers', () => {
    const t = parseTarget('ssh://ana@servidor:2222/srv/app') as SshTarget;

    it('sshDestination y sshPortArgs', () => {
      expect(sshDestination(t)).toBe('ana@servidor');
      expect(sshPortArgs(t)).toEqual(['-p', '2222']);
      expect(sshPortArgs(parseTarget('ssh://servidor/x') as SshTarget)).toEqual([]);
    });

    it('formatSshUri reconstruye el URI con otra ruta', () => {
      expect(formatSshUri(t, '/srv/otra')).toBe('ssh://ana@servidor:2222/srv/otra');
    });

    it('quotePosix escapa las comillas simples', () => {
      expect(quotePosix("a b")).toBe("'a b'");
      expect(quotePosix("it's")).toBe(`'it'\\''s'`);
    });

    it('remoteCd antepone el cd entrecomillado', () => {
      expect(remoteCd(t, 'ls')).toBe("cd '/srv/app' && ls");
    });

    it('posixJoin evita barras dobles', () => {
      expect(posixJoin('/a/b/', '/c/d')).toBe('/a/b/c/d');
      expect(posixJoin('/a', 'c')).toBe('/a/c');
    });
  });
});
