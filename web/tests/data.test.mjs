import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { copernicusBrowserUrl, freshnessLabel, validSummary } from '../lib/data.ts';

// Synthetic contract fixture: not satellite data and never copied into public/.
function record() {
 const observation={datetime:'2021-07-28T09:00:00Z',itemId:'synthetic-test',productId:'synthetic-test',cloudCover:0,baseline:'03.01',boaOffsetApplied:false,validFraction:.9,ndviMean:.6,nbrMean:.4,rgbUrl:'/data/marmaris/before-rgb.png',ndviUrl:'/data/marmaris/before-ndvi.png',nbrUrl:'/data/marmaris/before-nbr.png'};
 return {schemaVersion:1,id:'synthetic-test',name:'Synthetic test fixture',province:'Test',status:'preliminary',bbox:[28.2,36.8,28.3,36.9],areaKm2:100,generatedAt:'2026-11-06T00:00:00Z',methodVersion:'test',grid:{crs:'EPSG:32635',resolutionM:20,width:500,height:500},periods:[{id:'before',label:'Test observation',start:'2021-07-15',end:'2021-07-28',status:'available',observation}],comparisons:{fire:{commonValidFraction:.8,ndviDeltaMean:-.3,dnbrMean:.5,dnbrUrl:'/data/marmaris/dnbr.png',ndviDeltaUrl:'/data/marmaris/delta.png',pixelCount:200000}},assets:{aoiUrl:'/data/marmaris/aoi.geojson'},sources:[],limitations:[]};
}
test('accepts a finite physical-range analysis contract',()=>assert.equal(validSummary(record()),true));
test('rejects physically invalid NDVI instead of rendering it',()=>{const r=record();r.periods[0].observation.ndviMean=1.1;assert.equal(validSummary(r),false);r.periods[0].observation.ndviMean=NaN;assert.equal(validSummary(r),false)});
test('rejects impossible common-area fractions and invalid delta',()=>{const r=record();r.comparisons.fire.commonValidFraction=1.01;assert.equal(validSummary(r),false);r.comparisons.fire.commonValidFraction=.8;r.comparisons.fire.dnbrMean=Infinity;assert.equal(validSummary(r),false)});
test('requires an observation for an available period',()=>{const r=record();delete r.periods[0].observation;assert.equal(validSummary(r),false)});
test('does not load analytical assets outside the published data directory',()=>{const r=record();r.assets.aoiUrl='/data/marmaris/../../private.json';assert.equal(validSummary(r),false)});

test('loads the generated real Sentinel-2 Collection 1 pilot record',()=>{const actual=JSON.parse(readFileSync(new URL('../public/data/marmaris/summary.json',import.meta.url),'utf8'));assert.equal(validSummary(actual),true);assert.equal(actual.id,'mugla-marmaris-2021');assert.ok(actual.periods.every(p=>p.status!=='available'||p.observation.itemId.startsWith('S2')))});
test('accepts an explicitly unknown offset flag but rejects a made-up string',()=>{const r=record();r.periods[0].observation.boaOffsetApplied=null;assert.equal(validSummary(r),true);r.periods[0].observation.boaOffsetApplied='unknown';assert.equal(validSummary(r),false)});

function inRegion(value, region) {
 return JSON.parse(JSON.stringify(value).replaceAll('/data/marmaris/', `/data/${region}/`));
}
test('accepts a second region only when its expected asset directory is explicit',()=>{
 const other=inRegion(record(),'bordubet');
 assert.equal(validSummary(other,'/data/bordubet/'),true);
 assert.equal(validSummary(other),false);
 assert.equal(validSummary(record(),'/data/bordubet/'),false);
});
test('rejects mixed regions in observation, comparison and provenance assets',()=>{
 const paths=[['periods',0,'observation','rgbUrl'],['comparisons','fire','dnbrUrl'],['assets','provenanceUrl']];
 for(const path of paths){
  const value=inRegion(record(),'bordubet');let parent=value;
  for(const key of path.slice(0,-1))parent=parent[key];
  parent[path.at(-1)]='/data/marmaris/other.png';
  assert.equal(validSummary(value,'/data/bordubet/'),false);
 }
});
test('rejects traversal and malformed or remote expected directories',()=>{
 for(const path of ['/data/bordubet/../secret.png','/data/bordubet/%2e%2e/secret.png','/data/bordubet/./a.png','/data/bordubet//a.png']){
  const value=inRegion(record(),'bordubet');value.assets.aoiUrl=path;
  assert.equal(validSummary(value,'/data/bordubet/'),false);
 }
 for(const prefix of ['/data/../','/data/bordubet','https://example.org/data/bordubet/','/data/bordubet/?'])assert.equal(validSummary(record(),prefix),false);
});
const bordubetPath=new URL('../public/data/bordubet/summary.json',import.meta.url);
test('loads the generated real Bördübet Sentinel-2 record when available',{skip:!existsSync(bordubetPath)},()=>{
 const actual=JSON.parse(readFileSync(bordubetPath,'utf8'));
 assert.equal(validSummary(actual,'/data/bordubet/'),true);
 assert.equal(actual.id,'mugla-bordubet-2022');
 assert.ok(actual.periods.every(p=>p.status!=='available'||p.observation.itemId.startsWith('S2')));
});

const manavgatPath=new URL('../public/data/manavgat/summary.json',import.meta.url);
test('loads the generated real Manavgat Sentinel-2 record when available',{skip:!existsSync(manavgatPath)},()=>{
 const actual=JSON.parse(readFileSync(manavgatPath,'utf8'));
 assert.equal(validSummary(actual,'/data/manavgat/'),true);
 assert.equal(actual.id,'antalya-manavgat-2021');
 assert.ok(actual.periods.every(p=>p.status!=='available'||p.observation.itemId.startsWith('S2')));
});

const yamanlarPath=new URL('../public/data/yamanlar/summary.json',import.meta.url);
test('loads the generated real Yamanlar 2024 Sentinel-2 record when available',{skip:!existsSync(yamanlarPath)},()=>{
 const actual=JSON.parse(readFileSync(yamanlarPath,'utf8'));
 assert.equal(validSummary(actual,'/data/yamanlar/'),true);
 assert.equal(actual.id,'izmir-yamanlar-2024');
 assert.ok(actual.periods.every(p=>p.status!=='available'||(p.observation.itemId.startsWith('S2')&&p.observation.swirUrl?.startsWith('/data/yamanlar/'))));
});

test('validates optional swirUrl asset path and generates Copernicus Browser verification URLs',()=>{
 const r=record();
 r.periods[0].observation.swirUrl='/data/marmaris/before-swir.png';
 assert.equal(validSummary(r),true);
 r.periods[0].observation.swirUrl='/data/other/before-swir.png';
 assert.equal(validSummary(r),false);
 const url=new URL(copernicusBrowserUrl(36.8421,28.1104,'2026-12-04T09:00:14Z',14));
 assert.equal(url.hostname,'browser.dataspace.copernicus.eu');
 assert.equal(url.searchParams.get('datasetId'),'S2_L2A_CDAS');
 assert.equal(url.searchParams.get('fromTime'),'2026-12-04T00:00:00.000Z');
 assert.equal(freshnessLabel('2026-12-09T09:00:00Z',Date.parse('2026-12-09T18:00:00Z')),'Bugün');
 assert.equal(freshnessLabel('2026-12-08T09:00:00Z',Date.parse('2026-12-09T18:00:00Z')),'1 gün önce');
 assert.equal(freshnessLabel('2026-12-04T09:00:00Z',Date.parse('2026-12-09T18:00:00Z')),'5 gün önce');
});
