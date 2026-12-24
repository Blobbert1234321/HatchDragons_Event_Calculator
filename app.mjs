import {DEFAULTS,clone,INGREDIENTS,COLORS,POLICIES,ordinal,refreshStoredDefaults,cookingBonusEstimate,inferEventDeadline,fishingBoostStart} from './engines.mjs';
const $=s=>document.querySelector(s);
const form=$('#settings-form');
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const num=(n,d=2)=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{maximumFractionDigits:d}).format(Math.abs(n)<1e-8?0:n):'N/A';
const integer=n=>num(n,0);
const states={cooking:clone(DEFAULTS.cooking),fishing:clone(DEFAULTS.fishing)};
const cache={},signatures={};
let eventType='cooking',worker=null,jobType=null,activeScenario=0,toastTimer,comparisonJob=null;
function mergeSettings(type,incoming){
  const clean=clone(DEFAULTS[type]);
  if(incoming&&typeof incoming==='object')incoming=refreshStoredDefaults(type,incoming);
  if(!incoming||typeof incoming!=='object')return clean;
  const matches=(v,model)=>Array.isArray(model)?Array.isArray(v)&&v.length===model.length&&v.every((item,i)=>matches(item,model[i])):
    typeof model==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===typeof model;
  for(const key of Object.keys(clean))if(matches(incoming[key],clean[key]))clean[key]=incoming[key];
  if(type==='cooking')clean.useResourceTiming=false;
  return refreshStoredDefaults(type,clean);
}
try{
  const saved=JSON.parse(localStorage.getItem('hatchdragons-planner-v1'));
  if(saved&&typeof saved==='object')for(const type of ['cooking','fishing'])if(saved[type])states[type]=mergeSettings(type,saved[type]);
}catch{}
try{
  const encoded=new URLSearchParams(location.hash.slice(1)).get('plan');
  if(encoded){
    if(encoded.length>30000)throw new Error('Shared settings are too large.');
    const bytes=Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const shared=JSON.parse(new TextDecoder().decode(bytes));
    if(['cooking','fishing'].includes(shared.type)&&shared.settings&&typeof shared.settings==='object'){
      eventType=shared.type;states[eventType]=mergeSettings(eventType,shared.settings);
    }
  }
}catch{showToast('Could not read that shared plan. Your saved settings are still available.');}
function get(path){return path.split('.').reduce((v,k)=>v?.[k],states[eventType]);}
function set(path,value){const keys=path.split('.');let o=states[eventType];for(const k of keys.slice(0,-1))o=o[k];o[keys.at(-1)]=value;}
function save(){try{localStorage.setItem('hatchdragons-planner-v1',JSON.stringify(states));}catch{}}
function input(path,label,{min=0,max=100000,step=1,hint='',scale=1}={}){
  const value=get(path),id=`f-${path.replaceAll('.','-')}`;
  return `<label class="field" for="${id}"><span class="field-label">${label}</span><input id="${id}" type="number" data-path="${path}" data-scale="${scale}" value="${value==null?'':esc(value*scale)}" min="${min}" max="${max}" step="${step}" required>${hint?`<span class="field-hint">${hint}</span>`:''}</label>`;
}
function select(path,label,options){return `<label class="field"><span class="field-label">${label}</span><select data-path="${path}" data-number="${typeof options[0][0]==='number'}">${options.map(([value,text])=>`<option value="${value}" ${get(path)===value?'selected':''}>${text}</option>`).join('')}</select></label>`;}
function check(path,label,hint=''){return `<label class="check-field"><input type="checkbox" data-path="${path}" ${get(path)?'checked':''}><span>${label}${hint?`<span class="helper">${hint}</span>`:''}</span></label>`;}
const conditional=(when,content)=>`<div class="conditional" data-when="${when}">${content}</div>`;
const section=(title,content,icon='✧')=>`<section class="form-section"><h3 class="section-caption"><span class="section-icon" aria-hidden="true">${icon}</span>${title}</h3>${content}</section>`;
const advanced=(title,content,open=false)=>`<details class="advanced" ${open?'open':''}><summary>${title}</summary><div class="advanced-body">${content}</div></details>`;
function vectorInputs(path,names,{label='Inventory',secondPath=null,secondLabel='',secondCheck=false,min=0,secondMin=0,max=10000,secondMax=10000,scale=1,secondScale=1,step=1}={}){
  const colors=eventType==='fishing'?['#eef1f6','#ef8d8d','#79aaf8','#e9cf75','#c5a2f3']:['#bba896','#d4bd8d','#d59b7b','#79b7c1','#c0869b'];
  return `<div class="compact-grid"><span class="column-title">${eventType==='fishing'?'Fish':'Ingredient'}</span><span class="column-title">${label}</span><span class="column-title">${secondLabel}</span></div>`+names.map((name,i)=>{
    const first=`<input type="number" aria-label="${esc(name+' '+label)}" data-path="${path}.${i}" data-scale="${scale}" min="${min}" max="${max}" step="${step}" value="${get(path)?.[i]==null?'':esc((['regularBonusIngredientCounts','remainingRegularBonusIngredientCounts'].includes(path)&&get(path)[i]<0?automaticBonusCount():get(path)[i])*scale)}" required>`;
    let second='';
    if(secondPath)second=secondCheck?`<span class="check-cell"><input type="checkbox" aria-label="${esc(name+' '+secondLabel)}" data-path="${secondPath}.${i}" ${get(secondPath)?.[i]?'checked':''}></span>`:`<input type="number" aria-label="${esc(name+' '+secondLabel)}" data-path="${secondPath}.${i}" data-scale="${secondScale}" min="${secondMin}" max="${secondMax}" step="${step}" value="${get(secondPath)?.[i]==null?'':esc(get(secondPath)[i]*secondScale)}" required>`;
    return `<div class="compact-grid"><span class="color-label"><span class="swatch" style="background:${colors[i]}" aria-hidden="true"></span>${name}</span>${first}${second||'<span></span>'}</div>`;
  }).join('');
}
function automaticBonusCount(){
  const c=states.cooking;
  const days=c.remainingEventMode?(c.useGameTime&&c.gameDeadline>0?Math.max(0,(c.gameDeadline-Date.now())/86400000):c.remainingDays):c.eventDays;
  return cookingBonusEstimate(c,days);
}
function refreshBonusInputs(){
  if(eventType!=='cooking')return;
  const output=$('#bonus-percentage-value');if(output)output.textContent=`${get('bonusPeriodUsePercentage')}%`;
  for(const path of ['regularBonusIngredientCounts','remainingRegularBonusIngredientCounts'])form.querySelectorAll(`[data-path^="${path}."]`).forEach(el=>{if(get(el.dataset.path)<0)el.value=automaticBonusCount();});
}
function renderForm(){
  const cooking=eventType==='cooking';
  document.documentElement.style.setProperty('--accent',cooking?'#f5b477':'#77d1e1');
  $('#event-kicker').textContent=cooking?'COOKING EVENT':'FISHING EVENT';
  const mode=`<div class="segmented" role="group" aria-label="Planning starting point">${[[false,'Full event'],[true,'Already started']].map(([v,label])=>`<label><input type="radio" name="planning-mode" data-path="remainingEventMode" data-boolean="${v}" ${get('remainingEventMode')===v?'checked':''}><span>${label}</span></label>`).join('')}</div>`;
  const goal=section('Your event',mode+`<div class="field-row">${select('desiredCompletions','Completions',Array.from({length:10},(_,i)=>[i+1,`${i+1} completion${i?'s':''}`]))}${input('dailyActions',cooking?'Collections & cooks / day':'Free spawn groups / day',{max:16,hint:cooking?'One basic bag + one free batch.':'Five fish per free group.'})}</div>`+
    input('pointCushion','Extra point cushion (optional)',{max:100000,hint:'Extra expected points above your completion goal. Leave at 0 for no cushion. This does not guarantee completion.'})+
    (cooking?conditional('remainingEventMode','<h3>Ingredients already in your inventory</h3><p class="helper">Enter your current ingredient counts. These are added to the bags you collect during the time left.</p>'+vectorInputs('currentIngredientInventory',INGREDIENTS,{label:'Owned'})):'')+
    conditional('remainingEventMode',
      conditional('useGameTime',select('gameDaysRemaining','Days left in event',[[-1,'Select days left…'],[6,'6 Days'],[5,'5 Days'],[4,'4 Days'],[3,'3 Days'],[2,'2 Days'],[1,'1 Day'],[0,'<1 day (game shows hours)']])+
        '<p class="helper">Enter the number of days left in the event as displayed in-game.</p><p class="helper">Select &lt;1 day when the game shows “x Hours.”</p><p class="helper" id="game-time-preview" role="status"></p>')+
      `<label class="check-field"><input type="checkbox" data-path="useGameTime" data-invert="true" ${get('useGameTime')?'':'checked'}><span>Enter time remaining manually</span></label>`+
      conditional('!useGameTime','<p class="helper">Use manual entry if the automatic time looks wrong. Decimals work: 2 days + 18 hours = 2.75.</p>'+
      input('remainingDays','Days remaining (manual)',{min:.001,max:30,step:'any'}))+
      `<div class="field-row">${input('currentRound','Current round',{min:1,max:10})}${input('currentReward','Last claimed reward',{max:16})}</div>`+
      input('pointsTowardsNextReward','Points toward next reward',{step:'any',hint:'Reward 0 means no rewards claimed in this round. Completions includes rounds already finished.'})));
  const owned=section('Resources you already have',`<div class="field-row">${input(cooking?'fancyBagsOwned':'fishHurriesOwned',cooking?'Fancy bags':'Fish hurries',{max:10000})}${input(cooking?'instantCooksOwned':'goldenHooksOwned',cooking?'Instant cooks':'Golden hooks',{max:10000})}</div>`, '◇');
  const timing=cooking?'':check('useResourceTiming','Plan fishing multiplier timing',
    'Off: show a linear daily pace. On: plan pond stacking and multiplier activation, with hurries and hooks used throughout the catching period.')+
    conditional('useResourceTiming',
      '<p class="helper">If you are buying a new multiplier, keep summoning fish and leave them in the pond until five days remain. Then activate the multiplier and catch the saved fish. If fewer than five days remain, activate it now.</p><p class="helper">Spread fish hurries and golden hooks across the catching period. You do not need to spend them all when the multiplier starts. Catch and trade while the multiplier is active to receive the extra points.</p><p class="helper">If your multiplier is already active, start using it now instead of waiting. With no multiplier, start catching now and spread resources across the remaining event.</p>'+
      conditional('remainingEventMode',input('currentPondFish','Uncaught fish already in the pond',{max:10000,hint:'Total fish waiting to be caught. Their colors use the usual spawn chances. Do not include caught fish.'})));
  const boost=section('Points multiplier',`<div class="toggle-card">${check('usePointsMultiplier','<strong>Use the 1.5× multiplier</strong>',`${integer(get('pointsMultiplierCostGems'))} gems · lasts ${num(get('pointsMultiplierDays'))} days`)}</div>`+
    conditional('usePointsMultiplier&remainingEventMode',check('multiplierAlreadyPurchased','I already purchased the multiplier','An active multiplier is not charged again.')+
      conditional('multiplierAlreadyPurchased',input('multiplierDaysRemaining','Multiplier days remaining',{max:30,step:'any',hint:'0 means it has expired.'})))+timing, '✦');
  let specific;
  if(cooking){
    specific=advanced('Cooking bonuses',
      '<h3>Regular cooking bonus allowance</h3><p class="helper">A batch means cooking 5 ingredients at once. 100% allows one full batch per ingredient bonus period. Lower the percentage if you expect to miss bonus periods. Raise it above 100% if you sometimes start a second batch during the same bonus period.</p>'+
      `<label class="field"><span class="field-label">Regular cooking bonus allowance: <output id="bonus-percentage-value">${get('bonusPeriodUsePercentage')}%</output></span><input type="range" data-path="bonusPeriodUsePercentage" min="0" max="200" step="1" value="${get('bonusPeriodUsePercentage')}"></label>`+
      '<p class="helper">The calculator fills in an allowance for each ingredient using one bonus period every 20 hours and the time remaining. These are maximum bonus allowances, limited by ingredient supply and shared regular cooking capacity. They are not guaranteed results. You can edit individual counts. Edited counts stay fixed when the slider or time changes.</p>'+
      conditional('!remainingEventMode',vectorInputs('regularBonusIngredientCounts',INGREDIENTS,{label:'Bonus ingredients',max:100000,step:'any',secondPath:'bonusEnabled',secondLabel:'Bonus on',secondCheck:true}))+
      conditional('remainingEventMode','<p class="helper">Count only future regular cooking during the time left.</p>'+vectorInputs('remainingRegularBonusIngredientCounts',INGREDIENTS,{label:'Bonus ingredients',max:100000,step:'any',secondPath:'bonusEnabled',secondLabel:'Bonus on',secondCheck:true}))+
      '<button type="button" id="reset-bonus-estimates">Reset to estimates</button><p class="helper">Cooking ingredients outside their bonus periods may leave too few for a full bonus batch. The calculator does not track this timing, so frequent partial bonus batches can make its resource estimate too low. Try to keep at least 10 of each ingredient in reserve, and avoid cooking parsnip, fish, or meat outside their bonus periods unless you have plenty to spare.</p>'+
      '<p class="helper">All instant cooks are assumed to be used during enabled ingredient bonus periods when matching ingredients are available. They add bonus cooking separately and are not included in these counts. With the multiplier enabled, all instant cooks are used before it expires.</p><p class="helper">Regular bonus cooking shares your existing free cooking capacity; these counts do not add extra cooks. Actual use is limited by the ingredients and cooking capacity available. All parsnip, fish, and meat are cooked.</p>')+
      advanced('Ingredient points & bag chances',
      '<h3>Points per ingredient</h3>'+vectorInputs('baseIngredientPoints',INGREDIENTS,{label:'Base',min:.001,max:100000,secondPath:'bonusPoints',secondLabel:'Bonus',secondMax:100000,step:'any'})+
      '<p class="helper">Bonus switches above still apply.</p><h3>Bag chances (%)</h3>'+
      vectorInputs('basicBagPercentages',INGREDIENTS,{label:'Basic %',max:100,secondPath:'fancyBagPercentages',secondLabel:'Fancy %',secondMax:100,step:'any'})+
      '<p class="helper">Chances are adjusted to total 100% to account for rounding.</p>')+
      advanced('Bag & cooking amounts',
      `<div class="field-row">${input('ingredientsPerBag','Ingredients per bag',{min:1,max:100})}${input('ingredientsPerCook','Ingredients per free cook',{min:1,max:100})}</div>`+
      input('ingredientsPerInstantCook','Ingredients per instant cook',{min:1,max:100}));
  }else{
    specific=advanced('Fish inventory & combos',
      '<p class="helper" style="margin-bottom:13px">Starting fish are already caught but untraded. Leftovers are fish you expect to be unable to trade at the deadline.</p>'+
      vectorInputs('currentFishInventory',COLORS,{label:'Owned',secondPath:'expectedLeftoverFish',secondLabel:'Left over'})+
      '<h3>Current combo counters</h3>'+vectorInputs('currentComboProgress',COLORS,{label:'Catches',max:999})+
      '<p class="helper">Each successful catch advances the counter by one, even though you receive two fish. Counters must be below their thresholds.</p>')+
      advanced('Golden hook preferences',select('maxHookPriorityLevel','Allowed hook colors',POLICIES.map((v,i)=>[i,v]))+
      check('allowGoldenHookPurchases','Allow buying golden hooks','The planner still prefers lower gem spending, then fewer hooks used.')+
      '<p class="helper">The search also tests every lower hook policy, including no hooks. Hooks earned from combos can be used in later combo generations.</p>')+
      advanced('Fish points & catch rates',vectorInputs('fishPointValues',COLORS,{label:'Points',secondPath:'catchRates',secondLabel:'Catch %',secondScale:100,secondMax:100,step:'any'})+
      '<h3>Spawn chances & combo thresholds</h3>'+vectorInputs('spawnPercentages',COLORS,{label:'Spawn %',max:100,secondPath:'comboThresholds',secondLabel:'Combo',secondMax:1000,step:'any'})+
      `<div class="field-row">${input('fishPerSpawn','Fish per group',{min:1,max:100})}${input('fishPerSuccessfulCatch','Fish per catch',{min:1,max:100})}</div>`+
      '<p class="helper">Spawn percentages are normalized to account for rounding. Catch rates apply without a golden hook.</p>')+
      advanced('Combo reward outcomes',
      [0,1,2].map((i)=>`<h3>Outcome ${i+1}</h3><div class="field-row">${input(`comboSpawnOutcomes.${i}`,'Fish spawned',{max:1000})}${input(`comboHookOutcomes.${i}`,'Hooks earned',{max:1000})}</div>${input(`comboOutcomeProbabilities.${i}`,'Chance %',{max:100,step:'any',scale:100})}`).join('')+
      '<p class="helper">The three chances must total 100%. Combo-spawned fish can trigger more combos.</p>');
  }
  const comparison=advanced('Compare daily activity',check('rangeMode','Compare a range of daily actions','Find out how playing more or less changes your resource budget.')+
    conditional('rangeMode',`<div class="field-row three">${input('rangeMin','From',{max:16})}${input('rangeMax','To',{max:16})}${input('rangeStep','Step',{min:1,max:16})}</div><p class="helper">Each row shows the resources and extra gems needed for that many daily actions.</p>`));
  const rules=advanced('Event length, gem costs & rewards',input('eventDays','Full event length (days)',{min:.01,max:30,step:'any'})+
    input('cooldownHours','Free action cooldown (hours)',{min:.1,max:24,step:'any'})+
    `<div class="field-row">${input(cooking?'gemsPerFancyBag':'gemsPerFishHurry',cooking?'Gems / fancy bag':'Gems / fish hurry',{min:.01,step:'any'})}${input(cooking?'gemsPerInstantCook':'gemsPerGoldenHook',cooking?'Gems / instant cook':'Gems / golden hook',{min:.01,step:'any'})}</div>`+
    `<div class="field-row">${input('pointsMultiplierCostGems','Multiplier gems',{step:'any'})}${input('pointsMultiplierDays','Multiplier days',{min:.01,max:30,step:'any'})}</div>`+
    '<p class="helper">Exact reward costs are shown below. Changes apply only to this event tab.</p>'+
    get('rewardPointCosts').map((_,r)=>`<h3>Round ${r+1} reward costs</h3><div class="reward-inputs">${get('rewardPointCosts')[r].map((v,i)=>`<input type="number" aria-label="Round ${r+1} reward ${i+1} points" data-path="rewardPointCosts.${r}.${i}" min="0.001" max="100000" step="any" value="${esc(v)}" required>`).join('')}</div>`).join(''));
  const strategy=advanced('Resource use strategy',select('resourceUseStrategy','Strategy',[
    ['lowestGemCost','Lowest gem cost'],['proportional','Proportional use'],['custom','Custom preference']])+
    '<p class="helper">By default, the calculator finds the lowest extra gem cost, then applies your resource preference among plans with that cost. Proportional use aims to preserve similar percentages of both starting supplies.</p>'+
    (cooking?check('useEqualAmounts','Use equal fancy bags and instant cooks','Available with Lowest gem cost. This requires equal item counts, not equal percentages. Equal counts may limit the available plans.'):'<p class="helper">For hooks, percentages use the net reduction after combo rewards.</p>')+
    `<div data-custom-preference><label class="field" for="resource-preference"><span class="field-label">Resource preference: <output id="preference-value"></output></span><input id="resource-preference" type="range" data-path="resourcePreference" min="-100" max="100" step="1" value="${get('resourcePreference')}"></label><div class="preference-labels"><span>${cooking?'Fancy bags':'Fish hurries'}</span><span>Balanced</span><span>${cooking?'Instant cooks':'Golden hooks'}</span></div><p class="helper">Move toward the resource you want to use more. The middle matches proportional use.</p></div>`);

  form.innerHTML=goal+owned+boost+strategy+specific+comparison+rules;
  updateConditional();
  refreshBonusInputs();
  $('#reset-bonus-estimates')?.addEventListener('click',()=>{set(get('remainingEventMode')?'remainingRegularBonusIngredientCounts':'regularBonusIngredientCounts',[-1,-1,-1,-1,-1]);save();refreshBonusInputs();markStale();});
}
function updateConditional(){form.querySelectorAll('[data-when]').forEach(el=>{
  el.hidden=!el.dataset.when.split('&').every(term=>term.startsWith('!')?!get(term.slice(1)):!!get(term));
});
  const manual=form.querySelector('[data-path="remainingDays"]');if(manual)manual.disabled=!!get('useGameTime');
  updateGameTimePreview();
  const custom=form.querySelector('[data-custom-preference]');if(custom)custom.hidden=get('resourceUseStrategy')!=='custom';
  const value=$('#preference-value');if(value)value.textContent=Number(get('resourcePreference'))===0?'Balanced':`${Math.abs(get('resourcePreference'))}% toward ${get('resourcePreference')<0?(eventType==='cooking'?'fancy bags':'fish hurries'):(eventType==='cooking'?'instant cooks':'golden hooks')}`;
  const equal=form.querySelector('[data-path="useEqualAmounts"]');if(equal)equal.disabled=get('resourceUseStrategy')!=='lowestGemCost';
}
function updateGameTimePreview(){
  const preview=$('#game-time-preview');if(!preview||!get('useGameTime'))return;
  if(get('gameDaysRemaining')===-1){preview.textContent='Select the days left as displayed in-game.';return;}
  if(!get('gameDeadline')){set('gameDeadline',inferEventDeadline(get('gameDaysRemaining')));save();}
  const ms=get('gameDeadline')-Date.now();
  if(ms<=0){preview.textContent='This end time has passed. Select the current in-game days again or use manual entry.';return;}
  const seconds=Math.floor(ms/1000),days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60);
  const end=new Date(get('gameDeadline'));
  const endTime=end.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  preview.innerHTML=`Time left: ${days}d ${hours}h ${minutes}m ${seconds%60}s.<br>Ends ${esc(end.toLocaleDateString())}, <span style="white-space:nowrap">${esc(endTime)}.</span>`;
}
setInterval(updateGameTimePreview,1000);
form.addEventListener('input',e=>{
  const el=e.target;if(!el.dataset.path)return;
  if(el.type==='radio'&&!el.checked)return;
  const value=el.dataset.boolean!==undefined?el.dataset.boolean==='true':el.type==='checkbox'?(el.dataset.invert==='true'?!el.checked:el.checked):(el.type==='number'||el.type==='range')?el.valueAsNumber/(Number(el.dataset.scale)||1):el.dataset.number==='true'?Number(el.value):el.value;
  set(el.dataset.path,value);
  if((el.dataset.path==='useGameTime'&&value)||el.dataset.path==='gameDaysRemaining'){
    set('gameDeadline',get('gameDaysRemaining')===-1?0:inferEventDeadline(get('gameDaysRemaining')));
  }
  if(el.dataset.path==='resourceUseStrategy'&&value!=='lowestGemCost'&&eventType==='cooking'){set('useEqualAmounts',false);const equal=form.querySelector('[data-path="useEqualAmounts"]');if(equal)equal.checked=false;}save();updateConditional();refreshBonusInputs();markStale();
});
form.addEventListener('change',e=>{if(e.target.tagName==='SELECT')e.target.dispatchEvent(new Event('input',{bubbles:true}));});
function markStale(){if(cache[eventType]){$('#result-state').textContent='Settings changed. Calculate to update';$('#result-state').classList.add('stale');const banner=$('#results-stale');if(banner)banner.hidden=false;$('#export-button').disabled=true;}}
function stopComparison(){if(comparisonJob){comparisonJob.task.terminate();comparisonJob.scenario.comparisonLoading=false;comparisonJob=null;}}
function stopJob(){stopComparison();if(worker)worker.terminate();worker=null;jobType=null;$('#busy-panel').hidden=true;$('#calculate-button').innerHTML='Calculate my plan <span aria-hidden="true">✦</span>';}
function runCalculation(e){
  e?.preventDefault();if(worker){stopJob();markStale();return;}
  const invalid=[...form.querySelectorAll('input,select')].find(el=>!el.disabled&&!el.closest('[hidden]')&&!el.checkValidity());
  if(invalid){let parent=invalid.parentElement;while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}invalid.reportValidity();return;}
  $('#export-button').disabled=true;$('#error-message').hidden=true;$('#busy-panel').hidden=false;$('#busy-message').textContent='Preparing calculation…';
  $('#calculate-button').textContent='Stop calculation';$('#result-state').textContent='Calculating your plan…';$('#result-state').classList.remove('stale');
  const type=eventType,signature=JSON.stringify(states[type]);jobType=type;
  try{worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});}catch(error){showError('Open the calculator through a website or local preview server. Browser workers do not run by double-clicking this HTML file.');stopJob();return;}
  worker.onmessage=({data})=>{
    if(data.progress){$('#busy-message').textContent=data.progress.message;return;}
    stopJob();
    if(data.error){showError(data.error);return;}
    cache[type]=data.result;signatures[type]=signature;
    activeScenario=Math.max(0,data.result.scenarios.findIndex(s=>s.config.dailyActions===JSON.parse(signature).dailyActions));
    $('#export-button').disabled=false;renderResults();
    if(signature!==JSON.stringify(states[type]))markStale();
  };
  worker.onerror=()=>{stopJob();showError('The calculation could not start. Check that all website files were uploaded, then reload and try again.');};
  worker.postMessage({type,settings:clone(states[type])});
}
form.addEventListener('submit',runCalculation);
function showError(message){$('#error-message').textContent=message;$('#error-message').hidden=false;$('#result-state').textContent='Please check your settings';}
function showToast(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>{$('#toast').hidden=true;},4500);}
function switchEvent(type){
  if(type===eventType&&form.children.length)return;
  if(worker)stopJob();stopComparison();eventType=type;
  activeScenario=Math.max(0,cache[type]?.scenarios.findIndex(s=>s.config.dailyActions===states[type].dailyActions)??0);
  $('#error-message').hidden=true;
  document.querySelectorAll('[data-event]').forEach(button=>{const active=button.dataset.event===type;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
  $('#calculator-panel').setAttribute('aria-labelledby',`tab-${type}`);
  renderForm();
  if(cache[type]){loadSelectedMultiplierComparison();renderResults();if(signatures[type]!==JSON.stringify(states[type]))markStale();}
  else{$('#results').innerHTML='<div class="empty-state"><span class="empty-symbol" aria-hidden="true">✦</span><h2>Let’s plan your event.</h2><p>Calculate your settings to see resources, gem costs, and reward targets.</p></div>';runCalculation();}
}
document.querySelectorAll('[data-event]').forEach(button=>{
  button.addEventListener('click',()=>switchEvent(button.dataset.event));
  button.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const type=eventType==='cooking'?'fishing':'cooking';switchEvent(type);$(`#tab-${type}`).focus();}});
});
$('#reset-button').addEventListener('click',()=>{stopJob();states[eventType]=clone(DEFAULTS[eventType]);save();renderForm();markStale();showToast(`${eventType==='cooking'?'Cooking':'Fishing'} defaults restored. Calculate to update your plan.`);});

