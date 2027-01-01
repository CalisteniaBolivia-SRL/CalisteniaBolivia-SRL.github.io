/* Reglas de los locales del GPS de zonas (gps_local / py_gps_local), con el emulador de Firestore. Se corre igual que propuestas.reglas.test.mjs. Datos inventados. */
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import test from 'node:test';
import { doc, setDoc, getDoc, getDocs, collection, query, orderBy, limit, deleteDoc } from 'firebase/firestore';
const RULES = process.env.REGLAS || new URL('../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-gps', firestore: { rules: readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8089 } });
const ses = (uid, extra) => env.authenticatedContext(uid, { cm: 1, vence: Date.now() + 3600e3, tableros: [], tableros_py: [], ref: 1, ...extra }).firestore();
const local = (uid, e) => ({ lat: -17.4, lon: -66.1, fecha: '2027-01-01T10:00:00.000Z', act: '2027-01-01T10:00:00.000Z', por: 'Ana', por_id: uid, ciudad: 'Ciudad', zona: 'Centro', calle: 'Avenida Uno', nota: 90, tel: '700', precio: 5000, moneda: 'Bs', m2: 300, altura: 4.5, parqueo: 'si', texto: 'ok', fotos: 1, audio: false, ...e });
for (const [pais, col, campo, otro] of [['bolivia', 'gps_local', 'tableros', 'tableros_py'], ['paraguay', 'py_gps_local', 'tableros_py', 'tableros']]) test(pais, async () => {
  await env.clearFirestore();
  const S = (u, t) => ses(u, { [campo]: [t] }), dir = S('d', 'direccion'), adm = S('a', 'administracion'), r = (db) => doc(db, col, 'l1'), m = (db, k) => doc(db, col, 'l1', 'media', k || 'm0');
  await assertSucceeds(setDoc(r(dir), local('d'))); await assertSucceeds(getDocs(query(collection(adm, col), orderBy('fecha', 'desc'), limit(300)))); await assertSucceeds(setDoc(r(adm), local('d', { precio: 4000 })));
  await assertSucceeds(setDoc(m(dir), { t: 'foto', d: 'data:image/jpeg;base64,AAAA' })); await assertSucceeds(setDoc(m(dir, 'm1'), { t: 'audio', d: 'data:audio/webm;codecs=opus;base64,AAAA' })); await assertSucceeds(getDocs(collection(adm, col, 'l1', 'media')));
  for (const db of [S('x', 'atc'), S('x', 'supervision'), ses('x', { [otro]: ['administracion'] }), env.unauthenticatedContext().firestore()]) { await assertFails(getDoc(r(db))); await assertFails(getDoc(m(db))); await assertFails(setDoc(doc(db, col, 'l2'), local('x'))); await assertFails(deleteDoc(r(db))); }
  for (const e of [{ por_id: 'otra' }, { lat: 200 }, { lon: 'x' }, { precio: -1 }, { texto: 'x'.repeat(1001) }, { raro: 1 }, { audio: 'si' }]) await assertFails(setDoc(doc(dir, col, 'l3'), local('d', e)));
  await assertFails(setDoc(r(adm), local('a')));
  for (const [k, v] of [['m6', { t: 'foto', d: 'data:image/png;base64,A' }], ['m2', { t: 'foto', d: 'https://x' }], ['m2', { t: 'otro', d: 'data:image/png;base64,A' }], ['m2', { t: 'foto', d: 'data:image/png;base64,A', x: 1 }]]) await assertFails(setDoc(m(dir, k), v));
  await assertSucceeds(deleteDoc(m(adm))); await assertSucceeds(deleteDoc(r(adm)));
});
test('Dirección de Bolivia también ve Paraguay; Administración de Bolivia no', async () => { await assertSucceeds(setDoc(doc(ses('d', { tableros: ['direccion'] }), 'py_gps_local', 'z'), local('d'))); await assertFails(getDoc(doc(ses('a', { tableros: ['administracion'] }), 'py_gps_local', 'z'))); });
test('fin', () => env.cleanup());
