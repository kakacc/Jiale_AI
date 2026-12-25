(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(global){
  'use strict';
  const M=typeof module!=='undefined'&&module.exports?require('./visual-demand-records-model.js'):global.VisualDemandRecordsModel;
  const fields=[
    ['title','需求名称','text'],['spu','需求SPU','text'],['demandDirection','需求方向','select'],['businessChannel','业务渠道','select'],['productLevel','产品级别','select'],['demandSource','需求来源','select'],
    ['requestDate','下需时间','date'],['ddl','DDL','date'],['channelCategory','渠道归类','select'],['materialType','素材格式','select'],
    ['expression','表达方式','select'],['mainSellingPoint','主卖点','select'],['scene','场景','select'],['secondarySellingPoint','辅助卖点','select'],['bodyType','模特体型','select'],['materialCategory','素材类型','select'],
    ['requirements','制作要求','long'],['reference','制作参考','reference'],['fbInfo','FB信息','long'],['edmInfo','EDM信息','long'],['requester','需求对接人','person'],['priority','优先级','select'],['owner','制作人','person'],
    ['influencerAccount','红人账号','text'],['influencerHomepage','红人主页链接','url'],['influencerNotes','备注','long'],
    ['version','版本','text']
  ].map(([key,label,type])=>({key,label,type}));
  const adFields=M.adTeamDemandFormSections.flatMap(x=>x.fields);
  const demandRemark={key:'remark',label:'备注',type:'long'};
  const draftMaterial={key:'draftMaterial',label:'素材',type:'media'};
  const completionDate={key:'completionDate',label:'完成日期',type:'date'};
  const fieldSpecs=new Map([...fields,demandRemark,draftMaterial,completionDate].map(field=>[field.key,field]));
  const fieldSpec=key=>fieldSpecs.get(key);
  const compactFields=['title','spu','channelCategory','materialType','expression','mainSellingPoint','scene','materialCategory','owner'];
  const influencerFields=['influencerAccount','influencerHomepage','influencerNotes'];
  const compactFieldKeys=(type,currentVersion=false)=>currentVersion&&type===M.influencerDemandType
    ?[...compactFields,...influencerFields]:compactFields;
  const commonFields=['title','spu','channelCategory','materialType','requestDate','ddl','requester','priority','owner'];
  const keyFields=fields.filter(f=>!['long','reference'].includes(f.type)&&!['secondarySellingPoint','bodyType'].includes(f.key)).map(f=>f.key);
  const isDraft=d=>d?.submissionState==='draft';
  const canSubmitDemand=(d,directCompletion=false)=>Boolean(d&&!d.deletedAt&&(isDraft(d)
    ||(M.supportsSupplement(d.demandType,directCompletion)&&d.status===M.supplementStatus)));
  const canEditDraftMaterial=d=>d.demandType==='ad-team'?isDraft(d):
    d.demandType===M.influencerDemandType&&canSubmitDemand(d,true);
  const identity=actor=>typeof actor==='object'&&actor?{id:String(actor.id||''),name:String(actor.name||'')}:{id:'',name:String(actor||'')};
  function draftIdentity(d){
    const creation=(d.logs||[]).slice().reverse().find(log=>['创建草稿','复制需求'].includes(log.action))||(d.logs||[]).at(-1);
    return {id:d.draftOwnerId||d.createdById||'',name:d.draftOwnerName||d.createdBy||creation?.actor||''};
  }
  function canViewDemand(d,actor){if(!d||d.deletedAt)return false;if(!isDraft(d))return true;const owner=draftIdentity(d),user=identity(actor);return owner.id?Boolean(user.id&&owner.id===user.id):Boolean(owner.name&&owner.name===user.name);}
  function assertDraftAccess(d,actor){if(isDraft(d)&&!canViewDemand(d,actor))throw new Error('草稿仅创建人可见和操作。');}
  function normalizeDraftOwnership(store,users=[]){let changed=false;for(const d of store.demands){if(!isDraft(d))continue;const owner=draftIdentity(d);if(!owner.id&&owner.name){const matches=users.filter(u=>u.name===owner.name);if(matches.length===1)owner.id=String(matches[0].id||'');}if(!owner.id&&!owner.name)continue;for(const [key,value] of Object.entries({draftOwnerId:owner.id,draftOwnerName:owner.name})){if(d[key]!==value){d[key]=value;changed=true;}}}return changed;}
  function batchEligibility(records,store,directCompletion=false,compactDemandBulkDelete=false){
    const sameType=records.length>0&&new Set(records.map(d=>d.demandType)).size===1&&M.currentDemandTypes.some(t=>t.value===records[0].demandType),allDraft=records.length>0&&records.every(isDraft);
    const stored=d=>!d.deletedAt&&(!store||store.demands.some(saved=>saved.id===d.id&&!saved.deletedAt));
    const allStored=records.length>0&&records.every(stored);
    const eligibleToSubmit=records.length>0&&records.every(d=>canSubmitDemand(d,directCompletion));
    const hasSubmitRecords=records.every(d=>stored(d)||(isDraft(d)&&M.supportsSupplement(d.demandType,directCompletion)));
    const productionType=sameType&&['visual-team','ad-team'].includes(records[0]?.demandType);
    const hasExecution=sameType&&!M.completesOnSubmit(records[0]?.demandType,directCompletion);
    return {sameType,allDraft,
      canEdit:allStored&&sameType&&records.every(d=>isDraft(d)||M.canModifyDemand(d)),
      canCopy:allStored&&records.every(d=>M.currentDemandTypes.some(type=>type.value===d.demandType)),
      canSubmit:hasSubmitRecords&&eligibleToSubmit,
      canDelete:allStored&&records.every(d=>!deleteRecordIssue(store,d,compactDemandBulkDelete)),
      canAssign:allStored&&hasExecution&&productionType&&records.every(d=>!isDraft(d)&&d.status==='待分配'),
      canExecute:allStored&&hasExecution&&records.every(d=>
        M.canExecuteDemand(d)||Boolean(store&&M.canReexecuteDemand(store,d))
      ),
      editReason:sameType?'':'仅支持批量修改相同需求类型的数据',submitReason:eligibleToSubmit?'':directCompletion
        ?'仅支持批量提交草稿和红人素材制作的待补充需求。':'仅支持批量提交行状态为草稿的数据，请先取消勾选已提交的数据'};
  }
  function batchFields(records,byType=false,directCompletion=false,requireInfluencerAccount=false,{detailFields=false,useDraftMaterial=false,uniqueInfluencerPostNumber=false,compactDeliveryEditing=false,completionVersions=false}={}){
    if(!batchEligibility(records).sameType)throw new Error('仅支持批量修改相同需求类型的数据');
    const candidates=detailFields?[...orderedDetailFields(records[0],byType,directCompletion,compactDeliveryEditing),
      ...(useDraftMaterial?[draftMaterial]:[]),demandRemark]:fields.filter(f=>f.key!=='version');
    const separatePostNumbers=uniqueInfluencerPostNumber&&records.length>1&&records[0].demandType===M.influencerDemandType;
    return candidates.filter(f=>!(completionVersions&&f.key==='version')&&!(separatePostNumbers&&f.key==='owner')&&records.every(d=>allowed(d,f.key,byType,directCompletion,compactDeliveryEditing)))
      .map(f=>({...f,required:records.some(d=>M.isDemandFieldRequired(d,f.key,directCompletion,requireInfluencerAccount))}));
  }
  function sortDemands(records,sort='request-desc',draftFirst=true){
    const [field,direction]=sort.split('-');
    const timestamp=value=>{
      const date=M.dateValue(value);
      const time=String(value||'').match(/[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
      return date?date+(time?' '+[time[1],time[2],time[3]||'00'].join(':'):''):'';
    };
    const dateSort=key=>(a,b)=>{
      const left=key==='createdAt'?timestamp(a[key]):M.dateValue(a[key]);
      const right=key==='createdAt'?timestamp(b[key]):M.dateValue(b[key]);
      return Number(!left)-Number(!right)||(left||'').localeCompare(right||'')*(direction==='asc'?1:-1);
    };
    const compare=field==='completion'?dateSort('completionDate'):field==='created'?dateSort('createdAt'):
      sort==='ddl-asc'?(a,b)=>(a.ddl||'9999').localeCompare(b.ddl||'9999'):sort==='id-asc'?(a,b)=>a.id.localeCompare(b.id):
        (a,b)=>(b.requestDate||'').localeCompare(a.requestDate||'')||(b.createdAt||'').localeCompare(a.createdAt||'');
    return records.slice().sort((a,b)=>(draftFirst?Number(isDraft(b))-Number(isDraft(a)):0)||compare(a,b)||a.id.localeCompare(b.id));
  }
  const version=d=>JSON.stringify(d||null);
  const allowed=(d,key,byType=false,currentVersion=false,compactDeliveryEditing=false)=>{
    if(key===draftMaterial.key)return byType&&currentVersion&&canEditDraftMaterial(d);
    if(key===demandRemark.key)return byType&&currentVersion&&['visual-team','ad-team'].includes(d.demandType);
    if(key==='demandDirection')return currentVersion&&d.demandType==='visual-team';
    if(key==='version')return M.completesOnSubmit(d.demandType,currentVersion);
    if(key===completionDate.key)return compactDeliveryEditing&&M.completesOnSubmit(d.demandType,currentVersion);
    if(influencerFields.includes(key))return currentVersion&&d.demandType===M.influencerDemandType;
    if(byType&&M.isCompactDemandType(d.demandType))return compactFields.includes(key);
    return fields.some(f=>f.key===key)&&(d.demandType!=='ad-team'||adFields.includes(key));
  };
  function orderedDetailFields(d,byType,directCompletion,compactDeliveryEditing){
    const available=!byType&&d.demandType==='ad-team'?adFields.map(fieldSpec):fields.filter(f=>allowed(d,f.key,byType,directCompletion));
    const versionFields=[fieldSpec('version'),...(compactDeliveryEditing?[completionDate]:[])];
    if(M.supportsSupplement(d.demandType,directCompletion))
      return available.filter(f=>f.key!=='version').flatMap(f=>f.key==='owner'?[...versionFields,f]:[f]);
    return available.flatMap(f=>f.key==='version'?versionFields:[f]);
  }
  const fieldKeysForType=(type,currentVersion=false)=>type==='ad-team'?adFields.slice():fields.filter(f=>allowed({demandType:type},f.key,false,currentVersion)).map(f=>f.key);
  function referenceValue(d){return {text:String(d?.reference||''),items:M.clone(d?.referenceItems||[])};}
  function normalizeReference(value){
    if(!value||typeof value!=='object'||!Array.isArray(value.items))throw new Error('制作参考格式无效。');
    const text=String(value.text||'').trim();if(text.length>1500)throw new Error('参考说明最多1500个字符。');
    const seen=new Set(),items=value.items.map(item=>{
      if(!item||!['image','video','link'].includes(item.kind)||typeof item.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(item.id)||seen.has(item.id))throw new Error('参考项格式无效或编号重复。');seen.add(item.id);
      if(item.kind==='link'){let url;try{url=new URL(String(item.url||'').trim());}catch{throw new Error('请输入完整的HTTP/HTTPS参考链接。');}if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('参考链接仅支持HTTP/HTTPS地址。');if(url.href.length>2048)throw new Error('参考链接最多2048个字符。');return {id:item.id,kind:'link',url:url.href,name:String(item.name||url.href).slice(0,500)};}
      if(!/^[a-zA-Z0-9_-]{1,100}$/.test(item.assetKey||'')||!Number.isSafeInteger(item.size)||item.size<=0||!String(item.mime||'').startsWith(item.kind+'/'))throw new Error('图片或视频文件信息无效。');
      return {id:item.id,kind:item.kind,assetKey:item.assetKey,name:String(item.name||'未命名文件').slice(0,500),size:item.size,mime:item.mime};
    });return {text,items};
  }
  function referenceSummary(d){const v=referenceValue(d),counts=['image','video','link'].map((kind,i)=>{const n=v.items.filter(x=>x.kind===kind).length;return n?['图片','视频','链接'][i]+' '+n+' 项':'';}).filter(Boolean);return [v.text,...counts].filter(Boolean).join(' · ');}
  function parseClipboard(input){
    const text=String(input).replace(/^\uFEFF/,''),rows=[];let row=[],cell='',quoted=false,after=false;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;after=true;}}else cell+=c;continue;}
      if(c==='"'&&!cell&&!after){quoted=true;continue;}
      if(c==='\t'){row.push(cell);cell='';after=false;}
      else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';after=false;}
      else{if(after)throw new Error('粘贴内容的引号格式不正确，请复制未合并的单元格区域。');cell+=c;}
    }
    if(quoted)throw new Error('粘贴内容包含未闭合引号，请核对单元格换行格式。');
    row.push(cell);rows.push(row);while(rows.length>1&&rows.at(-1).every(v=>v===''))rows.pop();
    if(rows.some(r=>r.length!==rows[0].length))throw new Error('粘贴内容每行列数不同，请取消合并单元格后重试。');
    if(rows.length>1000)throw new Error('一次最多粘贴1000行，请拆分操作。');return rows;
  }
  function normalize(field,value,config,d){
    let v=String(value??'').trim();const f=fieldSpec(field);if(!f||!allowed(d,field,config.byType,config.directCompletion,config.compactDeliveryEditing))throw new Error('该字段只读或不适用于此需求类型。');
    if(field==='version'&&config.completionVersions)throw new Error('版本由系统自动生成，不能编辑。');
    const label=field==='influencerHomepage'&&config.partnershipPostImport?'帖子链接':f.label;
    if(field==='version')return M.validateDemandVersion(v,config.numericVersions);
    if(f.type==='reference'&&value&&typeof value==='object')return normalizeReference(value);
    const max=field==='title'?120:f.type==='url'?2048:['long','reference'].includes(f.type)?1500:200;if(v.length>max)throw new Error(label+'最多'+max+'个字符。');
    if(!v)return '';
    if(f.type==='url'){if(!M.safeUrl(v))throw new Error('请输入完整的 HTTP 或 HTTPS '+label+'。');return v;}
    if(f.type==='date'){const date=M.dateValue(v);if(!date||(field===completionDate.key&&v!==date))throw new Error(f.label+'格式无效，请使用YYYY-MM-DD。');return date;}
    if(f.type==='person'){if(field==='owner'&&M.usesDemandPostNumber(d,config.byType))M.validateProducer(d,v,config.users||[],false,config.byType);else if(!(config.users||[]).includes(v))throw new Error(f.label+'不存在，请选择平台人员。');}
    if(f.type==='select'){
      const values=config.options(field,d),current=config.optionCode?.(field,v,d.demandType)||v;
      const exact=values.find(o=>o.value===current);if(exact)return exact.value;
      const matches=values.filter(o=>o.label===v);
      if(matches.length!==1)throw new Error(f.label+'不是有效选项，请核对配置。');return matches[0].value;
    }
    return v;
  }
  function requiredFieldIssues(d,config){
    const issues=[];
    const add=(field,message)=>issues.push({field,message});
    if(!M.currentDemandTypes.some(t=>t.value===d.demandType))add('demandType','请选择需求类型');
    fields.filter(f=>!(config.completionVersions&&f.key==='version')&&allowed(d,f.key,config.byType,config.directCompletion)&&M.isDemandFieldRequired(d,f.key,config.directCompletion,config.requireInfluencerAccount)).forEach(f=>{
      if(!String(d[f.key]||'').trim())add(f.key,(f.key==='owner'&&d.demandType===M.influencerDemandType?'帖子编号':f.label)+'不能为空');
      else if(f.key==='influencerAccount'&&!M.influencerAccountToken(d[f.key]))add(f.key,'红人账号至少需包含一个英文字母或数字');
      else if(f.key!=='owner')try{normalize(f.key,d[f.key],config,d);}catch(e){add(f.key,e.message);}
    });
    if(d.owner)try{M.validateProducer(d,d.owner,config.users||[],false,config.byType);}catch(error){add('owner',error.message);}
    if(allowed(d,'requestDate',config.byType)&&d.requestDate&&d.ddl&&d.requestDate>d.ddl)add('ddl','DDL不能早于下需时间');
    return issues;
  }
  const requiredIssues=(d,config)=>requiredFieldIssues(d,config).map(issue=>issue.message);
  function emptyDraft(type='visual-team',actor='管理员',config={}){
    if(!M.currentDemandTypes.some(t=>t.value===type))throw new Error('请选择需求类型。');
    const user=identity(actor),draft={id:M.uid('VD'),demandType:type,submissionState:'draft',status:'',createdById:user.id,createdBy:user.name,draftOwnerId:user.id,draftOwnerName:user.name,source:{system:'PLATFORM'},logs:[],createdAt:M.now(),updatedAt:M.now(),revision:0};
    if(!config.completionVersions&&M.completesOnSubmit(type,config.directCompletion))draft.version=M.defaultDemandVersion;
    if(config.directCompletion&&type===M.influencerDemandType){
      for(const key of ['channelCategory','expression','materialType']){
        const first=config.options(key,draft).find(option=>option.value);
        if(first)draft[key]=first.value;
      }
    }
    return draft;
  }
  function assertVersion(d,expected){if(expected!==undefined&&version(d)!==expected)throw new Error('数据冲突：该记录已在其他页面修改，请读取最新记录后重试。');}
  function changedValues(d,patch,config){
    const next={...d},changes=[];
    if(Object.hasOwn(patch,'expression')){
      const expression=normalize('expression',patch.expression,config,d);next.expression=expression;
      if(M.usesDemandPostNumber(d,config.byType)!==M.usesDemandPostNumber(next,config.byType)&&!Object.hasOwn(patch,'owner')&&d.owner){next.owner='';changes.push({field:'owner',label:'制作人',before:d.owner,after:''});}
    }
    for(const [key,value] of Object.entries(patch)){
      if(key===draftMaterial.key){
        if(!config.useDraftMaterial||!allowed(d,key,config.byType,config.directCompletion)||!value||typeof value!=='object')
          throw new Error('仅投放组制作草稿、红人素材制作草稿及待补充需求支持修改素材。');
        const media=M.normalizeDeliveryMedia(value.media);
        M.assertMaterialUploadSize(media.files,d.draftMaterial?.media?.files);
        const url=String(value.url||'').trim();
        if(url&&!M.isMaterialAddress(url))throw new Error('请填写有效的 HTTP/HTTPS 链接或局域网共享路径。');
        const material={url,urlMode:value.urlMode==='auto'?'auto':'manual',media};
        if(JSON.stringify(d.draftMaterial)!==JSON.stringify(material)){
          next.draftMaterial=material;
          const describe=item=>[item.media.files.length+' 个文件',item.url].filter(Boolean).join(' · ');
          changes.push({field:key,label:'素材',before:d.draftMaterial?describe(d.draftMaterial):'',after:describe(material)});
        }
        continue;
      }
      const normalized=normalize(key,value,config,next);
      if(key==='version'&&config.compactDeliveryEditing&&M.completesOnSubmit(d.demandType,config.directCompletion)){
        next.versionMode='manual';
        if(normalized===String(d.version??'')&&d.versionMode!=='manual')
          changes.push({field:key,label:'版本',before:'自动分配',after:normalized});
      }
      if(key==='reference'&&normalized&&typeof normalized==='object'){
        const before=referenceValue(d);if(JSON.stringify(before)===JSON.stringify(normalized))continue;
        next.reference=normalized.text;next.referenceItems=normalized.items;
        changes.push({field:key,label:'制作参考',before,after:M.clone(normalized)});continue;
      }
      if(normalized===String(d[key]??''))continue;
      next[key]=normalized;changes.push({field:key,label:key==='owner'&&d.demandType===M.influencerDemandType?'帖子编号':key==='influencerHomepage'&&config.partnershipPostImport?'帖子链接':fieldSpec(key).label,before:d[key]??'',after:normalized});
    }
    if(!isDraft(d))M.assertDemandMutable(d);
    if(!canSubmitDemand(d,config.directCompletion)){
      const prior=requiredIssues(d,config),errors=requiredIssues(next,config).filter(e=>!prior.includes(e));if(errors.length)throw new Error(errors.join('；'));
    }
    if(allowed(next,'requestDate',config.byType)&&next.requestDate&&next.ddl&&next.requestDate>next.ddl)throw new Error('DDL不能早于下需时间。');
    if(next.completionDate&&Object.hasOwn(patch,'requestDate')){
      if(M.dateValue(next.requestDate)>M.dateValue(next.completionDate))throw new Error('下需时间不能晚于已记录的完成日期。');
      next.productionDays=M.productionDays(next.requestDate,next.completionDate,config.byType);
    }
    if(M.isCompactDemandType(d.demandType)){
      next.businessChannel=d.businessChannel||'DTC';
    }
    if(!isDraft(d)&&['待分配','待制作'].includes(d.status)&&next.owner!==d.owner)next.status=M.initialProgressStatus(next.owner);
    return {next,changes};
  }
  function savePatch(store,{id,patch,expected,isNew=false,record,confirmed=false,batchEdit=false},actor,config){
    const old=store.demands.find(d=>d.id===id);
    if(isNew&&old)throw new Error('该草稿已经保存，请刷新记录后重试。');
    const d=old||record;if(!d||d.deletedAt)throw new Error('记录不存在或已删除。');
    assertDraftAccess(d,actor);if(old)assertVersion(old,expected);
    if(!isDraft(d))M.assertDemandMutable(d);
    if(batchEdit){const field=fields.find(f=>Object.hasOwn(patch,f.key)&&M.isDemandFieldRequired(d,f.key,config.directCompletion,config.requireInfluencerAccount)&&!String(patch[f.key]??'').trim());if(field)throw new Error((field.key==='owner'&&d.demandType===M.influencerDemandType?'帖子编号':field.label)+'为必填项，不可清空。');}
    const {next,changes}=changedValues(d,patch,config);
    if(config.uniqueInfluencerPostNumber&&(isNew||changes.some(change=>change.field==='owner')))M.assertUniqueInfluencerPostNumber(store,next);
    if(!config.completionVersions&&config.compactDeliveryEditing&&config.versionConfig&&M.completesOnSubmit(d.demandType,config.directCompletion)){
      const affectsName=['version','completionDate','spu','materialType','expression','mainSellingPoint','scene','owner','influencerAccount','materialCategory'];
      if(changes.some(change=>affectsName.includes(change.field))){
        const target=M.compactDeliveryTarget(store,next,config.versionConfig);
        if(target.manual)M.assertUniqueMaterialName(store,config.versionConfig,target,target.nameFor(target.version));
      }
    }
    if(!canSubmitDemand(d,config.directCompletion)&&changes.some(c=>keyFields.includes(c.field))&&!confirmed)throw new Error('已提交需求的关键字段变更需要确认。');
    if(!changes.length){if(isNew)throw new Error('空白行不创建业务记录，请先填写内容。');return {record:d,unchanged:true};}
    next.revision=(old?.revision||0)+1;next.logs=M.clone(d.logs||[]);
    M.appendLog(next,old?'表格编辑':'创建草稿',changes.map(c=>{const display=v=>v&&typeof v==='object'?referenceSummary({reference:v.text,referenceItems:v.items}):v;return c.label+'：'+(display(c.before)||'空')+' → '+(display(c.after)||'空');}).join('；'),identity(actor).name);
    Object.assign(next.logs[0],{changes:M.clone(changes)});
    if(old)store.demands.splice(store.demands.indexOf(old),1,next);else store.demands.unshift(next);
    return {record:next,changes};
  }
  function submit(store,{id,expected,isNew=false,record},actor,config){
    const existing=store.demands.find(d=>d.id===id);
    if(isNew&&existing)throw new Error('该草稿已经保存，请刷新记录后重试。');
    const pending=isNew&&record?.id===id&&isDraft(record)&&config.directCompletion;
    const d=existing||(pending?M.clone(record):null);
    if(!d||d.deletedAt)throw new Error('需求不存在或已删除。');
    assertVersion(d,expected);assertDraftAccess(d,actor);
    if(!canSubmitDemand(d,config.directCompletion))throw new Error('该需求已经提交，不能重复提交。');
    if(config.uniqueInfluencerPostNumber)M.assertUniqueInfluencerPostNumber(store,d);
    const compact=M.completesOnSubmit(d.demandType,config.directCompletion);
    const values=!config.completionVersions&&compact&&!String(d.version??'').trim()?{...d,version:M.defaultDemandVersion}:d;
    const errors=requiredFieldIssues(values,config);
    if(errors.length&&!M.supportsSupplement(d.demandType,config.directCompletion)){
      throw Object.assign(new Error(errors.map(issue=>issue.message).join('；')),{fieldIssues:errors});
    }
    if(!existing&&!M.supportsSupplement(d.demandType,config.directCompletion))throw new Error('请先填写并保存新增的需求。');
    const previous=M.demandProgressStatus(d),at=M.now(),user=identity(actor).name;
    const status=M.submittedDemandStatus(d,config.directCompletion,errors.length>0);
    const isFirstSubmission=isDraft(d)||!d.submittedAt;
    if(status==='已完成'&&compact){
      const material=M.completeDemandOnSubmission(store,d,{
        at,actor:user,version:config.completionVersions?'':M.validateDemandVersion(values.version,config.numericVersions),namingProvider:config.namingProvider,
        materialAddress:config.materialAddress,useDraftMaterial:config.useDraftMaterial,versionConfig:config.compactDeliveryEditing?config.versionConfig:null
      });
      delete d.draftMaterial;
      M.appendLog(d,'生成交付素材','素材：'+material.id,user);
    }
    if(isFirstSubmission)Object.assign(d,{submittedAt:at,submittedBy:user});
    Object.assign(d,{submissionState:'submitted',status,revision:(d.revision||0)+1});
    if(compact&&status!=='已完成'&&!config.completionVersions)d.version=values.version;
    if(status===M.supplementStatus){
      delete d.completedAt;
      if(!config.compactDeliveryEditing)delete d.completionDate;
      delete d.productionDays;
    }
    M.appendLog(d,'提交需求',previous+' → '+status,user);
    if(!existing)store.demands.unshift(d);
    return d;
  }
  function deleteRecordIssue(store,d,compactDemandBulkDelete){
    const materials=store?.materials||[],namings=store?.namings||[];
    if(materials.some(m=>m.demandId===d.id&&!m.deletedAt))return '需求已有交付素材，不能删除，请先处理关联记录。';
    if(namings.some(n=>!n.deletedAt&&(n.demandId===d.id||n.legacyDemandId===d.id||materials.some(m=>m.demandId===d.id&&m.id===n.materialId))))return '需求存在关联广告，请先处理关联记录。';
    if(d.demandType===M.influencerDemandType&&d.status===M.supplementStatus)return '';
    if(compactDemandBulkDelete&&M.isCompactDemandType(d.demandType)){
      if(isDraft(d)||d.status==='已完成')return '';
      if(d.demandType===M.influencerDemandType)return '仅草稿、待补充及交付素材为空的已完成需求支持删除。';
      return '仅草稿及交付素材为空的已完成需求支持删除。';
    }
    if(!isDraft(d)&&!M.canDeleteDemand(d))return '仅草稿、待分配、待制作、项目暂停的需求支持删除。';
    return '';
  }
  function deleteRecord(store,{id,expected},actor,compactDemandBulkDelete=false){
    const d=store.demands.find(d=>d.id===id&&!d.deletedAt);if(!d)throw new Error('需求不存在或已删除。');assertVersion(d,expected);assertDraftAccess(d,actor);
    const issue=deleteRecordIssue(store,d,compactDemandBulkDelete);if(issue)throw new Error(issue);
    Object.assign(d,{deletedAt:M.now(),deletedBy:identity(actor).name,revision:(d.revision||0)+1});M.appendLog(d,'删除需求','在线表格确认删除，保留历史记录',identity(actor).name);return d;
  }
  function copyRecord(d,actor='管理员',byType=false,directCompletion=false,uniqueInfluencerPostNumber=false,compactDeliveryEditing=false,completionVersions=false){
    assertDraftAccess(d,actor);const next=emptyDraft(d.demandType,actor);
    const businessKeys=[...fields.map(f=>f.key),'referenceItems','remark'];
    if(!compactDeliveryEditing)businessKeys.push('draftMaterial','completionDate','executionOwner','executionUrl','executionUrlMode','executionMaterialName','executionMethod');
    for(const key of businessKeys)if(Object.hasOwn(d,key))next[key]=M.clone(d[key]);
    if(uniqueInfluencerPostNumber&&d.demandType===M.influencerDemandType){
      next.owner='';
      delete next.executionOwner;
    }
    if(M.completesOnSubmit(d.demandType,directCompletion)&&!String(next.version??'').trim())next.version=M.defaultDemandVersion;
    if(compactDeliveryEditing){
      delete next.version;
      if(!completionVersions&&M.completesOnSubmit(d.demandType,directCompletion))Object.assign(next,{version:M.defaultDemandVersion,versionMode:'auto'});
    }
    next.requester=identity(actor).name;
    const days=M.productionDays(next.requestDate,next.completionDate,byType);next.productionDays=days!==null&&days>=0?days:null;
    return next;
  }
  const defaultColumnWidths={status:128,submissionState:96,id:136,title:220,demandType:124,reference:230,deliveryMaterial:300,actions:218};
  const defaultColumnWidth=key=>defaultColumnWidths[key]||148;
  const minimumColumnWidth=key=>key==='actions'?146:key==='status'?104:84;
  const maximumColumnWidth=720;
  const clampColumnWidth=(key,width)=>Math.max(minimumColumnWidth(key),Math.min(maximumColumnWidth,Math.round(width)));

  function normalizeColumnLayout(value,keys){
    const storedOrder=Array.isArray(value?.order)?value.order:[];
    const order=[...new Set([...storedOrder.filter(key=>keys.includes(key)),...keys])];
    const frozenCount=Number.isInteger(value?.frozenCount)?Math.max(0,Math.min(value.frozenCount,order.length)):Number(order[0]==='status');
    const widths={};
    for(const key of [...keys,'actions']){
      const storedWidth=value?.widths?.[key];
      if(!Number.isFinite(storedWidth))continue;
      const width=clampColumnWidth(key,storedWidth);
      if(width!==defaultColumnWidth(key))widths[key]=width;
    }
    return {order,frozenCount,widths};
  }

  function moveLayoutColumn(layout,key,target,after,visibleKeys=layout.order){
    const original=layout.order.indexOf(key);
    if(original<0||key===target||!layout.order.includes(target))return layout;
    const wasFrozen=original<layout.frozenCount;
    const frozenCount=layout.frozenCount-Number(wasFrozen);
    const remaining=layout.order.filter(column=>column!==key);
    let index=remaining.indexOf(target)+Number(after);
    // A drop between visible frozen and scrolling columns keeps the dragged column's state.
    const visible=remaining.filter(column=>visibleKeys.includes(column));
    const visibleIndex=visible.indexOf(target)+Number(after);
    const previous=visible[visibleIndex-1],next=visible[visibleIndex];
    if(previous&&next&&remaining.indexOf(previous)<frozenCount&&remaining.indexOf(next)>=frozenCount)index=frozenCount;
    const isFrozen=index<frozenCount||(index===frozenCount&&wasFrozen);
    const order=[...remaining.slice(0,index),key,...remaining.slice(index)];
    return {...layout,order,frozenCount:frozenCount+Number(isFrozen)};
  }

  const api={compactFieldKeys,identity,draftIdentity,canViewDemand,assertDraftAccess,normalizeDraftOwnership,batchEligibility,batchFields,orderedDetailFields,sortDemands,fieldKeysForType,referenceValue,normalizeReference,referenceSummary,fields,fieldSpec,demandRemark,commonFields,keyFields,isDraft,canSubmitDemand,version,allowed,parseClipboard,normalize,requiredIssues,emptyDraft,assertVersion,changedValues,savePatch,submit,deleteRecordIssue,deleteRecord,copyRecord,defaultColumnWidth,minimumColumnWidth,maximumColumnWidth,clampColumnWidth,normalizeColumnLayout,moveLayoutColumn};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.VisualDemandGridModel=api;
})(typeof window!=='undefined'?window:globalThis);

})();