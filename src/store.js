// Data layer: Firebase sign-in (name only) and Firestore.
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,inMemoryPersistence,setPersistence,signInAnonymously,signOut,deleteUser,onAuthStateChanged,connectAuthEmulator} from 'firebase/auth';
import {initializeFirestore,connectFirestoreEmulator,doc,collection,query,where,limit,onSnapshot,getDoc,getDocFromServer,getDocs,setDoc,updateDoc,deleteDoc,writeBatch,runTransaction} from 'firebase/firestore';
const app=initializeApp({apiKey:'AIzaSyCOmDGiu2BxxdSD6SGVWNRDdA3PfjAiPG0',authDomain:'bourne-staff-chat.firebaseapp.com',projectId:'bourne-staff-chat',storageBucket:'bourne-staff-chat.firebasestorage.app',messagingSenderId:'777524265246',appId:'1:777524265246:web:4880b0e217e3c701f4490f'});
const auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
const local=location.hostname==='127.0.0.1';
const db=initializeFirestore(app,local?{experimentalForceLongPolling:true}:{experimentalAutoDetectLongPolling:true});
if(local){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFirestoreEmulator(db,'127.0.0.1',8080)}
const D=(...p)=>doc(db,...p),C=n=>collection(db,n);
const ABC='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(b=>ABC[b%31]).join('');
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
let uid=null,subs=[],M=new Map,offMsgs=null,H=null;
// nothing from the chat itself is kept on the phone: clear what earlier versions saved
for(const k of['bsc-msgs','bsc-pin','bsc-read'])ls.del(k);
const uidNow=async()=>auth.currentUser?.uid||(await signInAnonymously(auth)).user.uid;

// resolves to 'in' | 'out' (not joined); rejects when offline and unknown
export function ready(){return new Promise((ok,no)=>{const off=onAuthStateChanged(auth,async u=>{off();if(!u)return ok('out');uid=u.uid;try{ok((await getDoc(D('members',uid))).exists()?'in':'out')}catch(e){ls.get('bsc-joined')===uid?ok('in'):no(e)}})})}
export const isSetUp=async()=>(await getDoc(D('open','state'))).exists();
export async function setUp(name,pass){
  uid=await uidNow();const code=newCode(),b=writeBatch(db),at=Date.now();
  b.set(D('open','state'),{ready:true});b.set(D('secret','invite'),{code,pass,by:uid});b.set(D('managers',uid),{at});b.set(D('members',uid),{name,code,at});await b.commit();ls.set('bsc-joined',uid);
  for(const[id,title,kind,pin]of[['general','General','chat',true],['rota','Rota and cover','cal',false],['stock','Stock and owings','box',false]])await setDoc(D('topics',id),{title,kind,pin,by:uid,at});
}
export async function join(code,name,pass){uid=await uidNow();
  const t=await getDoc(D('tries',uid)),n=t.exists()?t.data().n+1:1;if(n>20)throw{code:'too-many'};await setDoc(D('tries',uid),{n,pass});const b=writeBatch(db);b.set(D('members',uid),{name,code,at:Date.now()});if(code.length===12)b.update(D('invites',code),{used:uid});await b.commit();ls.set('bsc-joined',uid);ls.del('bsc-dev');try{await deleteDoc(D('devices',uid))}catch{}}
