import { SettingsDraft, StoredSettings } from '../models/settings.models';
import { draftErrors, hasDraftErrors, isDraftDirty, isExposedHost, isSshDestination, isValidPort, toDraft, toPatch } from './settings-draft';

const empty = (): SettingsDraft => ({ server: { port: '', host: '' }, sshHosts: [] });
const row = (destination: string, label = '') => ({ destination, label });

describe('settings-draft', () => {
  describe('toDraft', () => {
    it('pasa el puerto a texto y rellena lo ausente con cadenas vacías', () => {
      const stored: StoredSettings = { version: 1, server: { port: 4010 }, remote: { sshHosts: [row('pi', 'Pi')] } };
      expect(toDraft(stored)).toEqual({ server: { port: '4010', host: '' }, sshHosts: [row('pi', 'Pi')] });
      expect(toDraft({ version: 1, server: {}, remote: { sshHosts: [] } })).toEqual(empty());
    });
  });

  describe('puerto', () => {
    it('acepta 1–65535 y rechaza 0, fuera de rango y texto', () => {
      for (const p of ['1', '3001', '65535', ' 4010 ']) expect(isValidPort(p)).toBe(true);
      for (const p of ['0', '65536', '-1', '1.5', 'abc', '1e3']) expect(isValidPort(p)).toBe(false);
    });

    it('vacío no es un error: significa «sin valor»', () => {
      expect(draftErrors(empty()).port).toBeUndefined();
      const bad = empty(); bad.server.port = '70000';
      expect(draftErrors(bad).port).toBeDefined();
    });
  });

  describe('interfaz', () => {
    it('acepta IPs y nombres, y rechaza lo demás', () => {
      for (const host of ['127.0.0.1', '0.0.0.0', '::1', 'mi-equipo.example.lan']) {
        const d = empty(); d.server.host = host;
        expect(draftErrors(d).host).toBeUndefined();
      }
      for (const host of ['-x', 'a b', 'http://x']) {
        const d = empty(); d.server.host = host;
        expect(draftErrors(d).host).toBeDefined();
      }
    });

    it('avisa de exposición solo con una interfaz que no es de este equipo', () => {
      for (const h of ['', '127.0.0.1', 'localhost', '::1', '127.0.0.5']) expect(isExposedHost(h)).toBe(false);
      for (const h of ['0.0.0.0', '::', '192.0.2.30', 'mi-equipo']) expect(isExposedHost(h)).toBe(true);
    });
  });

  describe('hosts SSH', () => {
    it('valida el destino con el mismo criterio que el servidor', () => {
      for (const d of ['pi', 'ana@pi:2222', '[fe80::1]', 'pi.example.lan']) expect(isSshDestination(d)).toBe(true);
      for (const d of ['-oProxyCommand=x', 'host name', 'a;b', 'pi:0', 'pi:65536', '']) expect(isSshDestination(d)).toBe(false);
    });

    it('marca la fila con el destino inválido, repetido o sin destino', () => {
      const d = empty();
      d.sshHosts = [row('pi'), row('-x'), row('PI'), row('', 'Sin destino')];
      const e = draftErrors(d);
      expect(e.hosts[0]).toEqual({});
      expect(e.hosts[1].destination).toBeDefined();
      expect(e.hosts[2].destination).toMatch(/repetido/);
      expect(e.hosts[3].destination).toMatch(/obligatorio/);
      expect(hasDraftErrors(e)).toBe(true);
    });

    it('una fila vacía no es un error ni se envía', () => {
      const d = empty();
      d.sshHosts = [row('pi', 'Pi'), row(''), row('  ', '  ')];
      expect(hasDraftErrors(draftErrors(d))).toBe(false);
      expect(toPatch(d).remote.sshHosts).toEqual([row('pi', 'Pi')]);
    });

    it('rechaza la etiqueta de más de 40 caracteres y el sexto host', () => {
      const d = empty();
      d.sshHosts = [row('pi', 'x'.repeat(41))];
      expect(draftErrors(d).hosts[0].label).toBeDefined();
      d.sshHosts = Array.from({ length: 6 }, (_, i) => row(`h${i}`));
      const e = draftErrors(d);
      expect(e.hostsList).toMatch(/5/);
      expect(hasDraftErrors(e)).toBe(true);
    });

    it('cinco hosts caben', () => {
      const d = empty();
      d.sshHosts = Array.from({ length: 5 }, (_, i) => row(`h${i}`));
      expect(hasDraftErrors(draftErrors(d))).toBe(false);
    });
  });

  describe('toPatch y cambios', () => {
    it('recorta, y vacío pasa a null', () => {
      const d: SettingsDraft = { server: { port: ' 4010 ', host: '  ' }, sshHosts: [row(' pi ', ' Pi ')] };
      expect(toPatch(d)).toEqual({ server: { port: 4010, host: null }, remote: { sshHosts: [row('pi', 'Pi')] } });
    });

    it('no hay cambios si solo difieren espacios o filas vacías', () => {
      const saved: SettingsDraft = { server: { port: '4010', host: '' }, sshHosts: [row('pi', 'Pi')] };
      const edited: SettingsDraft = { server: { port: ' 4010', host: ' ' }, sshHosts: [row('pi ', 'Pi'), row('')] };
      expect(isDraftDirty(edited, saved)).toBe(false);
      edited.sshHosts[0].label = 'Otra';
      expect(isDraftDirty(edited, saved)).toBe(true);
    });
  });
});
