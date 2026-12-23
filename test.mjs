import assert from 'node:assert/strict';
import fs from 'node:fs';
import {calculate,createFishingSearchEvaluator,refreshStoredDefaults,DEFAULTS as ENGINE_DEFAULTS,clone,prepare,progressPoints,COSTS,simulateFishing,evaluateCooking,inferEventDeadline,plannedPointsAt,fishingBoostStart} from './engines.mjs';
import {createSpreadsheet,workbookSheets} from './spreadsheet.mjs';
// Existing MATLAB fixtures exercise the legacy fixed-batch assumptions.
const DEFAULTS=clone(ENGINE_DEFAULTS);DEFAULTS.cooking.bonusPeriodUsePercentage=-1;
DEFAULTS.cooking.basicBagPercentages=[38.53,25.55,18.54,11.64,5.73];
DEFAULTS.cooking.fancyBagPercentages=[0,7.49,42.75,27.54,22.22];
const legacyCosts=[[50,100,150,200,200,250,250,250,300,300,300,350,300,400,350,350],[60,120,190,250,250,310,310,320,370,380,370,440,370,500,440,450],[75,150,225,300,300,375,375,375,450,450,450,525,450,600,525,525]];
for(const type of ['cooking','fishing'])DEFAULTS[type].rewardPointCosts=[...clone(legacyCosts),...clone(COSTS.slice(3))];

