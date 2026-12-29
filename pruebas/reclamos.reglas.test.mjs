/* Reglas de los reclamos del CRM (crm_reclamo / py_crm_reclamo), con el emulador de Firestore. Se corre igual que sugerencias.reglas.test.mjs. Datos inventados. */
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import test from 'node:test';
import { doc, setDoc, getDoc, getDocs, collection, query, where, updateDoc, deleteDoc } from 'firebase/firestore';
const RULES = process.env.REGLAS || new URL('../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-cm', firestore: { rules: readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8089 } });
const ses = (uid, extra) => env.authenticatedContext(uid, { cm: 1, vence: Date.now() + 3600e3, tableros: [], ...extra }).firestore();
const nuevo = (uid, extra) => ({ cliente: 'Ana Ejemplo', telefono: '', sucursal: 'Centro', canal: 'whatsapp', detalle: 'No le abrió el molinete', plazo: '2027-01-05', responsable: uid, responsable_nombre: 'Bea', estado: 'abierto', solucion: '', fecha_on: 'x', fecha_edicion: 'x', creado_por: uid, creado_nombre: 'Bea', editado_por: uid, historial: [], ...extra });
for (const [pais, col, campo, otro] of [['bolivia', 'crm_reclamo', 'tableros', 'tableros_py'], ['paraguay', 'py_crm_reclamo', 'tableros_py', 'tableros']]) test(pais, async () => {
  await env.clearFirestore();
  const atc = ses('a1', { [campo]: ['atc'] }), atc2 = ses('a2', { [campo]: ['atc'] }), jefa = ses('j', { [campo]: ['jefe_atc'] }), mkt = ses('m', { [campo]: ['marketing'] }), ajena = ses('z', { [otro]: ['jefe_atc'] }), r = (db) => doc(db, col, 'r1');
  await assertSucceeds(setDoc(r(atc), nuevo('a1')));
  await assertFails(setDoc(doc(atc, col, 'x1'), nuevo('a1', { creado_por: 'a2' }))); await assertFails(setDoc(doc(atc, col, 'x2'), nuevo('a1', { estado: 'resuelto' }))); await assertFails(setDoc(doc(atc, col, 'x3'), nuevo('a1', { otra: 1 }))); await assertFails(setDoc(doc(mkt, col, 'x4'), nuevo('m')));
  await assertSucceeds(getDoc(r(atc))); await assertFails(getDoc(r(atc2))); await assertFails(getDoc(r(mkt))); await assertFails(getDoc(r(ajena))); await assertSucceeds(getDocs(collection(jefa, col))); await assertFails(getDocs(collection(atc, col)));
  await assertSucceeds(getDocs(query(collection(atc, col), where('responsable', '==', 'a1')))); await assertSucceeds(getDocs(query(collection(atc, col), where('creado_por', '==', 'a1')))); await assertSucceeds(getDocs(query(collection(jefa, col), where('estado', 'in', ['abierto', 'en_curso']))));
  await assertSucceeds(updateDoc(r(atc), { estado: 'en_curso', editado_por: 'a1' })); await assertFails(updateDoc(r(atc), { plazo: '2027-02-01', editado_por: 'a1' })); await assertFails(updateDoc(r(atc2), { estado: 'resuelto', editado_por: 'a2' }));
  await assertSucceeds(updateDoc(r(jefa), { responsable: 'a2', responsable_nombre: 'Caro', editado_por: 'j' })); await assertSucceeds(getDoc(r(atc2))); await assertFails(updateDoc(r(jefa), { detalle: 'Cambiado por otra persona', editado_por: 'j' })); await assertFails(updateDoc(r(jefa), { estado: 'inventado', editado_por: 'j' }));
  await assertFails(deleteDoc(r(jefa)));
});
test('fin', () => env.cleanup());