const emitMsgs=f=>f([...M.values()].sort((a,b)=>a.at-b.at));
// only messages this person has not seen yet
function messages(){
  offMsgs?.();let first=true;
  offMsgs=onSnapshot(query(C('notes'),where('to','array-contains',uid)),{includeMetadataChanges:true},s=>{
    const add=[];if(first)M=new Map;
    for(const c of s.docChanges({includeMetadataChanges:true})){const id=c.doc.id;
      if(c.type==='removed'){M.delete(id);continue}
      const x=c.doc.data();
      if(!M.has(id))add.push(id);M.set(id,{id,topic:x.topic,text:String(x.text||''),by:String(x.by||''),at:Number(x.at)||0,reName:x.reName||'',secret:x.secret===true,len:Number(x.len)||0,pend:c.doc.metadata.hasPendingWrites});
    }
    H.live(!s.metadata.fromCache);emitMsgs(H.msgs);if(!first&&add.length)H.added(add.map(i=>M.get(i)));first=false;
  },H.fail);
}
export function listen(on){
  stop();H=on;M=new Map;const fail=e=>on.fail(e);messages();
  subs.push(onSnapshot(C('topics'),s=>on.topics(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata.fromCache),fail));
  subs.push(onSnapshot(query(C('rooms'),where('who','array-contains',uid)),s=>on.rooms(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata.fromCache),fail));
  subs.push(onSnapshot(C('members'),s=>on.people(Object.fromEntries(s.docs.map(d=>[d.id,{name:d.data().name}])),s.metadata.fromCache),fail));
  subs.push(onSnapshot(C('managers'),s=>on.managers(s.docs.map(d=>d.id)),fail));
  // if another phone takes over this sign-in, this one is shut out
  subs.push(onSnapshot(D('devices',uid),s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites||!s.exists())return;const d=ls.get('bsc-dev')||{};if(s.data().tok!==d.tok&&s.data().tok!==d.next)on.copy()},()=>{}));
  subs.push(onSnapshot(D('join','code'),s=>on.join(s.exists()?String(s.data().code||''):''),()=>{}));
  subs.push(onSnapshot(D('secret','invite'),s=>{if(s.exists())on.pass(String(s.data().pass||''),s.data().by===uid)},()=>{}));
  sweep().catch(()=>{});
  return uid;
}
export function stop(){subs.forEach(f=>f());subs=[];offMsgs?.();offMsgs=null}
export function forget(){stop();ls.del('bsc-joined');ls.del('bsc-dev');M=new Map}
export const pass=async()=>String((await getDocFromServer(D('secret','invite'))).data()?.pass||'');
const rand=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
// false when this sign-in is already in use on another phone
export async function claim(){
  for(let go=0;go<3;go++){
    const r=D('devices',uid),s=await getDocFromServer(r),d=ls.get('bsc-dev')||{},next=rand();
    try{
      if(!s.exists()){ls.set('bsc-dev',{next});await setDoc(r,{tok:next,prev:''})}
      else{const cur=s.data().tok;if(cur!==d.tok&&cur!==d.next)return false;ls.set('bsc-dev',{tok:cur,next});await updateDoc(r,{tok:next,prev:cur})}
      ls.set('bsc-dev',{tok:next});return true;
    }catch(e){if(e.code!=='permission-denied'||go===2)throw e}
  }
}
const soon=(p,ms)=>Promise.race([p.catch(()=>{}),new Promise(r=>setTimeout(r,ms))]);
// erases this phone's sign-in first, then tells the database to drop it. leave=false keeps the person's place.
export async function wipe(leave){
  stop();M=new Map;const u=auth.currentUser,id=u?.uid;
  await soon(setPersistence(auth,inMemoryPersistence),1500);try{localStorage.clear();sessionStorage.clear()}catch{}
  if(u&&leave){await soon((async()=>{const b=writeBatch(db);for(const c of['devices','reads','members'])b.delete(D(c,id));await b.commit();await deleteUser(u)})(),4000)}
  await soon(signOut(auth),1500);
  try{for(const d of await indexedDB.databases())indexedDB.deleteDatabase(d.name)}catch{try{indexedDB.deleteDatabase('firebaseLocalStorageDb')}catch{}}
  try{localStorage.clear();sessionStorage.clear()}catch{}
}
export const stillIn=async()=>(await getDocFromServer(D('members',uid))).exists();
export const post=(b,to)=>{const n=doc(C('notes')),w=writeBatch(db);w.set(n,{...b,to});w.set(D('sent',n.id),{at:b.at});return w.commit()};
export const postSecret=(b,to)=>{const n=doc(C('notes')),w=writeBatch(db);w.set(n,{...b,text:'Secret message',secret:true,len:b.text.length,to});w.set(D('vault',n.id),{text:b.text});w.set(D('sent',n.id),{at:b.at});return w.commit()};
// fetched only while a secret message is being held
export const reveal=async id=>String((await getDocFromServer(D('vault',id))).data()?.text||'');
export const del=id=>{const w=writeBatch(db);for(const c of['notes','vault','sent'])w.delete(D(c,id));return w.commit()};
// this person has seen it; the last one to see it deletes it for good
export const seen=id=>runTransaction(db,async t=>{const n=D('notes',id),s=await t.get(n);if(!s.exists())return;const to=s.data().to.filter(x=>x!==uid);if(to.length)t.update(n,{to});else{t.delete(n);t.delete(D('sent',id));if(s.data().secret)t.delete(D('vault',id))}});
// anything nobody has opened for a week goes
async function sweep(){const s=await getDocs(query(C('sent'),where('at','<',Date.now()-7*864e5-6e5),limit(50)));for(const d of s.docs)await del(d.id).catch(()=>{})}
export async function addTopic(t){const r=doc(C('topics'));await setDoc(r,{...t,by:uid,at:Date.now()});return r.id}
const room=(title,who)=>({title,kind:'lock',pin:false,by:uid,at:Date.now(),who:[...new Set([uid,...who])]});
export async function addRoom(title,who,id){const n=id?D('rooms',id):doc(C('rooms'));await setDoc(n,room(title,who));return n.id}
export const editRoom=(id,title,who)=>updateDoc(D('rooms',id),{title,who:[...new Set([uid,...who])]});
export const delRoom=id=>deleteDoc(D('rooms',id));
// turns a secret topic everyone could see into a hidden room with only this person in it
export const adopt=t=>{const w=writeBatch(db);w.set(D('rooms',t.id),room(t.id==='secret'?'Glitch':t.title,[]));w.delete(D('topics',t.id));return w.commit()};
export const editTopic=(id,t)=>updateDoc(D('topics',id),t);
export const delTopic=id=>deleteDoc(D('topics',id));
export const setName=name=>updateDoc(D('members',uid),{name});
export async function newInvite(old){if(old)deleteDoc(D('invites',old)).catch(()=>{});const code=newCode();await setDoc(D('invites',code),{by:uid,at:Date.now(),used:''});return code}
export const setJoin=code=>setDoc(D('join','code'),{code});
export const clearJoin=()=>deleteDoc(D('join','code'));
export const watchInvite=(code,f)=>onSnapshot(D('invites',code),s=>{if(s.exists()&&s.data().used)f(s.data().used)},()=>{});
export const setPass=pass=>updateDoc(D('secret','invite'),{pass});
export const makeManager=id=>setDoc(D('managers',id),{at:Date.now()});
export async function remove(id){const b=writeBatch(db);for(const c of['members','managers','devices','reads'])b.delete(D(c,id));await b.commit()}
// saved chats from before messages disappeared
export async function clearSaved(){let n=0;for(;;){const s=await getDocs(query(C('messages'),limit(200)));if(s.empty)return n;const b=writeBatch(db);s.docs.forEach(d=>b.delete(d.ref));await b.commit();n+=s.size}}
export {uid as currentUid};