const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-7,`${label}: browser ${a}, MATLAB ${b}`);
const array=v=>Array.isArray(v)?v:[v];
const cases=JSON.parse(fs.readFileSync(new URL('./test-data/cases.json',import.meta.url),'utf8'));
// Reference cases were exported with the earlier defaults; keep their inputs explicit.
const referenceDefaults=type=>({...clone(DEFAULTS[type]),desiredCompletions:3,dailyActions:12,usePointsMultiplier:true,useGameTime:false,rangeMode:false,...(type==='cooking'?{freeBonusRoundsPerIngredient:7}:{})});
for(const item of cases){
  const ref=JSON.parse(fs.readFileSync(new URL(`./test-data/${item.name}.json`,import.meta.url),'utf8'));
  const s=calculate(item.type,{...referenceDefaults(item.type),...item.settings}).scenarios[0],p=s.best;
  if(item.type==='cooking'){
    const pairs={a:'FancyBags',b:'InstantCooks',buyA:'FancyBagsToBuy',buyB:'InstantCooksToBuy',score:'ExpectedPoints',resourceGems:'ResourceGems',totalGems:'ExtraGems',multiplierGems:'MultiplierGems',earlyPoints:'BoostedPeriodPoints',latePoints:'UnboostedPeriodPoints'};
    for(const [key,field] of Object.entries(pairs))near(p[key],ref.summary[field],`${item.name} ${key}`);
    array(ref.details).forEach((d,i)=>{
      for(const [key,field] of Object.entries({collected:'Collected',used:'Used',leftover:'LeftOver',freeBonus:'FreeBonusCooked',instantBonus:'InstantBonusCooked',normalCooked:'CookedWithoutBonus',points:'PointsEarned',multiplierExtra:'MultiplierExtraPoints'}))near(s.details[i][key],d[field],`${item.name} ${d.Ingredient} ${key}`);
    });
  }else{
    near(p.a,ref.summary.hurries,`${item.name} hurries`);near(p.b,ref.summary.result.hooksUsed,`${item.name} hooks`);
    for(const field of ['buyHurries','buyHooks','resourceGems','totalGems'])near(p[{buyHurries:'buyA',buyHooks:'buyB'}[field]||field],ref.summary[field],`${item.name} ${field}`);
    near(p.score,ref.summary.result.score,`${item.name} score`);near(p.level,ref.summary.level,`${item.name} policy`);
    array(ref.details).forEach((d,i)=>{
      for(const [key,field] of Object.entries({spawned:'Spawned',catches:'SuccessfulCatches',received:'FishReceived',hooked:'GoldenHooksUsed',combos:'CombosEarned',comboProgress:'EndingComboProgress',traded:'TradedFish',leftover:'LeftOver',points:'PointsEarned'}))near(s.details[i][key],d[field],`${item.name} ${d.Color} ${key}`);
    });
  }
  const days=array(ref.schedule);assert.equal(s.schedule.length,days.length);
  days.forEach((d,i)=>{
    near(s.schedule[i].hours,d.HoursElapsed,`${item.name} schedule hours`);
    near(s.schedule[i].pointsFromNow,s.config.remainingTarget*s.schedule[i].hours/(24*s.config.days),`${item.name} default linear schedule`);
  });
  console.log(`PASS MATLAB parity: ${item.name}`);
}
assert.deepEqual(COSTS.map(r=>r.reduce((a,b)=>a+b,0)),[4100,5125,6150,7175,8200,9225,10250,11275,12300,13325]);
near(progressPoints(2,6,100,legacyCosts),5380,'round 2 exact progress');
assert.throws(()=>progressPoints(2,6,310,legacyCosts),/next reward/);
for(const type of ['cooking','fishing']){
  const settings={...clone(DEFAULTS[type]),remainingEventMode:true,useGameTime:false,currentRound:3,currentReward:16,pointsTowardsNextReward:0};
  const done=calculate(type,settings).scenarios[0];assert.equal(done.best.totalGems,0);assert.equal(done.schedule.length,0);
  const range=calculate(type,{...clone(DEFAULTS[type]),rangeMode:true,rangeMin:10,rangeMax:12,rangeStep:2});
  assert.deepEqual(range.scenarios.map(s=>s.config.dailyActions),[10,12]);
  range.scenarios.forEach(s=>assert.ok(s.best.score>=s.config.remainingTarget-1e-8));
  assert.throws(()=>calculate(type,{...clone(DEFAULTS[type]),dailyActions:17}),/Daily actions/);
}
const c=prepare('fishing',{...clone(DEFAULTS.fishing),usePointsMultiplier:false,comboSpawnOutcomes:[0,0,0],comboHookOutcomes:[0,0,0]});
const r=simulateFishing(c,10,0,0),spawns=(c.days*c.dailyActions+10)*5;
r.catches.forEach((v,i)=>near(v,spawns*c.spawnRates[i]*c.catchRates[i],`analytic catch ${i}`));
near(r.hooksEarned,0,'no hook rewards');
const noPurchases=calculate('fishing',{...clone(DEFAULTS.fishing),allowGoldenHookPurchases:false,goldenHooksOwned:30}).scenarios[0];
assert.equal(noPurchases.best.buyB,0);
const small=calculate('cooking',{...clone(DEFAULTS.cooking),desiredCompletions:3,rangeMode:false,remainingEventMode:true,useGameTime:false,remainingDays:.2,currentRound:3,currentReward:15,pointsTowardsNextReward:100,usePointsMultiplier:false}).scenarios[0];
near(small.schedule.at(-1).hours,4.8,'partial last day');near(small.schedule.at(-1).cumulative,15380,'partial final target');
console.log('PASS validation, completed targets, activity ranges, hook purchase controls, analytic catch rates, and partial-day schedules.');
const original=prepare('cooking',DEFAULTS.cooking);
const doubled=prepare('cooking',{...clone(DEFAULTS.cooking),baseIngredientPoints:[20,24,32,44,56],bonusPoints:[4,4,6,8,10]});
near(evaluateCooking(doubled,29,35).score,2*evaluateCooking(original,29,35).score,'custom base and bonus points');
const meatOnly=prepare('cooking',{...clone(DEFAULTS.cooking),dailyActions:0,usePointsMultiplier:false,fancyBagPercentages:[0,0,0,0,100]});
const meatPlan=evaluateCooking(meatOnly,1,2);
assert.deepEqual(meatPlan.collected,[0,0,0,0,6]);near(meatPlan.score,198,'custom fancy chance and bonus points');
const noBonus=prepare('cooking',{...clone(DEFAULTS.cooking),dailyActions:0,usePointsMultiplier:false,fancyBagPercentages:[0,0,0,0,100],bonusPoints:[0,0,0,0,0]});
near(evaluateCooking(noBonus,1,2).score,168,'zero custom bonus');
const mushroomOnly=prepare('cooking',{...clone(DEFAULTS.cooking),eventDays:1,dailyActions:2,usePointsMultiplier:false,basicBagPercentages:[100,0,0,0,0]});
assert.deepEqual(evaluateCooking(mushroomOnly,0,0).collected,[12,0,0,0,0]);
const reordered=prepare('cooking',{...clone(DEFAULTS.cooking),eventDays:1,dailyActions:1,usePointsMultiplier:false,basicBagPercentages:[50,0,0,0,50],baseIngredientPoints:[1000,12,16,22,28]});
assert.deepEqual(evaluateCooking(reordered,0,0).used,[3,0,0,0,2]);
assert.throws(()=>prepare('cooking',{...clone(DEFAULTS.cooking),basicBagPercentages:[0,0,0,0,0]}),/basic bag chance/);
assert.throws(()=>prepare('cooking',{...clone(DEFAULTS.cooking),fancyBagPercentages:[0,0,0,0,0]}),/fancy bag chance/);
assert.throws(()=>prepare('cooking',{...clone(DEFAULTS.cooking),bonusPoints:[-1,2,3,4,5]}),/bonus points/);
const custom=calculate('cooking',doubled).scenarios[0];
near(custom.bagAverages[0].one,2*calculate('cooking',DEFAULTS.cooking).scenarios[0].bagAverages[0].one,'custom bag averages');
assert.ok(custom.best.a<calculate('cooking',DEFAULTS.cooking).scenarios[0].best.a,'Custom point values should reduce fancy bags at the same activity level.');
console.log('PASS editable ingredient points, bonus values, bag probabilities, priorities, resource recommendations, and validation.');
for(const type of ['cooking','fishing']){
  const d=DEFAULTS[type];
  assert.equal(d.desiredCompletions,2); assert.equal(d.dailyActions,10);
  assert.equal(d.usePointsMultiplier,false); assert.equal(d.rangeMode,true);
  const fresh=calculate(type,d);
  assert.deepEqual(fresh.scenarios.map(s=>s.config.dailyActions),Array.from({length:17},(_,i)=>i));
  assert.ok(fresh.scenarios.every(s=>s.best.score>=9230-1e-8 && s.best.multiplierGems===0));
}
assert.equal(DEFAULTS.cooking.freeBonusRoundsPerIngredient,4);
const batches=prepare('cooking',{...clone(DEFAULTS.cooking),rangeMode:false,freeBonusRoundsPerIngredient:4});
const batchPlan=evaluateCooking(batches,40,50);
assert.ok(batchPlan.freeBonus.every(n=>n<=20+1e-8));
console.log('PASS new first-visit defaults, comparison range, multiplier off, and four bonus batches.');

