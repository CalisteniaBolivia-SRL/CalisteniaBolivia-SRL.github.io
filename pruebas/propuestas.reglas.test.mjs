/* Reglas de las propuestas para empresas (crm_propuesta / py_crm_propuesta), con el emulador de Firestore. Se corre igual que sugerencias.reglas.test.mjs. Datos inventados. */
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import test from 'node:test';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc } from 'firebase/firestore';
const RULES = process.env.REGLAS || new URL('../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-cm', firestore: { rules: readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8089 } });
const ses = (uid, extra) => env.authenticatedContext(uid, { cm: 1, vence: Date.now() + 3600e3, tableros: [], ...extra }).firestore();
const nueva = (uid, extra) => ({ numero: '261229-AB12', empresa: 'Empresa Inventada', nit: '', contacto: '', cargo: '', telefono: '', correo: '', sucursal: '', lineas: [{ plan: 'Plan', personas: 10, precio: 100, descuento: 0, meses: 1 }], total: 1000, vence: '2027-01-15', condiciones: '', estado: 'borrador', cierre: '', proxima: '', proxima_fecha: '', responsable: uid, responsable_nombre: 'Bea', fecha_on: 'x', fecha_edicion: 'x', creado_por: uid, creado_nombre: 'Bea', editado_por: uid, historial: [], ...extra });
for (const [pais, col, campo, otro, niv] of [['bolivia', 'crm_propuesta', 'tableros', 'tableros_py', 'niv'], ['paraguay', 'py_crm_propuesta', 'tableros_py', 'tableros', 'niv_py']]) test(pais, async () => {
  await env.clearFirestore();
  const S = (u, t, n) => ses(u, { ref: 1, [campo]: [t], ...(n ? { [niv]: { cb: n } } : {}) }), jefa = S('j', 'jefe_atc'), adm = S('ad', 'administracion'), lee = S('l', 'jefe_atc', 1), opera = S('o', 'administracion', 2), r = (db) => doc(db, col, 'p1');
  await assertSucceeds(setDoc(r(jefa), nueva('j'))); await assertSucceeds(getDocs(collection(adm, col))); await assertSucceeds(getDoc(r(lee)));
  for (const db of [S('a', 'atc'), S('m', 'marketing'), ses('z', { ref: 1, [otro]: ['jefe_atc'] })]) { await assertFails(getDoc(r(db))); await assertFails(setDoc(doc(db, col, 'x'), nueva('a'))); }
  for (const e of [{ creado_por: 'otra' }, { estado: 'ganada' }, { total: 0 }, { lineas: [] }, { empresa: 'x' }, { otra: 1 }, { vence: 'mañana' }]) await assertFails(setDoc(doc(jefa, col, 'x'), nueva('j', e)));
  await assertFails(setDoc(doc(lee, col, 'x'), nueva('l'))); await assertFails(updateDoc(r(lee), { estado: 'enviada', editado_por: 'l' }));
  await assertSucceeds(setDoc(doc(opera, col, 'p2'), nueva('o'))); await assertSucceeds(updateDoc(r(opera), { estado: 'enviada', editado_por: 'o' })); await assertFails(updateDoc(r(opera), { responsable: 'o', editado_por: 'o' })); await assertSucceeds(updateDoc(r(jefa), { responsable: 'o', editado_por: 'j' }));
  await assertFails(updateDoc(r(jefa), { numero: 'otro', editado_por: 'j' })); await assertFails(updateDoc(r(jefa), { estado: 'enviada', editado_por: 'otra' }));
  await assertSucceeds(updateDoc(r(opera), { estado: 'ganada', cierre: 'Factura 1', editado_por: 'o' })); await assertFails(updateDoc(r(opera), { estado: 'negociacion', editado_por: 'o' })); await assertSucceeds(updateDoc(r(jefa), { estado: 'negociacion', editado_por: 'j' }));
  await assertFails(deleteDoc(r(jefa)));
});
test('fin', () => env.cleanup());
