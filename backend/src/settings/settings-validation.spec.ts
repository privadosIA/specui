import { normalizeStored, validateListenHost, validatePort, validateSettings, validateSshHosts } from './settings-validation';
import { defaultSettings, StoredSettings } from './settings.types';

const current = (): StoredSettings => ({
  version: 1,
  server: { port: 4010, host: '0.0.0.0' },
  remote: { sshHosts: [{ destination: 'ana@pi', label: 'Pi' }] },
});

describe('validatePort', () => {
  it('acepta 1–65535 (también como texto) y lo vacío como "sin valor"', () => {
    expect(validatePort(3001)).toEqual({ ok: true, value: 3001 });
    expect(validatePort('4010')).toEqual({ ok: true, value: 4010 });
    expect(validatePort('')).toEqual({ ok: true, value: undefined });
    expect(validatePort(null)).toEqual({ ok: true, value: undefined });
  });

  it('rechaza 0, fuera de rango, decimales y texto', () => {
    for (const raw of [0, 70000, -1, 1.5, 'abc', '1e3', true, {}]) {
      expect(validatePort(raw)).toMatchObject({ ok: false, field: 'server.port' });
    }
  });
});

describe('validateListenHost', () => {
  it('acepta IPv4, IPv6, nombres y lo vacío', () => {
    for (const raw of ['127.0.0.1', '0.0.0.0', '::', '::1', 'mi-equipo.example.lan', 'localhost']) expect(validateListenHost(raw)).toEqual({ ok: true, value: raw });
    expect(validateListenHost('  ')).toEqual({ ok: true, value: undefined });
  });

  it('rechaza lo que no es una interfaz', () => {
    for (const raw of ['-x', 'a b', 'host;rm', 'http://x', 5]) expect(validateListenHost(raw)).toMatchObject({ ok: false, field: 'server.host' });
  });
});

describe('validateSshHosts', () => {
  it('acepta hasta 5 hosts y recorta destino y etiqueta', () => {
    const r = validateSshHosts([{ destination: '  ana@pi  ', label: ' Pi ' }]);
    expect(r).toEqual({ ok: true, value: [{ destination: 'ana@pi', label: 'Pi' }] });
  });

  it('rechaza un destino con forma de opción de ssh o con espacios, nombrando el campo', () => {
    for (const destination of ['-oProxyCommand=x', 'host name', 'a;b', 'pi:0']) {
      expect(validateSshHosts([{ destination, label: '' }])).toMatchObject({ ok: false, field: 'remote.sshHosts[0].destination' });
    }
  });

  it('rechaza un destino vacío', () => {
    expect(validateSshHosts([{ destination: '  ', label: 'x' }])).toMatchObject({ ok: false, field: 'remote.sshHosts[0].destination' });
  });

  it('rechaza el sexto host', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ destination: `h${i}`, label: '' }));
    expect(validateSshHosts(six)).toMatchObject({ ok: false, field: 'remote.sshHosts' });
  });

  it('rechaza duplicados, sin distinguir mayúsculas, y apunta al segundo', () => {
    const r = validateSshHosts([{ destination: 'Pi', label: '' }, { destination: 'pi', label: '' }]);
    expect(r).toMatchObject({ ok: false, field: 'remote.sshHosts[1].destination' });
  });

  it('rechaza una etiqueta de más de 40 caracteres', () => {
    expect(validateSshHosts([{ destination: 'pi', label: 'x'.repeat(41) }])).toMatchObject({ ok: false, field: 'remote.sshHosts[0].label' });
    expect(validateSshHosts([{ destination: 'pi', label: 'x'.repeat(40) }]).ok).toBe(true);
  });
});

describe('validateSettings', () => {
  it('una sección presente reemplaza a la guardada y las ausentes se conservan', () => {
    const r = validateSettings({ remote: { sshHosts: [] } }, current());
    expect(r).toEqual({ ok: true, value: { version: 1, server: { port: 4010, host: '0.0.0.0' }, remote: { sshHosts: [] } } });
  });

  it('guardar solo el servidor no toca los hosts', () => {
    const r = validateSettings({ server: { port: 5000 } }, current());
    expect(r).toEqual({ ok: true, value: { version: 1, server: { port: 5000 }, remote: { sshHosts: [{ destination: 'ana@pi', label: 'Pi' }] } } });
  });

  it('vaciar el puerto y el host los quita', () => {
    const r = validateSettings({ server: { port: '', host: null } }, current());
    expect(r).toMatchObject({ ok: true, value: { server: {} } });
  });

  it('descarta lo que no es un ajuste', () => {
    const r = validateSettings({ server: { port: 5000, password: 'x' }, token: 'y', extra: 1 }, defaultSettings());
    expect(r).toEqual({ ok: true, value: { version: 1, server: { port: 5000 }, remote: { sshHosts: [] } } });
  });

  it('un valor inválido rechaza todo, también lo válido del mismo cuerpo', () => {
    const r = validateSettings({ server: { port: 5000 }, remote: { sshHosts: [{ destination: '-x', label: '' }] } }, current());
    expect(r).toMatchObject({ ok: false, field: 'remote.sshHosts[0].destination' });
  });

  it('rechaza un cuerpo que no es un objeto', () => {
    for (const body of [null, 'x', [], 5]) expect(validateSettings(body, defaultSettings()).ok).toBe(false);
  });
});

describe('normalizeStored', () => {
  it('un fichero válido sale tal cual', () => {
    const { settings, problems } = normalizeStored({ version: 1, server: { port: 4010 }, remote: { sshHosts: [{ destination: 'pi', label: '' }] } });
    expect(problems).toEqual([]);
    expect(settings.server.port).toBe(4010);
    expect(settings.remote.sshHosts).toHaveLength(1);
  });

  it('una sección rota cae a su valor por defecto y se anota, sin perder la otra', () => {
    const { settings, problems } = normalizeStored({ server: { port: 99999 }, remote: { sshHosts: [{ destination: 'pi', label: '' }] } });
    expect(settings.server).toEqual({});
    expect(settings.remote.sshHosts).toHaveLength(1);
    expect(problems).toHaveLength(1);
  });

  it('lo que no es un objeto da los valores por defecto', () => {
    expect(normalizeStored([]).settings).toEqual(defaultSettings());
    expect(normalizeStored(null).problems).toHaveLength(1);
  });
});
