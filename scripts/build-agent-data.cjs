#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const site='https://pognali.irrabagon.ru', base=site+'/', timeZone='Europe/Kaliningrad';
const paths={places:'/data/v1/places.json',events:'/data/v1/events.json',nearby:'/data/v1/nearby.json'};
const common={schemaVersion:1,timeZone};
const read=(root,name)=>fs.readFileSync(path.join(root,name),'utf8');
function dataset(root){
 const html=read(root,'index.html'),placesRaw=JSON.parse(read(root,'places.json'));
 const seed=html.match(/^\s*const SEED = (\[.*\]);?\s*$/m),events=html.match(/^\s*const catalog=(\[.+\])\.map\(/m);
 assert(seed&&events,'Missing inline catalogues');
 assert.deepEqual(JSON.parse(seed[1]),placesRaw,'Public place catalogues disagree');
 return {placesRaw,eventsRaw:JSON.parse(events[1])};
}
function url(raw){
 try{const u=new URL(raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}
}
function coordinates(x){
 if(typeof x.lat!=='number'||typeof x.lon!=='number'||!(Math.abs(x.lat)<=90&&Math.abs(x.lon)<=180))return null;
 return {latitude:x.lat,longitude:x.lon,precision:x.approx===true?'approximate':x.approx===false?'mapped':'unspecified'};
}
function price(x){
 if(typeof x==='number'&&Number.isFinite(x)&&x>=0)return {status:x===0?'free':'paid',amount:x,currency:'RUB'};
 if(typeof x==='string'){
  if(/^(бесплатно|свободный вход)$/iu.test(x.trim()))return {status:'free',amount:0,currency:'RUB'};
  if(/\d.*₽|по билету|билет.*музей/iu.test(x))return {status:'paid',amount:null,currency:'RUB'};
 }
 return {status:'unknown',amount:null,currency:null};
}
function ids(items){
 const all=new Set();
 for(const x of items){assert(typeof x.id==='string'&&/^[a-z0-9][a-z0-9_-]*$/i.test(x.id)&&!all.has(x.id),'Invalid or duplicate ID: '+x.id);all.add(x.id)}
 return all;
}
function date(x){
 if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;
 const d=new Date(x+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x;
}
const time=x=>typeof x==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);
function distance(a,b){
 const rad=Math.PI/180;
 const v=Math.sin((b.latitude-a.latitude)*rad/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
 return 12742*Math.asin(Math.sqrt(Math.max(0,Math.min(v,1))));
}
function make(placesRaw,eventsRaw){
 const placeIds=ids(placesRaw);ids(eventsRaw);
 const places=placesRaw.map(x=>({id:x.id,name:x.name,category:x.category??null,coordinates:coordinates(x),
  sources:[...new Set((typeof x.note==='string'?x.note.match(/https?:\/\/[^\s<>]+/g)??[]:[]).map(url).filter(Boolean))].sort()}));
 const events=eventsRaw.map(x=>{
  assert(typeof x.title==='string'&&date(x.date)&&time(x.start)&&(x.end==null||time(x.end)),'Invalid event: '+x.id);
  return {id:x.id,name:x.title,localDate:x.date,startsAtLocal:x.date+'T'+x.start,
   endsAtLocal:x.end&&x.end>=x.start?x.date+'T'+x.end:null,placeId:placeIds.has(x.place)?x.place:null,
   venue:x.venue??null,town:x.town??null,coordinates:coordinates(x),price:price(x.price),
   sourceUrl:url(x.source),mapUrl:base+'#events/'+x.id};
 });
 const nearby=places.filter(x=>x.coordinates).map(a=>({fromPlaceId:a.id,places:places.filter(b=>b.id!==a.id&&b.coordinates)
  .map(b=>({b,d:distance(a.coordinates,b.coordinates)})).filter(({d})=>d<=35)
  .sort((x,y)=>x.d-y.d||x.b.id.localeCompare(y.b.id,'en')).slice(0,5).map(({b,d})=>({
   placeId:b.id,distanceKmRounded:Math.round(d),
   usesApproximateCoordinates:[a,b].some(x=>x.coordinates.precision==='approximate'),
   usesUnspecifiedPrecision:[a,b].some(x=>x.coordinates.precision==='unspecified'),
  }))}));
 const dates=[...new Set(events.map(e=>e.localDate))].sort();
 return {
  '/agent-discovery.json':{...common,name:'Погнали в область',website:base,language:'ru',
   description:'Публичные места, события и ориентиры для поездок по Калининградской области.',
   datasets:Object.fromEntries(Object.entries(paths).map(([k,v])=>[k,site+v])),
   eventEvidence:{firstEventDateInDataset:dates[0]??null,lastEventDateInDataset:dates.at(-1)??null,
    datesWithListedEvents:dates,collectionHorizonConfirmed:false,exhaustive:false,sourceCheckedAt:null},
   interpretation:[
    'Даты относятся только к опубликованным записям. Нет записи не означает, что событий нет.',
    'Проверяйте актуальность на странице источника. Не обещайте посещение уже начавшегося события с неизвестным временем окончания.',
    'Локальные даты и время относятся к Europe/Kaliningrad. Неизвестная цена не означает бесплатный вход.',
    'Расстояния округлены и рассчитаны по прямой, не по дороге. Координаты могут быть приблизительными или с неизвестной точностью.',
    'Ссылки #events/ открывают карточку доступного события, это не отдельные HTML-страницы.',
   ]},
  [paths.places]:{...common,places},
  [paths.events]:{...common,events},
  [paths.nearby]:{...common,distanceMethod:'rounded great-circle distance; not driving distance or duration',maxRadiusKm:35,maxNeighborsPerPlace:5,nearby},
 };
}
function selfTest(){
 assert.equal(price(null).status,'unknown');assert.equal(price(0).status,'free');
 assert.equal(price('1 500–3 500 ₽').status,'paid');assert.equal(price('По билету в музей').amount,null);
 assert.equal(url('javascript:alert(1)'),null);assert.equal(url('https://x:y@example.org'),null);
 assert.equal(coordinates({lat:null,lon:20}),null);assert.equal(date('2026-02-29'),false);
 assert.throws(()=>ids([{id:'dup'},{id:'dup'}]),/duplicate/);
 const fixture=make([{id:'p',name:'Точка',lat:54,lon:20,approx:true,note:'fixture secret',status:'visited'}],
  [{id:'e',title:'Событие',date:'2026-12-19',start:'11:00',end:null,place:'p',price:null,description:'fixture secret'}]);
 assert(!JSON.stringify(fixture).includes('fixture secret'));assert.equal(fixture[paths.events].events[0].endsAtLocal,null);
 assert.equal(fixture[paths.events].events[0].placeId,'p');assert.equal(fixture[paths.places].places[0].coordinates.precision,'approximate');
 assert.equal(fixture['/agent-discovery.json'].eventEvidence.exhaustive,false);
 assert.equal(make([],[])['/agent-discovery.json'].eventEvidence.lastEventDateInDataset,null);
}
function run(){
 const args=process.argv.slice(2),check=args.includes('--check'),root=path.resolve(args.find(x=>!x.startsWith('--'))??'.');
 selfTest();
 const {placesRaw,eventsRaw}=dataset(root);
 for(const [rel,value] of Object.entries(make(placesRaw,eventsRaw))){
  const content=JSON.stringify(value,null,2)+'\n';
  if(check)assert.equal(read(root,rel),content,'Stale generated file '+rel);
  else{const name=path.join(root,rel);fs.mkdirSync(path.dirname(name),{recursive:true});fs.writeFileSync(name,content)}
 }
 console.log((check?'Verified ':'Generated ')+placesRaw.length+' places, '+eventsRaw.length+' events and discovery files');
}
if(require.main===module)run();
module.exports={dataset,make,selfTest};
