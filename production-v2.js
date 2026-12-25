(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=p=>p+'-'+Date.now().toString(36).toUpperCase()+Math.random().toString(36).slice(2,5).toUpperCase();
const clone=v=>JSON.parse(JSON.stringify(v));
const fmt=n=>'¥'+Number(n||0).toFixed(2);
const time=()=>new Date().toLocaleString('zh-CN',{hour12:false});
const STEPS=['需求配置','资产匹配','脚本与分镜','关键帧制作','视频生成与合成','审核与交付'];
const ASSETS=[
 {id:'AST-001',name:'黑色圆领 T 恤 · 商品正面',spu:'FI-20250621',type:'商品图片',tags:'黑色,正面,圆领',role:'商品身份',file:'product_front.jpg',active:true},
 {id:'AST-002',name:'黑色圆领 T 恤 · 面料特写',spu:'FI-20250621',type:'商品图片',tags:'黑色,面料,纹理',role:'商品细节',file:'fabric_detail.jpg',active:true},
 {id:'AST-003',name:'弹力拉伸 · 实拍演示',spu:'FI-20250621',type:'视频片段',tags:'弹力,拉伸,实拍',role:'直接复用',file:'stretch_demo.mp4',active:true},
 {id:'AST-004',name:'男模 · 都市通勤',spu:'通用',type:'模特图片',tags:'男模,通勤,自然光',role:'人物参考',file:'male_model.jpg',active:true},
 {id:'AST-005',name:'极简都市 · 街道背景',spu:'通用',type:'场景图片',tags:'通勤,都市,日光',role:'场景参考',file:'urban_street.jpg',active:true},
 {id:'AST-006',name:'品牌片尾 · 标准 2 秒',spu:'通用',type:'品牌片段',tags:'品牌,片尾,9:16',role:'直接复用',file:'brand_ending.mp4',active:true}
];
const EXPERIENCES=[
 {id:'EXP-001',name:'爆品卖点短视频 · 15s',kind:'分镜模板',condition:'服饰 / 卖点展示',content:'前3秒吸引注意；展示产品；实拍验证主卖点；展示使用场景；标准品牌片尾。',version:'V1',active:true},
 {id:'EXP-002',name:'商品外观保持一致',kind:'生产规则',condition:'商品类视频',content:'颜色、领型、面料、Logo 与商品参考图一致；禁止改变商品结构。',version:'V1',active:true},
 {id:'EXP-003',name:'弹力卖点优先复用实拍',kind:'生产规则',condition:'卖点含弹力或拉伸',content:'优先复用同 SPU 的真实拉伸视频，不使用 AI 虚构弹力效果。',version:'V1',active:true},
 {id:'EXP-004',name:'关键帧 · 真人服饰',kind:'提示词模板',condition:'人物与商品同框',content:'以参考商品及人物为准，{场景}，自然光，真实服装质感，{画幅}；不可出现产品变形、错色、额外 Logo。',version:'V1',active:true},
 {id:'EXP-005',name:'视频运动 · 保持主体稳定',kind:'提示词模板',condition:'图生视频',content:'基于已确认首帧，{动作}；镜头平稳，保持人物和产品一致；避免闪烁和肢体畸变。',version:'V1',active:true},
 {id:'EXP-006',name:'Meta 竖版片尾',kind:'生产规则',condition:'Meta 广告',content:'最后2秒复用品牌片尾，画面重点保持在安全区内。',version:'V1',active:true}
];
const MODELS=[
 {id:'M-01',node:'脚本分镜',name:'文本模型 A',mode:'文本生成',price:.05,unit:'次',active:true},
 {id:'M-02',node:'关键帧',name:'图像模型 A',mode:'参考图生图',price:.35,unit:'张',active:true},
 {id:'M-03',node:'视频',name:'视频模型 A',mode:'图生视频',price:.8,unit:'秒',active:true},
 {id:'M-04',node:'视频',name:'视频模型 B',mode:'图生视频',price:1.2,unit:'秒',active:true},
 {id:'M-05',node:'合成',name:'视频合成服务',mode:'拼接与字幕',price:.1,unit:'次',active:true}
];
function create(api){
 const params=new URLSearchParams(location.search);
 const KEY='ai-production-v2:2.0.0'+(params.has('demoTest')?':test-'+String(params.get('demoTest')).replace(/[^a-zA-Z0-9_-]/g,''):'');
 let db;try{db=JSON.parse(localStorage.getItem(KEY))}catch{}
 if(!db||db.schema!==1)db={schema:1,assets:clone(ASSETS),experience:clone(EXPERIENCES),models:clone(MODELS),tasks:[],logs:[]};
 let task,view='v2Jobs',tab='全部',query='',status='',kind='全部',previewIndex=0,previewTimer=null,modal=null;
 const save=()=>localStorage.setItem(KEY,JSON.stringify(db));
 const notify=(msg,type='success')=>api.toast(msg,type);
 const cost=t=>db.logs.filter(x=>x.taskId===t.id).reduce((n,l)=>n+l.cost,0);
 const activeAsset=id=>db.assets.find(a=>a.id===id);
 for(const r of db.experience){
   if(!r.matchBy){r.matchBy=r.id==='EXP-003'?'卖点关键词':r.id==='EXP-006'?'投放平台':'全部';r.matchValue=r.id==='EXP-003'?'弹力,拉伸,高弹':r.id==='EXP-006'?'Meta':'';r.action=r.id==='EXP-003'?'复用卖点视频':r.id==='EXP-006'?'复用品牌片尾':'注入生成提示词'}
 }
 const activeRules=t=>db.experience.filter(r=>r.active&&(r.matchBy==='全部'||!r.matchBy||String(r.matchValue||'').split(/[,，]/).filter(v=>v.trim()).some(v=>String(r.matchBy==='卖点关键词'?t.selling:r.matchBy==='投放平台'?t.platform:t.spu).toLowerCase().includes(v.trim().toLowerCase()))));
 function newTask(d){
  return {id:uid('AP'),name:d?.title||'黑色圆领T恤 · 弹力卖点短视频',demandId:d?.id||'',spu:d?.spu||'FI-20250621',selling:d?.mainSellingPoint||'高弹力面料，活动不受限',requirements:d?.requirements||'保持商品颜色、版型及面料真实，突出日常穿着舒适与弹力。',platform:'Meta',market:'美国',language:'英语',ratio:'9:16',duration:15,budget:20,created:time(),stage:0,selected:[],shots:[],rules:[],settings:{},status:'草稿',approved:false,composed:false,reviewNote:'',checks:{},events:[]};
 }
 if(!db.tasks.length){
   const d=api.demands.ensureProductionSample?.();
   db.tasks.push(newTask(d?{...d,title:'黑色圆领T恤 · 弹力卖点短视频'}:null));save()
 }
 function logEvent(t,action){t.events.push({time:time(),action})}
 function getModel(node,t=task){return db.models.find(m=>m.active&&m.id===t.settings[node]&&m.node===node)||db.models.find(m=>m.active&&m.node===node)}
 function modelSelect(node){return '<select data-setting="'+node+'">'+db.models.filter(m=>m.active&&m.node===node).map(m=>'<option value="'+esc(m.id)+'" '+(getModel(node)?.id===m.id?'selected':'')+'>'+esc(m.name)+' · '+fmt(m.price)+'/'+m.unit+'</option>').join('')+'</select>'}
 function call(t,node,units,shot,operation,fail=false){
   const model=getModel(node,t);if(!model){notify('请先启用'+node+'模型','warning');return false}
   const fee=+(model.price*units).toFixed(2);
   if(cost(t)+fee>Number(t.budget)+1e-8){notify('本次调用预计'+fmt(fee)+'，将超出任务预算。请调整预算或模型。','warning');return false}
   const request={operation,model:model.name,taskId:t.id,spu:t.spu,ratio:t.ratio,market:t.market,referenceFiles:(t.assetSnapshot||t.selected.map(id=>activeAsset(id)).filter(Boolean)).filter(a=>node==='关键帧'?!a.type.includes('片段'):node==='视频'?false:true).map(a=>({assetId:a.id,file:a.file,role:a.role})),...(node==='视频'&&shot?{firstFrame:{id:shot.id+'-FRAME-V'+shot.frameTries,source:'已确认关键帧（模拟）'}}:{}),experience:t.rules.map(r=>({id:r.id,version:r.version,content:r.content})),...(shot?{shot:shot.id,prompt:node==='视频'?shot.videoPrompt:shot.prompt,duration:shot.seconds}: {selling:t.selling,requirements:t.requirements})};
   db.logs.unshift({id:uid('CALL'),taskId:t.id,taskName:t.name,node,model:model.name,units,cost:fee,result:fail?'失败':'成功',time:time(),request});save();return !fail
 }
 const btn=(label,action,attrs='',primary=false,disabled=false)=>'<button type="button" class="button '+(primary?'primary':'')+'" data-v2="'+action+'" '+attrs+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
 const badge=(label,color='blue')=>'<span class="v2-badge '+color+'">'+esc(label)+'</span>';
 const stageStatus=t=>t.status==='已交付'?'已交付':t.stage===0?'草稿':t.stage===5?'待审核':'制作中';
 const title=(h,desc='',actions='')=>'<div class="v2-head"><div><h1>'+esc(h)+'</h1>'+(desc?'<p>'+esc(desc)+'</p>':'')+'</div><div class="v2-actions">'+actions+'</div></div>';
 const field=(label,html)=>'<label class="v2-field"><span>'+esc(label)+'</span>'+html+'</label>';
 const input=(key,val,type='text',attrs='')=>'<input type="'+type+'" data-field="'+key+'" value="'+esc(val)+'" '+attrs+'>';
 const select=(key,list,val)=>'<select data-field="'+key+'">'+list.map(v=>'<option '+(v===val?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
 const panel=(heading,body,extra='')=>'<section class="v2-panel"><div class="v2-panel-head"><h3>'+esc(heading)+'</h3>'+extra+'</div>'+body+'</section>';
 const empty=label=>'<div class="v2-empty">'+esc(label)+'</div>';
 const assetVisual=a=>'<div class="v2-asset-visual '+(a.type.includes('片段')?'is-video':'')+'"><span class="v2-media-icon">'+(a.type.includes('片段')?'▷':a.type==='商品图片'?'▧':a.type==='模特图片'?'♙':'▱')+'</span><small>'+esc(a.type)+' · 演示占位</small></div>';
 const assetCard=(a,matching=false)=>'<article class="v2-asset-card '+(matching&&task.selected.includes(a.id)?'selected':'')+'">'+assetVisual(a)+'<div class="v2-asset-info"><div class="v2-flex"><b>'+esc(a.name)+'</b>'+badge(a.active?'可用':'停用',a.active?'green':'gray')+'</div><small>'+esc(a.id)+' · '+esc(a.spu)+'</small><div class="v2-tags">'+a.tags.split(/[,，]/).filter(Boolean).map(x=>badge(x,'gray')).join('')+'</div><div class="v2-flex"><span class="v2-muted">'+esc(matching?(a.spu===task.spu?'SPU 精确匹配 · ':'通用资产 · ')+a.role:a.role)+'</span>'+(matching?btn(task.selected.includes(a.id)?'取消选择':'选择资产','pick','data-id="'+a.id+'"',task.selected.includes(a.id)):btn('详情 / 编辑','edit-asset','data-id="'+a.id+'"'))+'</div></div></article>';
 const readTable=(heads,rows)=>'<div class="v2-table-wrap"><table class="v2-table"><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
 const td=s=>'<td>'+s+'</td>';
 const filterBar=(opts)=>'<div class="v2-filter"><label>搜索 <input data-filter="query" placeholder="请输入关键词" value="'+esc(query)+'"></label>'+opts+btn('查询','search','',true)+btn('重置','reset-filter')+'</div>';
 function open(v,edition='v2Production'){api.showView(v,edition)}
 function jobs(){
  const found=db.tasks.filter(t=>(!query||[t.name,t.id,t.spu,t.demandId].join(' ').toLowerCase().includes(query.toLowerCase()))&&(!status||stageStatus(t)===status));
  return title('生产任务','',btn('新建生产任务','new','',true))+
  '<div class="v2-kpis">'+[['任务总数',db.tasks.length],['制作中',db.tasks.filter(t=>stageStatus(t)==='制作中').length],['待审核',db.tasks.filter(t=>stageStatus(t)==='待审核').length],['已交付',db.tasks.filter(t=>t.status==='已交付').length],['累计模拟消耗',fmt(db.logs.reduce((n,l)=>n+l.cost,0))]].map(([l,v])=>'<div><small>'+l+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+
  panel('任务列表',filterBar('<label>任务状态 <select data-filter="status"><option value="">全部</option>'+['草稿','制作中','待审核','已交付'].map(s=>'<option '+(s===status?'selected':'')+'>'+s+'</option>').join('')+'</select></label>')+readTable(['任务名称 / ID','需求 SPU','来源需求','当前阶段','状态','模拟消耗 / 预算','创建时间','操作'],found.map(t=>'<tr>'+td('<b>'+esc(t.name)+'</b><small>'+esc(t.id)+'</small>')+td(esc(t.spu))+td(esc(t.delivery?.demandId||t.demandId||'独立演示'))+td(esc(STEPS[t.stage]))+td(badge(stageStatus(t),t.status==='已交付'?'green':t.stage===0?'gray':'blue'))+td(fmt(cost(t))+' / '+fmt(t.budget))+td(esc(t.created))+td(btn(t.status==='已交付'?'查看':'继续制作','open','data-id="'+t.id+'"') )+'</tr>'))+(found.length?'':empty('暂无匹配任务')));
 }
 function requirements(){
  let demands=[];try{demands=api.demands.productionCandidates()}catch{}
  return panel('生产需求', '<div class="v2-form">'+field('来源需求', '<select data-field="demandId"><option value="">独立演示需求（交付时创建记录）</option>'+demands.map(d=>'<option value="'+esc(d.id)+'" '+(task.demandId===d.id?'selected':'')+'>'+esc(d.id+' · '+d.title)+'</option>').join('')+'</select>')+field('任务名称 *',input('name',task.name))+field('商品 SPU *',input('spu',task.spu))+field('核心卖点 *',input('selling',task.selling))+field('投放平台',select('platform',['Meta','Google','TikTok'],task.platform))+field('目标市场',select('market',['美国','英国','德国','加拿大'],task.market))+field('语言',select('language',['英语','德语','法语','中文'],task.language))+field('画面比例',select('ratio',['9:16','1:1','16:9'],task.ratio))+field('视频时长（秒）',select('duration',['10','15','20','30'],String(task.duration)))+field('任务预算（¥）',input('budget',task.budget,'number','min="1" step="0.5"'))+'</div><div class="v2-field v2-full"><span>具体制作要求</span><textarea data-field="requirements" rows="4">'+esc(task.requirements)+'</textarea></div><div class="v2-note">一期固定工作流：第三方模型提供文本、图像及视频能力，平台负责资产匹配、经验复用、任务调度和审核。</div>');
 }
 function match(){
  const available=db.assets.filter(a=>a.active&&(a.spu===task.spu||a.spu==='通用'));
  const missing=!task.selected.some(id=>activeAsset(id)?.spu===task.spu&&activeAsset(id)?.type==='商品图片');
  const rules=activeRules(task);
  return panel('匹配结果', '<div class="v2-flex v2-section-row"><span>SPU <b>'+esc(task.spu)+'</b> · 已选择 '+task.selected.length+' 项</span>'+btn('重新匹配','match','',true)+'</div>'+(missing?'<div class="v2-alert">缺少同 SPU 的商品参考图。请在资产管理补充后重新匹配。</div>':'<div class="v2-success">已匹配商品参考图，可进行分镜规划。</div>')+'<div class="v2-card-grid">'+available.map(a=>assetCard(a,true)).join('')+'</div>'+(available.length?'':empty('暂无匹配资产')))+panel('本次命中的生产经验','<div class="v2-list">'+rules.map(r=>'<div><b>'+esc(r.name)+'</b> '+badge(r.kind,'gray')+' '+badge(r.version,'gray')+'<p>'+esc(r.content)+'</p></div>').join('')+'</div>');
 }
 function generateShots(){
  const duration=Number(task.duration);
  const rules=activeRules(task);
  task.rules=clone(rules);
  const stretch=task.selected.find(id=>activeAsset(id)?.type==='视频片段'&&activeAsset(id)?.spu===task.spu&&/弹力|拉伸|高弹/g.test(task.selling)&&rules.some(r=>r.action==='复用卖点视频'));
  const brand=task.selected.find(id=>activeAsset(id)?.type==='品牌片段'&&rules.some(r=>r.action==='复用品牌片尾'));
  const n=[3,3,Math.max(2,Math.round(duration*.2)),0,2];n[3]=duration-n[0]-n[1]-n[2]-n[4];if(n[3]<1){n[0]=2;n[1]=2;n[3]=duration-n[0]-n[1]-n[2]-n[4]}
  const base=[['开场吸引','男模正面穿着，城市街道，快速切入产品。'],['商品特写','展示圆领、面料质感和版型，保持商品一致。'],['核心卖点',stretch?'直接复用真实拉伸片段。':'展示自然活动场景，不虚构未经验证的产品功效。'],['使用场景','男模自然走动、转身，表现日常穿搭。'],['品牌收尾',brand?'复用标准品牌片尾。':'简洁产品收尾与行动号召。']];
  const templates=rules.filter(r=>r.kind==='提示词模板');
  task.shots=base.map(([name,desc],i)=>{
   const reuse=i===2?stretch:i===4?brand:null;
   const prompt=[desc,'商品：'+task.spu,'卖点：'+task.selling,...templates.filter(r=>!r.content.includes('{动作}')).map(r=>r.content.replaceAll('{场景}',desc).replaceAll('{画幅}',task.ratio)),...rules.filter(r=>r.kind==='生产规则').map(r=>r.content)].join('\n');
   return {id:'S'+(i+1),name,desc,seconds:n[i],reuse:reuse||'',prompt,videoPrompt:[desc,...templates.filter(r=>r.content.includes('{动作}')).map(r=>r.content.replaceAll('{动作}',desc))].join('\n'),frame:reuse?'复用':'待生成',video:reuse?'复用':'待生成',locked:!!reuse,frameTries:0,videoTries:0}
  });
  task.composed=false;task.approved=false;task.checks={};logEvent(task,'生成分镜并固化经验快照');
 }
 const shotThumb=(s,type)=>'<div class="v2-shot-thumb '+(s.reuse?'reuse':'')+'"><b>'+esc(s.id)+'</b><span>'+esc(s.reuse?'资产片段':type==='frame'?'关键帧预览':'分镜视频预览')+'</span><small>'+esc(s.reuse?activeAsset(s.reuse)?.file||'已选资产':s[type]==='成功'?'模拟生成 '+(type==='frame'?s.frameTries:s.videoTries)+' 版':'尚未生成')+'</small></div>';
 function storyboard(){
  return panel('脚本与分镜', '<div class="v2-flex v2-section-row"><span>'+task.shots.length+' 个镜头 · 共 '+task.shots.reduce((n,s)=>n+Number(s.seconds),0)+' 秒</span><div class="v2-actions">'+modelSelect('脚本分镜')+btn(task.shots.length?'重新生成分镜':'生成脚本与分镜','story','',true)+'</div></div>'+(!task.shots.length?empty('根据配置、已选择资产和命中经验生成脚本分镜。'):readTable(['镜头','时长（秒）','画面描述','生产方式','参考素材 / 提示词'],task.shots.map(s=>'<tr>'+td('<b>'+s.id+' · '+esc(s.name)+'</b>')+td('<input class="v2-num" data-shot="'+s.id+'" data-shot-field="seconds" type="number" min="1" value="'+s.seconds+'" '+(s.reuse?'disabled':'')+'>')+td('<textarea data-shot="'+s.id+'" data-shot-field="desc" rows="3" '+(s.reuse?'disabled':'')+'>'+esc(s.desc)+'</textarea>')+td(badge(s.reuse?'直接复用':'AI 生成',s.reuse?'green':'blue'))+td(s.reuse?esc(activeAsset(s.reuse)?.name):btn('编辑提示词','prompt','data-id="'+s.id+'"'))+'</tr>'))))+panel('经验快照', '<div class="v2-list">'+(task.rules.length?task.rules.map(r=>'<div><b>'+esc(r.name)+'</b> '+badge(r.version,'gray')+'<p>'+esc(r.content)+'</p></div>').join(''):empty('生成分镜后锁定本次使用的经验版本。'))+'</div>');
 }
 function generation(type){
  const isFrame=type==='frame',node=isFrame?'关键帧':'视频',total=task.shots.filter(s=>!s.reuse).length,done=task.shots.filter(s=>!s.reuse&&s[type]==='成功').length;
  const remaining=task.shots.filter(s=>!s.reuse&&s[type]!=='成功');
  const estimate=remaining.reduce((n,s)=>n+(getModel(node)?.price||0)*(isFrame?1:Number(s.seconds)),0);
  return panel(isFrame?'关键帧制作':'分镜视频生成','<div class="v2-flex v2-section-row"><div><b>'+done+' / '+total+' AI 镜头已生成</b><small class="v2-muted"> · 待调用估算 '+fmt(estimate)+'</small></div><div class="v2-actions">'+modelSelect(node)+btn('批量生成待处理镜头','bulk-'+type,'',true,remaining.length===0)+'</div></div><div class="v2-note">复用镜头无需模型调用；已确认的关键帧不会在重试时重复生成。所有生成预览及费用均为模拟。</div><div class="v2-card-grid">'+task.shots.map(s=>'<article class="v2-asset-card">'+shotThumb(s,type)+'<div class="v2-asset-info"><div class="v2-flex"><b>'+esc(s.name)+' · '+s.seconds+'s</b>'+badge(s[type],s[type]==='成功'||s.reuse?'green':s[type]==='失败'?'red':'gray')+'</div><p>'+esc(s.desc)+'</p>'+(s.reuse?'<small>复用 '+esc(activeAsset(s.reuse)?.name)+'</small>':'<div class="v2-actions">'+btn('提示词','prompt','data-id="'+s.id+'"')+btn(s[type]==='成功'?'重新生成':'生成 / 重试','gen-'+type,'data-id="'+s.id+'"',false,isFrame&&s.locked)+ (isFrame?btn(s.locked?'解除确认':'确认关键帧','lock','data-id="'+s.id+'"',false,s.frame!=='成功'):'')+'</div>')+'</div></article>').join('')+'</div>')+
  (!isFrame?panel('视频合成','<div class="v2-flex v2-section-row"><div><b>'+ (task.composed?'已完成模拟合成':'等待合成')+'</b><p class="v2-muted">按分镜顺序拼接 · '+esc(task.ratio)+' · '+task.duration+'s · 字幕语言 '+esc(task.language)+'</p></div>'+btn(task.composed?'重新合成':'合成视频','compose','',true,!task.shots.every(s=>s.reuse||s.video==='成功'))+'</div>'+(task.composed?player():'')):'');
 }
 function player(){
  const s=task.shots[Math.min(previewIndex,task.shots.length-1)];if(!s)return '';
  return '<div class="v2-player"><div class="v2-player-preview"><span>分镜预览 · 非实际视频</span><div class="v2-player-icon">'+(s.reuse?'▷':'▧')+'</div><b>'+esc(s.name)+'</b><p>'+esc(s.desc)+'</p><small>'+esc(s.reuse?activeAsset(s.reuse)?.file:'模型模拟输出')+'</small></div><div class="v2-player-controls">'+btn(previewTimer?'暂停':'播放分镜','play')+'<span>'+esc(s.id)+' / '+task.shots.length+'</span><div class="v2-timeline">'+task.shots.map((x,i)=>'<button data-v2="seek" data-id="'+i+'" class="'+(i===previewIndex?'selected':'')+'" style="flex:'+x.seconds+'">'+esc(x.id)+' · '+x.seconds+'s</button>').join('')+'</div></div></div>';
 }
 function review(){
  const checks=['商品外观与真实商品一致','卖点真实，未产生虚假演示','文案及品牌表达符合规范','画幅、时长与平台要求一致'];
  return panel('成片审核',player()+'<div class="v2-note">本 Demo 不含实际视频文件；下列为人工审核操作演示。</div><div class="v2-review-checks">'+checks.map((c,i)=>'<label><input type="checkbox" data-check="'+i+'" '+(task.checks[i]?'checked':'')+' '+(task.status==='已交付'?'disabled':'')+'> '+esc(c)+'</label>').join('')+'</div>'+field('审核意见','<textarea data-field="reviewNote" rows="3" '+(task.status==='已交付'?'disabled':'')+'>'+esc(task.reviewNote)+'</textarea>')+'<div class="v2-actions">'+btn('退回视频生成','reject','',false,task.status==='已交付')+btn(task.approved?'已审核通过':'审核通过','approve','',true,task.approved||task.status==='已交付')+'</div>')+
  panel('交付信息',task.delivery?'<div class="v2-success">已写入 V2.0.0 素材需求记录（模拟交付）</div><dl class="v2-dl"><dt>需求ID</dt><dd>'+esc(task.delivery.demandId)+'</dd><dt>素材ID</dt><dd>'+esc(task.delivery.materialId)+'</dd><dt>素材名称</dt><dd>'+esc(task.delivery.name)+'</dd></dl><div class="v2-actions">'+btn('查看视觉需求','go-demand')+btn('查看素材','go-material')+'</div>':'<div class="v2-flex v2-section-row"><div>审核通过后，将分镜预览链接和 AI 任务来源写入素材记录。<p class="v2-muted">一个需求仅交付一条素材；不会上传实际视频。</p></div>'+btn('确认交付','deliver','',true,!task.approved)+'</div>');
 }
 function taskPage(){
  if(!task){task=newTask();db.tasks.unshift(task);save()}
  const current=task.stage===0?requirements():task.stage===1?match():task.stage===2?storyboard():task.stage===3?generation('frame'):task.stage===4?generation('video'):review();
  const spent=cost(task),delivered=task.status==='已交付';const percent=Math.min(100,spent/Number(task.budget||1)*100);
  return title(task.stage===0?'新建生产任务':task.name,task.id+' · '+stageStatus(task),btn('返回任务列表','back')+btn('保存任务','save'))+
  '<nav class="v2-stepper">'+STEPS.map((s,i)=>'<button data-v2="stage" data-id="'+i+'" class="'+(i===task.stage?'current':i<task.stage?'done':'')+'" '+(i>task.stage||delivered?'disabled':'')+'><span>'+(i<task.stage?'✓':i+1)+'</span>'+esc(s)+'</button>').join('')+'</nav>'+
  '<div class="v2-workspace"><div class="v2-main">'+current+'<div class="v2-footer">'+btn('上一步','prev','',false,task.stage===0||delivered)+'<div>'+ (task.stage<5?btn(task.stage===0?'保存并匹配资产':task.stage===1?'确认资产，生成分镜':task.stage===2?'确认分镜，制作关键帧':task.stage===3?'确认关键帧，生成视频':'进入审核','next','',true):'')+'</div></div></div><aside class="v2-side">'+panel('任务概况','<dl class="v2-dl"><dt>SPU</dt><dd>'+esc(task.spu)+'</dd><dt>平台 / 市场</dt><dd>'+esc(task.platform+' / '+task.market)+'</dd><dt>规格</dt><dd>'+esc(task.ratio)+' · '+task.duration+'s</dd><dt>选中资产</dt><dd>'+task.selected.length+' 项</dd><dt>经验快照</dt><dd>'+task.rules.length+' 条</dd></dl>')+panel('预算与消耗','<div class="v2-cost"><span>累计模拟消耗</span><strong>'+fmt(spent)+'</strong><div class="v2-progress"><i style="width:'+percent+'%"></i></div><div class="v2-flex"><small>剩余 '+fmt(Math.max(0,task.budget-spent))+'</small><small>预算 '+fmt(task.budget)+'</small></div></div><div class="v2-actions">'+btn('调整预算','budget','',false,delivered)+btn('调用明细','task-logs')+'</div>')+panel('最近调用','<div class="v2-list">'+db.logs.filter(l=>l.taskId===task.id).slice(0,4).map(l=>'<div><b>'+esc(l.node)+'</b> '+badge(l.result,l.result==='成功'?'green':'red')+'<p>'+esc(l.model)+' · '+fmt(l.cost)+'</p><button class="table-link" data-v2="log" data-id="'+l.id+'">查看入参</button></div>').join('')+(db.logs.some(l=>l.taskId===task.id)?'':empty('暂无调用'))+'</div>')+ (task.shots.some(s=>s.reuse)?panel('资产复用收益','<div class="v2-flex"><span>直接复用镜头</span><b>'+task.shots.filter(s=>s.reuse).length+' / '+task.shots.length+'</b></div><div class="v2-flex"><span>免调用视频时长</span><b>'+task.shots.filter(s=>s.reuse).reduce((n,s)=>n+s.seconds,0)+' 秒</b></div><div class="v2-flex"><span>估算节省</span><b>'+fmt(task.shots.filter(s=>s.reuse).reduce((n,s)=>n+(getModel('关键帧')?.price||0)+(getModel('视频')?.price||0)*s.seconds,0))+'</b></div><p class="v2-muted">相比所有镜头均调用模型（不含重试）。</p>'):'')+'<div class="v2-note">第三方 API 调用为模拟，不会实际扣费。</div></aside></div>';
 }
 function assets(){
  const found=db.assets.filter(a=>(kind==='全部'||a.type===kind)&&(!query||[a.name,a.spu,a.tags,a.id].join(' ').toLowerCase().includes(query.toLowerCase())));
  return title('资产管理','',btn('新增资产','edit-asset','',true))+panel('素材资产',filterBar('<label>资产类型 <select data-filter="kind">'+['全部','商品图片','视频片段','模特图片','场景图片','品牌片段'].map(x=>'<option '+(kind===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label>')+'<div class="v2-card-grid">'+found.map(a=>assetCard(a)).join('')+'</div>'+(found.length?'':empty('暂无匹配资产')));
 }
 function experience(){
  const found=db.experience.filter(r=>(kind==='全部'||r.kind===kind)&&(!query||[r.name,r.content,r.condition].join(' ').includes(query)));
  return title('经验管理','',btn('新增经验','edit-rule','',true))+panel('经验库',filterBar('<label>经验类型 <select data-filter="kind">'+['全部','分镜模板','生产规则','提示词模板'].map(x=>'<option '+(kind===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label>')+readTable(['经验名称','类型','适用条件','规则 / 内容','版本','状态','操作'],found.map(r=>'<tr>'+td('<b>'+esc(r.name)+'</b><small>'+r.id+'</small>')+td(esc(r.kind))+td(esc(r.condition))+td('<div class="v2-clamp">'+esc(r.content)+'</div>')+td(r.version)+td(badge(r.active?'启用':'停用',r.active?'green':'gray'))+td(btn('编辑','edit-rule','data-id="'+r.id+'"'))+'</tr>')));
 }
 function models(){
  return title('模型配置','')+panel('第三方模型能力与模拟单价', '<div class="v2-note">以下模型为演示占位。实际集成时配置供应商 API、模型版本、能力、计费单位、超时及重试策略。</div>'+readTable(['模型名称','使用节点','能力','模拟单价','状态','操作'],db.models.map(m=>'<tr>'+td('<b>'+esc(m.name)+'</b><small>'+m.id+'</small>')+td(m.node)+td(m.mode)+td(fmt(m.price)+' / '+m.unit)+td(badge(m.active?'启用':'停用',m.active?'green':'gray'))+td(btn('编辑','edit-model','data-id="'+m.id+'"'))+'</tr>')));
 }
 function costs(){
  const data=db.logs.filter(l=>!query||[l.taskId,l.taskName,l.model,l.node].join(' ').includes(query));
  return title('调用与消耗','')+'<div class="v2-kpis">'+[['模拟总消耗',fmt(data.reduce((n,l)=>n+l.cost,0))],['调用次数',data.length],['成功次数',data.filter(l=>l.result==='成功').length],['失败次数',data.filter(l=>l.result==='失败').length]].map(([l,v])=>'<div><small>'+l+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+panel('调用记录',filterBar('')+readTable(['调用时间','任务 / ID','制作节点','模型','计费数量','模拟费用','结果','操作'],data.map(l=>'<tr>'+td(esc(l.time))+td(esc(l.taskName)+'<small>'+l.taskId+'</small>')+td(l.node)+td(esc(l.model))+td(l.units)+td(fmt(l.cost))+td(badge(l.result,l.result==='成功'?'green':'red'))+td(btn('详情','log','data-id="'+l.id+'"'))+'</tr>'))+(data.length?'':empty('暂无调用记录')));
 }
 function rerender(){render(view,true)}
 function render(v,keep=false){
  if(view!==v&&!keep){query='';status='';kind='全部';stopPlayer()}
  view=v;const el=document.getElementById(v);if(!el)return;
  el.innerHTML=({v2Jobs:jobs,v2Create:taskPage,v2Assets:assets,v2Experience:experience,v2Models:models,v2Costs:costs}[v]||jobs)();
 }
 function stopPlayer(){if(previewTimer){clearInterval(previewTimer);previewTimer=null}}
 function advance(){
  if(task.status==='已交付')return;
  if(task.stage===0){
   if(!task.name.trim()||!task.spu.trim()||!task.selling.trim()||Number(task.budget)<=0){notify('请填写任务名称、SPU、卖点及有效预算','warning');return}
   task.selected=db.assets.filter(a=>a.active&&(a.spu===task.spu||a.spu==='通用')&&(a.type!=='视频片段'||activeRules(task).some(r=>r.action==='复用卖点视频'))&&(a.type!=='品牌片段'||activeRules(task).some(r=>r.action==='复用品牌片尾'))).map(a=>a.id);task.shots=[];task.rules=[];task.composed=false;task.approved=false;task.stage=1;
  }else if(task.stage===1){
   if(!task.selected.some(id=>activeAsset(id)?.spu===task.spu&&activeAsset(id)?.type==='商品图片'&&activeAsset(id)?.active)){notify('请选择同 SPU 的商品参考图。','warning');return}
   task.assetSnapshot=clone(task.selected.map(id=>activeAsset(id)).filter(Boolean));task.rules=clone(activeRules(task));task.stage=2;if(!task.shots.length&&call(task,'脚本分镜',1,null,'生成分镜'))generateShots();
  }else if(task.stage===2){
   if(!task.shots.length||task.shots.reduce((n,s)=>n+Number(s.seconds),0)!==Number(task.duration)){notify('请生成分镜，且镜头时长合计必须等于目标时长。','warning');return}task.stage=3;
  }else if(task.stage===3){
   if(!task.shots.every(s=>s.reuse||(s.frame==='成功'&&s.locked))){notify('请生成并确认每个 AI 镜头的关键帧。','warning');return}task.stage=4;
  }else if(task.stage===4){
   if(!task.composed){notify('请先完成视频合成。','warning');return}task.stage=5;previewIndex=0;
  }
  logEvent(task,'进入 '+STEPS[task.stage]);save();rerender()
 }
 function gen(s,type){
  if(!s||s.reuse||(type==='frame'&&s.locked))return;
  if(type==='video'&&!s.locked){notify('请先确认关键帧','warning');return}
  const node=type==='frame'?'关键帧':'视频',tries=type+'Tries';
  const fee=(getModel(node)?.price||0)*(type==='frame'?1:s.seconds);
  if(!getModel(node)||cost(task)+fee>Number(task.budget)+1e-8){notify('模型未启用或本次调用超出预算。','warning');return}
  s[tries]++;const fail=type==='video'&&s.id==='S2'&&s[tries]===1;
  s[type]=call(task,node,type==='frame'?1:Number(s.seconds),s,type==='frame'?'参考图生图':'图生视频',fail)?'成功':'失败';
  if(type==='frame'){s.video='待生成';s.locked=false}
  task.composed=false;task.approved=false;task.checks={};save()
 }
 function showModal(h,body,onSave,label='保存'){
  if(modal)modal.remove();
  modal=document.createElement('dialog');modal.className='v2-modal';
  modal.innerHTML='<form method="dialog"><div class="v2-modal-header"><h2>'+esc(h)+'</h2><button type="button" data-v2-modal="close" aria-label="关闭">×</button></div><div class="v2-modal-body">'+body+'</div><div class="v2-modal-foot"><button type="button" class="button" data-v2-modal="close">'+(onSave?'取消':'关闭')+'</button>'+(onSave?'<button type="submit" class="button primary">'+esc(label)+'</button>':'')+'</div></form>';
  document.body.appendChild(modal);modal.showModal();
  modal.querySelectorAll('[data-v2-modal]').forEach(b=>b.onclick=()=>modal.close());
  modal.addEventListener('close',()=>{modal?.remove();modal=null},{once:true});
  modal.querySelector('form').onsubmit=e=>{e.preventDefault();if(!onSave||onSave(new FormData(e.target))!==false)modal.close()};
 }
 const mf=(name,value,label,choices)=>field(label,choices?'<select name="'+name+'">'+choices.map(x=>'<option '+(x===value?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>':'<input name="'+name+'" value="'+esc(value)+'" required>');
 const mt=(name,value,label)=>field(label,'<textarea name="'+name+'" rows="4" required>'+esc(value)+'</textarea>');
 function editAsset(id){
  const a=db.assets.find(x=>x.id===id)||{id:uid('AST'),name:'',spu:'通用',type:'商品图片',tags:'',role:'商品身份',file:'',active:true};
  showModal(id?'编辑资产':'新增资产',mf('name',a.name,'资产名称')+mf('spu',a.spu,'SPU（通用资产填写通用）')+mf('type',a.type,'资产类型',['商品图片','视频片段','模特图片','场景图片','品牌片段'])+mf('tags',a.tags,'标签（逗号分隔）')+mf('role',a.role,'使用角色',['商品身份','商品细节','人物参考','场景参考','直接复用'])+mf('file',a.file,'演示文件名')+mf('active',a.active?'启用':'停用','状态',['启用','停用']),f=>{Object.assign(a,Object.fromEntries(f),{active:f.get('active')==='启用'});if(!id)db.assets.push(a);save();rerender()})
 }
 function editRule(id){
  const r=db.experience.find(x=>x.id===id)||{id:uid('EXP'),name:'',kind:'生产规则',condition:'商品类视频',content:'',version:'V0',active:true};
  showModal(id?'编辑生产经验':'新增生产经验',mf('name',r.name,'名称')+mf('kind',r.kind,'类型',['生产规则','提示词模板','分镜模板'])+mf('condition',r.condition,'适用条件说明')+mf('matchBy',r.matchBy||'全部','匹配维度',['全部','卖点关键词','投放平台','SPU'])+field('匹配值（逗号分隔，全部则忽略）','<input name="matchValue" value="'+esc(r.matchValue||'')+'">')+mf('action',r.action||'注入生成提示词','执行动作',['注入生成提示词','复用卖点视频','复用品牌片尾'])+mt('content',r.content,'经验内容')+mf('active',r.active?'启用':'停用','状态',['启用','停用']),f=>{Object.assign(r,Object.fromEntries(f),{active:f.get('active')==='启用',version:'V'+((Number(r.version.slice(1))||0)+1)});if(!id)db.experience.push(r);save();rerender()})
 }
 function editModel(id){
  const m=db.models.find(x=>x.id===id);
  showModal('编辑模型',mf('name',m.name,'模型名称')+field('模拟单价（¥ / '+m.unit+'）','<input name="price" type="number" min="0" step=".01" value="'+m.price+'" required>')+mf('active',m.active?'启用':'停用','状态',['启用','停用']),f=>{Object.assign(m,{name:f.get('name'),price:Number(f.get('price')),active:f.get('active')==='启用'});save();rerender()})
 }
 function prompt(id){
  const s=task.shots.find(s=>s.id===id);if(!s)return;
  showModal('镜头 '+s.id+' · 提示词',mt('prompt',s.prompt,'关键帧提示词')+mt('videoPrompt',s.videoPrompt,'视频运动提示词')+'<div class="v2-note">参考资产与经验版本随请求发送；修改提示词将使该镜头的已生成结果失效。</div>',task.status==='已交付'||s.reuse?null:f=>{const frameChanged=s.prompt!==f.get('prompt'),videoChanged=s.videoPrompt!==f.get('videoPrompt');s.prompt=f.get('prompt');s.videoPrompt=f.get('videoPrompt');if(frameChanged){s.frame='待生成';s.locked=false;if(task.stage>3)task.stage=3;}if(frameChanged||videoChanged){s.video='待生成';task.composed=false;task.approved=false;task.checks={}}save();rerender()})
 }
 function logDetail(id){
  const l=db.logs.find(l=>l.id===id);if(!l)return;
  showModal('模拟模型调用 · '+l.id,'<dl class="v2-dl"><dt>模型</dt><dd>'+esc(l.model)+'</dd><dt>结果</dt><dd>'+esc(l.result)+'</dd><dt>模拟费用</dt><dd>'+fmt(l.cost)+'</dd></dl><h3>请求参数（实际调用时由资产ID解析为文件地址）</h3><pre class="v2-json">'+esc(JSON.stringify(l.request,null,2))+'</pre>',null)
 }
 function handle(action,id){
  switch(action){
   case 'new':task=newTask();db.tasks.unshift(task);save();open('v2Create');break;
   case 'open':task=db.tasks.find(t=>t.id===id);previewIndex=0;open('v2Create');break;
   case 'back':stopPlayer();open('v2Jobs');break;
   case 'save':save();notify('任务已保存');break;
   case 'next':advance();break;
   case 'prev':case 'stage':if(task.status!=='已交付'){task.stage=action==='prev'?Math.max(0,task.stage-1):Math.min(task.stage,Number(id));stopPlayer();save();rerender()}break;
   case 'match':task.selected=db.assets.filter(a=>a.active&&(a.spu===task.spu||a.spu==='通用')&&(a.type!=='视频片段'||activeRules(task).some(r=>r.action==='复用卖点视频'))&&(a.type!=='品牌片段'||activeRules(task).some(r=>r.action==='复用品牌片尾'))).map(a=>a.id);task.shots=[];task.composed=false;task.approved=false;save();rerender();break;
   case 'pick':task.selected=task.selected.includes(id)?task.selected.filter(x=>x!==id):[...task.selected,id];task.shots=[];task.composed=false;task.approved=false;save();rerender();break;
   case 'story':task.rules=clone(activeRules(task));if(call(task,'脚本分镜',1,null,'生成分镜')){generateShots();save();rerender()}break;
   case 'prompt':prompt(id);break;
   case 'lock':{const s=task.shots.find(s=>s.id===id);s.locked=!s.locked;save();rerender();break}
   case 'gen-frame':case 'gen-video':gen(task.shots.find(s=>s.id===id),action.slice(4));rerender();break;
   case 'bulk-frame':case 'bulk-video':{const type=action.slice(5);task.shots.filter(s=>!s.reuse&&s[type]!=='成功').forEach(s=>gen(s,type));rerender();break}
   case 'compose':if(task.shots.every(s=>s.reuse||s.video==='成功')&&call(task,'合成',1,null,'合成视频')){task.composed=true;task.approved=false;task.checks={};previewIndex=0;save();rerender()}break;
   case 'seek':stopPlayer();previewIndex=Number(id);rerender();break;
   case 'play':if(previewTimer){stopPlayer();rerender()}else{previewTimer=setInterval(()=>{previewIndex=(previewIndex+1)%task.shots.length;rerender()},1500);rerender()}break;
   case 'approve':if(!task.composed||![0,1,2,3].every(i=>task.checks[i])){notify('请完成全部人工审核项','warning');break}task.approved=true;logEvent(task,'人工审核通过');save();rerender();break;
   case 'reject':task.approved=false;task.composed=false;task.checks={};task.stage=4;stopPlayer();save();rerender();notify('已退回视频生成环节');break;
   case 'deliver':if(task.approved&&!task.delivery){const url=new URL(location.href);url.searchParams.set('previewTask',task.id);const result=api.demands.deliverProduction(task,url.href);if(result){task.delivery=result;task.status='已交付';stopPlayer();save();rerender();notify('模拟交付成功，已生成关联素材记录')}}break;
   case 'go-demand':stopPlayer();open('demandRecords','main');break;
   case 'go-material':stopPlayer();open('demandMaterials','main');break;
   case 'budget':showModal('调整任务预算',field('任务预算（¥）','<input type="number" min="1" step=".5" name="budget" value="'+task.budget+'" required>'),f=>{const n=Number(f.get('budget'));if(n<cost(task)){notify('预算不能低于已消耗金额','warning');return false}task.budget=n;save();rerender()});break;
   case 'task-logs':showModal('任务调用记录',readTable(['节点','模型','结果','消耗'],db.logs.filter(l=>l.taskId===task.id).map(l=>'<tr>'+td(l.node)+td(esc(l.model))+td(l.result)+td(fmt(l.cost))+'</tr>')),null);break;
   case 'edit-asset':editAsset(id);break;
   case 'edit-rule':editRule(id);break;
   case 'edit-model':editModel(id);break;
   case 'log':logDetail(id);break;
   case 'search':rerender();break;
   case 'reset-filter':query='';status='';kind='全部';rerender();break;
  }
 }
 document.addEventListener('click',e=>{const b=e.target.closest('[data-v2]');if(!b||!b.closest('.v2-view')||b.disabled)return;handle(b.dataset.v2,b.dataset.id)});
 document.addEventListener('input',e=>{
  const el=e.target;if(!el.closest('.v2-view'))return;
  if(el.dataset.filter==='query'){query=el.value;return}
  if(el.dataset.field&&task&&task.status!=='已交付'&&el.tagName!=='SELECT'){
   const key=el.dataset.field;task[key]=key==='budget'?Number(el.value):el.value;save()
  }
 });
 document.addEventListener('change',e=>{
  const el=e.target;if(!el.closest('.v2-view'))return;
  if(el.dataset.filter){if(el.dataset.filter==='status')status=el.value;if(el.dataset.filter==='kind')kind=el.value;return}
  if(el.dataset.setting){task.settings[el.dataset.setting]=el.value;save();rerender();return}
  if(!task||task.status==='已交付')return;
  if(el.dataset.check!==undefined){task.checks[el.dataset.check]=el.checked;task.approved=false;save();rerender();return}
  if(el.dataset.shot){const s=task.shots.find(s=>s.id===el.dataset.shot);if(!s)return;const key=el.dataset.shotField;s[key]=key==='seconds'?Math.max(1,Number(el.value)||1):el.value;if(key==='desc')s.prompt=el.value+'\n'+s.prompt;s.frame='待生成';s.video='待生成';s.locked=false;task.composed=false;save();return}
  if(el.dataset.field){const key=el.dataset.field;task[key]=['duration','budget'].includes(key)?Number(el.value):el.value;
   if(key==='demandId'&&el.value){const d=api.demands.productionCandidates().find(d=>d.id===el.value);if(d){task.name=d.title;task.spu=d.spu;task.selling=d.mainSellingPoint||task.selling;task.requirements=d.requirements||task.requirements;save();rerender();return}}save()
  }
 });
 const nav=document.querySelector('[data-view="v2Create"]');
 nav?.addEventListener('click',()=>{stopPlayer();task=newTask();db.tasks.unshift(task);save();},true);
 return {render,startFromDemand(id){const d=api.demands.productionCandidates().find(x=>x.id===id);if(!d){notify('该需求暂不支持 AI 制作','warning');return}task=db.tasks.find(t=>t.demandId===id&&t.status!=='已交付')||newTask(d);if(!db.tasks.some(t=>t.id===task.id))db.tasks.unshift(task);save();open('v2Create')},openInitial(){const t=params.get('previewTask');if(t&&(task=db.tasks.find(x=>x.id===t))){previewIndex=0;open('v2Create')}else open('v2Jobs')}}
}
window.AIProductionV2={create};
})();

})();