// Browser ports of the separate MATLAB planners. No network calls or dependencies.
export const COSTS = [
  [50,100,150,200,200,250,250,250,300,300,300,350,300,400,350,350],
  [60,125,190,250,250,310,315,310,375,375,375,440,375,500,435,440],
  [75,150,225,300,300,375,375,375,450,450,450,525,450,600,525,525],
  [85,175,265,350,350,435,440,435,525,525,525,615,525,700,610,615],
  [100,200,300,400,400,500,500,500,600,600,600,700,600,800,700,700],
  [110,225,340,450,450,560,565,560,675,675,675,790,675,900,785,790],
  [125,250,375,500,500,625,625,625,750,750,750,875,750,1000,875,875],
  [135,275,415,550,550,685,690,685,825,825,825,965,825,1100,960,965],
  [150,300,450,600,600,750,750,750,900,900,900,1050,900,1200,1050,1050],
  [160,325,490,650,650,810,815,810,975,975,975,1140,975,1300,1135,1140]
];
export const INGREDIENTS = ['Mushroom','Potato','Parsnip','Fish','Meat'];
export const COLORS = ['White','Red','Blue','Yellow','Purple'];
export const POLICIES = ['No golden hooks','Purple only','Purple + yellow','Purple + yellow + blue','Purple + yellow + blue + red','All colors'];
const common = {pointCushion:0,useResourceTiming:false,resourceUseStrategy:"lowestGemCost",resourcePreference:0,eventDays:7,desiredCompletions:2,dailyActions:10,remainingEventMode:false,
  remainingDays:2.8,useGameTime:true,gameDaysRemaining:-1,gameDeadline:0,currentRound:1,currentReward:12,pointsTowardsNextReward:100,
  usePointsMultiplier:false,pointsMultiplierCostGems:1085,pointsMultiplierDays:5,
  multiplierAlreadyPurchased:false,multiplierDaysRemaining:0,
  rangeMode:true,rangeMin:0,rangeMax:16,rangeStep:1,cooldownHours:1.5,rewardPointCosts:COSTS};
