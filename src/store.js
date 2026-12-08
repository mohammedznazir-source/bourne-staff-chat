// Data layer: Firebase sign-in (name only) and Firestore.
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,inMemoryPersistence,setPersistence,signInAnonymously,signOut,deleteUser,onAuthStateChanged,connectAuthEmulator} from 'firebase/auth';
import {initializeFirestore,connectFirestoreEmulator,doc,collection,query,where,orderBy,limit,onSnapshot,getDoc,getDocFromServer,getDocs,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp} from 'firebase/firestore';
const app=initializeApp({apiKey:'AIzaSyCOmDGiu2BxxdSD6SGVWNRDdA3PfjAiPG0',authDomain:'bourne-staff-chat.firebaseapp.com',projectId:'bourne-staff-chat',storageBucket:'bourne-staff-chat.firebasestorage.app',messagingSenderId:'777524265246',appId:'1:777524265246:web:4880b0e217e3c701f4490f'});
const auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
const local=location.hostname==='127.0.0.1';
const db=initializeFirestore(app,local?{experimentalForceLongPolling:true}:{experimentalAutoDetectLongPolling:true});
if(local){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFirestoreEmulator(db,'127.0.0.1',8080)}
const D=(...p)=>doc(db,...p),C=n=>collection(db,n);
const ABC='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(b=>ABC[b%31]).join('');
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
let uid=null,subs=[],M=new Map,cut=0,N=200,offMsgs=null,H=null;
// nothing from the chat itself is kept on the phone: clear what earlier versions saved
for(const k of['bsc-msgs','bsc-pin'])ls.del(k);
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
  const t=await getDoc(D('tries',uid)),n=t.exists()?t.data().n+1:1;if(n>20)throw{code:'too-many'};await setDoc(D('tries',uid),{n,pass});const b=writeBatch(db);b.set(D('members',uid),{name,code,at:Date.now()});b.update(D('invites',code),{used:uid});await b.commit();ls.set('bsc-joined',uid);ls.del('bsc-dev');try{await deleteDoc(D('devices',uid))}catch{}}
const emitMsgs=f=>f([...M.values()].filter(m=>m.at>=cut).sort((a,b)=>a.at-b.at));
// newest messages only; more() reaches further back
function messages(){
  offMsgs?.();let first=true;
  offMsgs=onSnapshot(query(C('messages'),orderBy('upd','desc'),limit(N)),{includeMetadataChanges:true},s=>{
    const add=[];if(first)M=new Map;
    for(const c of s.docChanges({includeMetadataChanges:true})){const id=c.doc.id;
      if(c.type==='removed'){M.delete(id);continue}
      const x=c.doc.data({serverTimestamps:'estimate'});if(x.del){M.delete(id);continue}
      if(!M.has(id))add.push(id);M.set(id,{id,topic:x.topic,text:String(x.text||''),by:String(x.by||''),at:Number(x.at)||0,likes:x.likes||null,reName:x.reName||'',reText:x.reText||'',pend:c.doc.metadata.hasPendingWrites});
    }
    H.live(!s.metadata.fromCache);H.more(s.size>=N);emitMsgs(H.msgs);if(!first&&add.length)H.added(add.map(i=>M.get(i)));first=false;
  },H.fail);
}
export function more(){N+=300;messages()}
export function listen(on){
  stop();H=on;M=new Map;const fail=e=>on.fail(e);messages();
  subs.push(onSnapshot(C('topics'),s=>on.topics(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata.fromCache),fail));
  subs.push(onSnapshot(C('members'),s=>on.people(Object.fromEntries(s.docs.map(d=>[d.id,{name:d.data().name}])),s.metadata.fromCache),fail));
  subs.push(onSnapshot(C('managers'),s=>on.managers(s.docs.map(d=>d.id)),fail));
  // if another phone takes over this sign-in, this one is shut out
  subs.push(onSnapshot(D('devices',uid),s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites||!s.exists())return;const d=ls.get('bsc-dev')||{};if(s.data().tok!==d.tok&&s.data().tok!==d.next)on.copy()},()=>{}));
  subs.push(onSnapshot(D('config','chat'),s=>{cut=s.exists()?s.data().cut||0:0;emitMsgs(on.msgs)},fail));
  getDoc(D('reads',uid)).then(s=>on.read(s.exists()?s.data().read:{}),()=>{});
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
export const post=b=>setDoc(doc(C('messages')),{...b,upd:serverTimestamp()});
export const like=(id,on)=>updateDoc(D('messages',id),{['likes.'+uid]:on,upd:serverTimestamp()});
export const del=id=>updateDoc(D('messages',id),{text:'',reText:'',likes:{},del:true,upd:serverTimestamp()});
export async function addTopic(t){const r=doc(C('topics'));await setDoc(r,{...t,by:uid,at:Date.now()});return r.id}
export const editTopic=(id,t)=>updateDoc(D('topics',id),t);
export const delTopic=id=>deleteDoc(D('topics',id));
export const setName=name=>updateDoc(D('members',uid),{name});
export const saveRead=read=>setDoc(D('reads',uid),{read});
export async function newInvite(old){if(old)deleteDoc(D('invites',old)).catch(()=>{});const code=newCode();await setDoc(D('invites',code),{by:uid,at:Date.now(),used:''});return code}
export const watchInvite=(code,f)=>onSnapshot(D('invites',code),s=>{if(s.exists()&&s.data().used)f(s.data().used)},()=>{});
export const setPass=pass=>updateDoc(D('secret','invite'),{pass});
export const makeManager=id=>setDoc(D('managers',id),{at:Date.now()});
export async function remove(id){const b=writeBatch(db);for(const c of['members','managers','devices','reads'])b.delete(D(c,id));await b.commit()}
export async function clearOld(){const to=Date.now()-90*864e5;let n=0;await setDoc(D('config','chat'),{cut:to});for(;;){const s=await getDocs(query(C('messages'),where('at','<',to),limit(200)));if(s.empty)break;const b=writeBatch(db);s.docs.forEach(d=>b.delete(d.ref));await b.commit();n+=s.size}return n}
export {uid as currentUid};