// Read the stored ZIP records independently to check the downloaded workbook.
function parts(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out=new Map();let offset=0;
  while(view.getUint32(offset,true)===0x04034b50){
    const size=view.getUint32(offset+18,true),n=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);
    const start=offset+30+n+extra;
    out.set(new TextDecoder().decode(bytes.slice(offset+30,offset+30+n)),new TextDecoder().decode(bytes.slice(start,start+size)));
    offset=start+size;
  }
  return out;
}
for(const type of ['cooking','fishing']){
  for(const settings of [DEFAULTS[type],{...clone(DEFAULTS[type]),remainingEventMode:true,useGameTime:false,rangeMode:false}]){
    const all=calculate(type,settings),sheets=workbookSheets(all),archive=parts(createSpreadsheet(all));
    assert.equal(archive.get('xl/workbook.xml').match(/<sheet /g).length,sheets.length);
    assert.equal(sheets.some(s=>s.name==='Daily comparison'),settings.rangeMode);
    assert.equal([...archive.keys()].filter(k=>/^xl\/charts\/chart\d+\.xml$/.test(k)).length,settings.rangeMode?4:3);
    assert.equal(sheets[0].rows.find(r=>r[0]==='ADDITIONAL GEMS NEEDED')[1],all.scenarios[0].best.totalGems);
    assert.equal(sheets.find(s=>s.name==='Breakdown').rows[0].at(-1),all.scenarios[0].details[0].points);
    for(const sheet of sheets)for(const row of sheet.rows)for(const value of row)assert.ok(value!==undefined&&!(typeof value==='number'&&!Number.isFinite(value)));
    assert.ok(archive.get('xl/styles.xml').includes('#,##0.0'));
    assert.ok(archive.get('xl/worksheets/sheet1.xml').includes(String(all.scenarios[0].best.score)),'Full numeric precision must be retained.');
    assert.ok(!archive.get('xl/workbook.xml').includes('Resource A'));
  }
  const complete=calculate(type,{...clone(DEFAULTS[type]),rangeMode:false,remainingEventMode:true,useGameTime:false,currentRound:2,currentReward:16,pointsTowardsNextReward:0});
  assert.doesNotThrow(()=>createSpreadsheet(complete));
}
console.log('PASS Excel export for both events, ranges, current progress, completed targets, charts, purchase totals, and numeric precision.');

// New strategy results exported directly from the updated MATLAB scripts.
const strategyCases=JSON.parse(fs.readFileSync(new URL('./test-data/resource-strategies.json',import.meta.url),'utf8'));
for(const item of strategyCases){
  const best=calculate(item.type,{...clone(DEFAULTS[item.type]),useGameTime:false,...item.settings}).scenarios[0].best;
  for(const [key,value] of Object.entries(item.expected))near(key==='gems'?best.totalGems:best[key],value,`${item.type} strategy ${item.name} ${key}`);
}
for(const type of ['cooking','fishing']){
  assert.equal(DEFAULTS[type].resourceUseStrategy,'lowestGemCost');
  assert.equal(DEFAULTS[type].resourcePreference,0);
  assert.throws(()=>prepare(type,{resourceUseStrategy:'invalid'}),/strategy/);
  assert.throws(()=>prepare(type,{resourcePreference:101}),/preference/);
  const all=calculate(type,{...clone(DEFAULTS[type]),resourceUseStrategy:'proportional',rangeMode:true,rangeMin:10,rangeMax:12,...(type==='cooking'?{fancyBagsOwned:40,instantCooksOwned:70}:{fishHurriesOwned:40,goldenHooksOwned:300})});
  assert.equal(all.scenarios.length,3);
  for(const s of all.scenarios){assert.ok(s.best.score>=s.config.remainingTarget);assert.equal(s.best.totalGems,0);}
  assert.doesNotThrow(()=>createSpreadsheet(all));
}
assert.throws(()=>prepare('cooking',{useEqualAmounts:true,resourceUseStrategy:'proportional'}),/equal resource/);
console.log('PASS 17 MATLAB strategy comparisons, default strategy, input validation, preference ranges, and spreadsheet exports.');