export const DEFAULTS = {
  cooking:{...common,ingredientsPerBag:6,ingredientsPerCook:5,ingredientsPerInstantCook:5,
    baseIngredientPoints:[10,12,16,22,28],bonusPoints:[2,2,3,4,5],
    basicBagPercentages:[38,27,18,11,6],fancyBagPercentages:[0,10,40,30,20],
    fancyBagsOwned:0,instantCooksOwned:0,useEqualAmounts:false,gemsPerFancyBag:20,gemsPerInstantCook:25,
    bonusPeriodUsePercentage:100,freeBonusRoundsPerIngredient:4,remainingFreeBonusRoundsPerIngredient:3,
    regularBonusIngredientCounts:[-1,-1,-1,-1,-1],remainingRegularBonusIngredientCounts:[-1,-1,-1,-1,-1],
    currentIngredientInventory:[0,0,0,0,0],bonusEnabled:[true,true,true,true,true]},
  fishing:{...common,currentPondFish:0,fishPerSpawn:5,fishPerSuccessfulCatch:2,fishHurriesOwned:0,goldenHooksOwned:0,
    gemsPerFishHurry:30,gemsPerGoldenHook:10,fishPointValues:[6,8,10,12,14],
    catchRates:[.7,.7,.6,.5,.4],spawnPercentages:[37.71,24.71,18.84,12.52,6.23],
    comboThresholds:[8,6,5,5,4],comboSpawnOutcomes:[3,5,0],comboHookOutcomes:[0,0,2],
    comboOutcomeProbabilities:[1/3,1/3,1/3],expectedLeftoverFish:[0,0,0,0,0],
    currentFishInventory:[0,0,0,0,0],currentComboProgress:[0,0,0,0,0],
    allowGoldenHookPurchases:true,maxHookPriorityLevel:5}
};
// Upgrade prior built-in defaults while preserving custom player settings.
export function refreshStoredDefaults(type,settings){
  const updated={...settings};
  const priorCosts=[[50,100,150,200,200,250,250,250,300,300,300,350,300,400,350,350],[60,120,190,250,250,310,310,320,370,380,370,440,370,500,440,450],[75,150,225,300,300,375,375,375,450,450,450,525,450,600,525,525]];
  if(Array.isArray(updated.rewardPointCosts)&&updated.rewardPointCosts.length===3){
    updated.rewardPointCosts=JSON.stringify(updated.rewardPointCosts)===JSON.stringify(priorCosts)?clone(COSTS):[...clone(updated.rewardPointCosts),...clone(COSTS.slice(3))];
  }
  if(type==='cooking'){
    for(const [key,old] of [['basicBagPercentages',[38.53,25.55,18.54,11.64,5.73]],['fancyBagPercentages',[0,7.49,42.75,27.54,22.22]]]){
      if(JSON.stringify(updated[key])===JSON.stringify(old))updated[key]=[...DEFAULTS.cooking[key]];
    }
  }
  if(updated.rangeMin===6&&updated.rangeMax===14&&updated.rangeStep===1){updated.rangeMin=0;updated.rangeMax=16;}
  return updated;
}
export const clone = v => JSON.parse(JSON.stringify(v));
const sum = a => a.reduce((s,v)=>s+v,0);
const zeros = () => [0,0,0,0,0];
const add = (a,b) => a.map((v,i)=>v+b[i]);
const scale = (a,n) => a.map(v=>v*n);
const norm = a => scale(a,1/sum(a));
const epsFloor = n => Math.floor(n+1e-9);
function assert(ok,message){if(!ok)throw new Error(message);}
function number(n,label,min=0,max=1e6,integer=false){
  assert(typeof n==='number' && Number.isFinite(n) && n>=min && n<=max && (!integer||Number.isInteger(n)),
    `${label}: enter ${integer?'a whole number':'a number'} between ${min} and ${max}.`);
}
function vector(a,label,n=5,min=0,max=100000,integer=false){
  assert(Array.isArray(a)&&a.length===n,`${label} needs ${n} values.`);
  a.forEach(v=>number(v,label,min,max,integer));
}
export function progressPoints(round,reward,partial,costs=COSTS){
  number(round,'Current round',1,costs.length,true); number(reward,'Last claimed reward',0,16,true);
  number(partial,'Points toward next reward');
  const all=costs.flat(),claimed=(round-1)*16+reward;
  assert(claimed===all.length?partial===0:partial<all[claimed],
    'Points toward the next reward must be below its cost. Increase the last claimed reward if you have already earned it.');
  return sum(all.slice(0,claimed))+partial;
}
// The supplied event cutoff is fixed NZDT (UTC+13), or 22:00 UTC.
export function inferEventDeadline(displayedDays,now=Date.now()){
  number(displayedDays,'Days shown in game',0,6,true);
  number(now,'Current time',0,Number.MAX_SAFE_INTEGER);
  const date=new Date(now);
  let next=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),22);
  if(next<=now)next+=86400000;
  return next+displayedDays*86400000;
}
export function cookingBonusEstimate(settings,days){
  return Math.round(days*24/20*settings.ingredientsPerCook*settings.bonusPeriodUsePercentage/100*10)/10;
}
export function prepare(type,input,now=Date.now()){
  const c={...clone(DEFAULTS[type]),...clone(input)};
  delete c.allowPreferenceGemOverride;
  delete c.extraPreferenceGemBudget;
  assert(['lowestGemCost','proportional','custom'].includes(c.resourceUseStrategy),'Choose a valid resource use strategy.');
  number(c.resourcePreference,'Resource preference',-100,100);
  assert(type!=='cooking'||!c.useEqualAmounts||c.resourceUseStrategy==='lowestGemCost','Turn off equal resource amounts to use proportional or custom preference.');
  assert(typeof c.useResourceTiming==='boolean','Choose whether to use resource timing.');
  number(c.eventDays,'Event length',.01,30); number(c.desiredCompletions,'Completions',1,10,true);
  number(c.cooldownHours,'Cooldown',.1,24); number(c.dailyActions,'Daily actions',0,Math.floor(24/c.cooldownHours),true);
  number(c.pointsMultiplierDays,'Multiplier duration',.01,30); number(c.pointsMultiplierCostGems,'Multiplier gem cost');
  assert(Array.isArray(c.rewardPointCosts)&&c.rewardPointCosts.length>=3&&c.rewardPointCosts.length<=10,'Enter reward costs for up to ten rounds.');
  c.rewardPointCosts=[...c.rewardPointCosts,...clone(COSTS.slice(c.rewardPointCosts.length))];
  c.rewardPointCosts.forEach(a=>vector(a,'Reward costs',16,.001,100000));
  c.startPoints=0; c.days=c.eventDays;
  if(c.remainingEventMode){
    assert(typeof c.useGameTime==='boolean','Choose automatic or manual remaining time.');
    if(c.useGameTime){
      assert(c.gameDaysRemaining!==-1,'Select the days left in the event, or choose manual entry.');
      number(c.gameDaysRemaining,'Days left in event',0,6,true);
      number(c.gameDeadline,'Event end time',0,Number.MAX_SAFE_INTEGER);
      c.gameDeadline=c.gameDeadline||inferEventDeadline(c.gameDaysRemaining,now);
      c.remainingDays=(c.gameDeadline-now)/86400000;
      assert(c.remainingDays>0,'The selected event end time has passed. Select the current days shown in-game again, or use manual entry.');
    }
    number(c.remainingDays,'Remaining days',c.useGameTime?Number.MIN_VALUE:.001,c.eventDays);
    c.days=c.remainingDays;
    c.startPoints=progressPoints(c.currentRound,c.currentReward,c.pointsTowardsNextReward,c.rewardPointCosts);
  }
  number(c.pointCushion,'Extra point cushion',0,100000,true);
  c.totalTarget=sum(c.rewardPointCosts.slice(0,c.desiredCompletions).flat());
  c.completionPointsNeeded=Math.max(0,c.totalTarget-c.startPoints);
  c.appliedPointCushion=c.completionPointsNeeded>0?c.pointCushion:0;
  c.planningTarget=c.totalTarget+c.appliedPointCushion;
  c.remainingTarget=Math.max(0,c.planningTarget-c.startPoints);
  c.boostDays=c.usePointsMultiplier?Math.min(c.days,c.pointsMultiplierDays):0;
  c.multiplierFee=c.usePointsMultiplier?c.pointsMultiplierCostGems:0;
  // Cooking's original MATLAB script only uses already-purchased settings in FROM NOW mode.
  if(c.usePointsMultiplier&&c.multiplierAlreadyPurchased&&(type==='fishing'||c.remainingEventMode)){
    number(c.multiplierDaysRemaining,'Remaining multiplier days',0,c.pointsMultiplierDays);
    c.boostDays=Math.min(c.days,c.multiplierDaysRemaining); c.multiplierFee=0;
    if(c.boostDays===0)c.usePointsMultiplier=false;
  }
  if(!c.remainingTarget)c.multiplierFee=0;
  if(type==='cooking'){
    vector(c.baseIngredientPoints,'Ingredient base points',5,.001,100000);
    vector(c.bonusPoints,'Ingredient bonus points',5,0,100000);
    vector(c.basicBagPercentages,'Basic bag chances',5,0,100);
    vector(c.fancyBagPercentages,'Fancy bag chances',5,0,100);
    assert(sum(c.basicBagPercentages)>0,'At least one basic bag chance must be greater than zero.');
    assert(sum(c.fancyBagPercentages)>0,'At least one fancy bag chance must be greater than zero.');
    c.basicRates=norm(c.basicBagPercentages);c.fancyRates=norm(c.fancyBagPercentages);
    for(const key of ['ingredientsPerBag','ingredientsPerCook','ingredientsPerInstantCook'])number(c[key],key,1,100,true);
    for(const key of ['fancyBagsOwned','instantCooksOwned'])number(c[key],key,0,10000,true);
    number(c.gemsPerFancyBag,'Fancy bag cost',.01);number(c.gemsPerInstantCook,'Instant cook cost',.01);
    number(c.freeBonusRoundsPerIngredient,'Expected bonus batches per ingredient',0,10000,true);
    number(c.remainingFreeBonusRoundsPerIngredient,'Remaining expected bonus batches per ingredient',0,10000,true);
    vector(c.currentIngredientInventory,'Starting ingredients',5,0,10000,true);
    assert(Array.isArray(c.bonusEnabled)&&c.bonusEnabled.length===5&&c.bonusEnabled.every(v=>typeof v==='boolean'),'Select ingredient bonuses.');
    c.startInventory=c.remainingEventMode?c.currentIngredientInventory:zeros();
    c.freeRounds=c.remainingEventMode?c.remainingFreeBonusRoundsPerIngredient:c.freeBonusRoundsPerIngredient;
    number(c.bonusPeriodUsePercentage,'Regular cooking bonus percentage',-1,200);
    for(const key of ['regularBonusIngredientCounts','remainingRegularBonusIngredientCounts'])vector(c[key],'Regular-cook bonus ingredients',5,-1,100000);
    const selectedCounts=c.remainingEventMode?c.remainingRegularBonusIngredientCounts:c.regularBonusIngredientCounts;
    c.regularBonusQuota=selectedCounts.map(v=>v<0?(c.bonusPeriodUsePercentage<0?c.freeRounds*c.ingredientsPerCook:cookingBonusEstimate(c,c.days)):v);
  }else{
    number(c.currentPondFish,'Uncaught fish in pond',0,10000,true);
    for(const key of ['fishPerSpawn','fishPerSuccessfulCatch'])number(c[key],key,1,100,true);
    for(const key of ['fishHurriesOwned','goldenHooksOwned'])number(c[key],key,0,10000,true);
    number(c.gemsPerFishHurry,'Fish hurry cost',.01);number(c.gemsPerGoldenHook,'Golden hook cost',.01);
    number(c.maxHookPriorityLevel,'Hook priority level',0,5,true);
    vector(c.fishPointValues,'Fish points',5,.01);vector(c.catchRates,'Catch rates',5,.001,1);
    vector(c.spawnPercentages,'Spawn percentages',5,0,100);assert(sum(c.spawnPercentages)>0,'At least one spawn chance must be positive.');
    vector(c.comboThresholds,'Combo thresholds',5,1,1000,true);
    vector(c.currentFishInventory,'Starting fish',5,0,10000,true);
    vector(c.expectedLeftoverFish,'Expected leftover fish',5,0,10000,true);
    vector(c.currentComboProgress,'Combo progress',5,0,1000,true);
    assert(c.currentComboProgress.every((v,i)=>v<c.comboThresholds[i]),'Each combo counter must be below its combo threshold.');
    vector(c.comboSpawnOutcomes,'Combo fish outcomes',3,0,1000,true);
    vector(c.comboHookOutcomes,'Combo hook outcomes',3,0,1000,true);
    vector(c.comboOutcomeProbabilities,'Combo probabilities',3,0,1);
    assert(Math.abs(sum(c.comboOutcomeProbabilities)-1)<1e-8,'Combo probabilities must total 100%.');
    c.spawnRates=norm(c.spawnPercentages);
    c.meanSpawn=sum(c.comboSpawnOutcomes.map((v,i)=>v*c.comboOutcomeProbabilities[i]));
    c.meanHooks=sum(c.comboHookOutcomes.map((v,i)=>v*c.comboOutcomeProbabilities[i]));
    assert(c.meanSpawn/Math.min(...c.comboThresholds)<1,'The combo-spawn loop must produce fewer than one new catch opportunity per catch.');
  }
  return c;
}
export function calculate(type,input,onProgress=()=>{}){
  assert(['cooking','fishing'].includes(type),'Unknown event.');
  const now=Date.now(),base=prepare(type,input,now),activities=[];
  if(base.rangeMode){
    number(base.rangeMin,'Range start',0,Math.floor(24/base.cooldownHours),true);
    number(base.rangeMax,'Range end',base.rangeMin,Math.floor(24/base.cooldownHours),true);
    number(base.rangeStep,'Range step',1,16,true);
    for(let n=base.rangeMin;n<=base.rangeMax;n+=base.rangeStep)activities.push(n);
  }else activities.push(base.dailyActions);
  const fishingSearchCache={blocks:new Map(),bytes:0};
  const selectedActivity=activities.includes(base.dailyActions)?base.dailyActions:activities[0];
  const scenarios=activities.map((n,i)=>{
    const c={...base,dailyActions:n};
    onProgress({message:`Calculating ${n} daily actionsâ€¦`,fraction:i/activities.length});
    const r=type==='cooking'?findCooking(c):findFishing(c,p=>onProgress({...p,fraction:(i+p.fraction)/activities.length}),fishingSearchCache);
    if(c.remainingTarget&&(type!=='fishing'||!base.rangeMode||n===selectedActivity)){
      const summary=(plan,config)=>({available:true,a:plan.a,b:plan.b,totalGems:plan.totalGems,resourceGems:plan.resourceGems,multiplierGems:plan.multiplierGems,score:plan.score,boostDays:config.boostDays});
      const current=summary(r.best,c),key=c.usePointsMultiplier?'with':'without';
      r.multiplierComparison={[key]:current};
      try{
        const alternative=prepare(type,{...clone(input),dailyActions:n,usePointsMultiplier:!c.usePointsMultiplier},now);
        const otherKey=c.usePointsMultiplier?'without':'with';
        onProgress({message:`Comparing multiplier cost for ${n} daily actions…`,fraction:i/activities.length});
        if(otherKey==='with'&&!alternative.usePointsMultiplier)r.multiplierComparison.with={available:false,reason:'The previously purchased multiplier has no active time left.'};
        else{
          const result=type==='cooking'?findCooking(alternative):findFishing(alternative,()=>{},fishingSearchCache);
          r.multiplierComparison[otherKey]=summary(result.best,alternative);
        }
      }catch(error){r.multiplierComparison[c.usePointsMultiplier?'without':'with']={available:false,reason:error.message};}
    }
    r.progress=makeProgress(c,r.best,type);r.schedule=makeSchedule(c,r.best);r.config=c;r.type=type;
    return r;
  });
  return {type,scenarios};
}
function cookSlots(collected,freeCapacity,instantCapacity,quota,c){
  const BASE=c.baseIngredientPoints,BONUS=c.bonusPoints,enabled=c.bonusEnabled;
  const used=zeros(),freeBonus=zeros(),instantBonus=zeros();
  let capacity=freeCapacity+instantCapacity;
  const cookingPriority=[0,1,2,3,4].sort((a,b)=>BASE[b]-BASE[a]);
  for(const i of cookingPriority){used[i]=Math.min(collected[i],Math.max(0,capacity));capacity-=used[i];}
  const priority=[0,1,2,3,4].sort((a,b)=>BONUS[b]*enabled[b]-BONUS[a]*enabled[a]);
  for(const i of priority)if(enabled[i]){freeBonus[i]=Math.min(used[i],Array.isArray(quota)?quota[i]:quota,freeCapacity);freeCapacity-=freeBonus[i];}
  for(const i of priority)if(enabled[i]){instantBonus[i]=Math.min(used[i]-freeBonus[i],instantCapacity);instantCapacity-=instantBonus[i];}
  const earned=used.map((v,i)=>v*BASE[i]+(freeBonus[i]+instantBonus[i])*BONUS[i]);
  return {used,freeBonus,instantBonus,earned};
}
export function evaluateCooking(c,bags,instants){
  if(c.useResourceTiming)return evaluateTimedCooking(c,bags,instants);
  const BASE=c.baseIngredientPoints,BONUS=c.bonusPoints,BASIC=c.basicRates,FANCY=c.fancyRates;
  const totalBags=epsFloor(c.days*c.dailyActions),totalCooks=epsFloor(c.days*c.dailyActions);
  const fancy=scale(FANCY,bags*c.ingredientsPerBag),slots=instants*c.ingredientsPerInstantCook;
  const quota=c.regularBonusQuota??Array(5).fill(c.freeRounds*c.ingredientsPerCook);
  const collected=add(add(c.startInventory,scale(BASIC,totalBags*c.ingredientsPerBag)),fancy);
  let r;
  if(!c.usePointsMultiplier){
    r=cookSlots(collected,totalCooks*c.ingredientsPerCook,slots,quota,c);
    r.multiplierExtra=zeros();r.boostedUsed=zeros();r.earlyPoints=0;r.latePoints=sum(r.earned);
  }else{
    // Normal play pools both bag types. Fancy ingredients can use free
    // cooking slots; only the separate early-resource mode requires instants.
    const earlyBags=epsFloor(c.boostDays*c.dailyActions),earlyCooks=epsFloor(c.boostDays*c.dailyActions);
    const earlyCollected=add(add(c.startInventory,scale(BASIC,earlyBags*c.ingredientsPerBag)),fancy);
    const early=cookSlots(earlyCollected,earlyCooks*c.ingredientsPerCook,slots,scale(quota,c.boostDays/c.days),c);
    const lateCollected=add(scale(BASIC,(totalBags-earlyBags)*c.ingredientsPerBag),earlyCollected.map((v,i)=>Math.max(0,v-early.used[i])));
    const late=cookSlots(lateCollected,(totalCooks-earlyCooks)*c.ingredientsPerCook,0,scale(quota,(c.days-c.boostDays)/c.days),c);
    r={used:add(early.used,late.used),boostedUsed:early.used,
      freeBonus:add(early.freeBonus,late.freeBonus),instantBonus:early.instantBonus,
      multiplierExtra:scale(early.earned,.5),earned:add(scale(early.earned,1.5),late.earned),
      earlyPoints:sum(early.earned)*1.5,latePoints:sum(late.earned)};
  }
  r.feasible=true;r.score=sum(r.earned);r.collected=collected;
  return r;
}
function evaluateTimedCooking(c,bags,instants){
  const fancy=scale(c.fancyRates,bags*c.ingredientsPerBag),slots=instants*c.ingredientsPerInstantCook;
  if(c.usePointsMultiplier&&slots+1e-8<sum(fancy))return {feasible:false,score:-Infinity,used:zeros()};
  const total=epsFloor(c.days*c.dailyActions),early=c.usePointsMultiplier?epsFloor(c.boostDays*c.dailyActions):0;
  const quota=c.regularBonusQuota??Array(5).fill(c.freeRounds*c.ingredientsPerCook);
  const initial=add(c.startInventory,fancy);
  let burst=cookSlots(initial,0,slots,0,c);
  if(c.usePointsMultiplier){
    const starting=cookSlots(c.startInventory,0,Math.max(0,slots-sum(fancy)),0,c);
    burst={used:add(fancy,starting.used),freeBonus:zeros(),
      instantBonus:add(fancy.map((v,i)=>v*c.bonusEnabled[i]),starting.instantBonus),
      earned:add(fancy.map((v,i)=>v*(c.baseIngredientPoints[i]+c.bonusPoints[i]*c.bonusEnabled[i])),starting.earned)};
  }
  const carry=initial.map((v,i)=>Math.max(0,v-burst.used[i]));
  const earlyFood=add(carry,scale(c.basicRates,early*c.ingredientsPerBag));
  const first=cookSlots(earlyFood,early*c.ingredientsPerCook,0,scale(quota,c.boostDays/c.days),c);
  const lastFood=add(earlyFood.map((v,i)=>Math.max(0,v-first.used[i])),scale(c.basicRates,(total-early)*c.ingredientsPerBag));
  const last=cookSlots(lastFood,(total-early)*c.ingredientsPerCook,0,scale(quota,(c.days-c.boostDays)/c.days),c);
  const boost=c.usePointsMultiplier?1.5:1;
  const initialPoints=sum(burst.earned)*boost,regularEarly=sum(first.earned)*boost,regularLate=sum(last.earned);
  const baseEarned=add(add(burst.earned,first.earned),last.earned);
  const extra=c.usePointsMultiplier?scale(add(burst.earned,first.earned),.5):zeros();
  return {feasible:true,score:initialPoints+regularEarly+regularLate,initialPoints,regularEarly,regularLate,burstDay:0,
    earlyPoints:c.usePointsMultiplier?initialPoints+regularEarly:0,latePoints:c.usePointsMultiplier?regularLate:initialPoints+regularLate,
    used:add(add(burst.used,first.used),last.used),freeBonus:add(first.freeBonus,last.freeBonus),instantBonus:burst.instantBonus,
    boostedUsed:c.usePointsMultiplier?add(burst.used,first.used):zeros(),multiplierExtra:extra,earned:add(baseEarned,extra),
    collected:add(initial,scale(c.basicRates,total*c.ingredientsPerBag))};
}
function resourcePreference(c,a,b,ownedA,ownedB,earned=0){
  const stockA=Math.min(a,ownedA)/Math.max(1,ownedA);
  const stockB=Math.min(ownedB,Math.max(0,b-earned))/Math.max(1,ownedB);
  const t=c.resourceUseStrategy==='custom'?c.resourcePreference/100:0;
  const wa=(1+t)/2,wb=(1-t)/2;
  return {stockA,stockB,preferenceRank:c.resourceUseStrategy==='lowestGemCost'?[]:[Math.max(wa*stockA,wb*stockB),wa*stockA+wb*stockB]};
}
function cookingPlan(c,bags,instants,r){
  const buyA=Math.max(0,bags-c.fancyBagsOwned),buyB=Math.max(0,instants-c.instantCooksOwned);
  const resourceGems=buyA*c.gemsPerFancyBag+buyB*c.gemsPerInstantCook;
  return {...resourcePreference(c,bags,instants,c.fancyBagsOwned,c.instantCooksOwned),a:bags,b:instants,buyA,buyB,resourceGems,multiplierGems:c.multiplierFee,totalGems:resourceGems+c.multiplierFee,
    score:r.score,earlyPoints:r.earlyPoints,latePoints:r.latePoints,result:r};
}
function findCooking(c){
  const BASE=c.baseIngredientPoints,BONUS=c.bonusPoints,BASIC=c.basicRates,FANCY=c.fancyRates;
  const averageFancy=sum(FANCY.map((v,i)=>v*BASE[i]));
  const averageBasic=sum(BASIC.map((v,i)=>v*BASE[i]));
  const bagAverages=[{name:'Basic bag',one:averageBasic,six:averageBasic*c.ingredientsPerBag,five:averageBasic*Math.min(c.ingredientsPerBag,c.ingredientsPerCook)},
    {name:'Fancy bag',one:averageFancy,six:averageFancy*c.ingredientsPerBag,five:averageFancy*Math.min(c.ingredientsPerBag,c.ingredientsPerCook)}];
  if(c.remainingTarget===0)return {best:{a:0,b:0,buyA:0,buyB:0,resourceGems:0,multiplierGems:0,totalGems:0,score:0,earlyPoints:0,latePoints:0},details:[],tradeoffs:[],bagAverages};
  const basicIngredients=epsFloor(c.days*c.dailyActions)*c.ingredientsPerBag;
  const freeCapacity=epsFloor(c.days*c.dailyActions)*c.ingredientsPerCook;
  // Once required higher-tier food alone covers the target, extra bags
  // cannot lower the cooking capacity needed to use all of that food.
  const requiredMean=sum(FANCY.slice(2).map((v,i)=>v*BASE[i+2]));
  const boundMean=requiredMean||Math.max(...FANCY.map((v,i)=>v*BASE[i]));
  let maxFancy=Math.ceil(c.remainingTarget/(c.ingredientsPerBag*boundMean));
  if(c.useEqualAmounts)maxFancy=Math.max(maxFancy,Math.ceil(Math.max(0,c.remainingTarget/averageFancy-freeCapacity)/c.ingredientsPerInstantCook));
  assert(maxFancy<=3000,'This search is too large. Reduce the target or check resource values.');
  const plans=[];
  for(let f=0;f<=maxFancy;f++){
    const maxI=Math.ceil((sum(c.startInventory)+basicIngredients+f*c.ingredientsPerBag)/c.ingredientsPerInstantCook);
    const start=c.useEqualAmounts?f:0,end=c.useEqualAmounts?f:maxI;
    for(let instant=start;instant<=end;instant++){
      const r=evaluateCooking(c,f,instant);
      if(r.feasible&&r.score>=c.remainingTarget&&r.collected.slice(2).every((v,i)=>v-r.used[i+2]<1e-8)){
        plans.push(cookingPlan(c,f,instant,r));break;
      }
    }
  }
  assert(plans.length,'No plan fits these settings. Equal resource use can conflict with the available ingredients and cooking capacity. Turn off equal amounts or increase daily actions.');
  plans.sort((a,b)=>a.totalGems-b.totalGems||(a.preferenceRank[0]??0)-(b.preferenceRank[0]??0)||(a.preferenceRank[1]??0)-(b.preferenceRank[1]??0)||(a.a+a.b)-(b.a+b.b)||a.a-b.a);
  const cheapestResourceGems=plans[0].resourceGems;
  let best=plans[0];
  best.cheapestResourceGems=cheapestResourceGems;
  const r=best.result;
  const details=INGREDIENTS.map((name,i)=>{
    const bonus=r.freeBonus[i]+r.instantBonus[i],base=r.used[i]*BASE[i];
    return {name,basePoints:BASE[i],bonusEnabled:c.bonusEnabled[i],bonusPerItem:BONUS[i]*c.bonusEnabled[i],
      fromBasic:basicIngredients*BASIC[i],fromFancy:best.a*c.ingredientsPerBag*FANCY[i],starting:c.startInventory[i],
      collected:r.collected[i],used:r.used[i],leftover:Math.max(0,r.collected[i]-r.used[i])<1e-8?0:Math.max(0,r.collected[i]-r.used[i]),
      boostedUsed:r.boostedUsed[i],freeBonus:r.freeBonus[i],instantBonus:r.instantBonus[i],bonusCooked:bonus,
      normalCooked:Math.max(0,r.used[i]-bonus),baseEarned:base,bonusEarned:bonus*BONUS[i],multiplierExtra:r.multiplierExtra[i],points:r.earned[i]};
  });
  let minI=Infinity;
  const tradeoffs=plans.toSorted((a,b)=>a.a-b.a).filter(p=>{if(p.b<minI){minI=p.b;return true;}return false;});
  return {best,details,tradeoffs,bagAverages,naturalCount:epsFloor(c.days*c.dailyActions),baseline:evaluateCooking(c,0,0).score,preferenceNotes:cookingPreferenceNotes(c,best,tradeoffs)};
}

