(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(global){
  'use strict';
  const commonJS=typeof module!=='undefined'&&module.exports;
  const M=commonJS?require('./visual-demand-records-model.js'):global.VisualDemandRecordsModel;
  const {runDailyJob,shiftDay,createdDay,retryDelay}=commonJS
    ?require('./visual-demand-meta-backfill.js'):global.VisualDemandMetaBackfill;
  const sourceSystem='META_PARTNERSHIP_CENTER';
  const demoSourceSystem='META_PARTNERSHIP_CENTER_DEMO';
  const scheduleTime='06:00';
  const text=value=>String(value??'').trim();

  function materialFormat(post){
    const types=[post.mediaType,...(Array.isArray(post.attachments)?post.attachments.map(item=>item?.mediaType):[])]
      .map(type=>text(type).toUpperCase());
    if(types.some(type=>['VID','VIDEO','REEL','REELS','SHORT_VIDEO'].includes(type)))return 'VID';
    if(types.some(type=>['IMG','IMAGE','PHOTO','PICTURE'].includes(type)))return 'IMG';
    return types.includes('GIF')?'GIF':'';
  }

  function runDue(store,fetchPosts,{now=Date.now(),demo=false}={}){
    const source=demo?demoSourceSystem:sourceSystem;
    const history=demo?'partnershipImportDemoRuns':'partnershipImportRuns';
    return runDailyJob(store,history,async(run,attempt)=>{
      const posts=await fetchPosts({dataDate:run.dataDate,timeZone:'Asia/Shanghai'});
      if(!Array.isArray(posts)||posts.some(post=>!post||typeof post!=='object'))throw new Error('合创中心返回的数据不完整。');
      const eligible=posts.filter(post=>createdDay(post.createdAt)===run.dataDate);
      Object.assign(attempt,{total:eligible.length,created:0,updated:0,duplicate:0,invalid:0});
      const known=new Map();
      for(const demand of store.demands){
        if(demand.demandType!==M.influencerDemandType)continue;
        if(demand.source?.system===source&&demand.source.postId)known.set(M.normalizePostNumber(demand.source.postId),demand);
        const activeNumber=M.activeInfluencerPostNumber(demand);
        if(activeNumber&&!known.has(activeNumber))known.set(activeNumber,demand);
      }
      const additions=[];
      for(const post of eligible){
        const postNumber=typeof post.postNumber==='string'||Number.isSafeInteger(post.postNumber)?M.normalizePostNumber(post.postNumber):'';
        const account=text(post.influencerAccount),url=text(post.postUrl);
        const logFields={postNumber,influencerAccount:account,postUrl:url};
        if(!postNumber||postNumber.length>200){
          attempt.invalid++;
          attempt.records.push({...logFields,status:'缺少有效帖子编号'});
          continue;
        }
        const existing=known.get(postNumber);
        const draft=existing?.submissionState==='draft'&&!existing.deletedAt?existing:null;
        if(existing&&!draft){
          attempt.duplicate++;
          attempt.records.push({...logFields,status:'已有需求，跳过',demandId:existing.id});
          continue;
        }
        const id=draft?.id||M.uid('VD'),at=attempt.startedAt,actor=demo?'系统调度（演示）':'系统调度';
        const format=materialFormat(post);
        const demand={...draft,
          id,demandType:M.influencerDemandType,submissionState:'submitted',status:M.supplementStatus,
          owner:postNumber,influencerAccount:account&&account.length<=200?account:draft?.influencerAccount||'',
          influencerHomepage:url.length<=2048&&M.safeUrl(url)?url:draft?.influencerHomepage||'',
          channelCategory:'PaidSocial',materialType:format||draft?.materialType||'',
          version:draft?.version||M.defaultDemandVersion,createdBy:draft?.createdBy||actor,createdAt:draft?.createdAt||at,updatedAt:at,submittedAt:at,submittedBy:actor,
          revision:(draft?.revision||0)+1,source:{...draft?.source,system:source,postId:postNumber,postCreatedAt:text(post.createdAt)},logs:[...draft?.logs||[]]
        };
        M.appendLog(demand,draft?'合创中心调度导入':'合创中心调度新增','来源帖子 '+postNumber+' · '+run.dataDate+(draft?' · 草稿 → 待补充':''),actor);
        known.set(postNumber,demand);
        if(draft){
          Object.assign(draft,demand);
          attempt.updated++;
        }else{
          additions.push(demand);
          attempt.created++;
        }
        const result=draft?'已导入原草稿并转待补充':'已新增';
        attempt.records.push({...logFields,status:result+(demand.materialType?'':'，素材格式待补充'),demandId:id});
      }
      store.demands=additions.concat(store.demands);
    },now,'合创中心查询失败。',scheduleTime);
  }

  async function runDemo(store,now=Date.now()){
    const runDate=createdDay(new Date(now).toISOString());
    const at=Date.parse(runDate+'T'+scheduleTime+':00+08:00');
    const dataDate=shiftDay(runDate,-1);
    const dateToken=dataDate.replaceAll('-','');
    const demoPost=(suffix,date,fields)=>({
      postNumber:'DEMO-'+dateToken+'-'+suffix,createdAt:date+' 13:25:00',
      influencerAccount:'@Demo.Creator'+suffix,postUrl:'https://example.com/posts/'+dateToken+'-'+suffix,...fields
    });
    await runDue(store,async()=>{throw new Error('演示：合创中心查询超时');},{now:at,demo:true});
    const video=demoPost('01',dataDate,{mediaType:'REEL'});
    await runDue(store,async()=>[
      video,demoPost('02',dataDate,{mediaType:'IMAGE'}),video,
      demoPost('03',runDate,{mediaType:'IMAGE'}),
      demoPost('04',shiftDay(dataDate,-1),{mediaType:'VIDEO'})
    ],{now:at+retryDelay,demo:true});
    return store.partnershipImportDemoRuns;
  }

  const api={runDue,runDemo};
  if(commonJS)module.exports=api;
  else global.VisualDemandPartnershipImport=api;
})(typeof window!=='undefined'?window:globalThis);

})();