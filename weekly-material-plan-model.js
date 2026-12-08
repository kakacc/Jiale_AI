(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';

  const stages = ['放量','稳定','下滑','新品','暂停'];
  const grades = {A:{copyPercent:80, priority:'P0'}, B:{copyPercent:60, priority:'P1'}};
  const gradeRulesKey = 'ai-material-weekly-grade-rules-v120';
  const directions = [
    {key:'copy',label:'复刻视频',optionCode:'VideoReplication'},
    {key:'creative',label:'新创意',optionCode:'NewCreative'}
  ];
  const defaultSettings = {days:7, productionDays:5, cutoff:'18:00'};
  const fillFields = ['spu','stage','grade','daily'];
  const dayText = date => date.toISOString().slice(0,10);

  function addDays(date,days) {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate()+days);
    return dayText(value);
  }
  function monday(date) {
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    return addDays(date,-((day+6)%7));
  }
  function period(week,settings) {
    return {week, end:addDays(week,6), planWeek:addDays(week,7), planEnd:addDays(week,13), cutoff:`${addDays(week,4)} ${settings.cutoff}:00`};
  }
  const emptyRow = id => ({id,...Object.fromEntries(fillFields.map(key=>[key,'']))});
  const hasInputs = row => fillFields.some(key=>row[key]!==''&&row[key]!=null);
  const gradeRule=(rules,grade)=>Object.hasOwn(rules,grade)?rules[grade]:null;
  const gradeLabel=(rules,grade)=>gradeRule(rules,grade)?.label||grade;
  function enabledGradeId(input,rules=grades) {
    const value=String(input??'').trim().toUpperCase();
    return Object.entries(rules).find(([id,rule])=>rule.enabled!==false&&[id,rule.label||id].some(option=>option.toUpperCase()===value))?.[0]||'';
  }
  const coverageDays=(row,days,rules=grades)=>gradeRule(rules,row.grade)?.days??days;
  const creativePercent=copyPercent=>(10000-Math.round(copyPercent*100))/100;
  function validateGradeRules(rules) {
    const rows=Object.entries(rules);
    const labels=new Set();
    if(!rows.some(([,rule])=>rule?.enabled===true))throw new Error('请至少启用一个自评等级。');
    for(const [id,rule] of rows){
      const label=typeof rule?.label==='string'?rule.label.trim():'';
      const comparison=label.toUpperCase();
      if(!label||label.length>24)throw new Error('自评等级请输入 1 至 24 个字符。');
      if(labels.has(comparison)||rows.some(([other])=>other!==id&&other.toUpperCase()===comparison))throw new Error('自评等级不能重复。');
      labels.add(comparison);
      if(!Number.isSafeInteger(rule.days)||rule.days<1)throw new Error('目标覆盖天数须为正整数。');
      const ratio=rule.copyPercent;
      if(!Number.isFinite(ratio)||ratio<0||ratio>100||Math.round(ratio*100)/100!==ratio)throw new Error('复刻比例须为 0 至 100，最多保留两位小数。');
    }
    return rules;
  }
  function readGradeRules() {
    try{
      const raw=localStorage.getItem(gradeRulesKey);
      if(raw)return validateGradeRules(JSON.parse(raw));
    }catch{ /* Fall back to the initial rule set when saved data is unavailable. */ }
    return grades;
  }
  function saveGradeRules(rules,previous) {
    validateGradeRules(rules);
    if(JSON.stringify(readGradeRules())!==JSON.stringify(previous))throw new Error('自评等级规则已更新，请重新打开页面后再修改。');
    localStorage.setItem(gradeRulesKey,JSON.stringify(rules));
  }
  function calculate(row,days,rules=grades) {
    const rule=gradeRule(rules,row.grade);
    const covered=coverageDays(row,days,rules);
    const hasDaily=Number.isSafeInteger(row.daily)&&row.daily>=0;
    const total=hasDaily&&Number.isSafeInteger(covered)&&covered>=0?row.daily*covered:null;
    const copyPercent=rule?.copyPercent??null;
    const copy=total!==null&&rule?Math.ceil(total*Math.round(copyPercent*100)/10000):null;
    return {total,copy,creative:copy===null?null:total-copy,copyPercent,creativePercent:rule?creativePercent(copyPercent):null};
  }
  function normalizeCell(key,input,required=false,rules=grades) {
    const value=String(input??'').trim();
    if(!value&&!required)return '';
    if(key==='spu'){
      if(!value)throw new Error('请填写 SPU。');
      if(value.length>80||!/^[A-Z0-9]+(?:[._-][A-Z0-9]+)*$/i.test(value))throw new Error('请填写一个有效的 SPU 编码。');
      return value;
    }
    if(key==='stage'){
      if(!stages.includes(value))throw new Error('请选择有效的当前阶段。');
      return value;
    }
    if(key==='grade'){
      const found=enabledGradeId(value,rules);
      if(!found)throw new Error('请选择已启用的自评等级。');
      return found;
    }
    if(key==='daily'){
      if(!value)throw new Error('请填写日均上新需求。');
      const number=Number(value);
      if(!/^\d+$/.test(value)||!Number.isSafeInteger(number)||number>10000){
        throw new Error('日均上新需求须为 0 至 10000 的整数。');
      }
      return number;
    }
    throw new Error('该单元格为只读。');
  }
  function validate(rows,rules=grades) {
    const issues = [];
    if(!rows.length)issues.push({message:'请先新增至少一条 SPU 计划。'});
    rows.forEach((row,index)=>{
      const flag=(key,message)=>issues.push({rowId:row.id,key,message:`第 ${index+1} 行 ${message}`});
      for(const key of fillFields){
        try{normalizeCell(key,row[key],true,rules);}
        catch(error){flag(key,error.message);}
      }
    });
    return issues;
  }
  function validDate(date) {
    const parsed=Date.parse(`${date}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(parsed)&&dayText(new Date(parsed))===date;
  }
  function validDeadline(date,requestDate) {
    return validDate(date)&&date>=requestDate;
  }
  function biStageFor(spu,createdDate,reports) {
    if(!spu||!validDate(createdDate))return '';
    const start=addDays(createdDate,-7);
    const code=String(spu).trim().toUpperCase();
    let latest=null;
    for(const report of reports){
      if(report.spu.toUpperCase()!==code||!stages.includes(report.stage))continue;
      if(report.date>=start&&report.date<createdDate&&(!latest||report.date>latest.date))latest=report;
    }
    return latest?.stage||'';
  }
  function fillStatus(plan) {
    return plan?.submittedAt?'已提交':plan?.rows.some(hasInputs)?'填报中':'未开始';
  }
  const planDirections = plan=>plan.kind==='test'
    ?[...new Map(plan.rows.flatMap(row=>testAllocations(row,Boolean(plan.submittedAt))).map(direction=>[direction.key,direction])).values()]
    :directions;
  function planTargets(plan) {
    return plan.rows.flatMap(row=>{
      if(plan.kind!=='test'){
        const quantities=calculate(row,plan.settings.days,plan.gradeRules);
        return directions.map(direction=>({row,direction,quantity:quantities[direction.key]??0}));
      }
      const quantities=calculateTest(row,true);
      const selected=testAllocations(row,true);
      const targets=selected.map(direction=>({row,direction,quantity:quantities[direction.key]}));
      if(!targets.length||new Set(selected.map(direction=>direction.key)).size!==selected.length
        ||targets.some(({direction,quantity})=>!direction.materialCategory||!validTestTotal(quantity))
        ||targets.reduce((sum,{quantity})=>sum+quantity,0)!==row.testTotal){
        throw new Error(`${row.spu} 的各素材类型数量须为非负整数，且合计须等于总测试数。`);
      }
      return targets;
    });
  }
  function entries(plan,row,direction,quantity) {
    const test=plan.kind==='test';
    const requestDate=(test||plan.ddl)?plan.submittedAt.slice(0,10):addDays(plan.week,7);
    return Array.from({length:quantity},(_,index)=>({
      id:`VD-WEEK-${plan.batch}-${row.id}-${direction.key}-${index+1}`,
      planId:plan.id,rowId:row.id,batch:plan.batch,spu:row.spu,direction:direction.label,directionKey:direction.key,
      sequence:index+1,planWeek:addDays(plan.week,7),grade:row.grade,
      requestDate,ddl:plan.ddl||addDays(plan.week,13),
      priority:gradeRule(plan.gradeRules||grades,row.grade)?.priority||'',authorId:plan.authorId,author:plan.author,stage:row.stage,
      ...(direction.optionCode?{demandDirection:direction.optionCode}:{}),
      ...(test?{testBatch:row.testBatch,materialCategory:direction.materialCategory}:{})
    }));
  }
  function batchEntries(plan) {
    return planTargets(plan).flatMap(({row,direction,quantity})=>entries(plan,row,direction,quantity));
  }
  const legacyTestAllocations = [
    {key:'promotion',materialCategory:'Promotion',label:'促销素材',percent:40},
    {key:'product',materialCategory:'ProductBenefits',label:'基础款/产品力',percent:30},
    {key:'scene',materialCategory:'Lifestyle',label:'场景类素材',percent:30}
  ];
  const testColumns = [
    ['author','负责人'],['spu','SPU','text'],['testBatch','测试批次','select'],
    ['testTotal','总测试数','count'],['materialType','素材类型'],['demandPercent','比例'],['demandQuantity','数量'],
    ['ddl','DDL'],['completedDemands','已完成需求'],['linkedDemands','关联需求数'],['createdAt','创建时间'],['createdBy','创建人']
  ];
  const testInputs = testColumns.filter(([, ,type])=>type);
  const emptyTestRow = id => ({id,testStatus:'未提交',testAllocation:[]});
  const testAllocations = (row,submitted=false)=>Array.isArray(row.testAllocation)?row.testAllocation:submitted?legacyTestAllocations:[];
  const testPercentUnits = percent=>Math.round(percent*100);
  const validTestPercent = percent=>typeof percent==='number'&&percent>=0&&percent<=100&&testPercentUnits(percent)/100===percent;
  const validTestTotal = total=>Number.isSafeInteger(total)&&total>=0;

  function distributeTestPercent(allocations) {
    if(!allocations.length)return allocations;
    const base=Math.floor(100/allocations.length),remainder=100%allocations.length;
    return allocations.map((allocation,index)=>({...allocation,percent:base+(index<remainder?1:0)}));
  }

  function normalizeTestPercent(input) {
    const value=String(input??'').trim();
    if(!value)return null;
    const percent=Number(value.replace(/[%％]$/,''));
    if(!/^\d+(?:\.\d{1,2})?[%％]?$/.test(value)||!validTestPercent(percent))throw new Error('比例须在 0% 至 100% 之间，最多保留两位小数。');
    return percent;
  }
  const clipboardListSeparator=/\r\n|[、，,；;\r\n]/;
  function normalizeTestMaterialPaste(input,options) {
    const text=String(input??'').trim();
    if(!text)return [];
    const matches=value=>options.filter(({id,label})=>[id,label].some(name=>name.toLowerCase()===value.toLowerCase()));
    const find=(value,found)=>{
      if(found.length!==1)throw new Error(`「${value}」须匹配一个已配置的素材类型。`);
      return found[0];
    };
    const selected=text.split(/\r\n|[\r\n]/).flatMap(line=>{
      const value=line.trim();
      const exact=matches(value);
      return exact.length?[find(value,exact)]
        :value.split(clipboardListSeparator).map(token=>token.trim()).filter(Boolean).map(token=>find(token,matches(token)));
    });
    if(!selected.length)throw new Error('请填写已配置的素材类型。');
    if(new Set(selected.map(({id})=>id)).size!==selected.length)throw new Error('素材类型不能重复。');
    return selected;
  }
  function pasteTestPercents(allocations,input,choice) {
    if(!allocations.length)throw new Error('请先选择素材类型，再填写比例。');
    if(allocations.some(({available})=>available===false))throw new Error('该行包含已移除的素材类型，请重新选择。');
    const values=String(input??'').split(clipboardListSeparator).map(value=>value.trim());
    const percent=value=>{
      const normalized=normalizeTestPercent(value);
      if(normalized===null)throw new Error('已选素材类型的比例不能为空。');
      return normalized;
    };
    if(choice&&values.length===1){
      if(!allocations.some(({key})=>key===choice))throw new Error('目标行未选择对应的素材类型。');
      const value=percent(values[0]);
      return {all:allocations.length===1,allocations:allocations.map(item=>item.key===choice?{...item,percent:value}:item)};
    }
    if(values.length!==allocations.length)throw new Error('请按素材类型的显示顺序粘贴，每个类型填写一个比例。');
    return {all:true,allocations:allocations.map((item,index)=>({...item,percent:percent(values[index])}))};
  }
  function normalizeTestCell(key,input,rules=grades) {
    const value=String(input??'').trim();
    const column=testInputs.find(([name])=>name===key);
    if(!column)throw new Error('该单元格为只读。');
    const [,label]=column;
    if(!value)return '';
    if(key==='spu')return normalizeCell(key,value);
    if(key==='testBatch'){
      const grade=enabledGradeId(value,rules);
      if(!grade)throw new Error('请选择有效的测试批次，选项为已启用的自评等级。');
      return grade;
    }
    const amount=Number(value);
    if(!Number.isSafeInteger(amount)||!/^\d+$/.test(value))throw new Error(`${label}须填写非负整数。`);
    return amount;
  }
  function testRowKey(row,rules) {
    const spu=String(row.spu??'').trim().toUpperCase();
    const batch=String((rules&&enabledGradeId(row.testBatch,rules))||row.testBatch||'').trim().toUpperCase();
    return spu&&batch?`${spu}:${batch}`:'';
  }
  function duplicateTest(rows,row,rules=grades) {
    const key=testRowKey(row,rules);
    return key&&rows.filter(item=>testRowKey(item,rules)===key).length>1;
  }
  const testQuantityUnits = (total,percent)=>BigInt(total)*BigInt(testPercentUnits(percent));
  function calculateTest(row,submitted=false) {
    const total=row.testTotal;
    const canCalculate=row.spu&&validTestTotal(total);
    if(canCalculate&&submitted&&!Array.isArray(row.testAllocation)){
      const promotion=Math.ceil(total*(legacyTestAllocations[0].percent/100));
      const product=Math.min(total-promotion,Math.ceil(total*(legacyTestAllocations[1].percent/100)));
      return {promotion,product,scene:total-promotion-product};
    }
    return Object.fromEntries(testAllocations(row,submitted).map(({key,percent})=>{
      const units=canCalculate&&validTestPercent(percent)?testQuantityUnits(total,percent):null;
      const quantity=units===null?null:Number(units/10000n)+Number(units%10000n)/10000;
      return [key,quantity];
    }));
  }
  function validateTest(rows,submitted=false,rules=grades) {
    const issues = [];
    const seen = new Set();
    if(!rows.length)issues.push({message:'请先新增至少一条测试计划。'});
    rows.forEach((row,index)=>{
      const flag=(key,message,choice)=>issues.push({rowId:row.id,key,choice,message:`第 ${index+1} 行 ${message}`});
      const spu=String(row.spu||'').trim().toUpperCase(),batch=String(row.testBatch||'').trim().toUpperCase();
      if(!/^[A-Z0-9]+(?:[._-][A-Z0-9]+)*$/.test(spu))flag('spu','请填写有效的 SPU 编码。');
      if(!batch)flag('testBatch','请填写测试批次。');
      else if(!submitted&&!enabledGradeId(batch,rules))flag('testBatch','请选择有效的测试批次，选项为已启用的自评等级。');
      const key=testRowKey(row,submitted?null:rules);
      if(key&&seen.has(key))flag('testBatch','相同 SPU 与批次已填写。');
      if(key)seen.add(key);
      if(!validTestTotal(row.testTotal))flag('testTotal','请填写总测试数（非负整数）。');
      if(submitted&&!Array.isArray(row.testAllocation))return;
      const selected=testAllocations(row);
      if(!selected.length){flag('materialType','请至少选择一种素材类型。');return;}
      const complete=selected.every(({percent,available})=>validTestPercent(percent)&&(submitted||available!==false));
      const total=complete?selected.reduce((sum,{percent})=>sum+testPercentUnits(percent),0):null;
      if(total!==null&&total!==10000)flag('testAllocation',`比例合计须为 100%，当前为 ${total/100}%。`);
      for(const {key:choice,label,percent,available} of selected){
        if(!submitted&&available===false)flag('materialType',`${label}已从素材类型配置移除，请重新选择。`,choice);
        else if(!validTestPercent(percent))flag('testAllocation',`请填写${label}的比例。`,choice);
        else if((submitted||total===10000)&&validTestTotal(row.testTotal)&&testQuantityUnits(row.testTotal,percent)%10000n!==0n){
          flag('testAllocation',`${label}的数量须为整数，请调整比例或总测试数。`,choice);
        }
      }
    });
    return issues;
  }

  window.WeeklyMaterialPlanModel = {stages,grades,gradeLabel,enabledGradeId,coverageDays,creativePercent,readGradeRules,saveGradeRules,directions,defaultSettings,fillFields,addDays,monday,period,emptyRow,calculate,normalizeCell,validate,validDeadline,biStageFor,fillStatus,planDirections,batchEntries,testAllocations,testColumns,testInputs,emptyTestRow,normalizeTestCell,normalizeTestPercent,normalizeTestMaterialPaste,pasteTestPercents,distributeTestPercent,duplicateTest,calculateTest,validateTest};
})();

})();