function cookingPreferenceNotes(c,p,tradeoffs){
  if(c.resourceUseStrategy==='lowestGemCost')return [];
  if(!c.fancyBagsOwned||!c.instantCooksOwned)return ['Percentage balance needs starting stock for both resources. A resource with zero starting stock cannot be balanced as a percentage.'];
  const t=c.resourceUseStrategy==='custom'?c.resourcePreference/100:0,wa=(1+t)/2,wb=(1-t)/2;
  const gap=plan=>Math.abs(wa*plan.a/c.fancyBagsOwned-wb*plan.b/c.instantCooksOwned);
  if(gap(p)<1e-10)return ['This plan matches your selected resource proportions.'];
  const notes=[];
  const closer=tradeoffs.filter(plan=>gap(plan)<gap(p)-1e-10);
  if(closer.length){
    const extra=Math.min(...closer.map(plan=>plan.resourceGems-p.cheapestResourceGems));
    if(extra>1e-8)notes.push(`A closer match among efficient plans needs at least ${Math.round(extra*100)/100} more resource gems. Additional gem cost takes priority over resource balance.`);
    else notes.push('The strategy protects the more heavily used supply rather than forcing the closest possible percentage match.');
  }else notes.push('No closer match was found among plans that avoid unnecessary resource use.');
  const reduceInstants=wb*p.b/c.instantCooksOwned>=wa*p.a/c.fancyBagsOwned;
  if((reduceInstants?p.b:p.a)>0){
    const smaller=evaluateCooking(c,p.a-(reduceInstants?0:1),p.b-(reduceInstants?1:0));
    if(!smaller.feasible)notes.push('Early cooking needs enough instant-cook capacity to process the fancy ingredients during the multiplier.');
    else if(smaller.score<c.remainingTarget-1e-8)notes.push(`One fewer ${reduceInstants?'instant cook':'fancy bag'} at the same amount of the other resource would leave the plan about ${Math.ceil(c.remainingTarget-smaller.score)} points short.`);
    else if(smaller.collected.slice(2).some((v,i)=>v-smaller.used[i+2]>1e-8))notes.push('Fewer instant cooks would leave some parsnip, fish, or meat uncooked.');
  }
  return notes;
}