const clock=Date.parse('2026-11-29T15:30:15Z');
assert.equal(new Date(inferEventDeadline(3,clock)).toISOString(),'2026-12-02T22:00:00.000Z');
assert.equal(inferEventDeadline(0,clock)-clock,(6*3600+29*60+45)*1000);
assert.equal(new Date(inferEventDeadline(0,Date.parse('2026-11-29T22:00:01Z'))).toISOString(),'2026-11-30T22:00:00.000Z');
assert.equal(new Date(inferEventDeadline(0,Date.parse('2026-11-29T21:59:59Z'))).toISOString(),'2026-11-29T22:00:00.000Z');
for(let display=0;display<=6;display++){
  const days=(inferEventDeadline(display,clock)-clock)/86400000;
  assert.ok(days>display && days<display+1);
}
for(const type of ['cooking','fishing']){
  assert.equal(DEFAULTS[type].useGameTime,true);
  const deadline=inferEventDeadline(2,clock);
  const settings={...clone(DEFAULTS[type]),remainingEventMode:true,useGameTime:true,gameDaysRemaining:2,gameDeadline:deadline,rangeMode:false};
  near(prepare(type,settings,clock).days,(deadline-clock)/86400000,'automatic clock');
  near(prepare(type,settings,clock+60000).days,(deadline-clock-60000)/86400000,'pinned deadline');
  assert.throws(()=>prepare(type,settings,deadline+1),/end time has passed/);
  near(prepare(type,{...settings,useGameTime:false,remainingDays:2.75},clock).days,2.75,'manual fallback');
  near(prepare(type,{...settings,gameDeadline:0},clock).days,(deadline-clock)/86400000,'inferred deadline');
  // Both engines accept less than the manual entry minimum in automatic mode.
  near(prepare(type,{...settings,gameDeadline:clock+1000,gameDaysRemaining:0},clock).days,1/86400,'last second');
}
console.log('PASS NZDT cutoff inference, all in-game day options, UTC rollover, live countdown, expiry, and manual fallback.');

for(const type of ['cooking','fishing']){
  assert.equal(DEFAULTS[type].gameDaysRemaining,-1);
  assert.throws(()=>prepare(type,{...clone(DEFAULTS[type]),remainingEventMode:true}),/Select the days left/);
  assert.doesNotThrow(()=>prepare(type,{...clone(DEFAULTS[type]),remainingEventMode:true,useGameTime:false}));
}
console.log('PASS blank day selection, required automatic selection, and manual fallback.');

for(const type of ['cooking','fishing'])assert.equal(DEFAULTS[type].useResourceTiming,false);
for(const type of ['cooking','fishing'])for(const boosted of [false,true]){
  const settings={...clone(DEFAULTS[type]),rangeMode:false,useResourceTiming:true,usePointsMultiplier:boosted};
  const s=calculate(type,settings).scenarios[0],p=s.best,r=p.result;
  assert.ok(p.score>=s.config.remainingTarget);
  near(r.initialPoints+r.regularEarly+r.regularLate,p.score,'timed profile reconciles');
  near(s.progress.at(-1).points,s.config.startPoints+p.score,'plot final expected points');
  assert.ok(s.progress.every((v,i)=>!i||v.points>=s.progress[i-1].points-1e-8));
  near(s.schedule.at(-1).cumulative,s.config.totalTarget,'timed final schedule');
  if(type==='cooking'){
    near(r.used.reduce((a,b)=>a+b,0)+s.details.reduce((a,b)=>a+b.leftover,0),r.collected.reduce((a,b)=>a+b,0),'timed food conservation');
    assert.ok(s.details.slice(2).every(d=>d.leftover<1e-8));
    near(s.progress[0].points,0,'before cooking burst');
    assert.ok(s.progress[1].points>0,'cooking starts with an early burst');
  }else{
    near(p.b,r.hooked.reduce((a,b)=>a+b,0),'timed hook accounting');
    assert.ok(p.b<=p.allowance+r.hooksEarned+1e-8);
    if(boosted){near(r.burstDay,2,'delay new fishing multiplier');near(plannedPointsAt(s.config,p,1),0,'no catching during pond stacking');near(p.latePoints,0,'all fishing points in final five days');}
  }
  assert.doesNotThrow(()=>createSpreadsheet({type,scenarios:[s]}));
}
// With no combo rewards, every fish (including two days of saved spawns)
// must receive 1.5x in the delayed five-day fishing window.
const timedFish=prepare('fishing',{...clone(DEFAULTS.fishing),useResourceTiming:true,usePointsMultiplier:true,comboSpawnOutcomes:[0,0,0],comboHookOutcomes:[0,0,0]});
const tf=simulateFishing(timedFish,10,0,0);
const expectedFishSpawns=(7*timedFish.dailyActions+10)*timedFish.fishPerSpawn;
near(tf.score,expectedFishSpawns*timedFish.spawnRates.reduce((a,v,i)=>a+v*timedFish.catchRates[i]*timedFish.fishPerSuccessfulCatch*timedFish.fishPointValues[i]*1.5,0),'all saved fish boosted');
for(const type of ['cooking','fishing']){
  const s=calculate(type,{...clone(DEFAULTS[type]),rangeMode:false,useResourceTiming:true,usePointsMultiplier:true,remainingEventMode:true,useGameTime:false,remainingDays:2.8,multiplierAlreadyPurchased:true,multiplierDaysRemaining:.75,...(type==='fishing'?{currentPondFish:30}:{currentIngredientInventory:[1,2,3,4,5]})}).scenarios[0];
  near(s.best.result.burstDay,0,'already-active boost starts now');
  near(s.config.boostDays,.75,'active boost remaining time');
  assert.equal(s.best.multiplierGems,0);
  near(s.progress[0].points,s.config.startPoints,'plot begins at current points');
  assert.ok(s.best.score>=s.config.remainingTarget);
}
console.log('PASS advanced timing, pond stacking, inventory conservation, current progress, active multipliers, linear defaults, and progress exports.');

