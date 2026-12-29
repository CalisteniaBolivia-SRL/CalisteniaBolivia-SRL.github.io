/* Reglas de los niveles del CRM (Lectura, Operar, Total), con el emulador de Firestore. Se corre igual que sugerencias.reglas.test.mjs. Datos inventados.
   Con Total nada cambia: eso lo cuidan las otras pruebas de reglas, que usan sesiones sin nivel. */
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import test from 'node:test';
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';
const RULES = process.env.REGLAS || new URL('../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-cm', firestore: { rules: readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8089 } });
for (const [pais, p, campo, niv, otro] of [['bolivia', '', 'tableros', 'niv', 'niv_py'], ['paraguay', 'py_', 'tableros_py', 'niv_py', 'niv']]) test(pais, async () => {
  await env.clearFirestore();
  const ses = (uid, perm, n, mas) => env.authenticatedContext(uid, { cm: 1, ref: 1, vence: Date.now() + 3600e3, nombre: 'P', tableros: [], [campo]: perm, ...(n ? { [niv]: n } : {}), ...mas }).firestore();
  const recl = { cliente: 'Ana Ejemplo', telefono: '', sucursal: 'Centro', canal: 'whatsapp', detalle: 'No le abrió', plazo: '2027-01-05', responsable: 'j', responsable_nombre: 'Bea', estado: 'abierto', solucion: '' };
  const semilla = (c, id, d) => env.withSecurityRulesDisabled((x) => setDoc(doc(x.firestore(), p + c, id), d));
  await semilla('com_ejecutiva', 'a', { nombre: 'A', estado: 1 }); await semilla('com_guion', 'g', { titulo: 'x' }); await semilla('crm_reclamo', 'r', { ...recl, creado_por: 'j', fecha_on: 'x', fecha_edicion: 'x', historial: [] });
  await semilla('com_gestion', 'v', { key_ejecutiva: 'a', nota: 'x', fecha_on: 'x' }); await semilla('cobro_qr', 'q', { x: 1 }); await semilla('ref_config', 'global', { pct: 5 });
  await semilla('com_asignacion', 'c1', { key_ejecutiva: 'a', estado: 1, cliente: 'Ana' });
  const J = (n, mas) => ses('j', ['jefe_atc'], n, mas), R = (db, c, id) => doc(db, p + c, id), pct = { pct: 7, fecha_edicion: 'x', editado_por: 'j' };
  /* Total (sin nivel en la sesión, o con el nivel del otro país): como siempre. */
  for (const db of [J(), J(null, { [otro]: { at: 1, ve: 1 } })]) { await assertSucceeds(setDoc(R(db, 'com_guion', 'g'), { titulo: 'y' })); await assertSucceeds(updateDoc(R(db, 'ref_config', 'global'), pct)); await assertSucceeds(deleteDoc(R(db, 'com_gestion', 'v'))); await semilla('com_gestion', 'v', { key_ejecutiva: 'a', nota: 'x', fecha_on: 'x' }); }
  await assertSucceeds(updateDoc(R(J(), 'crm_reclamo', 'r'), { responsable: 'a', responsable_nombre: 'A', editado_por: 'j' }));
  /* Operar: trabaja, pero no reparte ni configura. */
  const op = J({ at: 2, ve: 2 });
  await assertSucceeds(updateDoc(R(op, 'crm_reclamo', 'r'), { estado: 'en_curso', editado_por: 'j' })); await assertFails(updateDoc(R(op, 'crm_reclamo', 'r'), { responsable: 'j', responsable_nombre: 'Bea', editado_por: 'j' })); await assertFails(updateDoc(R(op, 'crm_reclamo', 'r'), { plazo: '2027-03-01', editado_por: 'j' }));
  await assertFails(setDoc(R(op, 'com_guion', 'g'), { titulo: 'z' })); await assertFails(updateDoc(R(op, 'ref_config', 'global'), pct)); await assertFails(updateDoc(R(op, 'com_ejecutiva', 'a'), { estado: 0 })); await assertFails(deleteDoc(R(op, 'com_asignacion', 'c1')));
  await assertSucceeds(updateDoc(R(op, 'com_gestion', 'v'), { nota: 'y' }));
  /* Lectura: mira todo lo de antes y no cambia nada. */
  const le = J({ at: 1, ve: 1, cb: 1 });
  for (const c of [['com_gestion', 'v'], ['crm_reclamo', 'r'], ['com_guion', 'g'], ['ref_config', 'global'], ['com_asignacion', 'c1']]) { await assertSucceeds(getDoc(R(le, ...c))); await assertFails(setDoc(R(le, ...c), { x: 1 })); }
  await assertFails(updateDoc(R(le, 'com_gestion', 'v'), { nota: 'z' })); await assertFails(deleteDoc(R(le, 'com_gestion', 'v'))); await assertFails(updateDoc(R(le, 'crm_reclamo', 'r'), { estado: 'resuelto', editado_por: 'j' }));
  /* ATC con Lectura: ve su lista y no registra. */
  const ge = { key_ejecutiva: 'a', nota: 'llamé', cliente: 'Ana', fecha_on: 'x' }, a = (n) => ses('a', ['atc'], n);
  await assertFails(setDoc(R(a({ at: 1 }), 'com_gestion', 'n1'), ge)); await assertSucceeds(getDoc(R(a({ at: 1 }), 'com_asignacion', 'c1')));
  /* Un nivel no da permisos: sin el permiso de la sección no hay nada. */
  await assertFails(getDoc(R(ses('m', ['marketing'], { at: 2 }), 'com_gestion', 'v')));
  /* Niveles del rol: los guarda solo Dirección y con forma de mapa. */
  const cfg = { pais, rol: 'ATC', modulos: ['atc'], tableros: ['atc'], por: 'D', fecha: 'x' }, dir = env.authenticatedContext('d', { cm: 1, ref: 1, vence: Date.now() + 3600e3, tableros: ['direccion'], tableros_py: [] }).firestore();
  await assertSucceeds(setDoc(doc(dir, 'cm_rol_cfg', 'rol' + pais), { ...cfg, niveles: { atencion: 'lectura' } })); await assertSucceeds(setDoc(doc(dir, 'cm_rol_cfg', 'rol' + pais), cfg)); await assertFails(setDoc(doc(dir, 'cm_rol_cfg', 'rol' + pais), { ...cfg, niveles: 'todo' })); await assertFails(setDoc(doc(J(), 'cm_rol_cfg', 'rol' + pais), cfg));
});
test('redes: Operar atiende y Total conecta', async () => {
  for (const [pais, campo, niv] of [['bolivia', 'tableros', 'niv'], ['paraguay', 'tableros_py', 'niv_py']]) {
    const s = (n) => env.authenticatedContext('m', { cm: 1, ref: 1, vence: Date.now() + 3600e3, nombre: 'P', tableros: [], [campo]: ['marketing'], ...(n ? { [niv]: n } : {}) }).firestore(), id = '1234567' + (niv === 'niv' ? 1 : 2);
    await env.withSecurityRulesDisabled((x) => setDoc(doc(x.firestore(), 'rs_conversacion', 'c' + pais), { pais, estado_atencion: 'por_atender', asignado_a: null, asignado_nombre: null, bot: 'activo', etiquetas: [], nota: '', no_leidos: 1 }));
    const at = (db) => updateDoc(doc(db, 'rs_conversacion', 'c' + pais), { estado_atencion: 'atendido', no_leidos: 0, fecha_mod: 'x', mod_por: 'm' }), tok = (db) => setDoc(doc(db, 'rs_token', id), { token: 'x'.repeat(60), fecha_mod: 'x', mod_por: 'm' });
    await assertFails(at(s({ cv: 1 }))); await assertSucceeds(at(s({ cv: 2 }))); await assertFails(tok(s({ cv: 2 }))); await assertSucceeds(tok(s()));
  }
});
test('fin', () => env.cleanup());
