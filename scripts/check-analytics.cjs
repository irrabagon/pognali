#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]??'.');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const code=html.slice(html.indexOf('const analytics=(()=>{'),html.indexOf('const $ = id'));
assert(code.startsWith('const analytics='),'Missing analytics module');
function browser({enable=true,stored=new Map(),storageDenied=false,online=true,origin='https://pognali.irrabagon.ru',prerendering=false,reject=false}={}){
 const sends=[],listeners={},nav={},anchors={};
 for(const id of ['route','drive','evGo']){
  nav[id]={};anchors[id]={hidden:false,hasAttribute:k=>k==='href',addEventListener:(k,fn)=>nav[id][k]=fn};
 }
 const doc={prerendering,getElementById:id=>anchors[id],addEventListener:(name,fn)=>listeners[name]=fn};
 const storage={getItem:k=>{if(storageDenied)throw Error('disabled');return stored.get(k)},setItem:(k,v)=>stored.set(k,v)};
 const browserEnv={URL,document:doc,navigator:{onLine:online},location:{origin},sessionStorage:storage,
  fetch:(...args)=>{sends.push(args);return reject?Promise.reject(Error('offline')):Promise.resolve()}};
 const fixture=code.replace(/const configuredEndpoint='[^']*';/,enable?"const configuredEndpoint='https://counter.example.org/hit';":"const configuredEndpoint='';");
 const client=vm.runInNewContext(fixture+'\nanalytics',browserEnv);
 return {client,sends,stored,doc,listeners,nav};
}
const events=x=>x.sends.flatMap(v=>{const parsed=JSON.parse(v[1].body);assert.deepEqual(Object.keys(parsed),['events']);return parsed.events;});
const first=browser();first.client.start();first.client.start();assert.deepEqual(events(first),['page_view','session_start']);
assert.deepEqual([...first.stored.values()],['1']);
const reload=browser({stored:first.stored});reload.client.start();assert.deepEqual(events(reload),['page_view']);
const offline=browser({online:false});offline.client.start();assert.equal(offline.sends.length,0);assert.equal(offline.stored.size,0);
const blocked=browser({storageDenied:true});blocked.client.start();assert.deepEqual(events(blocked),['page_view']);
const off=browser({enable:false});off.client.start();off.client.track('route_calculated');assert.equal(off.sends.length,0);
const mirror=browser({origin:'https://mirror.example.org'});mirror.client.start();assert.equal(mirror.sends.length,0);
const pre=browser({prerendering:true});pre.client.start();assert.equal(pre.sends.length,0);
pre.doc.prerendering=false;pre.listeners.prerenderingchange();assert.deepEqual(events(pre),['page_view','session_start']);
const broken=browser({reject:true});broken.client.start();assert.equal(broken.sends.length,2);
first.client.track('route_calculated');first.client.track('latitude: 54.1234');assert.equal(first.sends.length,3);
first.nav.route.click({isTrusted:false});first.nav.evGo.auxclick({isTrusted:true,button:2});
first.nav.drive.click({isTrusted:true,defaultPrevented:true});assert.equal(first.sends.length,3);
first.nav.route.click({isTrusted:true});first.nav.evGo.auxclick({isTrusted:true,button:1});
assert.deepEqual(events(first),['page_view','session_start','route_calculated','navigator_click','navigator_click']);
for(const [target,options] of first.sends){
 assert.equal(target,'https://counter.example.org/hit');assert.equal(options.method,'POST');
 assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
 assert.equal(options.keepalive,true);assert.equal(options.headers,undefined);
}
assert.equal((html.match(/analytics\.track\('route_calculated'\)/g)||[]).length,2);
assert.match(html,/if\(route&&Number\.isFinite\(route\.duration\)&&Number\.isFinite\(route\.distance\)\)analytics\.track\('route_calculated'\)/);
assert.match(html,/if\(selected===e\.id&&!expired\(e\)\)analytics\.track\('route_calculated'\)/);
assert.doesNotMatch(html.slice(html.indexOf('function drawTrip('),html.indexOf('const eventsUI=')),/analytics/);
assert.match(html,/if\(!wasOpen&&!expired\(p\)\)analytics\.track\(p\.event\?'event_open':'place_open'\)/);
console.log('Analytics: transport, payload isolation, user activation, sessions, offline, prerender and integration hooks verified');