const fishingSpread=prepare('fishing',{...clone(DEFAULTS.fishing),useResourceTiming:true,usePointsMultiplier:true,comboSpawnOutcomes:[0,0,0],comboHookOutcomes:[0,0,0]});
const spreadA=simulateFishing(fishingSpread,0,60,5),spreadB=simulateFishing(fishingSpread,20,60,5);
assert.equal(spreadB.pondHooksAllocated+spreadB.laterHooksAllocated,60);
assert.ok(spreadB.laterHooksAllocated>0);
assert.ok(spreadB.initialHooksUsed<=spreadB.pondHooksAllocated+1e-8);
assert.ok(spreadB.initialPoints<=spreadA.initialPoints+1e-8,'Adding hurries must not put them into the saved-pond burst');
assert.ok(spreadB.regularEarly>spreadA.regularEarly,'Hurry points belong to the later multiplier window');
const noPond=prepare('fishing',{...clone(DEFAULTS.fishing),useResourceTiming:true,usePointsMultiplier:true,remainingEventMode:true,useGameTime:false,remainingDays:2,currentPondFish:0});
near(simulateFishing(noPond,10,50,5).initialPoints,0,'No artificial resource burst when the pond is empty');
console.log('PASS fishing resources spread after pond catch, reserved hooks, and no forced early resource burst.');

// Ordinary multiplier play must allow fancy food to use free cooking.
const freeFancy=prepare('cooking',{...clone(DEFAULTS.cooking),eventDays:1,dailyActions:1,usePointsMultiplier:true,ingredientsPerBag:5,basicBagPercentages:[100,0,0,0,0],fancyBagPercentages:[0,0,0,0,100],bonusEnabled:[false,false,false,false,false],freeBonusRoundsPerIngredient:0});
const freelyCooked=evaluateCooking(freeFancy,1,0);
near(freelyCooked.score,5*28*1.5,'fancy food cooked free during multiplier');
near(freelyCooked.used[4],5,'all fancy meat cooked free');
assert.equal(evaluateCooking({...freeFancy,useResourceTiming:true},1,0).feasible,false,'early cooking still reserves instant capacity');
const stockSettings={...clone(DEFAULTS.cooking),desiredCompletions:3,dailyActions:12,fancyBagsOwned:100,instantCooksOwned:20,usePointsMultiplier:true,rangeMode:false};
const stockResults=[];
for(const [strategy,preference] of [['lowestGemCost',0],['proportional',0],['custom',-100],['custom',100]]){
 const s=calculate('cooking',{...stockSettings,resourceUseStrategy:strategy,resourcePreference:preference}).scenarios[0],p=s.best;
 stockResults.push(p);
 assert.equal(p.buyA,0);assert.equal(p.buyB,0);assert.equal(p.totalGems,1085);
 assert.ok(p.score>=15380);assert.ok(s.details.slice(2).every(d=>d.leftover<1e-8));
 near(s.details.reduce((total,d)=>total+d.points,0),p.score,'corrected stock points reconcile');
}
assert.ok(stockResults[2].a>stockResults[3].a && stockResults[2].b<stockResults[3].b,'custom extremes must offer different ordinary-mode plans');
const expandedBound=calculate('cooking',{...clone(DEFAULTS.cooking),rangeMode:false,dailyActions:0,fancyBagsOwned:200,instantCooksOwned:200,bonusEnabled:[false,false,false,false,false],resourceUseStrategy:'custom',resourcePreference:-100}).scenarios[0].best;
assert.equal(expandedBound.a,80);assert.equal(expandedBound.b,90);
console.log('PASS free cooking of fancy food during multiplier, shared user settings, preference differences, and extended bag search.');

