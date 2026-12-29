/* Reglas del chat de «Equipo»: las ATC solo con la Jefa de ATC. Emulador de Firestore; se corre igual que sugerencias.reglas.test.mjs. Datos inventados. */
import { initializeTestEnvironment, assertSucceeds as si, assertFails as no } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import test from 'node:test';
import { doc, setDoc, getDoc, getDocs, addDoc, collection, query, where } from 'firebase/firestore';
const RULES = process.env.REGLAS || new URL('../firestore.rules', import.meta.url);
const env = await initializeTestEnvironment({ projectId: 'demo-cm', firestore: { rules: readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8089 } });
for (const [pais, pre, campo] of [['bolivia', '', 'tableros'], ['paraguay', 'py_', 'tableros_py']]) test(pais, async () => {
  await env.clearFirestore();
  const s = (u, ...p) => env.authenticatedContext(u, { cm: 1, vence: Date.now() + 3600e3, nombre: u, tableros: [], [campo]: p }).firestore();
  const a1 = s('a1', 'atc'), a2 = s('a2', 'atencion'), j = s('j', 'jefe_atc'), adm = s('adm', 'administracion'), sup = s('sup', 'supervision');
  const chat = (u, m, tipo) => ({ tipo: tipo || 'privado', nombre: '', miembros: m, ultimo: 'x', ultimo_uid: u, actualizado: 'f' }), C = (d, id) => doc(d, pre + 'eq_chat', id), msg = (d, u, id) => addDoc(collection(C(d, id), 'msg'), { uid: u, quien: u, texto: 'hola', fecha: 'f' });
  await no(setDoc(C(a1, 'sinjefa'), chat('a1', ['a1', 'j'])));   // sin Jefa asignada
  const jefa = (d, u, k) => setDoc(doc(d, pre + 'com_config', 'atc_jefa'), { key: k, nombre: 'Jefa', por: u, fecha: 'f' });
  await no(jefa(a1, 'a1', 'a1')); await no(jefa(sup, 'sup', 'j')); await si(jefa(adm, 'adm', 'j')); await si(jefa(j, 'j', 'j')); await no(setDoc(doc(adm, pre + 'com_config', 'basicas'), { x: 1 }));
  await env.withSecurityRulesDisabled(async (c) => { const d = c.firestore(); for (const k of ['a1', 'a2', 'j']) await setDoc(doc(d, pre + 'com_ejecutiva', k), { estado: 1, nombre: k }); await setDoc(C(d, 'viejo'), chat('a2', ['a1', 'a2'])); });
  await si(setDoc(C(a1, 'cj'), chat('a1', ['a1', 'j']))); await si(msg(a1, 'a1', 'cj')); await si(setDoc(C(a1, 'cj'), chat('a1', ['a1', 'j']))); await si(msg(j, 'j', 'cj'));
  await no(setDoc(C(a1, 'c2'), chat('a1', ['a1', 'a2']))); await no(msg(a1, 'a1', 'viejo')); await no(msg(a2, 'a2', 'viejo')); await no(setDoc(C(a1, 'viejo'), chat('a1', ['a1', 'a2'])));
  await no(setDoc(C(a1, 'g'), chat('a1', ['a1', 'j'], 'grupo')).then(() => setDoc(C(a1, 'g3'), chat('a1', ['a1', 'j', 'a2'], 'grupo'))));
  await si(setDoc(C(sup, 'general'), chat('sup', [], 'general'))); await si(msg(sup, 'sup', 'general')); await no(getDoc(C(a1, 'general'))); await no(msg(a1, 'a1', 'general')); await no(setDoc(C(a1, 'general'), chat('a1', [], 'general')));
  await si(setDoc(C(adm, 'cadm'), chat('adm', ['a1', 'adm']))); await si(msg(a1, 'a1', 'cadm'));   // puede contestar a Administración
  await si(getDocs(query(collection(a1, pre + 'eq_chat'), where('miembros', 'array-contains', 'a1')))); await si(setDoc(C(j, 'cj2'), chat('j', ['a2', 'j'])));
  const tarea = (u, p) => addDoc(collection(u === 'j' ? j : a1, pre + 'eq_tarea'), { titulo: 't', detalle: '', vence: '', de: u, de_nombre: u, para: p, para_nombre: p, miembros: [u, p], estado: 'pendiente', creado: 'f', hecho: null });
  await si(tarea('a1', 'j')); await si(tarea('a1', 'a1')); await no(tarea('a1', 'a2')); await si(tarea('j', 'a2'));
});
test('fin', () => env.cleanup());
