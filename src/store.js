// Data layer: Firebase sign-in (name only) and Firestore.
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,signInAnonymously,onAuthStateChanged,connectAuthEmulator} from 'firebase/auth';
import {initializeFirestore,connectFirestoreEmulator,doc,collection,query,where,orderBy,limit,onSnapshot,getDoc,getDocs,setDoc,updateDoc,deleteDoc,writeBatch,serverTimestamp,Timestamp} from 'firebase/firestore';
const app=initializeApp({apiKey:'AIzaSyCOmDGiu2BxxdSD6SGVWNRDdA3PfjAiPG0',authDomain:'bourne-staff-chat.firebaseapp.com',projectId:'bourne-staff-chat',storageBucket:'bourne-staff-chat.firebasestorage.app',messagingSenderId:'777524265246',appId:'1:777524265246:web:4880b0e217e3c701f4490f'});
const auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
const local=location.hostname==='127.0.0.1';
const db=initializeFirestore(app,local?{experimentalForceLongPolling:true}:{experimentalAutoDetectLongPolling:true});
if(local){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFirestoreEmulator(db,'127.0.0.1',8080)}
const D=(...p)=>doc(db,...p),C=n=>collection(db,n);
const ABC='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(12))].map(b=>ABC[b%31]).join('');
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
let uid=null,subs=[],M=new Map,sync=0,saveT,cut=0;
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
  const t=await getDoc(D('tries',uid)),n=t.exists()?t.data().n+1:1;if(n>20)throw{code:'too-many'};await setDoc(D('tries',uid),{n,pass});await setDoc(D('members',uid),{name,code,at:Date.now()});ls.set('bsc-joined',uid)}
const emitMsgs=f=>f([...M.values()].filter(m=>m.at>=cut).sort((a,b)=>a.at-b.at));
function keep(){clearTimeout(saveT);saveT=setTimeout(()=>ls.set('bsc-msgs',{uid,sync,list:[...M.values()].filter(m=>!m.pend).sort((a,b)=>a.at-b.at).slice(-800)}),800)}
export function listen(on){
  subs.forEach(f=>f());subs=[];M=new Map;sync=0;
  const old=ls.get('bsc-msgs');if(old?.uid===uid){sync=old.sync||0;for(const m of old.list||[])M.set(m.id,m);emitMsgs(on.msgs)}
  const fail=e=>on.fail(e);let first=true;
  // after the first visit only changes since last time are fetched
  const q=sync?query(C('messages'),where('upd','>',Timestamp.fromMillis(sync-15000)),orderBy('upd')):query(C('messages'),orderBy('upd','desc'),limit(500));
  subs.push(onSnapshot(q,{includeMetadataChanges:true},s=>{
    const add=[];
    for(const c of s.docChanges({includeMetadataChanges:true})){const id=c.doc.id,pend=c.doc.metadata.hasPendingWrites;
      if(c.type==='removed'){if(M.get(id)?.pend)M.delete(id);continue}
      const x=c.doc.data({serverTimestamps:'estimate'}),u=x.upd?.toMillis?.()||0;if(!pend&&!s.metadata.fromCache&&u>sync)sync=u;
      if(x.del){M.delete(id);continue}
      if(!M.has(id))add.push(id);M.set(id,{id,topic:x.topic,text:String(x.text||''),by:String(x.by||''),at:Number(x.at)||0,likes:x.likes||null,reName:x.reName||'',reText:x.reText||'',pend});
    }
    on.live(!s.metadata.fromCache);emitMsgs(on.msgs);keep();if(!first&&add.length)on.added(add.map(i=>M.get(i)));if(!s.metadata.fromCache)first=false;
  },fail));
  subs.push(onSnapshot(C('topics'),s=>on.topics(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata.fromCache),fail));
  subs.push(onSnapshot(C('members'),s=>on.people(Object.fromEntries(s.docs.map(d=>[d.id,{name:d.data().name}])),s.metadata.fromCache),fail));
  subs.push(onSnapshot(C('managers'),s=>on.managers(s.docs.map(d=>d.id)),fail));
  subs.push(onSnapshot(D('secret','invite'),s=>{if(s.exists())on.invite(s.data())},fail));
  subs.push(onSnapshot(D('config','chat'),s=>{cut=s.exists()?s.data().cut||0:0;emitMsgs(on.msgs)},fail));
  getDoc(D('reads',uid)).then(s=>on.read(s.exists()?s.data().read:{}),()=>{});
  return uid;
}
export function stop(){subs.forEach(f=>f());subs=[]}
export function forget(){stop();ls.del('bsc-msgs');ls.del('bsc-joined');M=new Map}
export const post=b=>setDoc(doc(C('messages')),{...b,upd:serverTimestamp()});
export const like=(id,on)=>updateDoc(D('messages',id),{['likes.'+uid]:on,upd:serverTimestamp()});
export const del=id=>updateDoc(D('messages',id),{text:'',reText:'',likes:{},del:true,upd:serverTimestamp()});
export async function addTopic(t){const r=doc(C('topics'));await setDoc(r,{...t,by:uid,at:Date.now()});return r.id}
export const editTopic=(id,t)=>updateDoc(D('topics',id),t);
export const delTopic=id=>deleteDoc(D('topics',id));
export const setName=name=>updateDoc(D('members',uid),{name});
export const saveRead=read=>setDoc(D('reads',uid),{read});
export const newInvite=()=>updateDoc(D('secret','invite'),{code:newCode()});
export const setPass=pass=>updateDoc(D('secret','invite'),{pass});
export const makeManager=id=>setDoc(D('managers',id),{at:Date.now()});
export async function remove(id){await newInvite();const b=writeBatch(db);b.delete(D('members',id));await b.commit();try{await deleteDoc(D('managers',id))}catch{}}
export async function clearOld(){const to=Date.now()-90*864e5;let n=0;await setDoc(D('config','chat'),{cut:to});for(;;){const s=await getDocs(query(C('messages'),where('at','<',to),limit(200)));if(s.empty)break;const b=writeBatch(db);s.docs.forEach(d=>b.delete(d.ref));await b.commit();n+=s.size}return n}
export {uid as currentUid};
