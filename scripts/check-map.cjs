#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const [kind,target='.']=process.argv.slice(2);
if(!['public','mirror','atlas'].includes(kind))throw Error('Usage: node check-map.cjs public|mirror|atlas <source root or live HTML>');
const isFile=fs.statSync(target).isFile(), root=path.resolve(target);
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const HTML=isFile?fs.readFileSync(root,'utf8'):read(kind==='public'?'index.html':kind==='mirror'?'guide.html':'page.html');
const eventCode=kind==='atlas'&&!isFile?read('events.js'):HTML;
const slice=(s,a,b)=>{
 const i=s.indexOf(a),j=s.indexOf(b,i+a.length);
 assert(i>=0&&j>i,`Missing test anchors: ${a} / ${b}`);
 return s.slice(i,j)
};
const scripts=[...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
for(const script of scripts){
 if(/\btype=["']application\/ld\+json["']/i.test(script[0].slice(0,script[0].indexOf('>'))))JSON.parse(script[1]);
 else new vm.Script(script[1]);
}
if(kind==='public'&&!isFile){
 const builder=require('./build-agent-data.cjs');builder.selfTest();
 const {placesRaw,eventsRaw}=builder.dataset(root);
 for(const [rel,payload] of Object.entries(builder.make(placesRaw,eventsRaw)))
  assert.equal(read(rel),JSON.stringify(payload,null,2)+'\n','Stale agent data '+rel+'; run node scripts/build-agent-data.cjs .');
}
if(kind==='atlas'&&!isFile)for(const file of ['events.js','planner.js','preferences.js'])new vm.Script(read(file));
const mkStore=()=>({getItem:()=>JSON.stringify({mode:'only',when:'all'}),setItem(){}});
const make=()=>({
 $:()=>({querySelector:()=>({textContent:'only'})}),localStorage:mkStore(),city:{},Intl,Date
});
const horizon=vm.runInNewContext("const day=86400000; const zone='Europe/Kaliningrad';"+eventCode.match(/const ymd=ms=>[^;]+;/)[0]+slice(eventCode,' function matches(e,now)',' const find=id=>catalog.find')+";({match:matches,opt,set:x=>opt.when=x})",make());
assert.equal(horizon.opt.when,'today');
if(kind!=='atlas')assert.equal(horizon.opt.mode,'only');
const day=86400000,dateAt=t=>new Date(t+7200000).toISOString().slice(0,10);
let cases=0;
for(const t of ['2026-12-31T23:59:59.999','2027-01-01T00:00:00','2027-01-02T18:00','2027-01-03T11:00','2027-01-04T06:00','2028-02-29T23:59:59.999']){
 const now=Date.parse(t+'+02:00'),week=new Date(now+7200000).getUTCDay(),sat=(week===0?-1:6-week);
 for(let d=-1;d<=14;d++){
 const date=dateAt(now+day*d),begin=Date.parse(date+'T10:00:00+02:00'),finish=Date.parse(date+'T19:00:00+02:00');
 for(const [mode,ok] of Object.entries({today:d===0,now:begin<=now,tomorrow:d===1,all:true,weekend:d===sat||d===sat+1})){
  horizon.set(mode);assert.equal(horizon.match({date,begin,finish,end:'19:00'},now),ok&&d<=13&&finish>now,`${t} ${d} ${mode}`);cases++
 }
 }
}
const ids=items=>{assert.equal(new Set(items.map(x=>x.id)).size,items.length);assert(items.every(x=>typeof x.id==='string'&&x.id.length))};
function embedded(tag){
 const start=HTML.indexOf(tag)+tag.length, end=HTML.indexOf('].map(',start);
 assert(start>=tag.length&&end>start,'No inline array: '+tag);return JSON.parse(HTML.slice(start,end+1))
}
if(!isFile){
 if(kind==='public'){
  const places=JSON.parse(read('places.json'));
  const start=HTML.indexOf('const SEED = ')+13;
  assert.equal(HTML.slice(start,start+JSON.stringify(places).length),JSON.stringify(places).replace(/<\//g,'<\\/'));ids(places);
 }
 const rows=kind==='public'?embedded('const catalog='):JSON.parse(read('events.json'));
 ids(rows);
 for(const x of rows){
   const start=Date.parse(x.date+'T'+x.start+'+02:00'),finish=Date.parse(x.date+'T'+(x.end||'23:59')+'+02:00');
   assert(Number.isFinite(start)&&Number.isFinite(finish)&&finish>=start,x.id);
   assert(Number.isFinite(x.lat)&&Number.isFinite(x.lon),x.id);
 }
}
for(const v of ['id="evButton"','id="evWhen"','Изменить период','hidden=eventsUI.only()'])assert(HTML.includes(v)||eventCode.includes(v)||(kind==='atlas'&&!isFile&&read('events.html').includes(v)),v);
const el=()=>({dataset:{},children:[],style:{},hidden:false,attrs:{},
 getBoundingClientRect:()=>({left:0,top:0,width:400,bottom:400,right:400,height:400}),
 showModal(){this.open=true},close(){this.open=false},focus(){this.focused=true},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]},
 querySelector(){return this.children[0]||el()},append(c){this.children.push(c)},replaceChildren(...args){this.children=args}});
const els={},$=id=>els[id]??=el(),callbacks=[],markers=[];
const layer={clearLayers(){for(const x of markers)x.isConnected=false;markers.length=0}};
const L={polyline:()=>({addTo(){}}),layerGroup:()=>({addTo:()=>layer}),DomEvent:{disableScrollPropagation(){}},marker:()=>{const x=el();x.isConnected=true;markers.push(x);return {addTo(){return this},bindTooltip(){return this},setTooltipContent(){return this},getElement:()=>x,on:(_,f)=>callbacks.push(f),closeTooltip(){}}},divIcon(){}};
const map={on(){},latLngToLayerPoint:()=>({x:10,y:15}),fitBounds(){}};
const now0=Date.parse('2027-01-01T12:00:00+02:00'),items=['a','b'].map((id,i)=>({id:'event-'+id,title:id,name:id,event:true,date:'2027-01-01',start:'10:00',begin:now0-3600000,finish:now0+i*3600000,lat:54.7,lon:20.5}));
let now=now0-1;
const Clock=class extends Date{static now(){return now}};
const base={$ ,map,L,selected:null,document:{createElement:el},Date:Clock,requestAnimationFrame:cb=>cb(),openPlace(){},closePlace(){},escape:String,icon:String,dateLabel:String};
if(kind!=='atlas'){
 const dialog=slice(HTML,'function openChoices(', "window.addEventListener('resize',()=>{if($('groupPicker')");
 const draw=slice(eventCode,' function draw(items)',' const point=p=>p.lat');
 const afisha=vm.runInNewContext('let layer;'+dialog+draw+';draw',base);
 afisha(items);callbacks.at(-1)();assert($('groupPicker').open);
 afisha([items[1]]);assert(!$('groupPicker').open);assert($('evButton').focused);cases+=3;
 const route={stops:items,startPoint:{lat:55,lon:20},line:[[55,20],[54.7,20.5]]};
 $('stops').querySelectorAll=()=>[];$('groupPicker').querySelectorAll=()=>$('groupChoices').children;
 const c={...base,...route,routeLayer:null,setView(){},resizeMap(){},syncMapState(){},visible:()=>[],render(){},fitPlaces(){throw Error()},listMode:()=>false,compact:{matches:false}};
 const api=vm.runInNewContext(slice(HTML,'const expired=','function restoreStops(')+slice(HTML,'function refreshTripTimes(', 'function planner(')+dialog+slice(HTML,'function drawTrip(', 'const eventsUI=')+slice(HTML,'function updateResults(', 'function resetFilters(')+';({drawTrip,refreshTripTimes,updateResults})',c);
 api.drawTrip(true);callbacks.at(-1)();assert.equal($('groupChoices').children.length,2);
 const previous=JSON.stringify(route);api.updateResults();
 now=now0;api.refreshTripTimes();assert.match($('groupChoices').children[0].textContent,/^Завершилось/);
 assert.doesNotMatch($('groupChoices').children[1].textContent,/^Завершилось/);assert.equal(JSON.stringify(route),previous);cases+=4;

 const kinds=['#events/a','#events/missing','#events/expired'];
 for(const hash of kinds){
  const expires=hash.endsWith('expired'),valid=hash.endsWith('/a'), active=hash!=='#events/a';
  let opened=null,cleared=false,closed=false;
  const target=valid||expires?{id:'event-a',date:'2027-01-02',finish:expires?now:now+3600000}:null;
  vm.runInNewContext(slice(eventCode,' function link()', " window.addEventListener('hashchange'")+';link()',{
   $:()=>el(),ready:true,selected:active?'event-previous':null,location:{hash},
   find:()=>target,expired:x=>x.finish<=now,Date:Clock,closePlace(){closed=true;cleared=true},clearLink(){cleared=true},
   toast(){},openPlace:(id,k)=>opened=[id,k]
  });
  assert.equal(!!opened,valid);assert.equal(cleared,!valid);assert.equal(closed,!valid);cases+=3;
 }
}else{
 const planner=isFile?HTML:read('planner.js'),btn={};
 let delay,changed=0,markers=0;now=now0-1;
 vm.runInNewContext(slice(eventCode,' function scheduleBoundary()',' function restore'),{Date:Clock,catalog:items,setTimeout:(_,ms)=>delay=ms});
 assert.equal(delay,31);
 vm.runInNewContext(slice(eventCode," $('evAdd').onclick"," function clearLink"),{$:()=>btn,chosen:items[0],Date:Clock,returnFocus:null,eventStop:x=>x,toggleStop:()=>changed++,closePlace(){},toast(){}});
 btn.onclick();now=now0;btn.onclick();assert.equal(changed,1);
 const badge={dataset:{eventEnds:String(now0)},hidden:true};
 vm.runInNewContext(slice(planner,'function refreshRouteLabels()','function drawTrip(')+';refreshRouteLabels()',{$:()=>({querySelectorAll:()=>[badge]}),routeLabelUpdates:[()=>markers++],Date:Clock});
 assert.deepEqual([badge.hidden,markers],[false,1]);cases+=4;
}
console.log(`${kind} ${process.env.TZ||'local'}: ${cases} checks passed`);