function table(headers,rows,{rowClass=()=>'',empty='No rows to show.'}={}){
  return `<div class="table-scroll"><table><thead><tr>${headers.map((h,i)=>`<th scope="col" class="${i?'number':''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map((row,i)=>`<tr class="${rowClass(i)}">${row.map((v,j)=>`<td class="${j?'number':''}">${v}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}">${empty}</td></tr>`}</tbody></table></div>`;
}
function block(title,subtitle,body,tag=''){return `<section class="result-block"><div class="block-head"><div><h2>${title}</h2>${subtitle?`<p>${subtitle}</p>`:''}</div>${tag?`<span class="tag">${tag}</span>`:''}</div>${body}</section>`;}
function chart(points,y,label,best){
  if(!points.length)return '';
  const width=640,height=220,left=60,right=23,top=15,bottom=43;
  let xmin=Math.min(...points.map(p=>p.a)),xmax=Math.max(...points.map(p=>p.a));if(xmin===xmax){xmin=Math.max(0,xmin-1);xmax=xmin+2;}
  let ymax=Math.max(...points.map(p=>p[y]),best[y],1)*1.08;
  const x=n=>left+(n-xmin)/(xmax-xmin)*(width-left-right),yp=n=>height-bottom-n/ymax*(height-top-bottom);
  const fmt=n=>n>=1000?`${num(n/1000,1)}k`:num(n,1);
  let grid='';for(let i=0;i<=4;i++){const v=ymax*i/4;grid+=`<line x1="${left}" y1="${yp(v)}" x2="${width-right}" y2="${yp(v)}" stroke="#344153" stroke-width="1"/><text x="${left-10}" y="${yp(v)+4}" text-anchor="end" fill="#a7b4c6" font-size="12">${fmt(v)}</text>`;}
  for(let i=0;i<=4;i++){const v=xmin+(xmax-xmin)*i/4;grid+=`<text x="${x(v)}" y="${height-bottom+23}" text-anchor="middle" fill="#a7b4c6" font-size="12">${num(v,0)}</text>`;}
  const path=points.map((p,i)=>`${i?'L':'M'}${x(p.a)},${yp(p[y])}`).join(' ');
  const xLabel=eventType==='cooking'?'Fancy bags used':'Fish hurries used';
  return `<div class="chart-wrap"><p class="chart-title">${label}</p><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)} against ${xLabel.toLowerCase()}. The table below contains all values.">${grid}<path d="${path}" fill="none" stroke="#bea6ff" stroke-width="2"/>${points.map(p=>`<circle class="chart-point" cx="${x(p.a)}" cy="${yp(p[y])}" r="4" fill="#bea6ff" tabindex="0" data-tip="${esc(`${num(p.a)} ${xLabel.toLowerCase().split(' used')[0]}, ${num(p[y])} ${label.toLowerCase()}`)}"><title>${num(p.a)}: ${num(p[y])}</title></circle>`).join('')}<circle cx="${x(best.a)}" cy="${yp(best[y])}" r="7" fill="#f5b477" stroke="#171f2b" stroke-width="2"><title>Recommended: ${num(best.a)}, ${num(best[y])}</title></circle><text x="${(width+left-right)/2}" y="${height-4}" text-anchor="middle" fill="#a7b4c6" font-size="12">${xLabel}</text></svg><div class="chart-tooltip" hidden></div></div>`;
}
function progressPlot(s){
  const c=s.config,p=s.best,rows=s.progress;
  const W=820,H=380,L=68,R=155,T=24,B=65;
  const max=Math.max(c.planningTarget,...rows.map(d=>d.points),1)*1.05;
  const x=d=>L+d/c.days*(W-L-R),y=v=>H-B-v/max*(H-T-B);
  let grid='';
  for(let i=0;i<=4;i++){const v=max*i/4;grid+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="#303b4b"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end" fill="#a7b4c6" font-size="12">${num(v,0)}</text>`;}
  for(let i=0;i<=Math.min(7,Math.ceil(c.days));i++){const d=c.days*i/Math.min(7,Math.ceil(c.days));grid+=`<text x="${x(d)}" y="${H-B+22}" text-anchor="middle" fill="#a7b4c6" font-size="11">${num(d,1)}d / ${num(d*24,1)}h</text>`;}
  const thresholds=[];let total=0;
  c.rewardPointCosts.slice(0,c.desiredCompletions).flat().forEach((cost,i)=>{total+=cost;thresholds.push(total);if((i+1)%16===0||(c.desiredCompletions<=3&&(i+1)%4===0))grid+=`<line x1="${W-R-8}" x2="${W-R+5}" y1="${y(total)}" y2="${y(total)}" stroke="${(i+1)%16===0?'#9bddb4':'#526079'}"/><text x="${W-R+10}" y="${y(total)+4}" fill="${(i+1)%16===0?'#9bddb4':'#a7b4c6'}" font-size="11">${(i+1)%16===0?`Completion ${(i+1)/16}`:`R${Math.floor(i/16)+1} · Reward ${(i%16)+1}`}</text>`;});
  if(c.appliedPointCushion>0)grid+=`<line x1="${L}" x2="${W-R}" y1="${y(c.planningTarget)}" y2="${y(c.planningTarget)}" stroke="#f5b477" stroke-dasharray="5 4"/>`;
  const line=rows.map((d,i)=>`${i?'L':'M'}${x(d.day)},${y(d.points)}`).join(' ');
  return `<div class="chart-area"><p class="plot-start"><strong>Start: ${num(c.startPoints)} points</strong> · Round ${c.remainingEventMode?c.currentRound:1}, reward ${c.remainingEventMode?c.currentReward:0} claimed</p><div class="chart-wrap"><p class="chart-title">Cumulative event points · reward and completion milestones</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative points over elapsed days and hours, with reward and completion milestones. The daily schedule lists checkpoints.">${grid}<path d="${line}" fill="none" stroke="#bea6ff" stroke-width="3"/><circle cx="${x(0)}" cy="${y(c.startPoints)}" r="6" fill="#f5b477" stroke="#171f2b" stroke-width="2"><title>Start: ${num(c.startPoints)} points</title></circle>${rows.map(d=>{const claimed=thresholds.filter(t=>t<=d.points+1e-8).length;const tip=`${num(d.day,2)} days (${num(d.day*24,2)} hours): ${num(d.points)} points; ${Math.floor(claimed/16)} completions, ${claimed%16} rewards into the next round`;return `<circle class="chart-point" cx="${x(d.day)}" cy="${y(d.points)}" r="4" fill="#bea6ff" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title></circle>`;}).join('')}<text x="${(L+W-R)/2}" y="${H-12}" text-anchor="middle" fill="#a7b4c6" font-size="12">Elapsed time${c.remainingEventMode?' since this plan starts':''}</text></svg><div class="chart-tooltip" hidden></div></div></div>`;
}
function timingAdvice(s){
  const c=s.config,p=s.best,cooking=s.type==='cooking';
  if(!c.useResourceTiming)return '';
  const lines=[];
  if(cooking){
    if(c.usePointsMultiplier)lines.push(c.multiplierAlreadyPurchased&&c.remainingEventMode?`Use the active multiplier now; ${num(c.boostDays)} days remain on it.`:`Activate the multiplier at the start of this plan. It covers the first ${num(c.boostDays)} days.`);
    lines.push(`Open ${integer(p.a)} fancy bags early and use ${integer(p.b)} instant cooks on available ingredients.`);
    if(c.bonusEnabled.some(Boolean)&&p.b)lines.push('Save the relevant ingredients for their bonus windows, then instant cook them. The initial jump groups these early cooks together; it is not an exact bonus-window timetable.');
    lines.push('Keep collecting basic bags and using free cooks.'+(c.usePointsMultiplier?' Later points return to 1× after the multiplier expires.':''));
  }else{
    const wait=fishingBoostStart(c);
    if(c.usePointsMultiplier&&wait>0)lines.push(`For the first ${num(wait)} days (${num(wait*24)} hours), keep summoning free fish but leave them in the pond. Do not activate the multiplier yet.`);
    if(c.usePointsMultiplier)lines.push(c.multiplierAlreadyPurchased?'Your multiplier is already active. Start catching and trading now.':`Activate the multiplier ${wait?`after ${num(wait)} days, with ${num(c.boostDays)} days left`:'now'}, then catch and trade the saved fish.`);
    lines.push(`Spread ${integer(p.a)} fish hurries across ${c.usePointsMultiplier?'the active multiplier window':'the remaining event'}, using each just after a free spawn. There is no need to spend them all at once.`);
    lines.push(`Use about ${num(p.b,1)} golden hooks as you catch fish throughout that period; priority: ${p.policy}. Some hooks are reserved for later catches.`);
    lines.push('Continue summoning, catching, and trading fish'+(c.usePointsMultiplier?' during the active window.':'.')+' The initial jump shows saved pond fish and their combo chains. Hurries and later catches are spread across the rest of the curve.');
    if(c.remainingEventMode)lines.push('The plan includes only the uncaught fish you entered as already in the pond.');
  }
  return block('How to follow this plan','Suggested timing for the advanced plan.',`<div class="advanced-body"><ul class="timing-advice">${lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul></div>`);
}
function loadSelectedMultiplierComparison(){
  if(eventType!=='fishing')return;
  const type=eventType,all=cache[type],s=all?.scenarios[activeScenario];
  if(comparisonJob?.scenario!==s)stopComparison();
  if(!s||!s.config.remainingTarget||s.multiplierComparison||s.comparisonLoading)return;
  s.comparisonLoading=true;
  const task=new Worker('./worker.mjs',{type:'module'});
  comparisonJob={task,scenario:s};
  const finish=()=>{task.terminate();s.comparisonLoading=false;if(comparisonJob?.task===task)comparisonJob=null;};
  task.onmessage=({data})=>{
    if(data.progress)return;
    finish();
    if(data.result)s.multiplierComparison=data.result.scenarios[0].multiplierComparison;
    else s.comparisonError=data.error||'Could not compare multiplier costs.';
    if(cache[type]===all&&eventType===type){renderResults();if(signatures[type]!==JSON.stringify(states[type]))markStale();}
  };
  task.onerror=()=>{finish();s.comparisonError='Could not compare multiplier costs.';if(cache[type]===all&&eventType===type)renderResults();};
  task.postMessage({type,settings:{...clone(s.config),rangeMode:false}});
}
function renderResults(){
  const all=cache[eventType];if(!all)return;
  const s=all.scenarios[activeScenario],c=s.config,p=s.best,cooking=eventType==='cooking';
  $('#export-button').disabled=false;
  $('#result-state').classList.remove('stale');$('#result-state').textContent=`${cooking?'Cooking':'Fishing'} plan · ${num(c.days)} days · ${integer(c.dailyActions)} actions/day`;
  let html='<div class="result-stale" id="results-stale" role="status" hidden><div><strong>Settings changed. calculate again.</strong><p>The recommendation below uses your previous settings.</p></div><button class="quiet-button" id="refresh-results" type="button">Calculate again</button></div>';
  if(all.scenarios.length>1)html+=`<label class="scenario-select">Explore a daily activity scenario<select id="scenario-select">${all.scenarios.map((r,i)=>`<option value="${i}" ${i===activeScenario?'selected':''}>${r.config.dailyActions} actions / day</option>`).join('')}</select></label>`;
  const done=c.remainingTarget===0;
  const hookColors=!cooking&&!done&&p.b>1e-8?s.details.slice(5-p.level).toReversed():[];
  const hookGuide=hookColors.length?`<div class="hook-use-guide"><p><strong>With plenty of hooks:</strong> Hook ${hookColors.map(d=>esc(d.name.toLowerCase())).join(', then ')}. Use the counts above as approximate targets. You may only need hooks for some fish of the lowest-priority color.</p><p><strong>With limited hooks:</strong> Follow the same priority whenever hooks are available, including new hooks earned through combos. For example, 43% purple means the plan expects enough hooks for about 43% of all purple fish over ${c.remainingEventMode?'the rest of your event':'the entire event'}. It does not mean you should skip purple fish while you have hooks available.</p><p>These percentages describe fish receiving golden hooks, not catch rates. Fish attempted without a hook use their normal catch rates.</p></div>`:'';
  html+=`<div class="summary-card"><div class="summary-top"><div><div class="summary-title">${done?'TARGET ALREADY REACHED':'YOUR RECOMMENDED PLAN'}</div><h2>${done?'You’ve earned your target.':`Use ${integer(p.a)} ${cooking?'fancy bags':'fish hurries'} + ${num(p.b)} ${cooking?'instant cooks':'golden hooks'}`}</h2><p>${done?'No additional resources or gems are needed.':`The lowest additional gem cost among the modeled resource combinations.${cooking?` Instant cooks are assumed to be used during enabled ingredient bonuses whenever matching ingredients are available.${c.usePointsMultiplier?' All instant cooks are assumed to be used before the 1.5× multiplier expires.':''}`:` These are the total resources to use, not the amounts to buy. Golden hooks include expected combo rewards. Hook policy: ${esc(p.policy)}.`}`}</p></div><span class="estimate-badge">${done?'Complete':'Expected-value estimate'}</span></div><div class="summary-bottom"><span>Goal <strong>${c.desiredCompletions} completions</strong></span>${c.remainingEventMode?`<span>Current points <strong>${num(c.startPoints)} pts</strong></span>`:''}<span>Still needed <strong>${num(c.completionPointsNeeded)} pts</strong></span>${c.appliedPointCushion?`<span>Point cushion <strong>${num(c.appliedPointCushion)} pts</strong></span>`:''}<span>Expected final total <strong>${num(c.startPoints+p.score)} pts</strong></span></div></div>`;
  html+=`<div class="metric-grid"><div class="metric-card"><div class="metric-label">${cooking?'Fancy bags':'Fish hurries'} to buy</div><div class="metric-value">${integer(p.buyA)}</div><div class="metric-foot">${num(p.buyA*(cooking?c.gemsPerFancyBag:c.gemsPerFishHurry))} gems · ${cooking?c.fancyBagsOwned:c.fishHurriesOwned} owned</div></div><div class="metric-card"><div class="metric-label">${cooking?'Instant cooks':'Golden hooks'} to buy</div><div class="metric-value">${integer(p.buyB)}</div><div class="metric-foot">${num(p.buyB*(cooking?c.gemsPerInstantCook:c.gemsPerGoldenHook))} gems · ${cooking?c.instantCooksOwned:c.goldenHooksOwned} owned</div></div><div class="metric-card gem-card"><div class="metric-label">Additional gems needed</div><div class="metric-value">${num(p.totalGems)}</div><div class="metric-foot">${num(p.resourceGems)} resources + ${num(p.multiplierGems)} multiplier</div></div></div>`;
  if(!done){
    const surplus=Math.max(0,c.startPoints+p.score-c.totalTarget),small=surplus<Math.max(1,c.completionPointsNeeded*.01);
    html+=`<div class="${small?'warn-note':'surplus-note'}"><strong>Expected surplus: ${num(surplus,1)} points above your completion goal.</strong> ${small?'This is a small margin. under 1% of the points still needed. Consider adding a point cushion.':'Random drops and play timing can still change the result.'}${c.appliedPointCushion?` Your requested cushion is ${num(c.appliedPointCushion)} points.`:''} This is an estimate, not a guarantee.</div>`;
  }
  if(!done){
    const scheduleBody=`<div class="schedule-list">${s.schedule.map(d=>`<div class="schedule-row"><div class="schedule-time"><strong>${d.deadline?'Deadline':`Day ${d.day}`}</strong>${num(d.hours)} hours</div><div><div class="schedule-reward">${d.reward?`${ordinal(d.reward)} reward · Round ${d.round}`:'Before the first reward'}</div>${d.nextReward?`<span class="schedule-progress">${num(d.progress,1)}% toward the ${ordinal(d.nextReward)} reward</span>`:'<span class="schedule-progress">Final completion earned</span>'}${d.completions.map(n=>`<span class="milestone">Completion ${n}</span>`).join(' ')}</div><div class="schedule-total"><strong>${num(d.cumulative)}</strong>total points</div></div>`).join('')}</div>`;
    html+=block('Your reward schedule',c.remainingEventMode?`Current points: ${num(c.startPoints)} pts. Checkpoints for the rest of your event, including the final partial day.`:c.useResourceTiming?'Expected checkpoints for the selected timing plan.':'A daily pace toward your chosen completion target.',scheduleBody+`<p class="block-note">${c.useResourceTiming?'These checkpoints follow the advanced timing plan.':'These are steady point targets.'} Exact login and bonus-window times are not modeled.</p>`,`${num(c.days*24)} HOURS`);
  }
  if(s.multiplierComparison){
    const comparison=s.multiplierComparison,withBoost=comparison.with,without=comparison.without;
    const rows=[['Without multiplier',without],['With multiplier',withBoost]];
    let note='';
    if(withBoost?.available&&without?.available){const difference=without.totalGems-withBoost.totalGems;note=difference>0?`The multiplier needs ${num(difference)} fewer additional gems, including its purchase price.`:difference<0?`Skipping the multiplier needs ${num(-difference)} fewer additional gems.`:'Both options need the same additional gems.';}
    html+=block('Multiplier cost comparison','Same goal, cushion, inventory, activity, and resource strategy.',table(['Option',cooking?'Fancy bags':'Fish hurries',cooking?'Instants':'Hooks used','Resource gems','Multiplier gems','Total gems'],rows.map(([label,plan])=>plan?.available?[label,num(plan.a),num(plan.b),num(plan.resourceGems),num(plan.multiplierGems),num(plan.totalGems)]:[label,'Unavailable','N/A','N/A','N/A','N/A']))+`<p class="block-note" style="padding-top:12px">${esc(note)}${rows.filter(([,plan])=>!plan?.available).map(([label,plan])=>` ${esc(label)}: ${esc(plan?.reason??'No feasible plan.')}`).join('')}${c.multiplierAlreadyPurchased&&withBoost?.available&&withBoost.multiplierGems===0?' An already purchased multiplier is not charged again; this compares future spending.':''}</p>`);
  }
  if(!cooking&&!done&&!s.multiplierComparison)html+=block('Multiplier cost comparison',s.comparisonError||'Comparing multiplier costs for this activity level…','<p class="block-note">Your recommended plan and daily activity results are ready.</p>');
  if(s.preferenceNotes?.length){html+=block('Why this resource mix?','What limits a closer match.',`<div class="advanced-body"><ul class="timing-advice">${s.preferenceNotes.map(note=>`<li>${esc(note)}</li>`).join('')}</ul></div>`);}
  if(!done){
    const ownedA=cooking?c.fancyBagsOwned:c.fishHurriesOwned,ownedB=cooking?c.instantCooksOwned:c.goldenHooksOwned;
    const leftA=Math.max(0,ownedA+p.buyA-p.a),leftB=Math.max(0,ownedB+p.buyB+(cooking?0:p.result.hooksEarned)-p.b);
    html+=block('Resource use',`${{lowestGemCost:'Lowest gem cost',proportional:'Proportional use',custom:'Custom preference'}[c.resourceUseStrategy]}${c.resourceUseStrategy==='custom'?` · ${c.resourcePreference}`:''}. Additional gems are minimized first.`,table(['Resource','Starting stock','Used','Left over','Starting stock depleted'],[
      [cooking?'Fancy bags':'Fish hurries',num(ownedA),num(p.a),num(leftA),ownedA?`${num(100*p.stockA,1)}%`:'N/A'],
      [cooking?'Instant cooks':'Golden hooks',num(ownedB),num(p.b),num(leftB),ownedB?`${num(100*p.stockB,1)}%`:'N/A']])+`<p class="block-note">Resources earned from event rewards aren’t included.${cooking?'':' Expected golden hooks earned through combos are included.'}</p>`);
  }
  if(hookColors.length){
    html+=block('Golden hook use',`Expected golden hook use by color for ${c.remainingEventMode?'the rest of your event':'the entire event'}. Includes hooks earned through combos.`,table(['Fish color','Expected hooks used','Expected fish hooked'],hookColors.map(d=>[esc(d.name),num(d.hooked,1),`${num(d.spawned>0?100*d.hooked/d.spawned:0,0)}%`]))+hookGuide);
  }
  if(!cooking&&!done){
    if(s.details.some(d=>d.shortfall>1e-8))html+='<p class="warn-note">Some expected leftover reserves exceed the available fish. Those fish types contribute no trade points until their reserve is covered.</p>';
  }
  if(!done){
    html+=block('Your progress over time',c.useResourceTiming?(cooking?'Early cooking resources create the initial rise. Regular cooking is smoothed between checkpoints.':'Saved pond fish create the initial rise. Hurries, hooks, and later catches are spread across the catching period.'):'A linear pace toward your completion goal.',progressPlot(s));
    html+=timingAdvice(s);

  }
  if(c.usePointsMultiplier&&!done){const start=cooking?0:fishingBoostStart(c);html+=block('The multiplier window',`Active from day ${num(start)} to day ${num(start+c.boostDays)} of this plan.`, `<div class="phase-grid"><div class="phase-card">During multiplier · 1.5×<strong>${num(p.earlyPoints)} pts</strong></div><div class="phase-card">Outside multiplier · 1×<strong>${num(p.latePoints)} pts</strong></div></div>`);}

  if(s.tradeoffs.length){
    const graphs=chart(s.tradeoffs,'b',cooking?'Instant cooks used':'Expected golden hooks used',p)+chart(s.tradeoffs,'totalGems','Additional gems needed',p);
    html+=block('Find your resource balance','Explore the combinations. The highlighted point is your recommendation.',`<div class="chart-area">${graphs}</div><div class="chart-legend"><span><span class="legend-mark"></span>Modeled combinations</span><span><span class="legend-mark recommended"></span>Recommended</span></div><details class="details-toggle"><summary>View the trade-off table</summary>${table([cooking?'Fancy bags':'Fish hurries',cooking?'Instant cooks':'Hooks used','Expected points','Extra gems'],s.tradeoffs.map(t=>[num(t.a),num(t.b),num(t.score),num(t.totalGems)]),{rowClass:i=>s.tradeoffs[i].a===p.a&&Math.abs(s.tradeoffs[i].b-p.b)<1e-7?'recommended':''})}</details>`);
  }
  if(all.scenarios.length>1){html+=block('Daily activity comparison','Each row uses the same inventory and target.',table(['Actions / day',cooking?'Fancy bags used':'Fish hurries used',cooking?'Instant cooks used':'Golden hooks used',cooking?'Fancy bags to buy':'Fish hurries to buy',cooking?'Instant cooks to buy':'Golden hooks to buy','Extra gems'],all.scenarios.map(r=>[num(r.config.dailyActions),num(r.best.a),num(r.best.b),num(r.best.buyA),num(r.best.buyB),num(r.best.totalGems)]),{rowClass:i=>i===activeScenario?'recommended':''})+`<p class="block-note" style="padding-top:12px">Each row shows the resources and extra gems needed for that many daily actions.</p>`);}
  if(s.details.length){
    const headers=cooking?['Ingredient','Available','Used','With bonus','Without bonus','Left over','Points']:['Fish color','Catches','Fish received','Hooks used','Combos','Traded fish','Left over','Points'];
    const rows=s.details.map(d=>cooking?[esc(d.name),num(d.collected),num(d.used),num(d.bonusCooked),num(d.normalCooked),num(d.leftover),num(d.points)]:[esc(d.name),num(d.catches),num(d.received),num(d.hooked),num(d.combos),num(d.traded),num(d.leftover),num(d.points)]);
    html+=`<section class="result-block"><details class="details-toggle"><summary><div>${cooking?'Ingredient':'Fish & combo'} breakdown<small>Expected counts over the ${num(c.days)}-day planning period</small></div></summary>${table(headers,rows)}<p class="block-note" style="padding-top:14px">${cooking?'Available includes current inventory and future bags. All meat, fish, and parsnip are cooked.':'Each successful catch gives two inventory fish by default. Combo counters advance once per successful catch.'} Decimals represent model estimates.</p></details></section>`;
    const extraHeaders=cooking?['Ingredient','Starting','From basic','From fancy','Free bonus','Instant bonus','Cooked at 1.5×','Base pts','Bonus pts','Multiplier pts']:['Fish color','Spawned','Starting fish','Ending combo','Reserve shortfall','Point value'];
    const extraRows=s.details.map(d=>cooking?[esc(d.name),num(d.starting),num(d.fromBasic),num(d.fromFancy),num(d.freeBonus),num(d.instantBonus),num(d.boostedUsed),num(d.baseEarned),num(d.bonusEarned),num(d.multiplierExtra)]:[esc(d.name),num(d.spawned),num(d.starting),num(d.comboProgress),num(d.shortfall),num(d.pointsPerFish)]);
    html+=`<section class="result-block"><details class="details-toggle"><summary>Detailed accounting</summary>${table(extraHeaders,extraRows)}</details></section>`;
  }
  if(cooking&&s.bagAverages){html+=`<section class="result-block"><details class="details-toggle"><summary><div>Average bag points<small>Base points at 1×, excluding limited bonuses</small></div></summary>${table(['Bag','Per ingredient',`${c.ingredientsPerBag} items`,`One batch`],s.bagAverages.map(b=>[b.name,num(b.one),num(b.six),num(b.five)]))}</details></section>`;}
  if(!cooking&&s.policySummary?.length){html+=`<section class="result-block"><details class="details-toggle"><summary>Compare golden hook policies</summary>${table(['Allowed hook colors','Hurries','Hooks used','Hooks to buy','Extra gems'],s.policySummary.map(t=>[esc(t.policy),num(t.a),num(t.b),num(t.buyB),num(t.totalGems)]))}<p class="block-note" style="padding-top:13px">Best tested plan per policy, within the no-hook spending ceiling.</p></details></section>`;}
  html+=`<section class="result-block"><details class="details-toggle"><summary>What this assumes</summary><div class="advanced-body">${assumptions(eventType)}</div></details></section>`;
  $('#results').innerHTML=html;
  $('#refresh-results')?.addEventListener('click',()=>{if(worker)stopJob();runCalculation();});
  $('#scenario-select')?.addEventListener('change',e=>{activeScenario=Number(e.target.value);loadSelectedMultiplierComparison();renderResults();if(signatures[eventType]!==JSON.stringify(states[eventType]))markStale();});
  attachTooltips();
}
function assumptions(type){return type==='cooking'?`<p class="helper">All six ingredients from each bag are kept. The calculator uses higher-point ingredients first and saves some for bonuses. If the multiplier is enabled, fancy bags and instant cooks are used before it expires.</p>`:`<p class="helper">Each catch gives two fish. The calculator includes combo rewards and uses golden hooks on higher-value fish first. Fish entered as leftovers don’t count toward your points.</p>`;}
function attachTooltips(){document.querySelectorAll('.chart-point').forEach(point=>{
  const wrap=point.closest('.chart-wrap'),tip=wrap.querySelector('.chart-tooltip');
  const show=()=>{tip.textContent=point.dataset.tip;tip.hidden=false;const a=point.getBoundingClientRect(),b=wrap.getBoundingClientRect();tip.style.left=`${Math.min(Math.max(0,a.left-b.left-90),Math.max(0,b.width-230))}px`;tip.style.top=`${Math.max(0,a.top-b.top-44)}px`;};
  point.addEventListener('pointerenter',show);point.addEventListener('focus',show);
  point.addEventListener('pointerleave',()=>tip.hidden=true);point.addEventListener('blur',()=>tip.hidden=true);
});}
$('#share-button').addEventListener('click',async()=>{
  const payload=JSON.stringify({version:1,type:eventType,settings:states[eventType]});
  const encoded=btoa(String.fromCharCode(...new TextEncoder().encode(payload))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const url=new URL(location.href);url.hash=new URLSearchParams({plan:encoded}).toString();
  try{await navigator.clipboard.writeText(url.href);showToast('Settings link copied. It recreates your inputs, not your game account.');}
  catch{const text=prompt('Copy this settings link:',url.href);if(text)showToast('Your settings link is ready to share.');}
});
$('#export-button').addEventListener('click',async()=>{
  const all=cache[eventType];if(!all)return;
  const selected=activeScenario,type=eventType,button=$('#export-button');
  button.disabled=true;button.textContent='Preparing spreadsheet…';
  try{
    const {createSpreadsheet}=await import('./spreadsheet.mjs');
    const bytes=createSpreadsheet(all,selected);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');link.href=url;link.download=`hatchdragons-${type}-plan.xlsx`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    showToast('Spreadsheet downloaded.');
  }catch(error){showError('Could not create the spreadsheet. '+error.message);}
  finally{button.disabled=!cache[eventType];button.textContent='Download Spreadsheet';}
});
$('#help-content').innerHTML=`<p>Choose your event, enter your goal and the resources you have, then click <strong>Calculate my plan</strong>. The calculator looks for the cheapest way to reach your goal.</p><h3>Already started?</h3><p>Choose <strong>Already started</strong> and enter your time left and current progress. Your completion goal includes rounds you’ve already finished.</p><h3>Point cushion</h3><p>Add extra expected points if you want more room for unlucky drops. The surplus shown in your results includes this cushion. It is not a guarantee.</p><h3>Cooking</h3>${assumptions('cooking')}<h3>Fishing</h3>${assumptions('fishing')}<h3>Saving and sharing</h3><p>Your settings are saved on this device. Use <strong>Share settings</strong> to send someone your inputs, or <strong>Reset</strong> to start over.</p><p style="margin-top:18px">Results are estimates. Your actual rewards and progress may vary.</p>`;
$('#help-button').addEventListener('click',()=>$('#help-dialog').showModal());
$('#close-help').addEventListener('click',()=>$('#help-dialog').close());
$('#help-dialog').addEventListener('click',e=>{if(e.target===$('#help-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
// Force first render even when the shared link selects cooking.
const initial=eventType;eventType='';switchEvent(initial);
