(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function (global) {
  'use strict';
  const demandTypes = [{value:'visual-team',label:'视觉组制作'},{value:'ad-team',label:'投放组制作'}];
  const influencerDemandType = 'influencer-material';
  const currentDemandTypes = [...demandTypes,{value:influencerDemandType,label:'红人素材制作'}];
  const isCompactDemandType = type => type==='ad-team'||type===influencerDemandType;
  const visualProgressStatuses = ['制作中','已完成','项目暂停','待制作','待分配'];
  const executionStatuses = ['待制作','制作中','已完成','项目暂停'];
  const progressLabel = status => status==='项目暂停'?'暂停':status;
  const legacyStatuses = ['待处理','进行中','已交付','已关闭','已取消'];
  const statuses = visualProgressStatuses;
  const draftProgressStatuses = ['草稿',...statuses];
  const supplementStatus = '待补充';
  const defaultDemandVersion = 'V1';
  const demandVersionMaxLength = 200;
  const supportsSupplement = (type,enabled=false) => enabled&&type===influencerDemandType;
  const completesOnSubmit = (type, enabled=false) => enabled&&isCompactDemandType(type);
  const demandProgressStatus = demand => demand.submissionState==='draft'?'草稿':demand.status;
  const transitions = Object.fromEntries(statuses.map(status=>[status,['已完成','项目暂停'].includes(status)?[status]:statuses]));
  const now = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date());
  const uid = prefix => prefix + '-' + now().slice(0,10).replaceAll('-','') + '-' + (global.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now()).replaceAll('-','').slice(0,12).toUpperCase();
  const clone = value => JSON.parse(JSON.stringify(value));
  function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    const rows=[]; let row=[], cell='', quoted=false, afterQuote=false;
    for (let i=0;i<text.length;i++) {
      const c=text[i];
      if(afterQuote && ![',','\n','\r'].includes(c)){if(c===' '||c==='\t')continue;throw new Error('CSV 引号结束后包含无效内容。');}
      if (c==='"') { if (quoted && text[i+1]==='"') {cell+='"';i++;} else if (quoted) {quoted=false;afterQuote=true;} else if (!cell) quoted=true; else throw new Error('CSV 引号格式不正确，请重新导出。'); }
      else if (c===',' && !quoted) {row.push(cell);cell='';afterQuote=false;}
      else if ((c==='\n'||c==='\r')&&!quoted) {if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell='';afterQuote=false;}
      else cell+=c;
    }
    if(quoted)throw new Error('CSV 存在未闭合的引号。');
    row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
    if(rows.length<2)throw new Error('文件需要表头和至少一条数据。');
    const headers=rows.shift().map(v=>v.trim());
    if(headers.some(v=>!v)||new Set(headers).size!==headers.length)throw new Error('表头不能为空或重复，请核对列名。');
    if(rows.length>5000)throw new Error('每批最多导入 5000 行，请拆分文件。');
    return {headers,rows:rows.map((values,index)=>{if(values.length!==headers.length)throw new Error('第 '+(index+2)+' 行列数与表头不一致。');return Object.fromEntries(headers.map((h,i)=>[h,values[i]]));})};
  }
  function toCsv(headers,rows) {
    const cell = value => {let s=String(value??'');if(/^(?:\s*[=+\-@]|[\t\r])/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
    return '\uFEFF'+[headers,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  }
  function safeUrl(value) {try {const u=new URL(String(value));return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}}
  function isUncPath(value) {
    const text=String(value||'').trim();
    if(!text.startsWith('\\\\')||/[<>:"|?*\x00-\x1f]/.test(text))return false;
    const parts=text.slice(2).split('\\');
    if(parts.at(-1)==='')parts.pop();
    return parts.length>=2&&parts.every(part=>part&&part!=='.'&&part!=='..'&&!part.includes('/'))&&!/\s/.test(parts[0]);
  }
  function isMaterialAddress(value) {const text=String(value||'').trim();return text.length<=2048&&Boolean(safeUrl(text)||isUncPath(text));}
  function materialLinkTarget(value) {
    const web=safeUrl(value);if(web)return web;
    if(!isUncPath(value))return '';
    const [host,...parts]=String(value).trim().slice(2).split('\\');
    if(!/^[a-z0-9._-]+$/i.test(host))return '';
    return 'file://'+host+'/'+parts.map(part=>encodeURIComponent(part)).join('/');
  }
  function usesPostNumber(expression){return ['IGUGC','TTSUGC','IG原生口播','TTS口播'].includes(String(expression||'').trim().replace(/[\s_-]+/g,'').toUpperCase());}
  function usesDemandPostNumber(demand, byType=false){
    if(demand.demandType===influencerDemandType)return true;
    return !(byType&&demand.demandType==='ad-team')&&usesPostNumber(demand.expression);
  }
  const influencerAccountToken=value=>String(value??'').replace(/[^A-Za-z0-9]/g,'');
  const normalizePostNumber=value=>String(value??'').trim();
  const activeInfluencerPostNumber=demand=>demand?.demandType===influencerDemandType&&!demand.deletedAt?normalizePostNumber(demand.owner):'';
  function influencerPostNumberIssue(store,demand){
    const number=activeInfluencerPostNumber(demand);
    return number&&store.demands.some(other=>other.id!==demand.id&&activeInfluencerPostNumber(other)===number)
      ?'帖子编号已存在，请填写唯一的帖子编号。':'';
  }
  function assertUniqueInfluencerPostNumber(store,demand){
    const issue=influencerPostNumberIssue(store,demand);
    if(issue)throw Object.assign(new Error(issue),{field:'owner'});
  }
  function assertUniqueInfluencerPostChanges(previous,next){
    const original=new Map(previous.map(demand=>[demand.id,activeInfluencerPostNumber(demand)]));
    for(const demand of next){
      const number=activeInfluencerPostNumber(demand);
      if(number&&number!==original.get(demand.id))assertUniqueInfluencerPostNumber({demands:next},demand);
    }
  }
  function postNumberWarning(store,demand,byType=false,uniqueInfluencerPostNumber=false){
    if(uniqueInfluencerPostNumber&&demand.demandType===influencerDemandType)return influencerPostNumberIssue(store,demand);
    const number=normalizePostNumber(demand.owner);
    return usesDemandPostNumber(demand,byType)&&number&&(store.demands||[]).some(other=>
      !other.deletedAt&&other.id!==demand.id&&usesDemandPostNumber(other,byType)&&normalizePostNumber(other.owner)===number
    )?'该帖子编号已存在，仍可继续填写和保存。':'';
  }
  function validateProducer(demand,owner,validOwners=[],required=true,byType=false){const value=String(owner||'').trim();if(usesDemandPostNumber(demand,byType)){if(required&&!value)throw new Error('请输入帖子编号。');if(value.length>200)throw new Error('帖子编号最多200个字符。');}else if((required&&!value)||(value&&validOwners.length&&!validOwners.includes(value)))throw new Error('请选择平台内的制作人。');return value;}
  function assignDemandProducer(store,id,owner,actor='管理员',validOwners=[],byType=false) {
    const d=store.demands.find(v=>v.id===id);if(!d)throw new Error('需求不存在。');
    assertDemandMutable(d);
    if(d.submissionState==='draft')throw new Error('请先提交需求，再分配制作人。');
    if(d.status!=='待分配')throw new Error('需求已不处于待分配状态，请刷新列表。');
    owner=String(owner||'').trim();
    validateProducer(d,owner,validOwners,true,byType);if(!usesDemandPostNumber(d,byType)&&!validOwners.includes(owner))throw new Error('请选择平台内的制作人。');
    d.owner=owner;d.status='待制作';
    const post=d.demandType===influencerDemandType;
    appendLog(d,post?'填写帖子编号':'分配制作人',(post?'帖子编号：':'制作人：')+owner+'；待分配 → 待制作',actor);
    return d;
  }
  function generateMaterialAddress({completionDate,businessChannel='',channelCategory='',producer='',spu=''}) {
    const date=dateValue(completionDate);if(!date)return '';
    const business=String(businessChannel)==='OTHER'?'其它':String(businessChannel);
    const channel=({'Paid-Social':'Paid Social',PaidSocial:'Paid Social','Paid-Search':'Paid Search',PaidSearch:'Paid Search'})[channelCategory]||String(channelCategory);
    const other=business.includes('其它'),group=other?'其它':business.includes('AMZ')?'AMZ':'DTC';
    const folder=[['Paid Social','FB推广'],['Paid Search','谷歌推广'],['Email','EDM'],['WEB','站内'],['OTH','其他']].find(([text])=>channel.includes(text))?.[1]||channel.replaceAll(' ','');
    const parts=[String(Number(date.slice(0,4))),...(!other?[folder]:[]),Number(date.slice(5,7))+'月',String(producer),String(spu)];
    return String.raw`\\192.168.0.150\赵河东\FIOBOC素材-`+group+'\\'+parts.join('\\').replaceAll('*','');
  }
  function dateValue(value) {
    if(!value)return '';
    const m=String(value).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T].*)?$/);
    if(!m)return null;
    const result=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
    const d=new Date(result+'T00:00:00Z');
    return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===result?result:null;
  }
  const demandDateFilters = [['request','下需日期','requestDate'],['ddl','DDL','ddl'],['completion','完成日期','completionDate'],['created','创建时间','createdAt']];
  const demandDimensionFilters = ['demandDirection','businessChannel','productLevel','demandSource','channelCategory','materialType','expression','mainSellingPoint','scene','materialCategory'];
  const demandMultiFilters = ['status','priority','owner','requester','version','creator',...demandDimensionFilters];
  const demandFilterDefaults = Object.fromEntries([
    'demandId','title','spu','demandType','submissionState','status','priority','owner','postNumber','influencerAccount','requester','version','creator','planId',
    ...demandDimensionFilters,...demandDateFilters.flatMap(([prefix])=>[prefix+'Start',prefix+'End'])
  ].map(key=>[key,'']));
  function demandCreator(demand) {
    const creation=(demand.logs||[]).find(log=>['创建需求','创建草稿','创建演示记录','复制需求','导入需求'].includes(log.action));
    return demand.createdBy||demand.draftOwnerName||creation?.actor||demand.createdById||'';
  }
  function filterValues(value) {
    const values=Array.isArray(value)?value:[value];
    return [...new Set(values.filter(value=>typeof value==='string').map(value=>value.trim().slice(0,200)).filter(Boolean))].sort();
  }
  function normalizeFilterFields(input,defaults,multiFields=[]) {
    return Object.fromEntries(Object.entries(defaults).map(([key,fallback])=>[key,multiFields.includes(key)?filterValues(input?.[key]):typeof input?.[key]==='string'?input[key].trim().slice(0,200):fallback]));
  }
  function matchesFilterValue(value,selection,normalize=value=>value) {
    const selected=Array.isArray(selection)?selection:selection?[selection]:[];
    return !selected.length||selected.some(candidate=>normalize(candidate)===normalize(value));
  }
  function normalizeDemandFilters(input={},multiple=false) {
    return normalizeFilterFields(input,demandFilterDefaults,multiple?demandMultiFilters:[]);
  }
  function validateDemandFilters(input,multiple=false,includeDraftProgress=false) {
    const filters=normalizeDemandFilters(input,multiple);
    for(const [prefix,label] of demandDateFilters) {
      const start=filters[prefix+'Start'],end=filters[prefix+'End'];
      if([start,end].some(value=>value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||dateValue(value)!==value)))throw new Error(label+'格式无效，请重新选择日期。');
      if(start&&end&&start>end)throw new Error(label+'开始日期不能晚于结束日期。');
    }
    if(filters.demandType&&!currentDemandTypes.some(t=>t.value===filters.demandType))throw new Error('需求类型筛选无效，请重新选择。');
    const filterStatuses=includeDraftProgress
      ?(!filters.demandType||supportsSupplement(filters.demandType,true)?[...draftProgressStatuses,supplementStatus]:draftProgressStatuses)
      :statuses;
    if(filterValues(filters.status).some(value=>!filterStatuses.includes(value)))throw new Error('进度状态筛选无效，请重新选择。');
    if(filters.submissionState&&!['draft','submitted'].includes(filters.submissionState))throw new Error('提交状态筛选无效。');
    if(filterValues(filters.priority).some(value=>!['P0','P1','P2'].includes(value)))throw new Error('优先级筛选无效，请重新选择。');
    return filters;
  }
  const weeklyPlanSource=demand=>demand.demandType==='visual-team'&&demand.weeklyPlan?.id?demand.weeklyPlan:null;
  function demandMatchesFilters(demand,input,optionCode=(_field,value)=>value,multiple=false,includeDraftProgress=false) {
    const f=normalizeDemandFilters(input,multiple);
    if(demand.deletedAt)return false;
    if(f.submissionState&&(demand.submissionState==='draft'?'draft':'submitted')!==f.submissionState)return false;
    if(!includeDraftProgress&&filterValues(f.status).length&&demand.submissionState==='draft')return false;
    if(!matchesFilterValue(includeDraftProgress?demandProgressStatus(demand):demand.status,f.status))return false;
    if(f.planId&&!String(weeklyPlanSource(demand)?.id||'').toLowerCase().includes(f.planId.toLowerCase()))return false;
    return [['demandId','id'],['title','title'],['spu','spu'],['postNumber','owner'],['influencerAccount','influencerAccount']].every(([key,field])=>!f[key]||String(demand[field]||'').toLowerCase().includes(f[key].toLowerCase()))&&
      ['demandType','priority','owner','requester','version'].every(key=>matchesFilterValue(demand[key],f[key]))&&
      matchesFilterValue(demandCreator(demand),f.creator)&&
      demandDimensionFilters.every(key=>matchesFilterValue(demand[key],f[key],value=>optionCode(key,value)))&&
      demandDateFilters.every(([prefix,_label,field])=>{const date=dateValue(demand[field]);return (!f[prefix+'Start']||(date&&date>=f[prefix+'Start']))&&(!f[prefix+'End']||(date&&date<=f[prefix+'End']));});
  }
  function filterStorageKey(userId) {if(!userId||typeof userId!=='string')throw new Error('缺少登录人员标识，暂时无法保存筛选。');return 'ai-visual-demand-filters-v1:'+encodeURIComponent(userId);}
  function encodeFilterPreference(userId,filters,multiple=false,hiddenColumns,includeDraftProgress=false,columnLayout) {
    filterStorageKey(userId);
    const preference={version:1,userId,filters:validateDemandFilters(filters,multiple,includeDraftProgress)};
    if(multiple&&Array.isArray(hiddenColumns))preference.hiddenColumns=filterValues(hiddenColumns).filter(key=>key!=='submissionState');
    if(multiple&&columnLayout)preference.columnLayout=columnLayout;
    return JSON.stringify(preference);
  }
  function decodeFilterPreference(userId,value,multiple=false,includeDraftProgress=false) {
    filterStorageKey(userId);const preference=JSON.parse(value);
    if(preference?.version!==1||preference.userId!==userId||!preference.filters||typeof preference.filters!=='object'||Array.isArray(preference.filters))throw new Error('已保存的筛选条件无法读取，请重新设置并保存。');
    return validateDemandFilters(preference.filters,multiple,includeDraftProgress);
  }
  const materialFilterDefaults={materialId:'',name:'',sourceDemand:'',demandType:'',spu:'',producer:'',completionStart:'',completionEnd:''};
  const currentMaterialFilterDefaults={
    materialId:'',name:'',sourceDemandId:'',sourceDemandName:'',demandType:'',spu:'',demandDirection:'',requester:'',producer:'',version:'',
    startedStart:'',startedEnd:'',createdStart:'',createdEnd:'',creator:'',cleanupStart:'',cleanupEnd:'',
    adCountMin:'',adCountMax:'',namingCountMin:'',namingCountMax:''
  };
  const materialCountFilters=[['adCount','投放广告数'],['namingCount','广告命名数']];
  const beijingOffset=8*60*60*1000,dayMillis=24*60*60*1000;
  const beijingDay=at=>new Date(at+beijingOffset).toISOString().slice(0,10);
  const monthlyCleanupTime=(year,month)=>Date.UTC(year,month,1,23,59,59)-beijingOffset;
  function materialCleanupDate(material) {
    const created=String(material.createdAt||'').trim();
    const at=Date.parse(created);
    const day=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(created)&&Number.isFinite(at)?beijingDay(at):dateValue(created);
    if(!day)return '';
    const [year,month]=day.split('-').map(Number);
    return beijingDay(monthlyCleanupTime(year+1,month))+' 23:59:59';
  }
  function materialUploadExpired(material,at=Date.now()) {
    const deadline=materialCleanupDate(material);
    return Boolean(deadline&&Date.parse(deadline.replace(' ','T')+'+08:00')<=at);
  }
  function assertMaterialCanAddFiles(material,media) {
    if(material&&materialUploadExpired(material)&&media?.files?.some(file=>!material.media?.files?.some(saved=>saved.id===file.id)))
      throw new Error('已到素材清理时间，不支持上传文件。');
  }
  function materialCleanupSchedule(at) {
    const [year,month]=beijingDay(at).split('-').map(Number);
    const thisMonth=monthlyCleanupTime(year,month-1);
    return at<thisMonth?{latest:monthlyCleanupTime(year,month-2),next:thisMonth}
      :{latest:thisMonth,next:monthlyCleanupTime(year,month)};
  }
  function materialCleanupWindow(at) {
    return {cleanupStart:beijingDay(at),cleanupEnd:beijingDay(at+29*dayMillis)};
  }
  function isMaterialCleanupUpcoming(material,at) {
    const date=materialCleanupDate(material);
    return Boolean(date&&material.media?.files?.some(file=>!file.cleanedAt)&&
      Date.parse(date.replace(' ','T')+'+08:00')>at&&date.slice(0,10)<=materialCleanupWindow(at).cleanupEnd);
  }
  function stageMaterialCleanup(store,at) {
    const {latest}=materialCleanupSchedule(at),cleaned=new Set();
    for(const material of store.materials){
      const date=materialCleanupDate(material);
      if(!date||Date.parse(date.replace(' ','T')+'+08:00')>latest)continue;
      for(const file of material.media?.files||[]){
        if(file.cleanedAt)continue;
        file.cleanedAt=new Date(at).toISOString();
        cleaned.add(file.id);
      }
    }
    if(cleaned.size)store.pendingMaterialFileCleanup=[...new Set([...(store.pendingMaterialFileCleanup||[]),...cleaned])];
    return cleaned;
  }
  const materialMultiFilters=['demandType','spu','demandDirection','requester','producer','version','creator'];
  const materialVersion=(material,demand)=>material.version||demand?.version||'V1';
  function materialCreator(material,demand){
    if(material.createdBy||material.createdById)return material.createdBy||material.createdById;
    if(material.source?.system==='DEMO')return '管理员';
    const creation=(demand?.logs||[]).filter(log=>['执行需求','重新执行需求','导入交付素材'].includes(log.action)&&String(log.detail||'').endsWith(material.id)).at(-1);
    return creation?.actor||'';
  }
  function normalizeMaterialFilters(input={},byType=false) {
    if(!byType)return normalizeFilterFields(input,materialFilterDefaults);
    const normalized=normalizeFilterFields(input,currentMaterialFilterDefaults,materialMultiFilters);
    // Migrate the former combined source-demand query into its corresponding field.
    if(input?.sourceDemand&&!normalized.sourceDemandId&&!normalized.sourceDemandName){
      const query=String(input.sourceDemand).trim().slice(0,200);
      normalized[/^VD(?:-|$)/i.test(query)?'sourceDemandId':'sourceDemandName']=query;
    }
    return normalized;
  }
  function validateMaterialFilters(input,byType=false) {
    const f=normalizeMaterialFilters(input,byType);
    for(const [prefix,label] of byType?[['started','开始日期'],['created','创建时间'],['cleanup','素材清理日期']]:[['completion','完成日期']]){
      const start=f[prefix+'Start'],end=f[prefix+'End'];
      if([start,end].some(value=>value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||dateValue(value)!==value)))throw new Error(label+'格式无效，请重新选择日期。');
      if(start&&end&&start>end)throw new Error(label+'范围的开始日期不能晚于结束日期。');
    }
    if(filterValues(f.demandType).some(value=>!(byType?currentDemandTypes:demandTypes).some(type=>type.value===value)))throw new Error('需求类型筛选无效，请重新选择。');
    if(byType)for(const [key,label] of materialCountFilters){
      const min=f[key+'Min'],max=f[key+'Max'];
      if([min,max].some(value=>value&&(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))))throw new Error(label+'须为非负整数。');
      if(min&&max&&Number(min)>Number(max))throw new Error(label+'最小值不能大于最大值。');
    }
    return f;
  }
  function materialMatchesFilters(material,demand,input,generatedName='',byType=false,counts,optionCode=(_field,value)=>value) {
    const f=normalizeMaterialFilters(input,byType),includes=(value,query)=>!query||String(value||'').toLowerCase().includes(query.toLowerCase());
    const inRange=(prefix,value)=>{
      const date=dateValue(value),start=f[prefix+'Start'],end=f[prefix+'End'];
      return (!start||(Boolean(date)&&date>=start))&&(!end||(Boolean(date)&&date<=end));
    };
    const common=includes(material.id,f.materialId)&&includes(generatedName||material.name,f.name)&&(byType?matchesFilterValue(demand.spu,f.spu):includes(demand.spu,f.spu))&&
      matchesFilterValue(demand.demandType,f.demandType)&&matchesFilterValue(material.deliveredBy||demand.executionOwner||demand.owner,f.producer);
    if(!common)return false;
    if(!byType)return (!f.sourceDemand||[demand.id,demand.title].some(value=>includes(value,f.sourceDemand)))&&inRange('completion',material.deliveredAt||demand.completionDate);
    const countMatches=([key])=>{
      const min=f[key+'Min'],max=f[key+'Max'],count=counts?.[key];
      return (!min||count>=Number(min))&&(!max||count<=Number(max));
    };
    return includes(demand.id,f.sourceDemandId)&&includes(demand.title,f.sourceDemandName)&&
      matchesFilterValue(demand.demandDirection,f.demandDirection,value=>optionCode('demandDirection',value,'visual-team'))&&
      matchesFilterValue(demand.requester,f.requester)&&matchesFilterValue(materialVersion(material,demand),f.version)&&
      matchesFilterValue(materialCreator(material,demand),f.creator)&&
      materialCountFilters.every(countMatches)&&
      inRange('started',material.startedAt||demand.startedAt)&&inRange('created',material.createdAt)&&
      (!(f.cleanupStart||f.cleanupEnd)||inRange('cleanup',materialCleanupDate(material)));
  }
  function materialFilterStorageKey(userId) {filterStorageKey(userId);return 'ai-visual-material-filters-v1:'+encodeURIComponent(userId);}
  function encodeMaterialFilterPreference(userId,filters,byType=false) {materialFilterStorageKey(userId);return JSON.stringify({version:1,kind:'materials',userId,filters:validateMaterialFilters(filters,byType)});}
  function decodeMaterialFilterPreference(userId,value,byType=false) {
    materialFilterStorageKey(userId);const preference=JSON.parse(value);
    if(preference?.version!==1||preference.kind!=='materials'||preference.userId!==userId||!preference.filters||typeof preference.filters!=='object'||Array.isArray(preference.filters))throw new Error('已保存的素材筛选条件无法读取，请重新设置并保存。');
    return validateMaterialFilters(preference.filters,byType);
  }
  function updateMaterialUrl(store,materialId,url,actor='管理员',{allowNamedMaterial=false}={}) {
    const material=store.materials.find(m=>m.id===materialId&&!m.deletedAt);if(!material)throw new Error('素材记录不存在或已删除。');
    if(!allowNamedMaterial&&activeMaterialAdvertisements(store,materialId).length)
      throw new Error('广告命名数大于 0 的素材不支持补录或修改 URL。');
    const demand=store.demands.find(d=>d.id===material.demandId);if(!demand||demand.deletedAt)throw new Error('来源需求不存在或已删除，无法同步素材URL。');
    url=String(url||'').trim();if(!url&&!isCompactDemandType(d.demandType))throw new Error('请填写素材URL。');
    if(url&&!isMaterialAddress(url))throw new Error('请填写有效的 HTTP/HTTPS 链接或局域网共享路径。');
    const at=now();
    material.url=url;material.updatedAt=at;
    Object.assign(demand,{executionUrl:url,executionUrlMode:'manual',materialUrlUpdatedAt:at,executionMaterialId:material.id});
    appendLog(demand,'修改素材URL','素材：'+material.id+'；已同步需求交付地址',actor);
    return {material,demand};
  }
  function assertMaterialWrite(store,demandId,materialId='') {
    if(!store.demands.some(d=>d.id===demandId&&!d.deletedAt))throw new Error('关联需求不存在。');
    if(materialId) {if(!store.materials.some(m=>m.id===materialId&&m.demandId===demandId&&!m.deletedAt))throw new Error('关联素材不存在或不属于当前需求。');return;}
    if(store.materials.some(m=>m.demandId===demandId&&!m.deletedAt))throw new Error('本期每个需求仅登记一份素材信息，请编辑已有素材。');
  }
  const initialProgressStatus = owner => String(owner||'').trim()?'待制作':'待分配';
  const submittedDemandStatus = (demand, directCompletion=false, incomplete=false) => {
    if(incomplete&&supportsSupplement(demand.demandType,directCompletion))return supplementStatus;
    return completesOnSubmit(demand.demandType,directCompletion)?'已完成':initialProgressStatus(demand.owner);
  };
  function canonicalProgressStatus(status,owner='') {
    if(statuses.includes(status)||status===supplementStatus)return status;
    if(['已交付','已关闭'].includes(status))return '已完成';
    if(['进行中','任务处理中'].includes(status))return '制作中';
    if(['已取消','暂停'].includes(status))return '项目暂停';
    return initialProgressStatus(owner);
  }
  const sharedRequiredFields = new Set(['title','spu','channelCategory','materialType','expression','mainSellingPoint','scene','materialCategory']);
  const visualOnlyRequiredFields = new Set(['businessChannel','productLevel','demandSource','requestDate','ddl','requester','priority']);
  function isDemandFieldRequired(demand, field, currentVersion=false, requireInfluencerAccount=false) {
    if(field==='demandDirection')return currentVersion&&demand.demandType==='visual-team';
    if(field==='influencerAccount')return currentVersion&&requireInfluencerAccount&&demand.demandType===influencerDemandType;
    if(field==='version')return completesOnSubmit(demand.demandType,currentVersion);
    if(field==='owner'){
      if(completesOnSubmit(demand.demandType,currentVersion))return true;
      if(demand.submissionState==='draft')return demand.demandType===influencerDemandType;
      return canonicalProgressStatus(demand.status,demand.owner)!=='待分配';
    }
    return sharedRequiredFields.has(field)||(!isCompactDemandType(demand.demandType)&&visualOnlyRequiredFields.has(field));
  }
  function normalizeProgressStore(store, directCompletion=false, completionVersions=false) {
    let changed=false;
    store.demands.forEach(d=>{
      const previous=d.status||d.progressStatus;
      const status=d.submissionState==='draft'?'':completesOnSubmit(d.demandType,directCompletion)
        ?submittedDemandStatus(d,directCompletion,previous===supplementStatus)
        :canonicalProgressStatus(previous===supplementStatus?'':previous,d.owner);
      if(d.status!==status){if(previous&&d.submissionState!=='draft'&&!d.legacyStatus)d.legacyStatus=previous;d.status=status;changed=true;}
      if(completionVersions&&status!=='已完成'){
        for(const key of ['version','versionMode'])if(Object.hasOwn(d,key)){delete d[key];changed=true;}
      }else if(!d.deletedAt&&completesOnSubmit(d.demandType,directCompletion)&&(d.submissionState==='draft'||status===supplementStatus)&&!String(d.version??'').trim()){
        d.version=defaultDemandVersion;changed=true;
      }
      if(Object.prototype.hasOwnProperty.call(d,'progressStatus')){d.legacyProgressStatus=d.progressStatus;delete d.progressStatus;changed=true;}
    });
    if(store.progressStatusSchemaVersion!==2){store.progressStatusSchemaVersion=2;changed=true;}
    return changed;
  }
  const canDeleteDemand = demand => Boolean(demand)&&!demand.deletedAt&&['待分配','待制作','项目暂停'].includes(demand.status);
  function deleteDemand(store,id,actor='管理员') {
    const d=store.demands.find(v=>v.id===id);if(!d||d.deletedAt)throw new Error('需求不存在或已删除，请刷新列表。');
    if(!canDeleteDemand(d))throw new Error('仅待分配、待制作、项目暂停的需求支持删除，请刷新列表。');
    const at=now();Object.assign(d,{deletedAt:at,deletedBy:actor});
    appendLog(d,'删除需求','进度状态：'+d.status+'；需求从业务列表移除',actor);
    return d;
  }
  const canModifyDemand = demand => Boolean(demand)&&!demand.deletedAt&&!['已完成','项目暂停'].includes(canonicalProgressStatus(demand.status,demand.owner));
  const canExecuteDemand = demand => Boolean(demand)&&!demand.deletedAt&&demand.submissionState!=='draft'&&['待制作','制作中','项目暂停'].includes(canonicalProgressStatus(demand.status,demand.owner));
  const canReexecuteDemand = (store,demand) => Boolean(demand)&&!demand.deletedAt&&demand.submissionState!=='draft'&&
    canonicalProgressStatus(demand.status,demand.owner)==='已完成'&&!store.materials.some(material=>material.demandId===demand.id&&!material.deletedAt);
  function assertDemandMutable(demand) {if(demand?.deletedAt)throw new Error('需求已删除，不能修改。');if(!canModifyDemand(demand))throw new Error('已完成或项目暂停的需求不允许修改。');}
  const adTeamDemandFormSections=[
    {title:'基础信息',fields:['title','spu','channelCategory','materialType','requestDate','ddl']},
    {title:'内容与制作要求',fields:['expression','mainSellingPoint','scene','materialCategory']},
    {title:'协作信息',fields:['requester','priority','owner']}
  ];
  function prepareAdTeamDemandValues(existing,values,channelLabel='') {
    if(values.demandType!=='ad-team')return values;
    const allowed=['demandType',...adTeamDemandFormSections.flatMap(section=>section.fields),'id','createdAt','updatedAt','linkedTaskIds'];
    const result={...existing,...Object.fromEntries(allowed.filter(key=>Object.hasOwn(values,key)).map(key=>[key,values[key]]))};
    result.title=String(result.title||'').trim();
    result.businessChannel=existing&&Object.hasOwn(existing,'businessChannel')?existing.businessChannel:'DTC';
    return result;
  }
  function prepareDemandRecord(existing,values) {
    if(existing){assertDemandMutable(existing);if(String(values.demandType||'')!==String(existing.demandType||''))throw new Error('编辑需求不支持修改需求类型。');}
    else if(!currentDemandTypes.some(type=>type.value===values.demandType))throw new Error('请选择需求类型。');
    const owner=String(values.owner||'').trim();
    if(existing&&isDemandFieldRequired(existing,'owner')&&!owner)throw new Error('制作人不能为空。');
    const current=existing?canonicalProgressStatus(existing.status,existing.owner):'';
    const status=!existing||!owner||['待制作','待分配'].includes(current)?initialProgressStatus(owner):current;
    return {...existing,...values,owner,status,demandType:existing?existing.demandType||'':values.demandType};
  }
  function productionDays(requestDate,completionDate,workdays=false) {
    const start=dateValue(requestDate),end=dateValue(completionDate);
    if(!start||!end)return null;
    const startDay=new Date(start+'T00:00:00Z');
    const gap=Math.round((Date.parse(end+'T00:00:00Z')-startDay.getTime())/86400000);
    if(!workdays)return gap;
    if(gap<0)return 1;
    const inclusiveDays=gap+1;
    let weekdays=Math.floor(inclusiveDays/7)*5;
    for(let offset=0;offset<inclusiveDays%7;offset++){
      const weekday=(startDay.getUTCDay()+offset)%7;
      if(weekday>=1&&weekday<=5)weekdays++;
    }
    return Math.max(1,weekdays-1);
  }
  function visualExecutionDefaults(demand,actor,today=now().slice(0,10),byType=false) {
    const saved=Boolean(demand.executionUpdatedAt);
    return {status:visualProgressStatuses.includes(demand.status)?demand.status:(['已交付','已关闭'].includes(demand.status)?'已完成':'制作中'),owner:usesDemandPostNumber(demand,byType)?demand.owner||'':saved?demand.owner||actor:actor,completionDate:saved?demand.completionDate||today:today,version:saved?demand.version||defaultDemandVersion:defaultDemandVersion};
  }
  const versionDigits=input=>/^V?(\d+)$/i.exec(String(input??'').trim())?.[1]||'';
  function validateDemandVersion(input,numericOnly=false) {
    const version=String(input??'').trim();
    if(numericOnly){
      const digits=versionDigits(version);
      if(!digits||digits.length>=demandVersionMaxLength)throw new Error('版本仅支持数字，前缀 V 固定。');
      return 'V'+digits;
    }
    if(!version||version.length>demandVersionMaxLength)throw new Error('请填写版本，最多'+demandVersionMaxLength+'个字符。');
    return version;
  }
  const duplicateMaterialNameMessage='已存在相同的素材命名，请修改版本。';
  function materialNameWithoutVersion(name) {
    const tokens=String(name||'').split('_');
    if(tokens.length!==8||!tokens[6])return '';
    return [...tokens.slice(0,6),tokens[7]].join('_');
  }
  function otherMaterialName(entry,target) {
    return entry.materialId?entry.materialId!==target.materialId:entry.demandId!==target.demandId;
  }
  function materialVersionEntries(store,{naming,materialNaming,completionVersions=false}) {
    const demands=new Map(store.demands.map(d=>[d.id,d]));
    const materialDemandIds=new Set();
    const entries=[];
    const add=(target,names)=>{
      for(const name of new Set(names.filter(Boolean)))entries.push({...target,name,group:materialNameWithoutVersion(name)});
    };
    for(const material of store.materials){
      const demand=demands.get(material.demandId);
      materialDemandIds.add(material.demandId);
      if(material.deletedAt||demand?.deletedAt||(completionVersions&&demand?.status!=='已完成'))continue;
      const generated=demand?materialNaming(material,demand,{version:materialVersion(material,demand)}).name:'';
      add({materialId:material.id,demandId:material.demandId},[generated,material.name]);
    }
    for(const demand of store.demands){
      if(demand.deletedAt||demand.submissionState==='draft'||materialDemandIds.has(demand.id)||
        (completionVersions?demand.status!=='已完成'||!demand.version:!demand.executionUpdatedAt))continue;
      const name=naming(demand,{owner:demand.executionOwner??demand.owner,completionDate:demand.completionDate,version:demand.version}).name;
      add({materialId:'',demandId:demand.id},[name,demand.executionMaterialName]);
    }
    return entries;
  }
  function completionVersion(store,config,{demand,material,nameFor,previousName}) {
    const saved=demand.status==='已完成'?(material?.version||demand.version):'';
    const previous=versionDigits(saved);
    const fallback=previous?'V'+previous:defaultDemandVersion;
    const group=materialNameWithoutVersion(nameFor(defaultDemandVersion));
    if(!group||(previous&&materialNameWithoutVersion(previousName)===group))return fallback;
    const target={materialId:material?.id,demandId:demand.id};
    let highest=0n;
    for(const entry of materialVersionEntries(store,config)){
      if(entry.group!==group||!otherMaterialName(entry,target))continue;
      const digits=versionDigits(entry.name.split('_')[6]);
      if(digits&&BigInt(digits)>highest)highest=BigInt(digits);
    }
    if(!highest)return fallback;
    const next='V'+(highest+1n);
    if(next.length>demandVersionMaxLength)throw new Error('同名素材的版本号已达到上限。');
    return next;
  }
  function matchingMaterialEntries(entries,target) {
    const group=materialNameWithoutVersion(target.nameFor(defaultDemandVersion));
    if(!group)return null;
    return entries.filter(entry=>entry.materialId&&entry.group===group&&otherMaterialName(entry,target));
  }
  function planMaterialVersions(entries,targets) {
    const format=(target,version)=>({target,version,name:target.nameFor(version)});
    const planned=targets.map(target=>target.manual?format(target,target.version):null);
    const reserved=planned.filter(item=>item?.name);
    targets.forEach((target,index)=>{
      if(planned[index])return;
      const group=materialNameWithoutVersion(target.nameFor(defaultDemandVersion));
      const preferred=format(target,target.preferredVersion||defaultDemandVersion);
      if(!group){planned[index]=preferred;return;}
      const used=entries.filter(entry=>otherMaterialName(entry,target)).concat(reserved);
      const retainsExisting=entries.some(entry=>!otherMaterialName(entry,target)&&entry.name===preferred.name);
      if(retainsExisting&&!used.some(entry=>entry.name===preferred.name)){
        planned[index]=preferred;
      }else{
        let highest=0n;
        for(const {name} of used){
          if(materialNameWithoutVersion(name)!==group)continue;
          const number=/^V(\d+)$/i.exec(name.split('_')[6]);
          if(number&&BigInt(number[1])>highest)highest=BigInt(number[1]);
        }
        const suggestion='V'+(highest+1n);
        planned[index]=format(target,suggestion.length<=demandVersionMaxLength?suggestion:'');
      }
      if(planned[index].name)reserved.push(planned[index]);
    });
    return planned.map((item,index)=>({version:item.version,error:item.name&&(
      entries.some(entry=>entry.name===item.name&&otherMaterialName(entry,item.target))||
      planned.some((other,otherIndex)=>otherIndex!==index&&other.name===item.name)
    )?duplicateMaterialNameMessage:''}));
  }
  function assertUniqueMaterialName(store,config,target,name) {
    if(name&&config&&materialVersionEntries(store,config).some(entry=>entry.name===name&&otherMaterialName(entry,target)))
      throw new Error(duplicateMaterialNameMessage);
  }
  const materialUploadLimitMb=50;
  const materialUploadLimit=materialUploadLimitMb*1024*1024;
  function assertMaterialUploadSize(files,previous=[]) {
    const active=files.filter(file=>!file.cleanedAt);
    if(active.reduce((total,file)=>total+file.size,0)<=materialUploadLimit)return;
    const existing=new Map(previous.filter(file=>!file.cleanedAt).map(file=>[file.id,file.size]));
    if(active.some(file=>existing.get(file.id)!==file.size))
      throw new Error('单条素材的本地文件总容量不能超过 '+materialUploadLimitMb+' MB。');
  }
  function normalizeDeliveryMedia(value) {
    const mode = value?.mode === 'url' ? 'url' : 'local';
    const seen = new Set();
    const files = Array.isArray(value?.files) ? value.files.map(file => {
      if (typeof file?.id !== 'string' || !/^[\w-]+$/.test(file.id) || seen.has(file.id) || !['image','video'].includes(file.kind) || !file.name || !Number.isSafeInteger(file.size) || file.size <= 0)
        throw new Error('素材文件信息无效，请重新选择文件。');
      seen.add(file.id);
      return {id:file.id,kind:file.kind,name:String(file.name),size:file.size,mime:String(file.mime||'')};
    }) : [];
    return {mode,files,coverId:seen.has(value?.coverId)?value.coverId:files[0]?.id||''};
  }
  function withDeliveryFileDates(media,previous,at) {
    const existing=new Map((previous?.files||[]).map(file=>[file.id,file]));
    const files=media.files.map(file=>{
      const saved=existing.get(file.id);
      if(!saved)return {...file,uploadedAt:at};
      return {...file,...(saved.uploadedAt&&{uploadedAt:saved.uploadedAt}),...(saved.cleanedAt&&{cleanedAt:saved.cleanedAt})};
    });
    assertMaterialUploadSize(files,previous?.files);
    return {...media,files};
  }
  function writeExecutionDelivery(store,d,{status,owner,completionDate,version,days,url,urlMode,naming,at,actor,material,media,reexecuting=false}) {
    assertMaterialCanAddFiles(material,media);
    const savedMedia=media&&withDeliveryFileDates(media,material?.media,at);
    Object.assign(d,{status,owner,executionOwner:owner,executionUrl:url,executionUrlMode:urlMode==='auto'?'auto':'manual',completionDate,version,productionDays:days,executionUpdatedAt:at,completedAt:status==='已完成'?completionDate:'',executionMethod:d.executionMethod||'人工制作'});
    if(reexecuting)d.executionMaterialId='';
    if(naming)d.executionMaterialName=naming.missing?.length?'':naming.name;
    if(status==='制作中'&&!d.startedAt)d.startedAt=at;
    if(!material&&!url&&!media?.files.length&&status!=='已完成')return null;

    const metadata={
      ...Object.fromEntries(materialBusinessFields.filter(key=>Object.hasOwn(d,key)).map(key=>[key,clone(d[key])])),
      type:({IMG:'图片',VID:'视频',GIF:'GIF'}[d.materialType]||d.materialType||'图片'),
      url,deliveredBy:owner,deliveredAt:completionDate,version,productionDays:days,updatedAt:at
    };
    if (savedMedia) metadata.media = savedMedia;
    if(naming){
      metadata.name=naming.missing?.length?'':naming.name;
      metadata.namingRuleVersion='visual-schedule-v1';
      if(material?.name&&material.name!==metadata.name&&!material.legacyName)metadata.legacyName=material.name;
    }
    if(material)Object.assign(material,metadata);
    else{
      material={id:uid('MAT'),demandId:d.id,name:d.title,originalCode:'',sourceType:'人工制作',source:{system:'PLATFORM'},createdAt:at,createdBy:actor,...metadata};
      (store.materials??=[]).push(material);
    }
    d.executionMaterialId=material.id;
    return material;
  }
  function compactDeliveryTarget(store,d,config,completionDate=dateValue(d.completionDate)||dateValue(now())) {
    const materials=store.materials.filter(item=>item.demandId===d.id&&!item.deletedAt);
    const material=materials.length>1?materials.find(item=>item.id===d.executionMaterialId):materials[0];
    const digits=versionDigits(d.version);
    const preferredVersion=digits&&digits.length<demandVersionMaxLength?'V'+digits:defaultDemandVersion;
    return {demandId:d.id,materialId:material?.id,preferredVersion,version:preferredVersion,
      manual:d.versionMode==='manual'||(!d.versionMode&&preferredVersion!==defaultDemandVersion),
      nameFor:version=>config.naming(d,{owner:d.owner,completionDate,version}).name};
  }
  function completeDemandOnSubmission(store,d,{at,actor,version,namingProvider,materialAddress,useDraftMaterial=false,versionConfig=null}) {
    const completionDate=(versionConfig&&dateValue(d.completionDate))||dateValue(at),owner=String(d.owner??'').trim();
    const materials=(store.materials||[]).filter(item=>item.demandId===d.id&&!item.deletedAt);
    const material=materials.length>1?materials.find(item=>item.id===d.executionMaterialId):materials[0];
    if(materials.length>1&&!material)throw new Error('该需求存在多份历史素材，请先核对素材关联。');
    if(versionConfig){
      const target=compactDeliveryTarget(store,d,versionConfig,completionDate);
      try{
        if(versionConfig.completionVersions)version=completionVersion(store,versionConfig,{
          demand:d,material,nameFor:target.nameFor,previousName:material?.name||d.executionMaterialName
        });
        else{
          const planned=planMaterialVersions(materialVersionEntries(store,versionConfig),[target])[0];
          if(planned.error)throw new Error(planned.error);
          version=validateDemandVersion(planned.version,true);
        }
      }catch(error){throw Object.assign(error,{field:'version'});}
    }
    const draft = d.draftMaterial;
    const media = (draft || useDraftMaterial && d.demandType === 'ad-team') ? normalizeDeliveryMedia(draft?.media) : undefined;
    const usePostUrl=Boolean(versionConfig&&d.demandType===influencerDemandType);
    const manual=usePostUrl?Boolean(draft?.urlMode==='manual'&&draft.url):
      (media ? draft?.urlMode!=='auto' : Boolean(material&&d.executionUrlMode==='manual'));
    const generate=()=>materialAddress?.(d,completionDate)
      ??generateMaterialAddress({completionDate,producer:owner,businessChannel:d.businessChannel,channelCategory:d.channelCategory,spu:d.spu});
    const address=manual?(media?draft?.url:material.url):
      usePostUrl?(safeUrl(d.influencerHomepage)?String(d.influencerHomepage).trim():''):generate();
    const url=isMaterialAddress(address)?String(address).trim():'';
    const naming=namingProvider?.(d,{owner,completionDate,version});
    return writeExecutionDelivery(store,d,{
      status:'已完成',owner,completionDate,version,days:productionDays(d.requestDate,completionDate,true),
      url,urlMode:manual?'manual':'auto',naming,at,actor,material,media
    });
  }
  function saveDemandExecution(store,demandId,input,actor='管理员',validOwners=[],namingProvider=null,byType=false,versionConfig=null) {
    const d=store.demands.find(v=>v.id===demandId);if(!d)throw new Error('需求不存在。');
    const reexecuting=byType&&canReexecuteDemand(store,d);
    if(!canExecuteDemand(d)&&!reexecuting)assertDemandMutable(d);
    if(d.submissionState==='draft')throw new Error('请先提交需求，再执行制作。');
    if(d.status==='待分配')throw new Error('请先分配制作人，再执行需求。');
    if(!currentDemandTypes.some(type=>type.value===d.demandType))throw new Error('请先补充需求类型。');
    const preserveOwner=!Object.hasOwn(input,'owner');
    const owner=preserveOwner?String(d.owner??''):String(input.owner||'').trim();
    const status=String(input.status||''),completionDate=String(input.completionDate||''),url=String(input.url||'').trim();
    if(!(preserveOwner?executionStatuses:visualProgressStatuses).includes(status))throw new Error('请选择有效的进度状态。');
    if(!preserveOwner)validateProducer(d,owner,validOwners,isDemandFieldRequired({...d,status},'owner'),byType);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(completionDate)||dateValue(completionDate)!==completionDate)throw new Error('请选择有效的完成日期。');
    const hidesRequestDate=byType&&isCompactDemandType(d.demandType);
    const days=productionDays(d.requestDate,completionDate,byType);
    if(!hidesRequestDate&&days===null&&(isDemandFieldRequired(d,'requestDate')||String(d.requestDate??'').trim()))throw new Error('请先在需求基础信息中补充有效的下需日期。');
    if(!hidesRequestDate&&dateValue(d.requestDate)>completionDate)throw new Error('完成日期不能早于下需日期。');
    const media = input.media ? normalizeDeliveryMedia(input.media) : undefined;
    if(!url&&!media&&!isCompactDemandType(d.demandType))throw new Error('请填写素材URL。');
    if(url&&!isMaterialAddress(url))throw new Error('请填写有效的 HTTP/HTTPS 链接或局域网共享路径。');
    const mats=store.materials.filter(m=>m.demandId===demandId&&!m.deletedAt);
    let material;
    if(mats.length>1){material=mats.find(m=>m.id===input.materialId);if(!material)throw new Error('该需求有多份历史素材，请明确选择本次更新的素材记录。');}
    else {material=mats[0];if(input.materialId&&input.materialId!==material?.id)throw new Error('关联素材已变化，请重新打开执行需求。');}
    if(material||url||media?.files.length||status==='已完成')assertMaterialWrite(store,demandId,material?.id||'');
    // Validate everything before writing so failed execution cannot partially change demand/material.
    const nameFor=version=>namingProvider?.(d,{owner,completionDate,version});
    const version=versionConfig?.completionVersions
      ?(status==='已完成'?completionVersion(store,versionConfig,{
        demand:d,material,nameFor:value=>nameFor(value)?.name,previousName:material?.name||d.executionMaterialName
      }):'')
      :validateDemandVersion(input.version,versionConfig?.numericVersions);
    const naming=nameFor(version);
    if(!versionConfig?.completionVersions)assertUniqueMaterialName(store,versionConfig,{materialId:material?.id,demandId},naming?.name);
    const at=now(),previous=d.status;
    material=writeExecutionDelivery(store,d,{status,owner,completionDate,version,days,url,urlMode:input.urlMode,naming,at,actor,material,media,reexecuting});
    appendLog(d,reexecuting?'重新执行需求':'执行需求',progressLabel(previous)+' → '+progressLabel(status)+(d.demandType===influencerDemandType?'；帖子编号：':'；制作人：')+owner+'；完成日期：'+completionDate+(version?'；版本：'+version:'')+'；制作周期：'+(days===null?'未计算':days+'天')+(material?'；素材：'+material.id:''),actor);
    return {demand:d,material};
  }
  function saveVisualExecution(store,demandId,input,actor='管理员',validOwners=[]) {
    const demand=store.demands.find(d=>d.id===demandId);
    if(demand?.demandType!=='visual-team')throw new Error('该执行表单仅适用于视觉组制作需求。');
    assertDemandMutable(demand);
    return saveDemandExecution(store,demandId,input,actor,validOwners);
  }
  function demandDeliverySummary(store,demandId,workdays=false) {
    const d=store.demands.find(d=>d.id===demandId);
    if(!d)return null;
    if(d.submissionState==='draft'){
      if(!d.completionDate&&!d.version&&!d.executionUrl)return null;
      const days=productionDays(d.requestDate,d.completionDate,workdays);
      return {name:d.executionMaterialName||'',url:d.executionUrl||'',version:d.version||'',owner:d.executionOwner??d.owner??'',completionDate:d.completionDate||'',productionDays:days!==null&&days>=0?days:null};
    }
    if(!d.executionUpdatedAt&&!d.materialUrlUpdatedAt)return null;
    // Existing execution records used a stable material ID before URL/owner snapshots were added.
    const material=store.materials.find(m=>m.id===d.executionMaterialId&&m.demandId===d.id);
    if(!d.executionUpdatedAt)return {name:material?.name||'',url:d.executionUrl||'',version:'',owner:'',completionDate:'',productionDays:null};
    const date=d.completionDate||'';
    const days=!workdays&&typeof d.productionDays==='number'?d.productionDays:productionDays(d.requestDate,date,workdays);
    return {name:d.executionMaterialName??material?.name??'',url:Object.prototype.hasOwnProperty.call(d,'executionUrl')?d.executionUrl:material?.url||'',version:d.version||'',owner:Object.prototype.hasOwnProperty.call(d,'executionOwner')?d.executionOwner:d.owner||'',completionDate:date,productionDays:days};
  }
  const META_ADS='Meta Ads', GOOGLE_ADS='Google Ads';
  const advertisingPlatforms=[META_ADS,GOOGLE_ADS];
  const googleAdvertisingNameRuleVersion='google-v40';
  const googleAdvertisingFields={campaignType:'广告系列类型',sublevelType:'子层级类型',spu:'SPU',materialCategory:'素材类型',materialVersion:'素材版本'};
  function googleAdFieldValues(value) {
    const values=Array.isArray(value)?value:[value];
    return [...new Set(values.filter(item=>typeof item==='string').map(item=>item.trim()).filter(Boolean))];
  }
  const advertisingAccounts=[
    {value:'1141062532205649',label:'女装-FIOBOC-WM-261008-1'},
    {value:'3488992931278762',label:'阿语-FIOBOC-SA-261008-1'},
    {value:'1594112304332497',label:'男装-FIOBOC-2023.04.18'},
    {value:'796787292349079',label:'男装-FIOBOC-24.08.26-10'},
    {value:'1226736702916066',label:'女装-FIOBOC-26.03.06-19'},
    {value:'1177093920096050',label:'男装-FIOBOC 24.04.29-7'},
    {value:'932323558648506',label:'男装-FIOBOC-24.07.18-8'},
    {value:'1613033863547531',label:'男装-FIOBOC-260821-5'},
    {value:'1268023166396926',label:'女装-FIOBOC-260820-4'},
    {value:'1704937850764924',label:'男装-FIOBOC-260820-3'},
    {value:'1090342100015718',label:'男装-FIOBOC-260820-2'},
    {value:'1046136031726638',label:'男装-FIOBOC-260820-1'},
    {value:'1306248644776144',label:'西语-FIOBOC-MX-260907-1'},
    {value:'1762809401280230',label:'阿语-FIOBOC-SA-260910-1'}
  ];
  const legacyMetaAccounts=[{value:'ACC-META-US',label:'Meta 美国主账户'},{value:'ACC-META-EU',label:'Meta 欧洲账户'}];
  const googleAdvertisingAccount=Object.freeze({value:'806-068-4360',label:'Fioboc01'});
  function normalizeAdvertisingPlatform(value) {
    const token=String(value??'').trim().toLowerCase();
    if(['meta ads','meta','facebook','fb'].includes(token))return META_ADS;
    if(['google ads','google'].includes(token))return GOOGLE_ADS;
    return '';
  }
  function advertisingAccount(n) {
    const id=String(n.adAccountId||''),known=[...advertisingAccounts,googleAdvertisingAccount,...legacyMetaAccounts].find(a=>a.value===id);
    return {value:id,label:n.adAccountName||known?.label||id};
  }
  const advertisingNameToken=(value,label)=>[String(value??'').trim(),label];
  function advertisingNameStateFromGroups(previewGroups) {
    const missing=previewGroups.flat().filter(([value])=>!value).map(([,label])=>label);
    const name=missing.length?'':previewGroups.map(group=>group.map(([value])=>value).join('')).join('_');
    return {name,missing,previewGroups};
  }
  function advertisingNameState({spu='',adPage='',materialSource='',landingPage='',promoterCode='',completionDate='',materialId='',materialCategory=''}) {
    const token=advertisingNameToken;
    return advertisingNameStateFromGroups([
      [token(spu,'SPU')], [token(adPage,'投放主页')], [token(materialSource,'素材来源')], [token(landingPage,'落地页')],
      [token(promoterCode,'推广人'),token((dateValue(completionDate)||'').replaceAll('-',''),'素材完成日期')],
      [token(materialId,'素材ID')], [token(materialCategory,'素材类型')]
    ]);
  }
  function googleSublevelIdentifier(value) {
    if(!/\p{Script=Han}/u.test(value))return value;
    const candidates=value.match(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g)||[];
    return candidates.reduce((identifier,candidate)=>candidate.length>identifier.length?candidate:identifier,'');
  }
  function googleAdvertisingNameState({campaignType,sublevelType,spu,materialCategory,materialVersion,landingPage,promoter,adCreatedAt},dateLabel='广告创建时间') {
    const token=advertisingNameToken;
    const sublevels=googleAdFieldValues(googleAdFieldValues(sublevelType).map(googleSublevelIdentifier));
    const spus=googleAdFieldValues(googleAdFieldValues(spu).flatMap(value=>value.split(/[、，,；;+\r\n]+/)));
    return advertisingNameStateFromGroups([
      [token(campaignType,'广告系列类型')],
      [token(sublevels.join('+'),'子层级类型')],
      [token(spus.join('+'),'SPU')],
      [token(materialCategory,'素材类型')],
      [token(materialVersion,'素材版本')],
      [token(String(landingPage??'').replaceAll('/',''),'落地页')],
      [token(promoter,'推广人'),token((dateValue(adCreatedAt)||'').replaceAll('-',''),dateLabel)]
    ]);
  }
  function googleAdRequiresMaterialUrl(materialId,existingUrl) {
    return Boolean(materialId||String(existingUrl??'').trim());
  }
  function advertisingNamingContext(store,materialId,existing=null,config={}) {
    const material=store.materials.find(m=>m.id===materialId&&!m.deletedAt);
    if(!material)throw new Error('素材关联无效或已删除，请重新选择素材创建广告。');
    if(existing?.deletedAt)throw new Error('广告记录已删除。');
    const demand=store.demands.find(d=>d.id===material.demandId);
    if(existing&&existing.materialId!==materialId)throw new Error('不支持修改广告所关联的素材。');
    const category=material.materialCategory||demand?.materialCategory||'';
    return {spu:existing?.spuSnapshot??material.spu??demand?.spu??'',completionDate:existing?.completionDateSnapshot||(material.deliveredAt||material.completionDate||demand?.completionDate||''),materialId:material.id,materialCategory:existing?.materialCategorySnapshot??(config.categoryCode?config.categoryCode(category):category)};
  }
  function advertisingTimestamp(value) {
    const match=String(value??'').trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
    if(!match||dateValue(match[1])!==match[1]||+match[2]>23||+match[3]>59||+(match[4]||0)>59)return '';
    return match[1]+' '+match[2]+':'+match[3]+':'+(match[4]||'00');
  }
  function advertisingDate(value) {
    const text=String(value??'').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(text)?dateValue(text)||'':advertisingTimestamp(text).slice(0,10);
  }
  function saveAdvertisingNaming(store,materialId,input,actor='管理员',config={}) {
    const existing=input.id?store.namings.find(n=>n.id===input.id&&!n.deletedAt):null;
    if(input.id&&!existing)throw new Error('广告命名记录不存在或已删除。');
    const text=(key,limit=200)=>{const value=String(input[key]??(key==='remark'?existing?.remark:'')??'').trim();if(value.length>limit)throw new Error('输入内容超过允许长度。');return value;};
    const platform=normalizeAdvertisingPlatform(input.platform);
    const creatingStandalone=!existing&&!materialId&&config.allowStandalone;
    if(creatingStandalone&&platform!==GOOGLE_ADS)throw new Error('独立新增广告命名的投放平台固定为 Google Ads。');
    if(!platform)throw new Error('请选择 Meta Ads 或 Google Ads。');
    if(!existing&&platform===GOOGLE_ADS&&!creatingStandalone)throw new Error('请在「广告命名」页切换至 Google Ads 后手动新增。');
    if(existing&&(normalizeAdvertisingPlatform(existing.platform)||META_ADS)!==platform)throw new Error('已创建的广告命名不能更改投放平台。');
    const landingPage=text('landingPage'),promoter=text('promoter'),adId=text('adId'),remark=text('remark',1500);
    if(config.landingPageValues){
      if(!landingPage||(!config.landingPageValues.includes(landingPage)&&String(existing?.landingPage??'').trim()!==landingPage))throw new Error('请选择落地页选项。');
    }else if(!landingPage)throw new Error('请填写落地页。');
    if(!promoter||!(config.users||[]).includes(promoter))throw new Error('请选择平台内的推广人。');
    const at=now(),common={...existing,id:existing?.id||uid('ADN'),platform,landingPage,promoter,adId,remark,source:existing?.source||{system:'PLATFORM'},createdBy:existing?.createdBy||actor,createdAt:existing?.createdAt||at,updatedAt:at};
    let record;
    if(platform===META_ADS){
      const context=advertisingNamingContext(store,materialId,existing,config);
      const adPage=text('adPage'),materialSource=text('materialSource'),adAccountId=text('adAccountId');
      if(!adPage||(!(config.pageValues||[]).includes(adPage)&&existing?.adPage!==adPage))throw new Error('请选择当前配置中的投放主页。');
      if(!materialSource||(!(config.sourceValues||[]).includes(materialSource)&&existing?.materialSource!==materialSource))throw new Error('请选择当前配置中的素材来源。');
      const account=advertisingAccounts.find(a=>a.value===adAccountId)||(existing&&String(existing.adAccountId||'')===adAccountId?advertisingAccount(existing):null);
      if(!adAccountId||!account)throw new Error('请选择广告账户。');
      const promoterCode=config.producerInitials?.(promoter)||'';
      const generated=advertisingNameState({...context,adPage,materialSource,landingPage,promoterCode});
      const adIdSource=input.markManualAdId||adId!==String(existing?.adId??'')?'manual':existing?.adIdSource;
      record={...common,materialId,adPage,materialSource,adName:generated.name||existing?.adName||'',spuSnapshot:context.spu,completionDateSnapshot:dateValue(context.completionDate),materialCategorySnapshot:context.materialCategory,promoterInitialsSnapshot:promoterCode,adAccountId,adAccountName:account.label,namingRuleVersion:'ad-v11',...(adIdSource&&{adIdSource})};
    }else{
      const standalone=!materialId;
      if(existing&&(existing.materialId||'')!==(materialId||''))throw new Error('不支持修改广告所关联的素材。');
      if(standalone&&(!config.allowStandalone||(existing&&existing.entryMode!=='standalone')))throw new Error('请从 Google Ads 列表新增独立命名。');
      const material=standalone?null:store.materials.find(m=>m.id===materialId&&!m.deletedAt);
      if(!standalone&&!material)throw new Error('素材关联无效或已删除，请重新选择素材。');
      const demand=material?store.demands.find(d=>d.id===material.demandId):null;
      const adCreatedAt=advertisingDate(input.adCreatedAt);
      const materialUrl=text('materialUrl',2048);
      if(!adCreatedAt)throw new Error('请填写有效的'+(config.googleDateLabel||'广告创建时间')+'。');
      const urlRequired=googleAdRequiresMaterialUrl(materialId,existing?.materialUrl);
      if(!config.omitAdvertisingUrl&&(urlRequired||materialUrl)&&!isMaterialAddress(materialUrl))throw new Error('请填写有效的素材URL（HTTP/HTTPS 链接或局域网共享路径）。');
      const account=existing?.adAccountId?advertisingAccount(existing):googleAdvertisingAccount;
      if((creatingStandalone||input.adAccountId)&&input.adAccountId!==account.value)throw new Error('Google Ads 广告账户不可更改。');
      const generatesName=creatingStandalone||existing?.namingRuleVersion===googleAdvertisingNameRuleVersion;
      const usesOptions=generatesName||Array.isArray(existing?.sublevelType);
      const sublevelType=usesOptions?googleAdFieldValues(input.sublevelType):text('sublevelType');
      const previousCategory=existing?advertisingMaterialCategory(existing,material,demand):'';
      const category=existing&&input.materialCategory===undefined?previousCategory:text('materialCategory');
      const fields={campaignType:text('campaignType'),sublevelType,spu:text('spu'),materialCategory:category,materialVersion:text('materialVersion')};
      if(config.numericVersions&&fields.materialVersion)fields.materialVersion=validateDemandVersion(fields.materialVersion,true);
      if(generatesName){
        const missing=Object.keys(googleAdvertisingFields).filter(key=>!googleAdFieldValues(fields[key]).length).map(key=>googleAdvertisingFields[key]);
        if(missing.length)throw new Error('请填写：'+missing.join('、'));
      }
      for(const key of usesOptions?googleAdvertisingMultiKeys:['materialCategory']){
        const previous=key==='materialCategory'?previousCategory:existing?.[key];
        const allowed=[...(config.googleOptions?.[key]||[]),...googleAdFieldValues(previous)];
        if((key!=='sublevelType'&&Array.isArray(input[key]))||googleAdFieldValues(fields[key]).some(value=>!allowed.includes(value)))throw new Error('请选择有效的'+googleAdvertisingFields[key]+'。');
      }
      let adName;
      if(generatesName){
        const generated=googleAdvertisingNameState({...fields,landingPage,promoter,adCreatedAt},config.googleDateLabel);
        if(!generated.name)throw new Error('请填写可用于广告命名的'+generated.missing.join('、')+'。');
        if(generated.name.length>2048)throw new Error('生成的广告名称最多2048个字符，请缩短命名字段。');
        adName=generated.name;
      }else{
        adName=text('adName',2048);
        if(!adName)throw new Error('请填写广告名称。');
      }
      const {spu,materialCategory,...details}=fields;
      record={...common,...details,materialId:materialId||'',entryMode:standalone?'standalone':'material',adName,adCreatedAt,...(!config.omitAdvertisingUrl&&{materialUrl}),adAccountId:account.value,adAccountName:account.label,spuSnapshot:spu,materialCategorySnapshot:materialCategory,
        ...(generatesName?{namingRuleVersion:googleAdvertisingNameRuleVersion}:{})};
    }
    if(record.demandId&&!record.legacyDemandId)record.legacyDemandId=record.demandId;
    delete record.demandId;
    if(existing?.adName&&existing.adName!==record.adName&&!existing.legacyAdName)record.legacyAdName=existing.adName;
    if(existing)store.namings.splice(store.namings.indexOf(existing),1,record);else store.namings.push(record);
    return record;
  }
  function createAdvertisingNamings(store,materialIds,input,actor='管理员',config={}) {
    const ids=[...new Set(materialIds)];
    if(!ids.length)throw new Error('请先勾选素材。');
    if(normalizeAdvertisingPlatform(input.platform)!==META_ADS)throw new Error('从素材批量创建的投放平台固定为 Meta Ads。');
    const eligible=new Set(materialRows(store).map(row=>row.material.id));
    if(ids.some(id=>!eligible.has(id)))throw new Error('仅支持已完成需求产生的有效素材，请刷新后重新选择。');
    const next=clone(store),values={...input};delete values.id;
    const records=ids.map(id=>saveAdvertisingNaming(next,id,values,actor,config));
    store.namings=next.namings;return records;
  }
  function deleteMaterials(store,materialIds,actor='管理员') {
    const ids=[...new Set(materialIds)],eligible=new Set(materialRows(store).map(row=>row.material.id));
    if(!ids.length)throw new Error('请先勾选素材。');
    if(ids.some(id=>!eligible.has(id)||!canDeleteMaterial(store,store.materials.find(m=>m.id===id))))throw new Error('仅支持批量删除未创建过广告命名的素材，请先取消勾选广告命名数>0的素材');
    const next=clone(store);ids.forEach(id=>deleteMaterial(next,id,actor));store.materials=next.materials;return ids;
  }
  function attachMaterialFiles(store,materialId,input,actor='管理员') {
    const row=materialRows(store).find(item=>item.material.id===materialId);
    if(!row)throw new Error('素材不存在或已删除，请刷新列表后重试。');
    const material=row.material;
    if(row.namingCount>0)throw new Error('已有广告命名的素材不支持上传文件。');
    if(materialUploadExpired(material))throw new Error('已到素材清理时间，不支持上传文件。');
    if(material.media?.files?.length)throw new Error('素材已存在文件，请刷新后查看。');
    const media=normalizeDeliveryMedia({...input,mode:'local'});
    if(!media.files.length)throw new Error('请选择要上传的素材文件。');
    material.media=withDeliveryFileDates(media,material.media,now());
    appendLog(material,'上传素材文件','上传 '+media.files.length+' 个文件',actor);
    return material;
  }
  function updateMaterialDetails(store,materialId,input,actor='管理员',config={}) {
    const row=materialRows(store).find(item=>item.material.id===materialId);
    if(!row||row.namingCount>0)throw new Error('仅支持编辑广告命名数为0的有效素材，请刷新列表后重试。');
    const {material:m,demand:d}=row;
    const completionDate=String(input.completionDate??''),url=String(input.url??'').trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(completionDate)||dateValue(completionDate)!==completionDate)throw new Error('请选择有效的完成日期。');
    if(!isCompactDemandType(d.demandType)&&dateValue(d.requestDate)>completionDate)throw new Error('完成日期不能早于下需日期。');
    const at=now();
    assertMaterialCanAddFiles(m,input.media);
    const media = input.media ? withDeliveryFileDates(normalizeDeliveryMedia(input.media),m.media,at) : undefined;
    if(!url&&!media&&!isCompactDemandType(d.demandType))throw new Error('请填写素材URL。');
    if(url&&!isMaterialAddress(url))throw new Error('请填写有效的 HTTP/HTTPS 链接或局域网共享路径。');
    const previousVersion=materialVersion(m,d),previousDate=dateValue(m.deliveredAt||d.completionDate)||'';
    const previousName=m.name||config.naming?.(m,d,{version:previousVersion,completionDate:previousDate})?.name;
    const version=config.versionConfig?.completionVersions?completionVersion(store,config.versionConfig,{
      demand:d,material:m,nameFor:value=>config.naming?.(m,d,{version:value,completionDate})?.name,previousName
    }):validateDemandVersion(input.version,config.versionConfig?.numericVersions);
    const changeVersion=version!==previousVersion,changeDate=completionDate!==previousDate,changeUrl=url!==String(m.url||'').trim();
    const changeMedia=Boolean(media&&JSON.stringify(media)!==JSON.stringify(m.media));
    const naming=config.naming?.(m,d,{version,completionDate});
    if(!config.versionConfig?.completionVersions)assertUniqueMaterialName(store,config.versionConfig,{materialId,demandId:d.id},naming?.name);
    const changeName=config.versionConfig?.completionVersions&&naming?.name&&naming.name!==m.name;
    if(!changeVersion&&!changeDate&&!changeUrl&&!changeMedia&&!changeName)return {material:m,demand:d};
    const siblings=store.materials.filter(item=>item.demandId===d.id&&!item.deletedAt);
    const primary=siblings.find(item=>item.id===d.executionMaterialId)||(siblings.length===1?siblings[0]:null);
    const syncDemand=primary?.id===materialId||changeUrl;
    const days=productionDays(d.requestDate,completionDate,true);
    const metadata={version,deliveredAt:completionDate,productionDays:days,url,updatedAt:at};
    if (media) metadata.media = media;
    if(naming?.name&&!naming.missing?.length){
      metadata.name=naming.name;metadata.namingRuleVersion='visual-schedule-v1';
      if(m.name&&m.name!==naming.name&&!m.legacyName)metadata.legacyName=m.name;
    }
    const detail='素材：'+materialId+(changeVersion?'；版本：'+previousVersion+' → '+version:'')+(changeDate?'；完成日期：'+(previousDate||'空')+' → '+completionDate:'')+(changeUrl?'；素材URL已更新':'')+(changeMedia?'；素材文件或来源已更新':'');
    // Preserve the effective values of other historical materials that still inherit demand fields.
    if(syncDemand){
      for(const sibling of siblings){
        if(sibling.id===materialId)continue;
        if(version!==d.version&&!sibling.version)sibling.version=materialVersion(sibling,d);
        if(completionDate!==d.completionDate&&!sibling.deliveredAt&&d.completionDate)sibling.deliveredAt=d.completionDate;
      }
    }
    Object.assign(m,metadata);appendLog(m,'编辑素材',detail,actor);
    if(syncDemand){
      Object.assign(d,{executionMaterialId:m.id,version,completionDate,productionDays:days,executionUpdatedAt:at,
        executionMaterialName:m.name||'',executionOwner:m.deliveredBy||d.executionOwner||d.owner||'',executionUrl:url,
        executionUrlMode:input.urlMode==='auto'?'auto':'manual',completedAt:completionDate});
      if(changeUrl)d.materialUrlUpdatedAt=at;
    }
    appendLog(d,'编辑素材',detail,actor);
    return {material:m,demand:d};
  }
  function sourceKey(source) {return JSON.stringify([source.system,source.baseId,source.tableId,source.recordId,source.entity,source.split||'0']);}
  function appendLog(demand, action, detail, actor='管理员') {demand.logs=demand.logs||[];demand.logs.unshift({id:uid('LOG'),at:now(),actor,action,detail});demand.updatedAt=now();}
  function completionIssue(store,demand) {
    if(!currentDemandTypes.some(type=>type.value===demand.demandType))return '请先补充需求类型。';
    if(!store.materials.some(m=>m.demandId===demand.id&&!m.deletedAt&&(m.media||isCompactDemandType(demand.demandType)||isMaterialAddress(m.url))))return '确认完成前，请记录该份素材地址（URL）。';
    return '';
  }
  function assertCompletion(store,demand) {const issue=completionIssue(store,demand);if(issue)throw new Error(issue);}
  function activeMaterialAdvertisements(store,materialId) {return store.namings.filter(n=>!n.deletedAt&&n.materialId===materialId);}
  function canDeleteMaterial(store,material) {return Boolean(material)&&!material.deletedAt&&activeMaterialAdvertisements(store,material.id).length===0;}
  function deleteMaterial(store,id,actor='管理员') {
    const material=store.materials.find(m=>m.id===id);if(!material||material.deletedAt)throw new Error('素材不存在或已删除，请刷新列表。');
    if(!canDeleteMaterial(store,material))throw new Error('该素材存在投放广告，请先删除关联广告后再删除素材。');
    Object.assign(material,{deletedAt:now(),deletedBy:actor});appendLog(material,'删除素材','素材从业务列表移除，来源需求交付记录保留',actor);
    return material;
  }
  function deleteAdvertisingNaming(store,id,actor='管理员') {
    const naming=store.namings.find(n=>n.id===id);if(!naming||naming.deletedAt)throw new Error('广告记录不存在或已删除，请刷新列表。');
    Object.assign(naming,{deletedAt:now(),deletedBy:actor});appendLog(naming,'删除投放广告','广告记录从业务列表移除，关联素材保留',actor);
    return naming;
  }
  function deleteAdvertisingNamings(store,ids,actor='管理员'){
    const selected=[...new Set(ids)];
    if(!selected.length)throw new Error('请先勾选广告命名记录。');
    const next=clone(store);
    selected.forEach(id=>deleteAdvertisingNaming(next,id,actor));
    store.namings=next.namings;
    return selected;
  }
  function advertisingRows(store) {
    return store.namings.flatMap(naming=>{
      if(naming.deletedAt)return [];
      const material=store.materials.find(m=>m.id===naming.materialId&&!m.deletedAt);
      if(material)return [{naming,material,demand:store.demands.find(d=>d.id===material.demandId)||null}];
      return !naming.materialId&&naming.entryMode==='standalone'&&normalizeAdvertisingPlatform(naming.platform)===GOOGLE_ADS?[{naming,material:null,demand:null}]:[];
    });
  }
  // Old parent IDs remain audit data only. Material IDs are the sole active ad relation.
  const materialBusinessFields=['spu','materialCategory','expression','mainSellingPoint','secondarySellingPoint','scene','materialType','influencerAccount'];
  function normalizeAdvertisingRelations(store) {
    let changed=false;
    store.materials.forEach(material=>{const demand=store.demands.find(d=>d.id===material.demandId);if(!demand)return;materialBusinessFields.forEach(key=>{if(!Object.hasOwn(material,key)&&Object.hasOwn(demand,key)){material[key]=clone(demand[key]);changed=true;}});});
    store.namings.forEach(n=>{if(Object.hasOwn(n,'demandId')){if(n.demandId&&!n.legacyDemandId)n.legacyDemandId=n.demandId;delete n.demandId;changed=true;}});
    if(store.adMaterialRelationSchemaVersion!==1){store.adMaterialRelationSchemaVersion=1;changed=true;}
    return changed;
  }
  function advertisingMaterialCategory(n,material,demand) {
    return n?.materialCategorySnapshot??n?.materialCategory??(material?.materialCategory||demand?.materialCategory||'');
  }
  function advertisingRecordContext(store,n,material) {
    const demand=store.demands.find(d=>d.id===material?.demandId);
    return {adName:n.adName||'',materialId:material?.id||'',materialName:material?.name||'',landingPage:n.landingPage||'',adAccountId:advertisingAccount(n).value,adId:n.adId||'',createdAt:n.createdAt||'',creator:n.createdBy||n.createdById||'',platform:normalizeAdvertisingPlatform(n.platform)||META_ADS,spu:n.spuSnapshot??material?.spu??demand?.spu??'',adPage:n.adPage||'',materialSource:n.materialSource||'',promoter:n.promoter??n.createdBy??'',completionDate:dateValue(n.completionDateSnapshot||material?.deliveredAt||material?.completionDate||demand?.completionDate),adCreatedAt:dateValue(n.adCreatedAt||n.createdAt)||'',materialUrl:n.materialUrl??material?.url??'',materialVersion:n.materialVersion??material?.version??demand?.version??'',campaignType:n.campaignType||'',sublevelType:n.sublevelType||'',materialCategory:advertisingMaterialCategory(n,material,demand)};
  }
  const googleAdvertisingMultiFilters=Object.fromEntries(['campaignType','sublevelType','materialCategory'].map(key=>[key,googleAdvertisingFields[key]]));
  const googleAdvertisingMultiKeys=Object.keys(googleAdvertisingMultiFilters);
  const advertisingMultiFilters=['adPage','materialSource','promoter'];
  const advertisingFilterDefaults={platform:META_ADS,adName:'',materialId:'',spu:'',adPage:'',materialSource:'',promoter:'',completionStart:'',completionEnd:'',createdStart:'',createdEnd:''};
  const sharedCurrentAdFilters={platform:META_ADS,adName:'',spu:'',landingPage:'',promoter:'',adId:'',recordCreatedStart:'',recordCreatedEnd:'',creator:''};
  const metaCurrentAdFilters={...sharedCurrentAdFilters,materialId:'',materialName:'',adPage:'',materialSource:'',adAccountId:'',completionStart:'',completionEnd:''};
  const googleCurrentAdFilters={...sharedCurrentAdFilters,campaignType:'',sublevelType:'',materialCategory:'',materialVersion:'',launchStart:'',launchEnd:''};
  const metaCurrentAdMultiFields=['adPage','materialSource','adAccountId','promoter','creator'];
  const googleCurrentAdMultiFields=[...googleAdvertisingMultiKeys,'materialVersion','promoter','creator'];
  function normalizeAdvertisingFilters(input={},multiple=false) {
    if(multiple){
      const platform=normalizeAdvertisingPlatform(input?.platform)||META_ADS,google=platform===GOOGLE_ADS;
      const f=normalizeFilterFields(input,google?googleCurrentAdFilters:metaCurrentAdFilters,google?googleCurrentAdMultiFields:metaCurrentAdMultiFields);
      f.platform=platform;
      // Previously, the Google Ads business date used the createdStart/End filter keys.
      if(google){
        if(input?.launchStart===undefined)f.launchStart=String(input?.createdStart||'').trim().slice(0,200);
        if(input?.launchEnd===undefined)f.launchEnd=String(input?.createdEnd||'').trim().slice(0,200);
      }
      return f;
    }
    const f=normalizeFilterFields(input,advertisingFilterDefaults);
    f.platform=normalizeAdvertisingPlatform(f.platform)||META_ADS;
    for(const key of f.platform===GOOGLE_ADS?['materialId','adPage','materialSource','completionStart','completionEnd']:['createdStart','createdEnd'])f[key]=Array.isArray(f[key])?[]:'';
    if(f.platform===GOOGLE_ADS)for(const key of googleAdvertisingMultiKeys){
      const values=Array.isArray(input?.[key])?input[key]:[];
      f[key]=[...new Set(values.filter(value=>typeof value==='string').map(value=>value.trim()).filter(Boolean))].sort();
    }
    return f;
  }
  function validateAdvertisingFilters(input,multiple=false) {
    const f=normalizeAdvertisingFilters(input,multiple),google=f.platform===GOOGLE_ADS;
    const ranges=multiple?[[google?'launch':'completion',google?'广告上线日期':'素材完成日期'],['recordCreated','创建时间']]:[[google?'created':'completion',google?'广告创建时间':'素材完成日期']];
    for(const [prefix,label] of ranges){
      const start=f[prefix+'Start'],end=f[prefix+'End'];
      if([start,end].some(value=>value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||dateValue(value)!==value)))throw new Error(label+'格式无效，请重新选择日期。');
      if(start&&end&&start>end)throw new Error(label+'开始日期不能晚于结束日期。');
    }
    return f;
  }
  function advertisingMatchesFilters(context,input,multiple=false) {
    if(input?.platform&&!normalizeAdvertisingPlatform(input.platform))return false;
    const f=normalizeAdvertisingFilters(input,multiple),google=f.platform===GOOGLE_ADS,date=dateValue(google?context.adCreatedAt:context.completionDate);
    if(multiple){
      if((normalizeAdvertisingPlatform(context.platform)||META_ADS)!==f.platform)return false;
      const textFields=['adName','spu','landingPage','adId',...(google?[]:['materialId','materialName'])];
      const multiFields=google?googleCurrentAdMultiFields:metaCurrentAdMultiFields;
      const inRange=(prefix,value)=>{
        const normalized=dateValue(value),start=f[prefix+'Start'],end=f[prefix+'End'];
        return (!start||(Boolean(normalized)&&normalized>=start))&&(!end||(Boolean(normalized)&&normalized<=end));
      };
      return textFields.every(key=>!f[key]||String(context[key]||'').toLowerCase().includes(f[key].toLowerCase()))&&
        multiFields.every(key=>!f[key].length||googleAdFieldValues(context[key]).some(value=>f[key].includes(value)))&&
        inRange(google?'launch':'completion',date)&&inRange('recordCreated',context.createdAt);
    }
    const start=google?f.createdStart:f.completionStart,end=google?f.createdEnd:f.completionEnd;
    return (normalizeAdvertisingPlatform(context.platform)||META_ADS)===f.platform&&
      ['adName','materialId','spu'].every(key=>!f[key]||String(context[key]||'').toLowerCase().includes(f[key].toLowerCase()))&&
      advertisingMultiFilters.every(key=>matchesFilterValue(context[key],f[key]))&&
      (!google||googleAdvertisingMultiKeys.every(key=>!f[key].length||googleAdFieldValues(context[key]).some(value=>f[key].includes(value))))&&
      (!start||(Boolean(date)&&date>=start))&&(!end||(Boolean(date)&&date<=end));
  }
  function advertisingFilterStorageKey(userId) {filterStorageKey(userId);return 'ai-visual-advertising-filters-v1:'+encodeURIComponent(userId);}
  function encodeAdvertisingFilterPreference(userId,filters,multiple=false) {advertisingFilterStorageKey(userId);return JSON.stringify({version:1,kind:'advertising',userId,filters:validateAdvertisingFilters(filters,multiple)});}
  function decodeAdvertisingFilterPreference(userId,value,multiple=false) {
    advertisingFilterStorageKey(userId);const preference=JSON.parse(value);
    if(preference?.version!==1||preference.kind!=='advertising'||preference.userId!==userId||!preference.filters||typeof preference.filters!=='object'||Array.isArray(preference.filters))throw new Error('已保存的广告筛选条件无法读取，请重新设置并保存。');
    return validateAdvertisingFilters(preference.filters,multiple);
  }
  function materialRows(store, {countAds=false}={}) {
    const namingCounts=new Map();
    const adIdsByMaterial=new Map();
    for(const {material,naming} of advertisingRows(store)){
      if(!material)continue;
      namingCounts.set(material.id,(namingCounts.get(material.id)||0)+1);
      if(!countAds)continue;
      const adId=String(naming.adId??'').trim();
      if(!adId)continue;
      const platform=normalizeAdvertisingPlatform(naming.platform)||META_ADS;
      if(!adIdsByMaterial.has(material.id))adIdsByMaterial.set(material.id,{[META_ADS]:new Set(),[GOOGLE_ADS]:new Set()});
      adIdsByMaterial.get(material.id)[platform].add(adId);
    }
    return store.materials.flatMap(material=>{
      const demand=store.demands.find(d=>d.id===material.demandId);
      if(material.deletedAt||!demand||demand.deletedAt||demand.status!=='已完成')return [];
      const row={material,demand,namingCount:namingCounts.get(material.id)||0};
      if(countAds){
        const ids=adIdsByMaterial.get(material.id);
        row.adCounts={[META_ADS]:ids?.[META_ADS].size||0,[GOOGLE_ADS]:ids?.[GOOGLE_ADS].size||0};
      }
      return [row];
    });
  }
  function namingsForDemand(store,id) {return advertisingRows(store).filter(row=>row.material?.demandId===id).map(row=>row.naming);}
  function changeStatus(store,id,next,note='',actor='管理员') {
    const d=store.demands.find(v=>v.id===id);if(!d)throw new Error('需求不存在。');
    assertDemandMutable(d);
    if(!statuses.includes(next))throw new Error('请选择有效的进度状态。');
    if(next==='已完成')assertCompletion(store,d);
    const previous=canonicalProgressStatus(d.status,d.owner);if(next===previous)return d;
    d.status=next;
    if(next==='制作中'&&!d.startedAt)d.startedAt=now();
    if(next==='已完成')d.completedAt=now();else d.completedAt='';
    appendLog(d,'更新进度状态',previous+' → '+next+(note?'；'+note:''),actor);return d;
  }
  function planImport(store, input) {
    const {entity,baseId,tableId,mapping,parentMode='platform',parentTableId=''}=input;
    if(!['demands','materials','namings'].includes(entity))throw new Error('请选择导入对象。');
    if(!baseId?.trim()||!tableId?.trim())throw new Error('请填写来源库标识和来源表标识。');
    if(!mapping.sourceRecordId)throw new Error('请映射源记录 ID，不能按名称去重。');
    if(entity!=='demands'&&parentMode==='source'&&!parentTableId.trim())throw new Error('请填写关联对象所在的来源表标识。');
    const plans=input.rows.map((raw,i)=>{
      const data=Object.fromEntries(Object.entries(mapping).map(([field,column])=>[field,String(raw[column]??'').trim()]));
      const source={system:'FEISHU',baseId:baseId.trim(),tableId:tableId.trim(),recordId:data.sourceRecordId,entity,split:data.split||'0'};
      const key=sourceKey(source);
      const fingerprint=JSON.stringify({raw:Object.fromEntries(Object.entries(raw).sort(([a],[b])=>a.localeCompare(b))),mapping,parentMode,parentTableId});
      let outcome='ready',reason='校验通过',parentId='';
      const errors=[];
      if(!data.sourceRecordId)errors.push('缺少源记录 ID');
      const existing=store[entity].find(v=>v.source&&sourceKey(v.source)===key);
      if(existing) {outcome=existing.source.fingerprint===fingerprint?'skip':'issue';reason=outcome==='skip'?'相同源记录已导入，本次跳过':'源记录内容或映射已变化，待人工核对；不会覆盖历史';}
      if(entity==='demands') {
        if(!data.title)errors.push('缺少需求名称');
        if(data.status&&![...statuses,...legacyStatuses].includes(data.status))errors.push('进度状态不在支持范围内，请核对映射');
        for(const field of ['requestDate','ddl'])if(data[field]&&dateValue(data[field])===null)errors.push(field==='ddl'?'DDL 日期无效':'下需日期无效');
        if(data.requestDate&&data.ddl&&dateValue(data.requestDate)>dateValue(data.ddl))errors.push('DDL 不能早于下需日期');
      } else {
        const collection=entity==='materials'?store.demands:store.materials;
        const candidates=collection.filter(v=>!v.deletedAt&&(parentMode==='platform'?v.id===data.parentRef:v.source?.system==='FEISHU'&&v.source.baseId===baseId.trim()&&v.source.tableId===parentTableId.trim()&&v.source.recordId===data.parentRef));
        if(candidates.length!==1)errors.push(candidates.length?'关联编号对应多条记录，请改用平台 ID':'找不到唯一关联'+(entity==='materials'?'需求':'素材')+'，请先导入父记录并核对编号');
        else parentId=candidates[0].id;
        if(entity==='materials') {
          if(!data.name)errors.push('缺少素材名称');
          if(!['图片','视频','GIF','IMG','VID'].includes(data.type))errors.push('素材格式须为图片、视频、GIF、IMG 或 VID');
          if(data.url&&!isMaterialAddress(data.url))errors.push('文件地址须为有效链接或局域网共享路径');
          if(data.deliveredAt&&dateValue(data.deliveredAt)===null)errors.push('交付日期无效');
        } else {if(!data.adName)errors.push('缺少广告名称');if(!data.platform)errors.push('缺少投放平台');}
      }
      if(errors.length){outcome='issue';reason=errors.join('；');}
      return {line:i+2,data,source:{...source,fingerprint,rawSnapshot:clone(raw)},key,fingerprint,parentId,outcome,reason};
    });
    const grouped=new Map();plans.forEach(p=>{if(!grouped.has(p.key))grouped.set(p.key,[]);grouped.get(p.key).push(p);});
    grouped.forEach(group=>{
      if(group.length<2)return;
      if(new Set(group.map(p=>p.fingerprint)).size>1)group.forEach(p=>{p.outcome='issue';p.reason='同一源记录及拆分序号对应不同内容，请核对；本批均不写入';});
      else group.slice(1).forEach(p=>{if(p.outcome==='ready'){p.outcome='skip';p.reason='本文件重复源记录，跳过重复行';}});
    });
    return plans;
  }
  function applyImport(store,input,actor='管理员') {
    const plans=planImport(store,input),batchId=uid('IMP'),at=now();
    let imported=0;
    plans.filter(p=>p.outcome==='ready').forEach(p=>{
      const v=p.data, source={...p.source,batchId,importedAt:at};
      let record;
      if(input.entity==='demands') {
        record={...v,id:uid('VD'),title:v.title,status:canonicalProgressStatus(v.status,v.owner),...(v.status&&!statuses.includes(v.status)?{legacyStatus:v.status}:{}),requestDate:dateValue(v.requestDate)||'',ddl:dateValue(v.ddl)||'',createdAt:at,updatedAt:at,executionMethod:v.executionMethod||'人工制作',historical:true,source,logs:[]};
        appendLog(record,'历史导入','来源记录 '+source.recordId+'；批次 '+batchId,actor);
      } else if(input.entity==='materials') {
        record={...v,id:uid('MAT'),demandId:p.parentId,type:({IMG:'图片',VID:'视频'})[v.type]||v.type,deliveredAt:dateValue(v.deliveredAt)||'',createdAt:at,createdBy:v.createdBy||actor,updatedAt:at,source};
        const d=store.demands.find(d=>d.id===p.parentId);appendLog(d,'导入交付素材',record.name+' · '+record.id,actor);
      } else {
        record={...v,id:uid('ADN'),materialId:p.parentId,createdBy:v.createdBy||actor,createdAt:at,updatedAt:at,source};
        if(record.demandId)record.legacyDemandId=record.demandId;delete record.demandId;
      }
      store[input.entity].push(record);imported++;
    });
    const batch={id:batchId,at,actor,entity:input.entity,baseId:input.baseId,tableId:input.tableId,fileName:input.fileName||'',total:plans.length,imported,skipped:plans.filter(p=>p.outcome==='skip').length,issues:plans.filter(p=>p.outcome==='issue').map(p=>({line:p.line,sourceRecordId:p.source.recordId,reason:p.reason,rawSnapshot:p.source.rawSnapshot})),mapping:clone(input.mapping)};
    store.batches.unshift(batch);return batch;
  }
  const api={normalizeDeliveryMedia,completeDemandOnSubmission,weeklyPlanSource,defaultDemandVersion,demandVersionMaxLength,validateDemandVersion,currentDemandTypes,draftProgressStatuses,demandProgressStatus,supplementStatus,supportsSupplement,completesOnSubmit,submittedDemandStatus,influencerDemandType,isCompactDemandType,usesDemandPostNumber,influencerAccountToken,demandCreator,demandDimensionFilters,filterValues,executionStatuses,progressLabel,canExecuteDemand,canReexecuteDemand,META_ADS,GOOGLE_ADS,googleAdvertisingFields,googleAdFieldValues,googleAdvertisingMultiFilters,normalizeAdvertisingPlatform,advertisingAccount,googleAdvertisingAccount,advertisingTimestamp,isDemandFieldRequired,advertisingAccounts,createAdvertisingNamings,deleteMaterials,usesPostNumber,postNumberWarning,validateProducer,adTeamDemandFormSections,prepareAdTeamDemandValues,activeMaterialAdvertisements,canDeleteMaterial,deleteMaterial,deleteAdvertisingNaming,deleteAdvertisingNamings,canDeleteDemand,deleteDemand,normalizeAdvertisingRelations,advertisingRecordContext,advertisingFilterDefaults,normalizeAdvertisingFilters,validateAdvertisingFilters,advertisingMatchesFilters,advertisingFilterStorageKey,encodeAdvertisingFilterPreference,decodeAdvertisingFilterPreference,advertisingPlatforms,advertisingNameState,googleAdvertisingNameState,googleAdvertisingNameRuleVersion,googleAdRequiresMaterialUrl,advertisingNamingContext,saveAdvertisingNaming,materialFilterDefaults,normalizeMaterialFilters,validateMaterialFilters,materialMatchesFilters,materialFilterStorageKey,encodeMaterialFilterPreference,decodeMaterialFilterPreference,updateMaterialUrl,assignDemandProducer,materialLinkTarget,isUncPath,isMaterialAddress,generateMaterialAddress,saveDemandExecution,demandDeliverySummary,initialProgressStatus,canonicalProgressStatus,normalizeProgressStore,canModifyDemand,assertDemandMutable,prepareDemandRecord,visualProgressStatuses,legacyStatuses,productionDays,visualExecutionDefaults,saveVisualExecution,demandFilterDefaults,normalizeDemandFilters,validateDemandFilters,demandMatchesFilters,filterStorageKey,encodeFilterPreference,decodeFilterPreference,assertMaterialWrite,demandTypes,completionIssue,assertCompletion,advertisingRows,materialRows,materialVersion,materialCreator,updateMaterialDetails,namingsForDemand,statuses,transitions,now,uid,clone,parseCsv,toCsv,safeUrl,dateValue,sourceKey,appendLog,changeStatus,planImport,applyImport};
  Object.assign(api,{materialUploadLimitMb,assertMaterialUploadSize,attachMaterialFiles,versionDigits,materialCountFilters,materialVersionEntries,completionVersion,matchingMaterialEntries,planMaterialVersions,compactDeliveryTarget,assertUniqueMaterialName,materialCleanupDate,materialUploadExpired,materialCleanupSchedule,materialCleanupWindow,isMaterialCleanupUpcoming,stageMaterialCleanup,
    normalizePostNumber,activeInfluencerPostNumber,assertUniqueInfluencerPostNumber,assertUniqueInfluencerPostChanges});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.VisualDemandRecordsModel=api;
})(typeof window!=='undefined'?window:globalThis);

})();