function fishingPhase(c,spawnCount,hooks,counter,level){
  const catches=zeros(),spawnedTotal=zeros(),hookedTotal=zeros(),combosTotal=zeros();
  let pending=spawnCount,hooksEarned=0,comboSpawns=0;
  for(let generation=0;generation<1000;generation++){
    if(pending<1e-10)return {catches,spawned:spawnedTotal,hooked:hookedTotal,combos:combosTotal,hooksEarned,comboSpawns,hooks,counter};
    let rewards=0;
    for(let i=4;i>=0;i--){
      const spawned=pending*c.spawnRates[i];
      const hooked=i>=5-level?Math.min(spawned,Math.max(0,hooks)):0;
      hooks-=hooked;
      const caught=hooked+(spawned-hooked)*c.catchRates[i];
      const total=counter[i]+caught,combos=Math.floor((total+1e-10)/c.comboThresholds[i]);
      counter[i]=Math.max(0,total-combos*c.comboThresholds[i]);rewards+=combos;
      catches[i]+=caught;spawnedTotal[i]+=spawned;hookedTotal[i]+=hooked;combosTotal[i]+=combos;
    }
    const earned=rewards*c.meanHooks;pending=rewards*c.meanSpawn;hooks+=earned;
    hooksEarned+=earned;comboSpawns+=pending;
  }
  throw new Error('Combo chain did not converge. Check the combo settings.');
}
export function simulateFishing(c,hurries,initialHooks,level){
  if(c.useResourceTiming)return simulateTimedFishing(c,hurries,initialHooks,level);
  const groups=epsFloor(c.days*c.dailyActions),earlyGroups=c.usePointsMultiplier?epsFloor(c.boostDays*c.dailyActions):0;
  const earlySpawns=earlyGroups*c.fishPerSpawn+(c.usePointsMultiplier?hurries*c.fishPerSpawn:0);
  const lateSpawns=(groups-earlyGroups)*c.fishPerSpawn+(!c.usePointsMultiplier?hurries*c.fishPerSpawn:0);
  const early=fishingPhase(c,earlySpawns,initialHooks,[...c.currentComboProgress],level);
  const late=fishingPhase(c,lateSpawns,early.hooks,early.counter,level);
  let earlyFish=scale(early.catches,c.fishPerSuccessfulCatch),lateFish=scale(late.catches,c.fishPerSuccessfulCatch);
  if(c.usePointsMultiplier)earlyFish=add(earlyFish,c.currentFishInventory);else lateFish=add(lateFish,c.currentFishInventory);
  const leftLate=lateFish.map((v,i)=>Math.min(v,c.expectedLeftoverFish[i]));
  const leftEarly=earlyFish.map((v,i)=>Math.min(v,Math.max(0,c.expectedLeftoverFish[i]-leftLate[i])));
  const earlyTraded=earlyFish.map((v,i)=>Math.max(0,v-leftEarly[i]));
  const lateTraded=lateFish.map((v,i)=>Math.max(0,v-leftLate[i]));
  const earlyEarned=earlyTraded.map((v,i)=>v*c.fishPointValues[i]*(c.usePointsMultiplier?1.5:1));
  const lateEarned=lateTraded.map((v,i)=>v*c.fishPointValues[i]);
  const hooked=add(early.hooked,late.hooked),leftover=add(leftEarly,leftLate);
  return {score:sum(add(earlyEarned,lateEarned)),earlyPoints:sum(earlyEarned),latePoints:sum(lateEarned),
    catches:add(early.catches,late.catches),spawned:add(early.spawned,late.spawned),hooked,hooksUsed:sum(hooked),
    hooksEarned:early.hooksEarned+late.hooksEarned,hooksRemaining:late.hooks,combos:add(early.combos,late.combos),comboProgress:late.counter,
    inventory:add(earlyFish,lateFish),leftover,leftoverShortfall:c.expectedLeftoverFish.map((v,i)=>Math.max(0,v-leftover[i])),
    traded:add(earlyTraded,lateTraded),pointsByColor:add(earlyEarned,lateEarned),comboSpawns:early.comboSpawns+late.comboSpawns,earlyTraded,lateTraded};
}
export function fishingBoostStart(c){
  return c.useResourceTiming&&c.usePointsMultiplier&&!c.multiplierAlreadyPurchased?Math.max(0,c.days-c.boostDays):0;
}
function simulateTimedFishing(c,hurries,initialHooks,level){
  const start=fishingBoostStart(c),end=start+c.boostDays;
  const groups=epsFloor(c.days*c.dailyActions),saved=epsFloor(start*c.dailyActions);
  const boosted=c.usePointsMultiplier?epsFloor(end*c.dailyActions)-saved:0;
  const pondSpawns=saved*c.fishPerSpawn+(c.remainingEventMode?c.currentPondFish:0);
  const laterSpawns=(groups-saved+hurries)*c.fishPerSpawn;
  // Allocate initial hooks across the saved catch and later fishing, instead
  // of requiring the whole supply to be spent when the multiplier starts.
  const pondHooks=Math.floor(initialHooks*pondSpawns/Math.max(1,pondSpawns+laterSpawns));
  const laterHooks=initialHooks-pondHooks;
  let hooks=pondHooks,counter=[...c.currentComboProgress];
  const phases=[];
  const specs=[[pondSpawns,c.usePointsMultiplier?1.5:1],
    [(boosted+(c.usePointsMultiplier?hurries:0))*c.fishPerSpawn,c.usePointsMultiplier?1.5:1],
    [(groups-saved-boosted+(!c.usePointsMultiplier?hurries:0))*c.fishPerSpawn,1]];
  for(let k=0;k<specs.length;k++){
    if(k===(c.usePointsMultiplier?1:2))hooks+=laterHooks;
    const [spawns,multiplier]=specs[k];
    const phase=fishingPhase(c,spawns,hooks,counter,level);hooks=phase.hooks;counter=phase.counter;
    phases.push({...phase,multiplier,fish:scale(phase.catches,c.fishPerSuccessfulCatch)});
  }
  phases[0].fish=add(phases[0].fish,c.currentFishInventory);
  let reserve=[...c.expectedLeftoverFish];const leftover=zeros();
  for(let k=phases.length-1;k>=0;k--){
    const phase=phases[k],kept=phase.fish.map((v,i)=>Math.min(v,reserve[i]));
    reserve=reserve.map((v,i)=>Math.max(0,v-kept[i]));kept.forEach((v,i)=>leftover[i]+=v);
    phase.traded=phase.fish.map((v,i)=>Math.max(0,v-kept[i]));
    phase.points=phase.traded.map((v,i)=>v*c.fishPointValues[i]*phase.multiplier);
  }
  const combined=key=>phases.reduce((a,p)=>add(a,p[key]),zeros());
  const points=phases.map(p=>sum(p.points));
  return {score:sum(points),earlyPoints:c.usePointsMultiplier?points[0]+points[1]:0,latePoints:c.usePointsMultiplier?points[2]:sum(points),
    initialPoints:points[0],regularEarly:points[1],regularLate:points[2],burstDay:start,
    pondHooksAllocated:pondHooks,laterHooksAllocated:laterHooks,initialHooksUsed:sum(phases[0].hooked),laterHooksUsed:sum(phases[1].hooked)+sum(phases[2].hooked),
    catches:combined('catches'),spawned:combined('spawned'),hooked:combined('hooked'),hooksUsed:sum(combined('hooked')),
    hooksEarned:sum(phases.map(p=>p.hooksEarned)),hooksRemaining:hooks,combos:combined('combos'),comboProgress:counter,
    inventory:combined('fish'),leftover,leftoverShortfall:reserve,traded:combined('traded'),pointsByColor:combined('points'),
    comboSpawns:sum(phases.map(p=>p.comboSpawns)),earlyTraded:c.usePointsMultiplier?add(phases[0].traded,phases[1].traded):zeros(),
    lateTraded:c.usePointsMultiplier?phases[2].traded:combined('traded')};
}
function fishingPlan(c,h,allowance,level,r){
  const buyA=Math.max(0,h-c.fishHurriesOwned),buyB=Math.max(0,allowance-c.goldenHooksOwned);
  const resourceGems=buyA*c.gemsPerFishHurry+buyB*c.gemsPerGoldenHook;
  return {...resourcePreference(c,h,r.hooksUsed,c.fishHurriesOwned,c.goldenHooksOwned,r.hooksEarned),a:h,b:r.hooksUsed,buyA,buyB,resourceGems,multiplierGems:c.multiplierFee,totalGems:resourceGems+c.multiplierFee,
    level,allowance,policy:POLICIES[level],score:r.score,earlyPoints:r.earlyPoints,latePoints:r.latePoints,result:r};
}
function betterFishing(a,b){
  const aa=[a.resourceGems,...a.preferenceRank,a.b,a.a,a.level],bb=[b.resourceGems,...b.preferenceRank,b.b,b.a,b.level];
  for(let i=0;i<aa.length;i++)if(Math.abs(aa[i]-bb[i])>1e-8)return aa[i]<bb[i];
  return false;
}
// Search-only evaluator. Reuse numeric buffers and compute only the fields
// needed to rank plans. Full inventory/combo reports are built for winners.
export function createFishingSearchEvaluator(c){
  const groups=epsFloor(c.days*c.dailyActions),timed=c.useResourceTiming;
  const start=timed?fishingBoostStart(c):0;
  const saved=timed?epsFloor(start*c.dailyActions):0;
  const boosted=c.usePointsMultiplier?(timed?epsFloor((start+c.boostDays)*c.dailyActions)-saved:epsFloor(c.boostDays*c.dailyActions)):0;
  const pond=timed?saved*c.fishPerSpawn+(c.remainingEventMode?c.currentPondFish:0):0;
  const phases=timed?3:2,catches=Array(15).fill(0),hooked=Array(15).fill(0),counter=Array(5).fill(0),earned=Array(3).fill(0);
  const fish=Array(15).fill(0),traded=Array(15).fill(0),phasePoints=Array(3).fill(0);
  const out={score:0,hooksUsed:0,hooksEarned:0};
  return (h,initial,level)=>{
    catches.fill(0);hooked.fill(0);earned.fill(0);phasePoints.fill(0);
    for(let i=0;i<5;i++)counter[i]=c.currentComboProgress[i];
    const pondHooks=timed?Math.floor(initial*pond/Math.max(1,pond+(groups-saved+h)*c.fishPerSpawn)):initial;
    let hooks=pondHooks;
    for(let k=0;k<phases;k++){
      if(timed&&k===(c.usePointsMultiplier?1:2))hooks+=initial-pondHooks;
      let pending=timed?(k===0?pond:(k===1?boosted+(c.usePointsMultiplier?h:0):groups-saved-boosted+(!c.usePointsMultiplier?h:0))*c.fishPerSpawn):
        (k===0?boosted+(c.usePointsMultiplier?h:0):groups-boosted+(!c.usePointsMultiplier?h:0))*c.fishPerSpawn;
      let complete=false;
      for(let generation=0;generation<1000;generation++){
        if(pending<1e-10){complete=true;break;}
        let rewards=0;
        for(let i=4;i>=0;i--){
          const spawned=pending*c.spawnRates[i],used=i>=5-level?Math.min(spawned,Math.max(0,hooks)):0;
          hooks-=used;
          const caught=used+(spawned-used)*c.catchRates[i],total=counter[i]+caught,combos=Math.floor((total+1e-10)/c.comboThresholds[i]);
          counter[i]=Math.max(0,total-combos*c.comboThresholds[i]);rewards+=combos;
          catches[k*5+i]+=caught;hooked[k*5+i]+=used;
        }
        const bonus=rewards*c.meanHooks;pending=rewards*c.meanSpawn;hooks+=bonus;earned[k]+=bonus;
      }
      assert(complete,'Combo chain did not converge. Check the combo settings.');
      for(let i=0;i<5;i++)fish[k*5+i]=catches[k*5+i]*c.fishPerSuccessfulCatch;
    }
    const inventoryPhase=timed?0:(c.usePointsMultiplier?0:1);
    for(let i=0;i<5;i++)fish[inventoryPhase*5+i]+=c.currentFishInventory[i];
    for(let i=0;i<5;i++){
      let reserve=c.expectedLeftoverFish[i];
      for(let k=phases-1;k>=0;k--){const j=k*5+i,kept=Math.min(fish[j],reserve);reserve=Math.max(0,reserve-kept);traded[j]=Math.max(0,fish[j]-kept);}
    }
    let hooksUsed=0;
    // Preserve the reporting evaluator's addition order at combo boundaries.
    for(let i=0;i<5;i++){let total=0;for(let k=0;k<phases;k++)total+=hooked[k*5+i];hooksUsed+=total;}
    let score=0;
    if(timed){
      for(let k=0;k<phases;k++){let points=0;for(let i=0;i<5;i++)points+=traded[k*5+i]*c.fishPointValues[i]*(c.usePointsMultiplier&&k<2?1.5:1);phasePoints[k]=points;}
      score=phasePoints[0]+phasePoints[1]+phasePoints[2];
    }else for(let i=0;i<5;i++)score+=traded[i]*c.fishPointValues[i]*(c.usePointsMultiplier?1.5:1)+traded[5+i]*c.fishPointValues[i];
    out.score=score;out.hooksUsed=hooksUsed;out.hooksEarned=earned[0]+earned[1]+(timed?earned[2]:0);
    return out;
  };
}
function findFishing(c,onProgress,sharedCache){
  if(!c.remainingTarget)return {best:{a:0,b:0,buyA:0,buyB:0,resourceGems:0,multiplierGems:0,totalGems:0,score:0,earlyPoints:0,latePoints:0,policy:POLICIES[0]},details:[],tradeoffs:[],policySummary:[]};
  let upper=0;
  while(simulateFishing(c,upper,0,0).score<c.remainingTarget){upper=Math.max(1,upper*2);assert(upper<=65536,'Target is too large. Check the settings.');}
  let lo=0,hi=upper;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(simulateFishing(c,mid,0,0).score>=c.remainingTarget)hi=mid;else lo=mid+1;}
  const maxH=lo;
  assert(maxH<=2500,'This search is unusually large. Reduce the target or check the fish values.');
  let best=fishingPlan(c,maxH,0,0,simulateFishing(c,maxH,0,0));
  const evaluate=createFishingSearchEvaluator(c);
  // Without a multiplier or pond timing, only the combined number of free
  // groups and hurries affects catches. Reuse these exact evaluations across
  // daily-activity rows. Cache chunks are capped at 32 MiB per calculation.
  const cacheable=sharedCache&&!c.usePointsMultiplier&&!c.useResourceTiming;
  const groups=epsFloor(c.days*c.dailyActions),cachedResult={score:0,hooksUsed:0,hooksEarned:0};
  const searchScore=(h,allowance,level)=>{
    if(!cacheable||allowance>20000)return evaluate(h,allowance,level);
    const key=`${groups+h}:${level}:${Math.floor(allowance/64)}`;
    let block=sharedCache.blocks.get(key);
    const offset=allowance%64*3;
    if(block&&!Number.isNaN(block[offset])){cachedResult.score=block[offset];cachedResult.hooksUsed=block[offset+1];cachedResult.hooksEarned=block[offset+2];return cachedResult;}
    const r=evaluate(h,allowance,level);
    if(!block&&sharedCache.bytes+1536<=32*1024*1024){block=new Float64Array(192).fill(NaN);sharedCache.blocks.set(key,block);sharedCache.bytes+=1536;}
    if(block){block[offset]=r.score;block[offset+1]=r.hooksUsed;block[offset+2]=r.hooksEarned;}
    return r;
  };
  const ceiling=best.resourceGems,policyBest=Array(c.maxHookPriorityLevel+1).fill(null);policyBest[0]=best;
  const tradeoffs=[];
  for(let h=0;h<=maxH;h++){
    if(h%5===0)onProgress({message:`Comparing fishing resources: ${h} of ${maxH} hurries`,fraction:h/(maxH+1)});
    const hurryCost=Math.max(0,h-c.fishHurriesOwned)*c.gemsPerFishHurry;
    if(hurryCost>ceiling)continue;
    let local=null;
    for(let level=0;level<=c.maxHookPriorityLevel;level++){
      const maxBuy=c.allowGoldenHookPurchases?Math.floor((ceiling-hurryCost)/c.gemsPerGoldenHook+1e-9):0;
      const natural=epsFloor(c.days*c.dailyActions)*c.fishPerSpawn+(c.useResourceTiming&&c.remainingEventMode?c.currentPondFish:0);
      const useful=Math.ceil((natural+h*c.fishPerSpawn+50)/(1-c.meanSpawn/Math.min(...c.comboThresholds)));
      const end=level===0?0:Math.min(c.goldenHooksOwned+maxBuy,useful);
      assert(end<=20000,'Too many hook allowances to compare. Reduce the resource budget.');
      // Even guaranteed catches for every allowed color cannot rescue a
      // combination below this bound. This dominates any finite allowance.
      if(level>0&&searchScore(h,1e12,level).score<c.remainingTarget-1e-8)continue;
      let stage=null;
      // Combo floors can make outcomes irregular, so keep exact enumeration
      // of owned hooks. Once a plan works, buying any additional hook is
      // strictly more expensive and cannot improve this h/priority choice.
      for(let allowance=0;allowance<=end;allowance++){
        if(stage&&allowance>c.goldenHooksOwned)break;
        const r=searchScore(h,allowance,level);
        if(r.score<c.remainingTarget-1e-8)continue;
        const candidate=fishingPlan(c,h,allowance,level,{...r});
        if(!stage||betterFishing(candidate,stage))stage=candidate;
        if(allowance>=c.goldenHooksOwned)break;
      }
      if(!stage)continue;
      stage=fishingPlan(c,h,stage.allowance,level,simulateFishing(c,h,stage.allowance,level));
      if(!local||betterFishing(stage,local))local=stage;
      if(betterFishing(stage,best))best=stage;
      if(!policyBest[level]||betterFishing(stage,policyBest[level]))policyBest[level]=stage;
    }
    if(local)tradeoffs.push(local);
  }
  const r=best.result;
  const details=COLORS.map((name,i)=>({name,pointsPerFish:c.fishPointValues[i],spawned:r.spawned[i],catches:r.catches[i],
    received:r.catches[i]*c.fishPerSuccessfulCatch,starting:c.currentFishInventory[i],hooked:r.hooked[i],combos:r.combos[i],
    comboProgress:r.comboProgress[i],traded:r.traded[i],leftover:r.leftover[i],shortfall:r.leftoverShortfall[i],points:r.pointsByColor[i]}));
  return {best,details,tradeoffs,policySummary:policyBest.filter(Boolean),naturalCount:epsFloor(c.days*c.dailyActions),preferenceNotes:fishingPreferenceNotes(c,best)};
}
function fishingPreferenceNotes(c,p){
  if(c.resourceUseStrategy==='lowestGemCost')return [];
  if(!c.fishHurriesOwned||!c.goldenHooksOwned)return ['Percentage balance needs starting stock for both resources.'];
  const notes=['Hook percentages account for combo rewards, so hooks used and starting hooks depleted can differ.'];
  if(c.maxHookPriorityLevel===0)notes.push('Golden hooks are disabled by your hook-color settings.');
  else if(!c.allowGoldenHookPurchases)notes.push('Hook purchases are disabled; the plan is limited to owned and combo-earned hooks.');
  if(p.a>0){const smaller=simulateFishing(c,p.a-1,p.allowance,p.level);if(smaller.score<c.remainingTarget-1e-8)notes.push(`One fewer hurry with the same initial hook allowance would leave the plan about ${Math.ceil(c.remainingTarget-smaller.score)} points short.`);}
  if(p.allowance>0){const smaller=simulateFishing(c,p.a,p.allowance-1,p.level);if(smaller.score<c.remainingTarget-1e-8)notes.push('Reducing the initial hook allowance would leave this hurry count short of the target.');}
  notes.push('Resource preferences apply among plans with the lowest extra gem cost. Catch rates and combo rewards limit the available combinations.');
  return notes;
}
export function ordinal(n){const m=n%100;return `${n}${m>=11&&m<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th')}`;}
export function plannedPointsAt(c,p,day,afterBurst=true){
  if(!c.remainingTarget)return 0;
  if(!c.useResourceTiming)return c.remainingTarget*Math.max(0,Math.min(day/c.days,1));
  const r=p.result,start=r.burstDay??0,end=start+c.boostDays;
  if(day<start || (day===start&&!afterBurst))return 0;
  let points=r.initialPoints;
  if(c.usePointsMultiplier&&c.boostDays>0)points+=r.regularEarly*Math.max(0,Math.min((day-start)/c.boostDays,1));
  const lateStart=c.usePointsMultiplier?end:0;
  if(c.days>lateStart)points+=r.regularLate*Math.max(0,Math.min((day-lateStart)/(c.days-lateStart),1));
  return Math.min(p.score,Math.max(0,points));
}
export function makeProgress(c,p,type){
  if(!c.remainingTarget)return [{day:0,points:c.startPoints},{day:c.days,points:c.startPoints}];
  const days=new Set([0,c.days]);
  for(let d=1;d<c.days;d++)days.add(d);
  if(c.useResourceTiming){days.add(p.result.burstDay);if(c.usePointsMultiplier)days.add(p.result.burstDay+c.boostDays);}
  const rows=[];
  for(const day of [...days].sort((a,b)=>a-b)){
    if(c.useResourceTiming&&day===p.result.burstDay)rows.push({day,points:c.startPoints+plannedPointsAt(c,p,day,false)});
    rows.push({day,points:c.startPoints+plannedPointsAt(c,p,day)});
  }
  return rows;
}
export function makeSchedule(c,p){
  if(!c.remainingTarget)return [];
  const costs=c.rewardPointCosts.slice(0,c.desiredCompletions).flat(),thresholds=[];
  let s=0;for(const cost of costs){s+=cost;thresholds.push(s);}
  const hours=[];for(let h=24;h<=24*c.days+1e-8;h+=24)hours.push(h);
  if(!hours.length||Math.abs(hours.at(-1)-24*c.days)>1e-8)hours.push(24*c.days);
  let previous=thresholds.filter(v=>v<=c.startPoints+1e-9).length,previousPoints=0;
  return hours.map((hour,i)=>{
    const added=Math.min(c.remainingTarget,plannedPointsAt(c,p,hour/24));
    const cumulative=i===hours.length-1?c.planningTarget:c.startPoints+added;
    const claimed=thresholds.filter(v=>v<=cumulative+1e-9).length;
    const reward=claimed?(claimed-1)%16+1:0,round=claimed?Math.floor((claimed-1)/16)+1:1;
    const nextReward=claimed<costs.length?claimed%16+1:null;
    const progress=nextReward?100*(cumulative-(claimed?thresholds[claimed-1]:0))/costs[claimed]:100;
    const completions=[];for(let r=1;r<=c.desiredCompletions;r++)if(previous<r*16&&claimed>=r*16)completions.push(r);
    const dailyPoints=added-previousPoints;previousPoints=added;previous=claimed;
    return {day:i+1,hours:hour,dailyPoints,pointsFromNow:added,cumulative,reward,round,nextReward,progress,completions,deadline:i===hours.length-1};
  });
}