const correctedStockCases=JSON.parse(fs.readFileSync(new URL('./test-data/cooking-multiplier-stock.json',import.meta.url),'utf8'));
for(const item of correctedStockCases){
 const p=calculate('cooking',{...clone(DEFAULTS.cooking),...item.settings}).scenarios[0].best;
 for(const [key,value] of Object.entries(item.expected))near(key==='gems'?p.totalGems:p[key],value,`corrected MATLAB stock ${item.name} ${key}`);
}
console.log('PASS corrected MATLAB parity for all four shared-stock strategies.');

// Legacy shared plans cannot restore extra-gem spending.
for(const strategy of ['proportional','custom']){
 const settings={...clone(DEFAULTS.cooking),rangeMode:false,desiredCompletions:3,dailyActions:12,fancyBagsOwned:46,instantCooksOwned:20,usePointsMultiplier:true,resourceUseStrategy:strategy};
 const normal=calculate('cooking',settings).scenarios[0];
 const legacy=calculate('cooking',{...settings,allowPreferenceGemOverride:true,extraPreferenceGemBudget:10000}).scenarios[0];
 assert.equal(legacy.best.a,normal.best.a);assert.equal(legacy.best.b,normal.best.b);assert.equal(legacy.best.totalGems,normal.best.totalGems);
 assert.ok(!Object.hasOwn(legacy.config,'allowPreferenceGemOverride'));
 assert.ok(!Object.hasOwn(legacy.config,'extraPreferenceGemBudget'));
 assert.ok(!legacy.preferenceNotes.some(note=>/override|gem limit/.test(note)));
 assert.doesNotThrow(()=>createSpreadsheet({type:'cooking',scenarios:[legacy]}));
}
console.log('PASS legacy override ignored; resource preferences minimize gem cost first.');

for(const type of ['cooking','fishing']){
 assert.equal(DEFAULTS[type].pointCushion,0);
 const settings={...clone(DEFAULTS[type]),rangeMode:false,pointCushion:250};
 const s=calculate(type,settings).scenarios[0],c=s.config,p=s.best;
 assert.equal(c.totalTarget,9230);assert.equal(c.planningTarget,9480);assert.equal(c.remainingTarget,9480);
 assert.ok(p.score>=9480);assert.ok(c.startPoints+p.score-c.totalTarget>=250);
 near(s.schedule.at(-1).cumulative,9480,'cushioned final checkpoint');
 near(s.progress.at(-1).points,9480,'linear plot includes cushion');
 const comparison=s.multiplierComparison;
 assert.ok(comparison.with.available&&comparison.without.available);
 assert.equal(comparison.with.multiplierGems,1085);assert.equal(comparison.without.multiplierGems,0);
 assert.equal(comparison.with.totalGems,comparison.with.resourceGems+1085);
 assert.equal(comparison.without.totalGems,p.totalGems);
 const withPlan=calculate(type,{...settings,usePointsMultiplier:true}).scenarios[0].best;
 near(comparison.with.totalGems,withPlan.totalGems,'comparison matches independent multiplier plan');
 near(comparison.with.score,withPlan.score,'comparison matches independent score');
 const partial=calculate(type,{...settings,pointCushion:100,remainingEventMode:true,useGameTime:false,currentRound:2,currentReward:6,pointsTowardsNextReward:100}).scenarios[0];
 assert.equal(partial.config.startPoints,5380);assert.equal(partial.config.completionPointsNeeded,3850);assert.equal(partial.config.remainingTarget,3950);
 near(partial.progress[0].points,5380,'starting graph checkpoint');
 near(partial.schedule.at(-1).cumulative,9330,'partial plan cushion');
 const active=calculate(type,{...settings,remainingEventMode:true,useGameTime:false,usePointsMultiplier:true,multiplierAlreadyPurchased:true,multiplierDaysRemaining:.75}).scenarios[0];
 assert.equal(active.multiplierComparison.with.multiplierGems,0);
 const expired=calculate(type,{...settings,remainingEventMode:true,useGameTime:false,usePointsMultiplier:true,multiplierAlreadyPurchased:true,multiplierDaysRemaining:0}).scenarios[0];
 assert.equal(expired.multiplierComparison.with.available,false);
 const done=calculate(type,{...settings,remainingEventMode:true,useGameTime:false,currentRound:2,currentReward:16,pointsTowardsNextReward:0}).scenarios[0];
 assert.equal(done.config.appliedPointCushion,0);assert.equal(done.best.totalGems,0);
 assert.throws(()=>prepare(type,{pointCushion:-1}),/point cushion/);
 assert.throws(()=>prepare(type,{pointCushion:1.5}),/point cushion/);
 const sheets=workbookSheets({type,scenarios:[s]});
 assert.ok(sheets.some(sheet=>sheet.name==='Multiplier comparison'));
 assert.equal(sheets[0].rows.find(row=>row[0]==='Extra point cushion')[1],250);
 assert.doesNotThrow(()=>createSpreadsheet({type,scenarios:[s]}));
}
const reasonSettings={...clone(DEFAULTS.cooking),desiredCompletions:3,dailyActions:12,rangeMode:false,fancyBagsOwned:46,instantCooksOwned:20,usePointsMultiplier:true,resourceUseStrategy:'proportional'};
const reasonPlan=calculate('cooking',reasonSettings).scenarios[0];
assert.ok(reasonPlan.preferenceNotes.some(note=>note.includes('15 more resource gems')));
const unavailableComparison=calculate('cooking',{...clone(DEFAULTS.cooking),rangeMode:false,useEqualAmounts:true,useResourceTiming:true}).scenarios[0];
assert.ok(unavailableComparison.best.score>=unavailableComparison.config.remainingTarget);
assert.equal(unavailableComparison.multiplierComparison.with.available,false);
console.log('PASS point cushions, current-point checkpoints, multiplier comparison prices, active/expired boosts, completed targets, preference explanations, and exports.');

