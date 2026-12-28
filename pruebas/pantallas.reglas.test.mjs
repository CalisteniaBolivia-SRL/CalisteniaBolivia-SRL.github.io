/* Pruebas de las reglas del permiso de cada pantalla (tv_permiso, tv_prueba, tv_acceso, tv_constancia), con el emulador de Firestore.
   Se corren igual que sugerencias.reglas.test.mjs (ver ahí los pasos), cambiando el nombre del archivo. Datos inventados. */
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import test from 'node:test';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({ projectId: 'demo-cm', firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8089 } });
const ses = (uid, tableros, py) => env.authenticatedContext(uid, { cm: 1, vence: Date.now() + 3600e3, tableros, tableros_py: py || [] }).firestore();
const tele = (o = {}) => env.authenticatedContext('pantalla_K7P4', { pantalla: 'K7P4', llave: 'k1', vence: Date.now() + 3600e3, ...o }).firestore();
const pub = () => env.unauthenticatedContext().firestore();
const DATOS = ['tv_acceso', 'tv_constancia'];
const preparar = async (exigir) => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    await setDoc(doc(d, 'tv_pantalla/K7P4'), { nombre: 'Recepción', acceso_sucursal: 'suc-a' });
    await setDoc(doc(d, 'tv_permiso/K7P4'), { llaves: ['k1'], pide: [] });
    for (const n of DATOS) for (const s of ['suc-a', 'suc-b']) await setDoc(doc(d, n + '/' + s), { fecha: 'x' });
    if (exigir !== undefined) await setDoc(doc(d, 'tv_permiso/_general'), { exigir });
  });
};

test('antes de exigir el permiso todo sigue igual, con y sin sesión', async () => {
  for (const e of [undefined, false]) { await preparar(e); for (const n of DATOS) { await assertSucceeds(getDoc(doc(pub(), n + '/suc-a'))); await assertSucceeds(getDoc(doc(tele(), n + '/suc-a'))); await assertFails(getDocs(collection(pub(), n))); } }
});
test('al exigirlo: cada pantalla lee solo su sucursal, y Pantallas la vista previa', async () => {
  await preparar(true);
  for (const n of DATOS) {
    await assertSucceeds(getDoc(doc(tele(), n + '/suc-a'))); await assertFails(getDoc(doc(tele(), n + '/suc-b'))); await assertFails(getDoc(doc(pub(), n + '/suc-a')));
    await assertFails(getDoc(doc(tele({ llave: 'otra' }), n + '/suc-a'))); await assertFails(getDoc(doc(tele({ vence: Date.now() - 1 }), n + '/suc-a'))); await assertFails(getDoc(doc(tele({ pantalla: 'ZZZZ' }), n + '/suc-a')));
    await assertSucceeds(getDoc(doc(ses('m', ['marketing']), n + '/suc-a'))); await assertFails(getDoc(doc(ses('a', ['atc']), n + '/suc-a')));
    await assertFails(getDocs(collection(tele(), n))); await assertFails(setDoc(doc(tele(), n + '/suc-a'), { a: 1 }));
  }
});
test('quitar el permiso o borrar la pantalla corta la lectura enseguida', async () => {
  await preparar(true); const m = ses('m', ['marketing']);
  await assertSucceeds(updateDoc(doc(m, 'tv_permiso/K7P4'), { llaves: [], llaves_por: 'm' })); await assertFails(getDoc(doc(tele(), 'tv_acceso/suc-a')));
  await preparar(true); await assertSucceeds(deleteDoc(doc(m, 'tv_pantalla/K7P4'))); await assertFails(getDoc(doc(tele(), 'tv_acceso/suc-a')));
});
test('la prueba de la sesión es estricta aunque todavía no se exija', async () => {
  await preparar(false); await assertSucceeds(getDoc(doc(tele(), 'tv_prueba/suc-a'))); await assertFails(getDoc(doc(pub(), 'tv_prueba/suc-a'))); await assertFails(getDoc(doc(tele(), 'tv_prueba/suc-b')));
});
test('la sesión de una pantalla no abre nada del centro de mando', async () => {
  await preparar(true); for (const r of ['tv_permiso/K7P4', 'ub_sedes/bolivia', 'cl_clase/x', 'rec_alumnos/x', 'bo_snack_mes/2026-12', 'car_cfg/x', 'cm_usuario/x']) await assertFails(getDoc(doc(tele(), r)));
});
test('permisos: los da Marketing o Dirección; exigirlos, solo Dirección', async () => {
  await preparar(); const m = ses('m', ['marketing']), d = ses('d', ['direccion']);
  for (const x of [pub(), tele(), ses('a', ['atc'])]) { await assertFails(updateDoc(doc(x, 'tv_permiso/K7P4'), { llaves: ['k1', 'k9'] })); await assertFails(getDoc(doc(x, 'tv_permiso/K7P4'))); await assertFails(setDoc(doc(x, 'tv_permiso/_general'), { exigir: true })); }
  await assertSucceeds(updateDoc(doc(m, 'tv_permiso/K7P4'), { llaves: ['k1', 'k2'] })); await assertFails(updateDoc(doc(m, 'tv_permiso/K7P4'), { pide: [{ huella: 'x' }] })); await assertFails(updateDoc(doc(m, 'tv_permiso/K7P4'), { llaves: ['1', '2', '3', '4', '5', '6', '7'] }));
  await assertFails(setDoc(doc(m, 'tv_permiso/_general'), { exigir: true })); await assertSucceeds(setDoc(doc(d, 'tv_permiso/_general'), { exigir: true, por: 'd' })); await assertSucceeds(setDoc(doc(d, 'tv_permiso/_general'), { exigir: false }));
  await assertFails(deleteDoc(doc(d, 'tv_permiso/_general'))); await assertFails(setDoc(doc(d, 'tv_permiso/_general'), { exigir: 'si' }));
});
test.after(() => env.cleanup());
