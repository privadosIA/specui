import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { parseSshConfig, readSshHosts } from './ssh-config';

describe('ssh-config', () => {
  describe('parseSshConfig', () => {
    it('lee alias, HostName, User y Port', () => {
      const { hosts } = parseSshConfig(`
# comentario
Host pi
  HostName 192.0.2.20
  User ana
  Port 2222

Host nas
    HostName=nas.example.lan
    User admin
`);
      expect(hosts).toEqual([
        { alias: 'pi', hostName: '192.0.2.20', user: 'ana', port: 2222 },
        { alias: 'nas', hostName: 'nas.example.lan', user: 'admin' },
      ]);
    });

    it('un Host con varios alias los lista todos y comparte la configuración', () => {
      const { hosts } = parseSshConfig('Host a b\n  User u\n');
      expect(hosts).toEqual([{ alias: 'a', user: 'u' }, { alias: 'b', user: 'u' }]);
    });

    it('ignora patrones, Match y lo que viene después de ellos', () => {
      const { hosts } = parseSshConfig('Host *\n  User todos\nHost !malo dev-*\n  User x\nHost real\n  HostName r.lan\nMatch host x\n  User y\n');
      expect(hosts).toEqual([{ alias: 'real', hostName: 'r.lan' }]);
    });

    it('ignora mayúsculas en las claves, comillas y puertos no numéricos', () => {
      const { hosts } = parseSshConfig('HOST q\n  hostname "q.lan"\n  PORT abc\n');
      expect(hosts).toEqual([{ alias: 'q', hostName: 'q.lan' }]);
    });

    it('recoge los Include', () => {
      expect(parseSshConfig('Include conf.d/* ~/.ssh/otros\nHost a\n').includes).toEqual(['conf.d/*', '~/.ssh/otros']);
    });
  });

  describe('readSshHosts', () => {
    let dir: string;
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'specui-sshcfg-'));
      mkdirSync(join(dir, 'conf.d'));
      writeFileSync(join(dir, 'config'), 'Include conf.d/*.conf\nHost principal\n  HostName p.lan\n');
      writeFileSync(join(dir, 'conf.d', 'a.conf'), 'Host incluido\n  User ana\n');
      writeFileSync(join(dir, 'conf.d', 'b.conf'), 'Host principal\n  HostName duplicado\nHost otro\n');
      writeFileSync(join(dir, 'conf.d', 'ignorado.txt'), 'Host no\n');
      writeFileSync(join(dir, 'bucle'), 'Include bucle\nHost b\n');
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('sigue los Include con comodín y no repite alias', () => {
      expect(readSshHosts(join(dir, 'config')).map(h => h.alias)).toEqual(['principal', 'incluido', 'otro']);
    });

    it('un Include recursivo termina', () => {
      expect(readSshHosts(join(dir, 'bucle')).map(h => h.alias)).toEqual(['b']);
    });

    it('un fichero inexistente da una lista vacía', () => {
      expect(readSshHosts(join(dir, 'no-existe'))).toEqual([]);
    });
  });
});