// Per-ingredient regular bonus counts must share free capacity and exclude instants.
{
 const settings={...clone(DEFAULTS.cooking),rangeMode:false,regularBonusIngredientCounts:[0,1,2,3,4]};
 const c=prepare('cooking',settings),r=evaluateCooking(c,10,20);
 assert.deepEqual(c.regularBonusQuota,[0,1,2,3,4]);
 r.freeBonus.forEach((v,i)=>assert.ok(v<=i+1e-8));
 assert.ok(r.instantBonus.reduce((a,b)=>a+b,0)>0,'Instant bonuses remain separate from regular quotas');
 const zero=prepare('cooking',{...settings,regularBonusIngredientCounts:[0,0,0,0,0]});
 const zr=evaluateCooking(zero,10,20);
 assert.equal(zr.freeBonus.reduce((a,b)=>a+b,0),0);
 assert.ok(zr.instantBonus.reduce((a,b)=>a+b,0)>0);
 const remaining=prepare('cooking',{...settings,remainingEventMode:true,useGameTime:false,remainingDays:2,remainingRegularBonusIngredientCounts:[5,4,3,2,1],currentIngredientInventory:[1,2,3,4,5]});
 assert.deepEqual(remaining.regularBonusQuota,[5,4,3,2,1]);assert.deepEqual(remaining.startInventory,[1,2,3,4,5]);
 assert.deepEqual(prepare('cooking',{...settings,currentIngredientInventory:[1,2,3,4,5]}).startInventory,[0,0,0,0,0]);
 const boosted=prepare('cooking',{...settings,usePointsMultiplier:true});
 evaluateCooking(boosted,10,20).freeBonus.forEach((v,i)=>assert.ok(v<=i+1e-8));
 assert.throws(()=>prepare('cooking',{...settings,regularBonusIngredientCounts:[0,1,2,3,-2]}));
}
console.log('PASS editable per-ingredient regular bonus quotas, separate instant bonuses, multiplier periods, and inventory modes.');

assert.equal(ENGINE_DEFAULTS.cooking.bonusPeriodUsePercentage,100);
for(const percentage of [0,50,100,150,200]){
 const c=prepare('cooking',{...clone(ENGINE_DEFAULTS.cooking),bonusPeriodUsePercentage:percentage,rangeMode:false});
 assert.deepEqual(c.regularBonusQuota,Array(5).fill(42*percentage/100));
 const r=evaluateCooking(c,10,20);
 r.freeBonus.forEach((v,i)=>assert.ok(v<=c.regularBonusQuota[i]+1e-8));
 assert.ok(r.freeBonus.reduce((a,b)=>a+b,0)<=Math.floor(c.days*c.dailyActions)*c.ingredientsPerCook+1e-8);
 if(percentage===0){assert.equal(r.freeBonus.reduce((a,b)=>a+b,0),0);assert.ok(r.instantBonus.some(v=>v>0));}
}
const partialBonus=prepare('cooking',{...clone(ENGINE_DEFAULTS.cooking),remainingEventMode:true,useGameTime:false,remainingDays:2.8,remainingRegularBonusIngredientCounts:[3.5,-1,-1,-1,-1]});
assert.deepEqual(partialBonus.regularBonusQuota,[3.5,16.8,16.8,16.8,16.8]);
assert.throws(()=>prepare('cooking',{bonusPeriodUsePercentage:201}));
console.log('PASS bonus-period percentage, fractional days, individual overrides, free capacity, and separate instant bonuses.');

assert.deepEqual(ENGINE_DEFAULTS.cooking.basicBagPercentages,[38,27,18,11,6]);
assert.deepEqual(ENGINE_DEFAULTS.cooking.fancyBagPercentages,[0,10,40,30,20]);
const updatedRates=calculate('cooking',{...clone(ENGINE_DEFAULTS.cooking),rangeMode:false}).scenarios[0];
near(updatedRates.bagAverages[0].six,84.12,'new basic bag expected base points');
near(updatedRates.bagAverages[1].six,118.8,'new fancy bag expected base points');
for(const type of ['cooking','fishing']){
 const migrated=refreshStoredDefaults(type,{...clone(DEFAULTS[type]),rangeMin:6,rangeMax:14,rangeStep:1});
 assert.equal(migrated.rangeMin,0);assert.equal(migrated.rangeMax,16);
 const custom=refreshStoredDefaults(type,{rangeMin:2,rangeMax:12,rangeStep:2,basicBagPercentages:[100,0,0,0,0]});
 assert.equal(custom.rangeMin,2);assert.equal(custom.rangeMax,12);assert.deepEqual(custom.basicBagPercentages,[100,0,0,0,0]);
 const full=calculate(type,clone(ENGINE_DEFAULTS[type]));
 assert.deepEqual(full.scenarios.map(s=>s.config.dailyActions),Array.from({length:17},(_,i)=>i));
 assert.ok(full.scenarios.every(s=>s.best.score>=s.config.remainingTarget-1e-8));
 if(type==='cooking'){assert.deepEqual(migrated.basicBagPercentages,[38,27,18,11,6]);assert.deepEqual(migrated.fancyBagPercentages,[0,10,40,30,20]);}
}
console.log('PASS updated bag rates, expected points, saved-default migration, custom settings, and complete 0-16 ranges for both events.');

for(const type of ['cooking','fishing']){
 const d=clone(ENGINE_DEFAULTS[type]);
 assert.equal(d.desiredCompletions,2);assert.equal(prepare(type,d).totalTarget,9225);
 const migrated=refreshStoredDefaults(type,{rewardPointCosts:legacyCosts});assert.deepEqual(migrated.rewardPointCosts,COSTS);
 const customCosts=clone(legacyCosts);customCosts[0][0]=55;
 const custom=refreshStoredDefaults(type,{rewardPointCosts:customCosts});assert.equal(custom.rewardPointCosts.length,10);assert.equal(custom.rewardPointCosts[0][0],55);
 for(let rounds=1;rounds<=10;rounds++)assert.equal(prepare(type,{...d,desiredCompletions:rounds}).totalTarget,COSTS.slice(0,rounds).flat().reduce((a,b)=>a+b,0));
 const s=calculate(type,{...d,desiredCompletions:10,rangeMode:false,remainingEventMode:true,useGameTime:false,remainingDays:1,currentRound:10,currentReward:15,pointsTowardsNextReward:100}).scenarios[0];
 assert.equal(s.config.totalTarget,87125);assert.equal(s.config.remainingTarget,1040);assert.ok(s.best.score>=1040);
 assert.equal(s.schedule.at(-1).round,10);assert.equal(s.schedule.at(-1).reward,16);assert.deepEqual(s.schedule.at(-1).completions,[10]);
 assert.doesNotThrow(()=>createSpreadsheet({type,scenarios:[s]}));
 assert.equal(prepare(type,{...d,desiredCompletions:10,remainingEventMode:true,useGameTime:false,remainingDays:1,currentRound:10,currentReward:16,pointsTowardsNextReward:0}).remainingTarget,0);
 assert.throws(()=>prepare(type,{...d,desiredCompletions:11}));
}
assert.equal(progressPoints(10,16,0),87125);
console.log('PASS exact ten-round costs, default migration, custom costs, all completion targets, round-10 progress, schedules, and exports.');

// The lightweight search evaluator must match the full reporting simulation.
for(const timed of [false,true])for(const boost of [false,true]){
 const c=prepare('fishing',{...clone(ENGINE_DEFAULTS.fishing),rangeMode:false,useResourceTiming:timed,usePointsMultiplier:boost,remainingEventMode:true,useGameTime:false,remainingDays:2.8,currentPondFish:37,currentFishInventory:[2,8,3,7,4],expectedLeftoverFish:[3,1,4,2,5],currentComboProgress:[7,5,4,3,2]});
 const evaluate=createFishingSearchEvaluator(c);
 for(let h=0;h<=20;h+=4)for(const hooks of [0,1,7,40,300,1e12])for(let level=0;level<=5;level++){
  const full=simulateFishing(c,h,hooks,level),fast=evaluate(h,hooks,level);
  near(fast.score,full.score,'search score parity');near(fast.hooksUsed,full.hooksUsed,'search hook-use parity');near(fast.hooksEarned,full.hooksEarned,'search earned-hooks parity');
 }
}
const lazyRange=calculate('fishing',{...clone(ENGINE_DEFAULTS.fishing),desiredCompletions:1,rangeMin:12,rangeMax:14,dailyActions:13});
assert.deepEqual(lazyRange.scenarios.filter(s=>s.multiplierComparison).map(s=>s.config.dailyActions),[13]);
for(const row of lazyRange.scenarios){
 const independent=calculate('fishing',{...clone(ENGINE_DEFAULTS.fishing),desiredCompletions:1,rangeMode:false,dailyActions:row.config.dailyActions}).scenarios[0];
 assert.deepEqual(row.best,independent.best);assert.deepEqual(row.tradeoffs,independent.tradeoffs);assert.deepEqual(row.policySummary,independent.policySummary);
}
console.log('PASS fast fishing evaluator, timing modes, hook policies, exact shared-cache rows, and deferred multiplier comparisons.');
