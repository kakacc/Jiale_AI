(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';

  const model = window.WeeklyMaterialPlanModel;
  const storageKey = 'ai-material-weekly-submissions-v120';
  const qty = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
  const tabs = new Map([['spu','SPU分级'],['test','新客测试']]);
  const display = value=>value==null?'—':qty.format(value);
  const cellText = value=>typeof value==='number'?display(value):value==null||value===''?'—':value;

  window.mountWeeklyGradeRules = function (root,{escapeHtml:h,toast}) {
    let saved=model.readGradeRules();
    let rows=Object.entries(saved).map(([id,rule])=>({
      id,label:rule.label||id,days:rule.days??model.defaultSettings.days,copyPercent:rule.copyPercent,
      priority:rule.priority||'',enabled:rule.enabled!==false
    }));
    const creative=value=>value!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=100?`${model.creativePercent(Number(value))}%`:'—';
    function render() {
      root.innerHTML=`<form class="weekly-grade-rules">
        <div class="weekly-rule-head"><div><h2>自评等级</h2><p>按自评等级设置需求计算规则。新创意比例为 100% 减去复刻比例。</p></div><button type="button" class="button secondary" data-weekly-grade-add>＋ 新增等级</button></div>
        <div class="weekly-rule-table-scroll"><table aria-label="自评等级和需求计算规则">
        <thead><tr><th scope="col">自评等级</th><th scope="col">目标覆盖天数</th><th scope="col">复刻比例</th><th scope="col">新创意比例</th><th scope="col">启用</th><th scope="col">操作</th></tr></thead>
        <tbody>${rows.map(({id,label,days,copyPercent,enabled,unsaved})=>`<tr>
          <td><input name="label-${h(id)}" value="${h(label)}" maxlength="24" required aria-label="自评等级"></td>
          <td><input name="days-${h(id)}" type="number" min="1" step="1" value="${h(days)}" required aria-label="目标覆盖天数"></td>
          <td><div class="weekly-rule-percent"><input name="copy-${h(id)}" type="number" min="0" max="100" step="0.01" value="${h(copyPercent)}" required aria-label="复刻比例" data-weekly-copy-ratio><span>%</span></div></td>
          <td><output data-weekly-creative-ratio>${creative(copyPercent)}</output></td>
          <td><input type="checkbox" name="enabled-${h(id)}"${enabled?' checked':''} aria-label="启用 ${h(label||'新等级')}"></td>
          <td>${unsaved?`<button type="button" class="text-button" data-weekly-grade-remove="${h(id)}">移除</button>`:'—'}</td>
        </tr>`).join('')}</tbody></table></div>
        <div class="weekly-rule-footer"><p>保存后应用于未提交计划。已提交计划使用提交时的规则。</p><button type="submit" class="button primary">保存规则</button></div>
      </form>`;
    }
    function capture(form) {
      const data=new FormData(form);
      rows=rows.map(row=>({...row,label:data.get(`label-${row.id}`),days:data.get(`days-${row.id}`),
        copyPercent:data.get(`copy-${row.id}`),enabled:data.has(`enabled-${row.id}`)}));
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('[data-weekly-grade-add],[data-weekly-grade-remove]');
      if(!button)return;
      capture(button.form);
      const removeId=button.dataset.weeklyGradeRemove;
      if(removeId)rows=rows.filter(row=>row.id!==removeId);
      else rows.push({id:window.VisualDemandRecordsModel.uid('GRADE'),label:'',days:model.defaultSettings.days,copyPercent:50,priority:'',enabled:true,unsaved:true});
      render();
      if(!removeId)root.querySelector('tbody tr:last-child input')?.focus();
    });
    root.addEventListener('input',event=>{
      const input=event.target;
      if(input.hasAttribute('data-weekly-copy-ratio'))input.closest('tr').querySelector('[data-weekly-creative-ratio]').textContent=creative(input.value);
    });
    root.addEventListener('submit',event=>{
      event.preventDefault();
      capture(event.target);
      const next=Object.fromEntries(rows.map(({id,label,days,copyPercent,enabled,priority})=>[
        id,{label:label?.trim(),days:days===''?null:Number(days),copyPercent:copyPercent===''?null:Number(copyPercent),enabled,priority}
      ]));
      try{
        model.saveGradeRules(next,saved);
        saved=next;
        rows=rows.map(row=>({...row,unsaved:false,label:next[row.id].label}));
        render();
        toast('自评等级规则已保存。','success');
      }catch(error){toast(error.message||'规则保存失败，请重试。','warning');}
    });
    render();
  };

  window.createWeeklyMaterialPlan = function ({openDialog,closeDialog,toast,escapeHtml:h,currentUser,visualDemands,testMaterialOptions,resolveTestMaterial}) {
    const root = document.getElementById('weeklyMaterialPlanReport');
    const demandModel = window.VisualDemandRecordsModel;
    const pager = window.VisualDemandGridPagination;
    const pagination = {page:1,size:pager.defaultPageSize};
    const selectedPlans = new Set();
    const isManager = currentUser.isOrgAdmin||currentUser.permissions?.includes('weekly-plan:manage');
    const now = ()=>demandModel.now();
    const currentWeek = ()=>model.monday(now().slice(0,10));
    const newId = prefix=>demandModel.uid(prefix);
    const kind = plan=>plan.kind||'spu';
    const myId = (week,type=tab)=>`PLAN-${type==='test'?'TEST-':''}${week}-${currentUser.id}`;
    const defaultPlan = (week,type=tab)=>({id:myId(week,type),kind:type,week,group:currentUser.org||'',authorId:currentUser.id,author:currentUser.name,rows:[]});
    let tab = 'spu';
    const statuses=['草稿','已提交'];
    const defaultFilter=()=>({status:[],owner:[currentUser.id],stage:[],grade:[]});
    let filter = defaultFilter();
    let filtersExpanded = false;
    let hiddenColumns = [];
    let errors = [];
    let errorMessage = '';
    let savedMessage = '';
    let storageProblem = false;
    let data;
    let linkedByRow = new Map();
    let highlightedRow = '';
    let gradeRules=model.readGradeRules();
    const rulesFor=plan=>plan.submittedAt?(plan.gradeRules||model.grades):gradeRules;
    const inventoryKeys=['inventoryCopy','inventoryCreative','inventoryTotal'];
    const dateFilters=[['ddl','DDL',[['下周',7],['本周',0],['上周',-7]]],['created','创建时间',[['本周',0],['上周',-7]]]];
    const spuColumns=[
      ['status','状态'],['planId','计划ID'],['owner','负责人'],['spu','SPU'],['stage','当前阶段'],['grade','自评等级'],['daily','日均上新需求'],
      ['inventoryCopy','现有复刻视频'],['inventoryCreative','现有新创意'],['inventoryTotal','库存合计'],
      ['days','目标覆盖天数'],['total','总需求'],['copyRatio','复刻比例'],['copy','复刻视频'],
      ['creativeRatio','新创意比例'],['creative','新创意'],['ddl','DDL'],['completedDemands','已完成需求'],['linkedDemands','关联需求数'],
      ['createdAt','创建时间'],['createdBy','创建人'],['actions','操作']
    ];
    const testColumns=[['status','状态'],['planId','计划ID'],...model.testColumns,['actions','操作']];
    const requiredColumns=['status','spu'];
    const columnOptions=()=>tab==='spu'?spuColumns:testColumns;
    const visibleColumns=()=>columnOptions().filter(([key])=>!hiddenColumns.includes(key));
    const preferenceKey=()=>`ai-weekly-plan-view:v1:${encodeURIComponent(currentUser.id)}:${tab}`;
    const calculatedKeys=[...inventoryKeys,'days','total','copyRatio','copy','creativeRatio','creative'];
    const testQuantityFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:4});
    const demandQuantity=(counts,allocations)=>allocations.map(({key})=>counts[key]==null?'—':testQuantityFormat.format(counts[key])).join('\n');
    const testFillFields=[...model.testInputs.map(([key])=>key),'testAllocation'];
    const configuredAllocation=(option,percent=null)=>({key:`category-${option.id}`,materialCategory:option.id,label:option.label,percent});
    function allocationsFor(row,plan) {
      const saved=model.testAllocations(row,Boolean(plan.submittedAt));
      if(plan.submittedAt)return saved;
      if(plan.demo&&row.id.startsWith('TEST-DEMO-')&&!Array.isArray(row.testAllocation)){
        return [['Promotion',40],['ProductBenefits',30],['Lifestyle',30]].flatMap(([id,percent])=>{
          const option=resolveTestMaterial(id);
          return option?[configuredAllocation(option,percent)]:[];
        });
      }
      return saved.map(allocation=>{
        const option=resolveTestMaterial(allocation.materialCategory);
        return option?configuredAllocation(option,allocation.percent):{...allocation,available:false};
      });
    }
    function testQuantities(row,plan,allocations) {
      return plan.submittedAt?model.calculateTest(row,true):model.calculateTest({...row,testAllocation:allocations});
    }
    const inventoryHelp='已制作但未投放的素材。数据为创建计划时的数据统计快照。';
    const enabledGrades=()=>Object.entries(gradeRules).filter(([,rule])=>rule.enabled!==false);
    const ratioByGrade=percentage=>enabledGrades().map(([grade,rule])=>`${rule.label||grade+'级'} ${percentage(rule.copyPercent)}%`).join('，');
    const columnHelp={
      inventoryCopy:inventoryHelp,inventoryCreative:inventoryHelp,inventoryTotal:inventoryHelp,
      stage:`<strong>平台默认根据下述规则和BI数据判断阶段，支持修改，修改后阶段覆盖平台自动判断的阶段。规则：</strong>
        <dl class="weekly-stage-rules">
          <div><dt><strong>放量（同时满足）</strong></dt><dd><ul>
            <li>GMV 环比 ≥20%；</li>
            <li>广告消耗、订单量环比均＞0%；</li>
            <li>ROAS ≥目标值（1.65）。</li>
          </ul></dd></div>
          <div><dt><strong>稳定（同时满足）</strong></dt><dd><ul>
            <li>GMV、广告消耗、订单量环比均在 [-10%，+10%] 范围内；</li>
            <li>ROAS ≥目标值（1.65）。</li>
          </ul></dd></div>
          <div><dt><strong>下滑（同时满足）</strong></dt><dd><ul>
            <li>GMV 环比 ≤-20%；</li>
            <li>订单量环比＜0%，且近3天连续下降；</li>
            <li>广告消耗环比＜0%，或广告消耗环比在 [-10%，+10%] 范围内且近3天 GMV、ROAS 均连续下降。</li>
          </ul></dd></div>
          <div><dt><strong>统计口径</strong></dt><dd><ul>
            <li>环比：近N天较前N天的变化率。</li>
            <li>GMV：广告购买转化价值。</li>
            <li>ROAS：GMV / 广告消耗合计。</li>
            <li>连续下降：近3天指标值逐日递减。</li>
            <li>近N天：T-N 至 T-1，T 为当天。</li>
          </ul></dd></div>
        </dl>`,
      materialType:'从「配置与规则」中的素材类型下拉多选。可粘贴类型名称或编码，多个类型用顿号分隔。',
      demandPercent:'更改所选素材类型后，系统按整数百分比尽量均分。可按素材类型的显示顺序粘贴整组比例，多个比例用顿号分隔。每项都须填写，同一条 SPU 记录的比例合计须为 100%。',
      demandQuantity:'<span>数量=<strong>总测试数x比例</strong></span>',
      total:'总需求=日均上新需求×目标覆盖天数',
      copy:'复刻视频=总需求×复刻比例，非整数时向上取整',
      creative:'新创意=总需求×新创意比例，非整数时取总需求减去复刻视频数量',
      copyRatio:()=>`按自评等级取值（${ratioByGrade(value=>value)}）`,
      creativeRatio:()=>`100% − 复刻比例（${ratioByGrade(model.creativePercent)}）`
    };
    const hideHelp=window.bindVisualDemandHeaderHelp(root,{
      selector:'[data-weekly-help]',id:'weeklyPlanHeaderTooltip',hoverHeader:true,
      render:button=>{
        const key=button.dataset.weeklyHelp;
        const help=columnHelp[key];
        if(key==='stage'||key==='demandQuantity')return help;
        return h(typeof help==='function'?help():help||'');
      }
    });
    const pageMarkup=total=>pager.markup(total,pagination,{sizeId:'weeklyPageSize',pageAttribute:'data-weekly-page'});

    function seedTestPlans() {
      const thisWeek=currentWeek();
      const last=model.addDays(thisWeek,-7);
      const entries=window.weeklyCustomerTestData.map(({group,author,...row},index)=>({id:`TEST-DEMO-${index+1}`,...row,testStatus:'未提交'}));
      const ownerSample=window.weeklyCustomerTestData[2];
      return [
        {...defaultPlan(thisWeek,'test'),demo:true,rows:entries.slice(0,2)},
        {...defaultPlan(last,'test'),demo:true,submittedAt:`${model.addDays(last,4)} 16:00:00`,rows:[{...entries[1],testStatus:'待制作'}]},
        {id:`PLAN-TEST-${thisWeek}-DEMO`,kind:'test',week:thisWeek,group:ownerSample.group,authorId:'TEST-DEMO-OWNER',author:ownerSample.author,demo:true,rows:entries.slice(2)}
      ];
    }
    function seed() {
      const thisWeek=currentWeek(),last=model.addDays(thisWeek,-7),stockSnapshotId='DEMO-STOCK';
      const current={...defaultPlan(thisWeek,'spu'),demo:true,rows:window.weeklyMaterialPlanData.slice(0,2).map((row,i)=>({id:`DEMO-${i+1}`,stockSnapshotId,...row}))};
      const previous={...defaultPlan(last,'spu'),demo:true,settings:{...model.defaultSettings},submittedAt:`${model.addDays(last,4)} 16:00:00`,rows:window.weeklyMaterialPlanData.map((row,i)=>({id:`HIST-${i+1}`,stockSnapshotId,...row}))};
      const peerPlan={id:`PLAN-${thisWeek}-DEMO-TEAM`,week:thisWeek,group:'投放组（演示）',authorId:'USR-0004',author:'张三',demo:true,settings:{...model.defaultSettings},submittedAt:`${thisWeek} 09:00:00`,rows:[{id:'REVIEW-1',stockSnapshotId,...window.weeklyMaterialPlanData[2]}]};
      return {plans:[current,previous,peerPlan,...seedTestPlans()],settings:{},stockSnapshots:{[stockSnapshotId]:{}},testPlansInitialized:true};
    }
    function read() {
      const raw=localStorage.getItem(storageKey);
      if(!raw)return seed();
      const value=JSON.parse(raw);
      if(!Array.isArray(value?.plans)||!value.settings)throw new Error('填报记录无法读取。');
      if(!value.testPlansInitialized){
        if(!value.plans.some(plan=>kind(plan)==='test'))value.plans.push(...seedTestPlans());
        value.testPlansInitialized=true;
      }
      return value;
    }
    function reload() {
      try { data=read(); storageProblem=false; }
      catch { data??={plans:[],settings:{}};storageProblem=true; }
    }
    function save(change) {
      if(storageProblem)throw new Error('保存暂不可用，请保留当前输入。');
      const next=read();
      change(next);
      localStorage.setItem(storageKey,JSON.stringify(next));
      data=next;
    }
    const settings = (subject,source=data)=>subject.settings||source.settings[subject.week]||model.defaultSettings;
    const canEdit = subject=>!storageProblem&&subject?.authorId===currentUser.id&&subject.week===currentWeek()&&!subject.submittedAt;
    const canDelete = (plan,records)=>!storageProblem&&plan?.authorId===currentUser.id&&!records.some(record=>!record.deleted);
    const ownDraft = (store=data,type=tab,period=currentWeek())=>store.plans.find(plan=>kind(plan)===type&&plan.authorId===currentUser.id&&plan.week===period&&!plan.submittedAt);
    function writableDraft(store,type=tab,period=currentWeek(),id) {
      let plan=id?store.plans.find(item=>item.id===id):ownDraft(store,type,period);
      if(!plan&&!id){
        plan=defaultPlan(period,type);
        if(store.plans.some(item=>item.id===plan.id))plan.id+=`-${newId('P')}`;
        store.plans.unshift(plan);
      }
      if(!canEdit(plan)||kind(plan)!==type)throw new Error('该计划已提交或无权修改。');
      return plan;
    }
    const canViewPlan = plan=>plan.submittedAt||plan.authorId===currentUser.id;
    const accessiblePlans = ()=>data.plans.filter(plan=>kind(plan)===tab&&canViewPlan(plan));
    function scopedPlans() {
      const plans=accessiblePlans();
      return filter.owner.length?plans.filter(plan=>filter.owner.includes(plan.authorId)):plans;
    }
    const scopedPlan = id=>scopedPlans().find(plan=>plan.id===id);
    const statusLabel = plan=>plan.submittedAt?'已提交':'草稿';
    const selectionKey = (planId,rowId)=>JSON.stringify([planId,rowId]);
    const linkedRow = (plan,row)=>linkedByRow.get(selectionKey(plan.id,row.id))||[];
    const createdAt = (row,plan)=>row.createdAt||plan.createdAt;
    const planAudit = (row,plan)=>({ddl:plan.ddl,createdAt:createdAt(row,plan),createdBy:row.createdBy||plan.createdBy||plan.author});
    function matchesDate(prefix,value) {
      const start=filter[prefix+'Start'],end=filter[prefix+'End'];
      if(!start&&!end)return true;
      const date=demandModel.dateValue(value);
      return Boolean(date)&&(!start||date>=start)&&(!end||date<=end);
    }
    const activeRows = plan=>plan.rows.filter(row=>(!filter.status.length||filter.status.includes(statusLabel(plan)))
      &&(!filter.planId||plan.id.toLowerCase().includes(filter.planId.toLowerCase()))
      &&matchesLinkedDemandRange(plan,row)
      &&(!filter.spu||String(row.spu||'').toLowerCase().includes(filter.spu.toLowerCase()))
      &&matchesDate('ddl',plan.ddl)&&matchesDate('created',createdAt(row,plan))
      &&(kind(plan)==='test'||((!filter.grade.length||filter.grade.includes(row.grade))&&(!filter.stage.length||filter.stage.includes(row.stage)))));
    const selects = (choices,value,placeholder='请选择')=>`<option value="">${h(placeholder)}</option>`+choices.map(option=>`<option value="${h(option)}"${value===option?' selected':''}>${h(option)}</option>`).join('');
    function linkedDemandCounts(records) {
      const counts={completedDemands:0,linkedDemands:0};
      for(const record of records){
        if(record.deleted)continue;
        counts.linkedDemands++;
        if(record.status==='已完成')counts.completedDemands++;
      }
      return counts;
    }
    function matchesLinkedDemandRange(plan,row) {
      const {linkedDemandsMin:min,linkedDemandsMax:max}=filter;
      if(min==null&&max==null)return true;
      const count=linkedRow(plan,row).length;
      return (min==null||count>=min)&&(max==null||count<=max);
    }
    function filteredDemandCounts(rows) {
      return linkedDemandCounts(rows.flatMap(({plan,row})=>linkedRow(plan,row)));
    }
    const spuKey=row=>String(row.spu||'').trim().toUpperCase();
    function newRow(store,row) {
      const audit={createdAt:now(),createdBy:currentUser.name};
      if(tab==='test')return {...row,...audit};
      const stock=Object.fromEntries([...visualDemands.weeklySpuInventory()].sort(([a],[b])=>a.localeCompare(b)));
      const snapshots=store.stockSnapshots??={};
      const encoded=JSON.stringify(stock);
      const id=Object.keys(snapshots).find(key=>JSON.stringify(snapshots[key])===encoded)||newId('STOCK');
      snapshots[id]??=stock;
      return {...row,stockSnapshotId:id,...audit};
    }
    function snapshotStock(row) {
      const spu=spuKey(row);
      const snapshot=data.stockSnapshots?.[row.stockSnapshotId];
      if(!spu||!snapshot)return {inventoryCopy:null,inventoryCreative:null,inventoryTotal:null};
      const {inventoryCopy,inventoryCreative}=snapshot[spu]||{inventoryCopy:0,inventoryCreative:0};
      return {inventoryCopy,inventoryCreative,inventoryTotal:inventoryCopy+inventoryCreative};
    }
    function spuTotals(rows) {
      const totals={daily:0,inventoryCopy:null,inventoryCreative:null,inventoryTotal:null,total:0,copy:0,creative:0,...filteredDemandCounts(rows)};
      const counted=new Set();
      for(const {row,plan} of rows){
        if(typeof row.daily==='number')totals.daily+=row.daily;
        const quantities=model.calculate(row,settings(plan).days,rulesFor(plan));
        totals.total+=quantities.total??0;
        totals.copy+=quantities.copy??0;
        totals.creative+=quantities.creative??0;
        const spu=spuKey(row);
        if(!spu||counted.has(spu))continue;
        const stock=snapshotStock(row);
        if(stock.inventoryTotal===null)continue;
        counted.add(spu);
        for(const [key,value] of Object.entries(stock))totals[key]=(totals[key]??0)+value;
      }
      return totals;
    }
    function ownerOptions() {
      const people=new Map([[currentUser.id,`${currentUser.name}（本人）`]]);
      for(const plan of accessiblePlans())if(!people.has(plan.authorId))people.set(plan.authorId,plan.author);
      return [...people];
    }
    function gradeFilterOptions() {
      const options=new Map(enabledGrades().map(([key,rule])=>[key,rule.label||key]));
      for(const plan of accessiblePlans())for(const row of plan.rows){
        if(row.grade&&!options.has(row.grade))options.set(row.grade,model.gradeLabel(rulesFor(plan),row.grade));
      }
      return [...options];
    }
    function multiFilter(key,label,options) {
      const selected=filter[key];
      const summary=options.filter(([value])=>selected.includes(value)).map(([,name])=>name).join('、')||'全部';
      const optionsMarkup=options.map(([value,name])=>`<label class="asset-multi-option" title="${h(name)}"><input type="checkbox" name="${key}" value="${h(value)}"${selected.includes(value)?' checked':''}><span>${h(name)}</span></label>`).join('');
      return `<div class="vd-ad-multi-field"><span id="weekly-filter-${key}">${label}</span><details class="asset-multi-select" data-weekly-multi>
        <summary aria-labelledby="weekly-filter-${key} weekly-filter-${key}-value"><span id="weekly-filter-${key}-value" title="${h(summary)}">${h(summary)}</span><i aria-hidden="true">⌄</i></summary>
        <div class="asset-multi-menu"><div class="asset-multi-options" role="group" aria-labelledby="weekly-filter-${key}">${optionsMarkup}</div></div>
      </details></div>`;
    }
    const dateRangeText=(start,end)=>start||end?`${start||'不限'} 至 ${end||'不限'}`:'请选择日期区间';
    function dateRange(prefix,label,shortcuts) {
      const start=filter[prefix+'Start']||'',end=filter[prefix+'End']||'';
      const summary=h(dateRangeText(start,end));
      return `<div class="vd-filter-field weekly-date-filter"><span>${label}</span><details class="vd-date-range" data-weekly-date-range="${prefix}">
        <summary aria-label="${label}区间"><span class="vd-range-value ${!start&&!end?'is-empty':''}" title="${summary}">${summary}</span><span aria-hidden="true">▦</span></summary>
        <div class="vd-range-popover"><div class="weekly-date-shortcuts" aria-label="${label}快捷区间">${shortcuts.map(([name,offset])=>`<button type="button" class="button secondary" data-weekly-date-offset="${offset}">${name}</button>`).join('')}</div>
        <div class="vd-range-dates"><label>开始日期<input name="${prefix}Start" type="date" value="${h(start)}" aria-label="${label}开始日期"></label><span>至</span><label>结束日期<input name="${prefix}End" type="date" value="${h(end)}" aria-label="${label}结束日期"></label></div>
        <div class="vd-range-actions"><button type="button" class="text-button" data-weekly-date-clear>清空</button><button type="button" class="button secondary" data-weekly-date-close>完成选择</button></div></div>
      </details></div>`;
    }
    function updateDateRange(range) {
      const [start,end]=Array.from(range.querySelectorAll('input'),input=>input.value);
      const value=range.querySelector('.vd-range-value');
      value.textContent=dateRangeText(start,end);
      value.title=value.textContent;
      value.classList.toggle('is-empty',!start&&!end);
    }
    function filterBar() {
      const filters={
        status:()=>multiFilter('status','状态',statuses.map(value=>[value,value])),
        planId:()=>`<label>计划ID<input name="planId" value="${h(filter.planId||'')}" maxlength="200" placeholder="输入计划ID"></label>`,
        owner:()=>multiFilter('owner','负责人',ownerOptions()),
        author:()=>multiFilter('owner','负责人',ownerOptions()),
        spu:()=>`<label>SPU<input name="spu" value="${h(filter.spu||'')}" maxlength="80" placeholder="输入 SPU"></label>`,
        stage:()=>multiFilter('stage','当前阶段',model.stages.map(value=>[value,value])),
        grade:()=>multiFilter('grade','自评等级',gradeFilterOptions()),
        linkedDemands:()=>`<fieldset class="weekly-count-range"><legend>关联需求数</legend>
          <div><input name="linkedDemandsMin" type="number" min="0" step="1" value="${h(filter.linkedDemandsMin??'')}" aria-label="关联需求数最小值" placeholder="最小值"><span>至</span>
          <input name="linkedDemandsMax" type="number" min="0" step="1" value="${h(filter.linkedDemandsMax??'')}" aria-label="关联需求数最大值" placeholder="最大值"></div></fieldset>`,
        ...Object.fromEntries(dateFilters.map(([key,label,shortcuts])=>[key==='created'?'createdAt':key,()=>dateRange(key,label,shortcuts)]))
      };
      return `<form class="weekly-plan-filters${filtersExpanded?'':' is-collapsed'}" data-weekly-filters>
        ${columnOptions().map(([key])=>filters[key]?.()||'').join('')}
        <div class="weekly-filter-actions"><button type="submit" class="button secondary">筛选</button><button type="button" class="text-button" data-weekly-action="reset">重置</button><button type="submit" class="button secondary" value="save">保存筛选</button><button type="button" class="text-button" data-weekly-action="toggle-filters" aria-expanded="${filtersExpanded}">${filtersExpanded?'收起 ⌃':'展开 ⌄'}</button></div>
      </form>`;
    }
    function operationCell(row,plan,records) {
      const view=records.length?`<button type="button" class="text-button" data-weekly-links="${h(row.id)}" data-weekly-plan="${h(plan.id)}">查看需求</button>`:'';
      return `<td class="weekly-operations">${view}</td>`;
    }
    function statusCell(plan,row) {
      const key=selectionKey(plan.id,row.id),label=statusLabel(plan);
      return `<td class="weekly-status-cell" tabindex="0" data-weekly-copy-value="${label}"><div class="weekly-status-content"><input type="checkbox" data-weekly-check="${h(key)}" aria-label="${h('选择计划 '+(row.spu||row.id))}"${selectedPlans.has(key)?' checked':''}><span class="vg-tag ${plan.submittedAt?'submitted':'draft'}">${label}</span></div></td>`;
    }
    function columnHeading(key,label,className='') {
      if(key==='status')return '<th scope="col" class="weekly-status-cell"><div class="weekly-status-content"><input type="checkbox" data-weekly-check-all aria-label="全选当前页计划">状态</div></th>';
      return `<th scope="col" class="${className}">${h(label)}${helpIcon(key,label)}</th>`;
    }
    function copyCell(value,classes='') {
      const title=classes==='weekly-plan-id'?` title="${h(value)}"`:'';
      return `<td class="${classes}" tabindex="0" data-weekly-copy-value="${h(value??'')}"${title}>${h(cellText(value))}</td>`;
    }
    function enabledGradeOptions(value,unavailable='已停用') {
      const options=enabledGrades();
      const archived=value&&!options.some(([id])=>id===value)?`<option value="${h(value)}" selected disabled>${h(model.gradeLabel(gradeRules,value))}（${unavailable}）</option>`:'';
      return `<option value="">请选择</option>${archived}${options.map(([id,rule])=>`<option value="${h(id)}"${id===value?' selected':''}>${h(rule.label||id)}</option>`).join('')}`;
    }
    const testBatchValue=(plan,row)=>plan.submittedAt?row.testBatch:model.enabledGradeId(row.testBatch,gradeRules)||row.testBatch;
    function fillCell(plan,row,field,editable) {
      const issue=errors.some(item=>item.rowId===row.id&&item.key===field);
      const value=row[field]??'';
      const classes=field==='spu'?'weekly-spu-cell':'';
      if(!editable)return copyCell(field==='grade'?model.gradeLabel(rulesFor(plan),value):value,classes);
      const label=spuColumns.find(([key])=>key===field)[1];
      const control=`aria-label="${label}" data-weekly-plan="${h(plan.id)}" data-weekly-row="${h(row.id)}" data-weekly-field="${field}"${issue?' aria-invalid="true"':''}`;
      if(field==='stage')return `<td class="weekly-input-cell"><div class="weekly-stage-control"><select ${control}>${selects(model.stages,value)}</select><button type="button" data-weekly-stage-refresh="${h(row.id)}" data-weekly-plan="${h(plan.id)}" title="根据BI数据判断" aria-label="根据BI数据判断">↻</button></div></td>`;
      if(field==='grade'){
        return `<td class="weekly-input-cell"><select ${control}>${enabledGradeOptions(value)}</select></td>`;
      }
      const countInput='inputmode="numeric" placeholder="输入整数"';
      const attributes={spu:'maxlength="80" placeholder="输入 SPU"',daily:countInput};
      return `<td class="weekly-input-cell ${classes}"><input ${control} ${attributes[field]} value="${h(value)}"></td>`;
    }
    function calculationValues(row,plan,records) {
      const rules=rulesFor(plan);
      const defaultDays=settings(plan).days;
      const days=model.coverageDays(row,defaultDays,rules);
      const value=model.calculate(row,defaultDays,rules);
      const percent=number=>number==null?null:`${number}%`;
      return {...snapshotStock(row),days,total:value.total,copy:value.copy,creative:value.creative,
        copyRatio:percent(value.copyPercent),creativeRatio:percent(value.creativePercent),...linkedDemandCounts(records)};
    }
    function visibleRows(plans) {
      return plans.flatMap(plan=>activeRows(plan).map(row=>({row,plan})))
        .sort((a,b)=>(b.row.createdAt||'').localeCompare(a.row.createdAt||'')||Number(canEdit(b.plan))-Number(canEdit(a.plan)));
    }
    function helpIcon(key,label) {
      return columnHelp[key]?`<button type="button" class="vg-header-help" data-weekly-help="${h(key)}" aria-label="${h(label)}说明" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25"></circle><path d="M6.5 5.8a1.6 1.6 0 0 1 3 .8c0 1.2-1.5 1.3-1.5 2.4M8 11.2v.1"></path></svg></button>`:'';
    }
    function spuRowValues(row,plan,records) {
      return {
        status:statusLabel(plan),planId:plan.id,owner:plan.author,...planAudit(row,plan),
        ...Object.fromEntries(model.fillFields.map(key=>[key,row[key]])),
        grade:model.gradeLabel(rulesFor(plan),row.grade),
        ...calculationValues(row,plan,records)
      };
    }
    function totalsFooter(columns,totals) {
      const firstTotal=columns.findIndex(([key])=>Object.hasOwn(totals,key));
      const labelSpan=firstTotal<0?columns.length:firstTotal;
      return `<tfoot><tr><th scope="row" colspan="${labelSpan}">总计</th>${columns.slice(labelSpan).map(([key])=>Object.hasOwn(totals,key)?`<td data-weekly-total="${key}">${h(cellText(totals[key]))}</td>`:'<td></td>').join('')}</tr></tfoot>`;
    }
    function table(plans) {
      const all=visibleRows(plans);
      const rows=pager.pageRows(all,pagination);
      const totals=spuTotals(all);
      const columns=visibleColumns();
      const classFor={planId:'weekly-plan-id',owner:'weekly-owner-cell',spu:'weekly-spu-cell',actions:'weekly-operations'};
      const heading=columns.map(([key,label])=>columnHeading(key,label,classFor[key])).join('');
      return `<div class="weekly-grid-scroll" tabindex="0" aria-label="周度素材填报表，可横向滚动"><table class="weekly-grid-table weekly-spu-table" aria-label="周度素材填报表">
        <thead><tr>${heading}</tr></thead>
        <tbody>${rows.map(({row,plan})=>{
          const editable=canEdit(plan);
          const records=linkedRow(plan,row);
          const values=spuRowValues(row,plan,records);
          const cells=columns.map(([key])=>{
            if(key==='status')return statusCell(plan,row);
            if(key==='planId')return copyCell(values.planId,classFor.planId);
            if(key==='owner')return copyCell(values.owner,'weekly-owner-cell');
            if(key==='actions')return operationCell(row,plan,records);
            if(model.fillFields.includes(key))return fillCell(plan,row,key,editable);
            return copyCell(values[key],calculatedKeys.includes(key)?'weekly-calculated':'');
          }).join('');
          return `<tr data-weekly-line="${h(row.id)}" data-weekly-entry="${h(selectionKey(plan.id,row.id))}"${highlightedRow===selectionKey(plan.id,row.id)?' data-weekly-target':''}>${cells}</tr>`;
        }).join('')||`<tr><td colspan="${columns.length}" class="weekly-empty">${plans.some(plan=>plan.rows.length)?'暂无符合筛选条件的计划。':'暂无计划。'}</td></tr>`}</tbody>
        ${totalsFooter(columns,totals)}
      </table></div>${pageMarkup(all.length)}`;
    }
    const rowFields=(plan,row)=>`data-weekly-plan="${h(plan.id)}" data-weekly-row="${h(row.id)}"`;
    const allocationFields=(plan,row)=>`${rowFields(plan,row)} data-weekly-field="testAllocation"`;
    const allocationLabels=allocations=>allocations.map(({label})=>label).join('\n');
    const allocationLabelsMarkup=allocations=>allocations.map(({label})=>`<span title="${h(label)}">${h(label)}</span>`).join('')||'<span>请选择</span>';
    const invalidTestPercent=(rowId,key)=>errors.some(issue=>issue.rowId===rowId&&issue.key==='testAllocation'&&(!issue.choice||issue.choice===key));
    function testPercentMarkup(plan,row,allocations) {
      return allocations.map(({label,key,percent})=>{
        const invalid=invalidTestPercent(row.id,key);
        return `<label><input inputmode="decimal" data-weekly-test-percent="${h(key)}" ${allocationFields(plan,row)} aria-label="${h(label)}比例" value="${h(percent??'')}"${invalid?' aria-invalid="true"':''}><span aria-hidden="true">%</span></label>`;
      }).join('')||'<span class="weekly-test-percent-empty">—</span>';
    }
    function testMaterialPicker(plan,row,allocations) {
      const id=`weekly-test-material-${plan.id}-${row.id}`;
      const options=[...testMaterialOptions(),...allocations.filter(item=>item.available===false).map(item=>({id:item.materialCategory,label:`${item.label}（已移除）`}))];
      const chosen=new Set(allocations.map(item=>item.materialCategory));
      const invalid=errors.some(issue=>issue.rowId===row.id&&issue.key==='materialType');
      return `<td class="weekly-input-cell weekly-test-allocation">
        <button type="button" class="weekly-test-picker" data-weekly-test-picker data-weekly-clipboard-column="materialType" ${rowFields(plan,row)} popovertarget="${h(id)}" aria-label="选择素材类型"${invalid?' aria-invalid="true"':''}><span data-weekly-test-labels>${allocationLabelsMarkup(allocations)}</span><span aria-hidden="true">⌄</span></button>
        <div id="${h(id)}" class="weekly-test-options" data-weekly-test-options popover>${options.map(({id:optionId,label})=>`<label><input type="checkbox" ${allocationFields(plan,row)} data-weekly-test-type="${h(optionId)}"${chosen.has(optionId)?' checked':''}><span>${h(label)}</span></label>`).join('')||'暂无可选素材类型'}</div>
      </td>`;
    }
    function testCell(plan,row,values,[key,label,type]) {
      const value=values[key];
      const editable=canEdit(plan);
      const allocation=key==='materialType'||key==='demandPercent';
      if(allocation&&editable){
        const allocations=allocationsFor(row,plan);
        return key==='materialType'?testMaterialPicker(plan,row,allocations)
          :`<td class="weekly-input-cell weekly-test-allocation" data-weekly-test-percent-cell data-weekly-clipboard-column="demandPercent" ${rowFields(plan,row)} tabindex="0" aria-label="整组比例">${testPercentMarkup(plan,row,allocations)}</td>`;
      }
      if(key==='demandQuantity'){
        const classes=`weekly-value-lines weekly-calculated${editable?' weekly-test-draft-quantity':''}`;
        return copyCell(value,classes);
      }
      const classes=key==='spu'?'weekly-spu-cell':allocation?'weekly-value-lines weekly-test-readonly-allocation':'';
      if(type&&editable){
        const invalid=errors.some(issue=>issue.rowId===row.id&&issue.key===key);
        const attrs=`data-weekly-plan="${h(plan.id)}" data-weekly-row="${h(row.id)}" data-weekly-field="${key}"${invalid?' aria-invalid="true"':''}`;
        if(type==='select')return `<td class="weekly-input-cell"><select aria-label="${h(label)}" ${attrs}>${enabledGradeOptions(testBatchValue(plan,row),'请重新选择')}</select></td>`;
        const constraints=type==='count'?'type="number" min="0" step="1"':'maxlength="80"';
        return `<td class="weekly-input-cell ${classes}"><input aria-label="${h(label)}" ${attrs} ${constraints} value="${h(value??'')}"></td>`;
      }
      return copyCell(value,classes);
    }
    function testTotals(rows) {
      const counts=Object.create(null);
      const included=new Map();
      let total=0;
      for(const {plan,row} of rows){
        const allocations=allocationsFor(row,plan);
        const values=testQuantities(row,plan,allocations);
        if(typeof row.testTotal==='number')total+=row.testTotal;
        for(const {key,label} of allocations){
          included.set(key,{key,label});
          counts[key]=(counts[key]??0)+(values[key]??0);
        }
      }
      const allocations=[...included.values()];
      return {testTotal:total,materialType:allocationLabels(allocations),demandQuantity:demandQuantity(counts,allocations),...filteredDemandCounts(rows)};
    }
    function testRowValues(row,plan,records) {
      const allocations=allocationsFor(row,plan);
      return {...row,status:statusLabel(plan),planId:plan.id,author:plan.author,...planAudit(row,plan),
        testBatch:model.gradeLabel(rulesFor(plan),testBatchValue(plan,row)),materialType:allocationLabels(allocations),
        demandPercent:allocations.map(({percent})=>percent==null?'—':`${percent}%`).join('\n'),
        demandQuantity:demandQuantity(testQuantities(row,plan,allocations),allocations),...linkedDemandCounts(records)};
    }
    function testTable(plans) {
      const all=visibleRows(plans);
      const rows=pager.pageRows(all,pagination);
      const totals=testTotals(all);
      const columns=visibleColumns();
      const classFor={planId:'weekly-plan-id',spu:'weekly-spu-cell',actions:'weekly-operations'};
      return `<div class="weekly-grid-scroll" tabindex="0" aria-label="新客测试填报表，可横向滚动"><table class="weekly-grid-table weekly-test-table" aria-label="新客测试填报表">
        <thead><tr>${columns.map(([key,label])=>columnHeading(key,label,classFor[key])).join('')}</tr></thead>
        <tbody>${rows.map(({plan,row})=>{
          const records=linkedRow(plan,row);
          const values=testRowValues(row,plan,records);
          const cells=columns.map(column=>{
            if(column[0]==='status')return statusCell(plan,row);
            if(column[0]==='planId')return copyCell(values.planId,classFor.planId);
            if(column[0]==='actions')return operationCell(row,plan,records);
            return testCell(plan,row,values,column);
          }).join('');
          return `<tr data-weekly-test-row="${h(row.id)}" data-weekly-entry="${h(selectionKey(plan.id,row.id))}"${highlightedRow===selectionKey(plan.id,row.id)?' data-weekly-target':''}>${cells}</tr>`;
        }).join('')||`<tr><td colspan="${columns.length}" class="weekly-empty">${plans.some(plan=>plan.rows.length)?'暂无符合筛选条件的计划。':'暂无计划。'}</td></tr>`}</tbody>
        ${totalsFooter(columns,totals)}
      </table></div>${pageMarkup(all.length)}`;
    }
    function canGenerateDrafts(plan) {
      return Boolean(plan?.rows.length&&plan.submittedAt&&!plan.generationFinishedAt
        &&(kind(plan)==='test'?plan.batch:plan.week===currentWeek())
        &&(plan.authorId===currentUser.id||isManager));
    }
    function canWithdraw(plan) {
      if(!plan?.rows.length||plan.authorId!==currentUser.id||plan.week!==currentWeek()||!plan.submittedAt)return false;
      if(kind(plan)==='test')return !plan.batch&&plan.rows.every(row=>row.testStatus==='待制作');
      return !plan.batch&&!plan.generationFinishedAt;
    }
    function columnPicker() {
      return `<details class="vg-column-picker" data-weekly-columns>
        <summary>显示列 <span class="vg-column-icon" aria-hidden="true"><i></i><i></i><i></i></span></summary>
        <div class="vg-column-menu"><label class="vg-column-option vg-column-all"><input type="checkbox" data-weekly-columns-all${hiddenColumns.length?'':' checked'}>全选 / 全不选</label>
        <div class="vg-column-options">${columnOptions().map(([key,label])=>`<label class="vg-column-option"><input type="checkbox" data-weekly-column="${h(key)}"${hiddenColumns.includes(key)?'':' checked'}${requiredColumns.includes(key)?' disabled':''}><span>${h(label)}</span></label>`).join('')}</div></div>
      </details>`;
    }
    function checkedRows(plans=scopedPlans()) {
      return pager.pageRows(visibleRows(plans),pagination)
        .filter(({plan,row})=>selectedPlans.has(selectionKey(plan.id,row.id)));
    }
    function refreshSelection() {
      const checks=[...root.querySelectorAll('[data-weekly-check]')];
      const checked=checks.filter(input=>selectedPlans.has(input.dataset.weeklyCheck));
      for(const input of checks)input.checked=selectedPlans.has(input.dataset.weeklyCheck);
      const all=root.querySelector('[data-weekly-check-all]');
      all.disabled=!checks.length;
      all.checked=checks.length>0&&checked.length===checks.length;
      all.indeterminate=checked.length>0&&checked.length<checks.length;
      const rows=checkedRows();
      const canSubmitAll=rows.every(({plan})=>canEdit(plan));
      const canDeleteAll=rows.every(({plan,row})=>canDelete(plan,linkedRow(plan,row)));
      root.querySelector('[data-weekly-selection-actions]').innerHTML=rows.length
        ?`<span role="status">已选 ${rows.length} 条</span>
          <button type="button" class="button primary" data-weekly-action="submit"${canSubmitAll?'':' disabled title="请选择本人本周的草稿计划"'}>提交计划</button>
          <button type="button" class="button secondary" data-weekly-action="delete"${canDeleteAll?'':' disabled title="请选择本人且关联需求数为 0 的计划"'}>删除</button>`
        :'';
    }
    function changeSelection(input) {
      const keys=input.hasAttribute('data-weekly-check-all')
        ?[...root.querySelectorAll('[data-weekly-check]')].map(check=>check.dataset.weeklyCheck)
        :[input.dataset.weeklyCheck];
      for(const key of keys){
        if(input.checked)selectedPlans.add(key);
        else selectedPlans.delete(key);
      }
      refreshSelection();
    }
    function toolbar(plans) {
      const visible=visibleRows(plans);
      return `<div class="weekly-plan-toolbar">
        <div><button type="button" class="button secondary" data-weekly-action="add">＋ 新增计划</button><button type="button" class="button secondary" data-weekly-action="export" ${visible.length?'':'disabled'}>导出</button></div>
        <div><span data-weekly-save role="status">${h(savedMessage)}</span>
        ${plans.filter(canGenerateDrafts).map(plan=>`<button type="button" class="button secondary" data-weekly-action="retry-generation" data-weekly-plan="${h(plan.id)}">${plan.generationError||plan.batch?'重试生成草稿':'补生成草稿'}</button>`).join('')}
        ${plans.filter(canWithdraw).map(plan=>`<button type="button" class="button secondary" data-weekly-action="withdraw" data-weekly-plan="${h(plan.id)}">撤回提交</button>`).join('')}
        ${columnPicker()}<div class="weekly-selection-actions" data-weekly-selection-actions></div></div>
      </div>`;
    }
    const tableMarkup=plans=>tab==='spu'?table(plans):testTable(plans);
    function render() {
      hideHelp();
      const plans=scopedPlans();
      linkedByRow=new Map();
      for(const record of visualDemands.weeklyDemandRecords(plans.map(item=>item.id))){
        if(record.deleted)continue;
        const key=selectionKey(record.planId,record.rowId);
        if(!linkedByRow.has(key))linkedByRow.set(key,[]);
        linkedByRow.get(key).push(record);
      }
      root.innerHTML=`<div class="vd-main-tabs vd-page-tabs" role="tablist" aria-label="周度素材计划">${[...tabs].map(([key,label])=>`<button type="button" role="tab" id="weekly-tab-${key}" aria-selected="${key===tab}" aria-controls="weekly-plan-panel" tabindex="${key===tab?0:-1}" class="${key===tab?'active':''}" data-weekly-tab="${key}">${label}</button>`).join('')}</div>
        <section id="weekly-plan-panel" role="tabpanel" aria-labelledby="weekly-tab-${tab}">${filterBar()}${toolbar(plans)}
        ${storageProblem?'<p class="weekly-storage-error" role="alert">无法读取已保存的填报记录。</p>':''}${errorMessage?`<p class="weekly-storage-error" role="alert">${h(errorMessage)}</p>`:''}${errors.length?`<ul class="weekly-issues" role="alert">${errors.map(item=>`<li>${h(item.message)}</li>`).join('')}</ul>`:''}
        ${plans.filter(item=>item.rows.length&&item.generationError).map(item=>`<p class="weekly-storage-error">${h(item.author)} · ${h(item.generationError)}</p>`).join('')}<div data-weekly-table>${tableMarkup(plans)}</div></section>`;
      refreshSelection();
    }

    function visibleForm(id) { return document.getElementById(id); }
    function dialog(title,body,button,action) {
      openDialog(title,'',`<div class="weekly-dialog-content">${body}</div>`,button,action);
    }
    function refreshNumbers(plans,rowNode,row,plan) {
      if(rowNode&&row){
        const test=kind(plan)==='test';
        const values=test?testRowValues(row,plan,[]):calculationValues(row,plan,linkedRow(plan,row));
        const keys=test?['demandQuantity']:calculatedKeys.filter(key=>!hiddenColumns.includes(key));
        rowNode.querySelectorAll('.weekly-calculated').forEach((cell,index)=>{
          const value=values[keys[index]];
          cell.textContent=cellText(value);
          cell.dataset.weeklyCopyValue=value??'';
        });
      }
      const rows=visibleRows(plans);
      const totals=tab==='test'?testTotals(rows):spuTotals(rows);
      const footer=root.querySelector('tfoot');
      if(footer){
        footer.querySelectorAll('[data-weekly-total]').forEach(cell=>{cell.textContent=cellText(totals[cell.dataset.weeklyTotal]);});
      }
    }
    function restoreGridScroll(scroller) {
      if(!scroller)return;
      const target=root.querySelector('.weekly-grid-scroll');
      if(target)Object.assign(target,{scrollTop:scroller.scrollTop,scrollLeft:scroller.scrollLeft});
    }
    function syncColumnPicker(picker) {
      const all=picker.querySelector('[data-weekly-columns-all]');
      const count=picker.querySelectorAll('[data-weekly-column]:not(:disabled)').length;
      all.checked=hiddenColumns.length===0;
      all.indeterminate=hiddenColumns.length>0&&hiddenColumns.length<count;
    }
    function changeColumns(input) {
      const picker=input.closest('[data-weekly-columns]');
      if(!picker)return;
      const checks=[...picker.querySelectorAll('[data-weekly-column]:not(:disabled)')];
      if(input.hasAttribute('data-weekly-columns-all'))checks.forEach(check=>{check.checked=input.checked;});
      hiddenColumns=checks.filter(check=>!check.checked).map(check=>check.dataset.weeklyColumn);
      syncColumnPicker(picker);
      const scroller=root.querySelector('.weekly-grid-scroll');
      hideHelp();
      root.querySelector('[data-weekly-table]').innerHTML=tableMarkup(scopedPlans());
      restoreGridScroll(scroller);
      refreshSelection();
    }
    function refreshEditedCell(plan,input,row) {
      const scroller=root.querySelector('.weekly-grid-scroll');
      if(!activeRows(plan).includes(row)){
        render();restoreGridScroll(scroller);
        return;
      }
      const rowNode=input.closest('tr');
      if(kind(plan)==='spu'&&input.dataset.weeklyField==='spu'){
        const stageInput=rowNode?.querySelector('[data-weekly-field="stage"]');
        if(stageInput){
          stageInput.value=row.stage??'';
          if(row.stage)stageInput.removeAttribute('aria-invalid');
        }
      }
      if(kind(plan)==='test'){
        for(const percentInput of rowNode.querySelectorAll('[data-weekly-test-percent]')){
          if(percentInput.validationMessage||invalidTestPercent(row.id,percentInput.dataset.weeklyTestPercent))percentInput.setAttribute('aria-invalid','true');
          else percentInput.removeAttribute('aria-invalid');
        }
      }
      refreshNumbers(scopedPlans(),rowNode,row,plan);
      root.querySelector('[data-weekly-save]').textContent=savedMessage;
      const issues=root.querySelector('.weekly-issues');
      if(issues){
        issues.innerHTML=errors.map(item=>`<li>${h(item.message)}</li>`).join('');
        if(!errors.length){issues.remove();root.querySelector('.weekly-storage-error')?.remove();errorMessage='';}
      }
    }
    function canEditCell(plan,field) {
      return canEdit(plan)&&(kind(plan)==='test'?testFillFields:model.fillFields).includes(field);
    }
    const normalizeValue=(plan,field,value)=>kind(plan)==='test'?model.normalizeTestCell(field,value,rulesFor(plan)):model.normalizeCell(field,value,false,rulesFor(plan));
    function validationIssues(plan) {
      if(kind(plan)!=='test')return model.validate(plan.rows,rulesFor(plan));
      if(plan.submittedAt)return model.validateTest(plan.rows,true);
      return model.validateTest(plan.rows.map(row=>({...row,testAllocation:allocationsFor(row,plan)})),false,rulesFor(plan));
    }
    function cellContext(input) {
      const {weeklyRow:id,weeklyPlan:planId,weeklyField:field}=input.dataset;
      const plan=scopedPlan(planId);
      const row=plan?.rows.find(item=>item.id===id);
      return row&&canEditCell(plan,field)?{plan,row,field}:null;
    }
    function suggestedStage(plan,row) {
      const date=demandModel.dateValue(createdAt(row,plan))||(plan.demo?plan.week:'');
      const sampleDate=model.addDays(currentWeek(),-1);
      const reports=window.weeklySpuBiSample.map(report=>({...report,date:sampleDate}));
      return model.biStageFor(row.spu,date,reports);
    }
    function defaultStagePatch(plan,row,patch) {
      if(!Object.hasOwn(patch,'spu')||Object.hasOwn(patch,'stage')||spuKey(row)===spuKey(patch)||(!row.spu&&row.stage))return patch;
      return {...patch,stage:suggestedStage(plan,{...row,...patch})};
    }
    function commitCells(planId,changes) {
      const source=scopedPlan(planId);
      if(source&&kind(source)==='spu'){
        changes=changes.map(({row,patch})=>({row,patch:defaultStagePatch(source,row,patch)}));
      }
      let pasteIssue;
      save(latest=>{
        const plan=latest.plans.find(item=>item.id===planId);
        if(!plan||kind(plan)!==tab)throw new Error('该计划已更新，请刷新后重试。');
        const test=kind(plan)==='test';
        const currentRules=test?model.readGradeRules():null;
        const candidates=[];
        for(const {row:original,patch} of changes){
          const row=plan.rows.find(item=>item.id===original.id);
          const fields=Object.keys(patch);
          if(!row||fields.some(key=>!canEditCell(plan,key)||(key==='testAllocation'
            ?JSON.stringify(row[key])!==JSON.stringify(original[key]):row[key]!==original[key])))throw new Error('单元格已更新或为只读，请刷新后重试。');
          if(test&&fields.includes('testBatch'))model.normalizeTestCell('testBatch',patch.testBatch,currentRules);
          Object.assign(row,patch);
          if(test&&(fields.includes('spu')||fields.includes('testBatch')))candidates.push(row);
        }
        for(const row of candidates){
          if(model.duplicateTest(plan.rows,row,currentRules))throw new Error('相同 SPU 与批次已填写。');
        }
        const allocationPastes=new Map(changes.filter(change=>change.percentPaste).map(change=>[change.row.id,change.percentPaste]));
        if(allocationPastes.size){
          const issues=validationIssues(plan).filter(issue=>allocationPastes.has(issue.rowId)&&['testAllocation','materialType'].includes(issue.key));
          const blocked=issues.find(issue=>allocationPastes.get(issue.rowId)==='all');
          if(blocked)throw new Error(blocked.message);
          pasteIssue=issues[0];
        }
      });
      if(source&&kind(source)==='test'&&errors.length){
        const changedRows=new Set(changes.map(({row})=>row.id));
        errors=errors.filter(item=>!changedRows.has(item.rowId))
          .concat(validationIssues(scopedPlan(planId)).filter(item=>changedRows.has(item.rowId)));
      }else{
        errors=errors.filter(item=>!changes.some(({row,patch})=>item.rowId===row.id&&Object.hasOwn(patch,item.key)));
      }
      if(!errors.length)errorMessage='';
      savedMessage='已自动保存';
      return pasteIssue;
    }
    function refreshStage(rowId,planId) {
      const plan=scopedPlan(planId);
      if(!canEdit(plan)||kind(plan)!=='spu')return;
      const row=plan.rows.find(item=>item.id===rowId);
      if(!row?.spu){toast('请先填写 SPU。','warning');return;}
      const stage=suggestedStage(plan,row);
      if(!stage){toast('创建计划前 7 天内暂无该 SPU 的 BI 阶段数据。','warning');return;}
      if(row.stage!==stage)commitCells(plan.id,[{row,patch:{stage}}]);
      const scroller=root.querySelector('.weekly-grid-scroll');
      render();restoreGridScroll(scroller);
      root.querySelector(`[data-weekly-stage-refresh="${rowId}"][data-weekly-plan="${planId}"]`)?.focus();
      toast('已根据 BI 数据更新当前阶段。','success');
    }
    function updateTestAllocation(input,plan,row) {
      const saved=allocationsFor(row,plan);
      const id=input.dataset.weeklyTestType;
      if(id!==undefined){
        const retained=saved.filter(item=>item.materialCategory!==id);
        if(!input.checked)return model.distributeTestPercent(retained);
        const option=testMaterialOptions().find(item=>item.id===id);
        if(!option)throw new Error('该素材类型已从配置移除，请重新选择。');
        return model.distributeTestPercent([...retained,configuredAllocation(option)]);
      }
      const key=input.dataset.weeklyTestPercent;
      if(!saved.some(item=>item.key===key))throw new Error('素材类型已更新，请重新选择。');
      const percent=model.normalizeTestPercent(input.value);
      return saved.map(item=>item.key===key?{...item,percent}:item);
    }
    function updateCell(input) {
      const context=cellContext(input);
      if(!context)return;
      const {plan,row,field}=context;
      const isType=input.hasAttribute('data-weekly-test-type');
      const isAllocation=field==='testAllocation';
      const previous=isAllocation?allocationsFor(row,plan):row[field];
      try{
        const value=isAllocation?updateTestAllocation(input,plan,row):normalizeValue(plan,field,input.value);
        const changed=isAllocation?JSON.stringify(value)!==JSON.stringify(previous):value!==previous;
        if(changed)commitCells(plan.id,[{row,patch:{[field]:value}}]);
        input.setCustomValidity('');
        input.removeAttribute('aria-invalid');
        if(isType){
          const rowNode=input.closest('tr');
          rowNode.querySelector('[data-weekly-test-picker]')?.removeAttribute('aria-invalid');
          rowNode.querySelector('[data-weekly-test-labels]').innerHTML=allocationLabelsMarkup(value);
          const percentCell=rowNode.querySelector('[data-weekly-test-percent-cell]');
          if(percentCell)percentCell.innerHTML=testPercentMarkup(plan,row,value);
          if(!input.checked&&previous.some(item=>item.materialCategory===input.dataset.weeklyTestType&&item.available===false))input.closest('label').remove();
        }else input.value=(isAllocation?value.find(item=>item.key===input.dataset.weeklyTestPercent)?.percent:value)??'';
        const current=scopedPlan(plan.id);
        refreshEditedCell(current,input,current.rows.find(item=>item.id===row.id));
      }catch(error){
        if(isType)input.checked=previous.some(item=>item.materialCategory===input.dataset.weeklyTestType);
        else{
          input.setCustomValidity(error.message);
          input.setAttribute('aria-invalid','true');
        }
        toast(error.message,'warning');
      }
    }
    function clipboardCell(input) {
      const control=input.closest('[data-weekly-field],[data-weekly-clipboard-column],[data-weekly-copy-value]');
      if(!control)return null;
      const {weeklyField,weeklyClipboardColumn,weeklyTestType,weeklyTestPercent:choice}=control.dataset;
      const field=weeklyClipboardColumn??(weeklyField==='testAllocation'?(weeklyTestType===undefined?'demandPercent':'materialType'):weeklyField);
      return {control,field,choice,id:control.dataset.weeklyRow,planId:control.dataset.weeklyPlan};
    }
    function pasteAllocationTypes(row,plan,value) {
      const saved=allocationsFor(row,plan);
      const choices=model.normalizeTestMaterialPaste(value,testMaterialOptions()).map(option=>{
        const previous=saved.find(item=>item.materialCategory===option.id);
        return configuredAllocation(option,previous?.percent??null);
      });
      const sameTypes=choices.length===saved.length&&choices.every(({key})=>saved.some(item=>item.key===key));
      return sameTypes?choices:model.distributeTestPercent(choices);
    }
    function pasteRow({row,plan},fields,values,choice) {
      const patch={};
      let percentPaste;
      values.forEach((value,column)=>{
        const key=fields[column];
        const allocation=kind(plan)==='test'&&['materialType','demandPercent'].includes(key);
        if(!canEditCell(plan,allocation?'testAllocation':key))throw new Error('粘贴范围含只读单元格。');
        if(!allocation)patch[key]=normalizeValue(plan,key,value);
        else if(key==='materialType')patch.testAllocation=pasteAllocationTypes(row,plan,value);
        else{
          const result=model.pasteTestPercents(patch.testAllocation??allocationsFor(row,plan),value,column===0?choice:undefined);
          patch.testAllocation=result.allocations;
          percentPaste=result.all?'all':'part';
        }
      });
      return {row,patch,percentPaste};
    }
    function pasteCells(event) {
      if(!event.clipboardData||!event.clipboardData.types.includes('text/plain'))return;
      const cell=clipboardCell(event.target);
      if(!cell)return;
      event.preventDefault();
      try{
        const {control,field,choice,id,planId}=cell;
        const plan=scopedPlan(planId);
        if(!canEdit(plan)||!field)throw new Error('该单元格为只读。');
        const matrix=window.VisualDemandGridModel.parseClipboard(event.clipboardData.getData('text/plain'));
        const rows=pager.pageRows(visibleRows(scopedPlans()),pagination);
        const startRow=rows.findIndex(item=>item.plan.id===planId&&item.row.id===id);
        const columns=visibleColumns().map(([key])=>key);
        const startColumn=columns.indexOf(field);
        const fields=columns.slice(startColumn,startColumn+matrix[0].length);
        if(startRow<0||startColumn<0||startRow+matrix.length>rows.length||matrix[0].length>fields.length)throw new Error('粘贴范围超出当前表格，请缩小范围后重试。');
        const changes=matrix.map((values,index)=>{
          const target=rows[startRow+index];
          if(target.plan.id!==planId)throw new Error('粘贴范围含其他计划或只读数据。');
          try{return pasteRow(target,fields,values,choice);}
          catch(error){throw new Error(`粘贴内容第 ${index+1} 行，${error.message}`);}
        });
        const scroller=root.querySelector('.weekly-grid-scroll');
        const issue=commitCells(planId,changes);
        render();restoreGridScroll(scroller);
        const target=choice?`[data-weekly-test-percent="${CSS.escape(choice)}"]`
          :control.dataset.weeklyClipboardColumn||control.hasAttribute('data-weekly-test-type')
            ?`[data-weekly-clipboard-column="${field}"]`:`[data-weekly-field="${field}"]`;
        root.querySelector(`[data-weekly-row="${CSS.escape(id)}"]${target}`)?.focus();
        if(issue)toast(issue.message,'warning');
      }catch(error){toast(error.message,'warning');}
    }
    function groupedSelection(selection) {
      const groups=new Map();
      for(const {plan,row} of selection){
        if(!groups.has(plan.id))groups.set(plan.id,{plan,rows:[]});
        groups.get(plan.id).rows.push(row);
      }
      return [...groups.values()];
    }
    function resolveSelection(store,groups,type) {
      return groups.map(({plan:expected,rows:originals})=>{
        const plan=store.plans.find(item=>item.id===expected.id);
        if(!plan||kind(plan)!==type||plan.authorId!==expected.authorId
          ||plan.week!==expected.week||plan.submittedAt!==expected.submittedAt)throw new Error('计划已更新，请刷新后重试。');
        const byId=new Map(plan.rows.map(row=>[row.id,row]));
        const rows=originals.map(original=>{
          const row=byId.get(original.id);
          if(!row||JSON.stringify(row)!==JSON.stringify(original))throw new Error('计划已更新，请刷新后重试。');
          return row;
        });
        return {plan,rows};
      });
    }
    function deleteSelectedPlans() {
      const selection=checkedRows(),type=tab;
      if(!selection.length||selection.some(({plan,row})=>!canDelete(plan,linkedRow(plan,row))))return;
      const groups=groupedSelection(selection);
      const remove=()=>{
        try{
          save(latest=>{
            const targets=resolveSelection(latest,groups,type);
            const records=visualDemands.weeklyDemandRecords(targets.map(({plan})=>plan.id),{fresh:true});
            const linkedKeys=new Set(records.filter(record=>!record.deleted).map(record=>selectionKey(record.planId,record.rowId)));
            for(const {plan,rows} of targets){
              if(!canDelete(plan,[]))throw new Error('只能删除本人的计划。');
              if(rows.some(row=>linkedKeys.has(selectionKey(plan.id,row.id))))throw new Error('选中的计划存在关联需求，无法删除。');
              const ids=new Set(rows.map(row=>row.id));
              plan.rows=plan.rows.filter(row=>!ids.has(row.id));
            }
          });
          const deletedIds=new Set(selection.map(({row})=>row.id));
          errors=errors.filter(issue=>!deletedIds.has(issue.rowId));
          if(!errors.length)errorMessage='';
          selectedPlans.clear();
          savedMessage=`已删除 ${selection.length} 条计划`;
          closeDialog();render();
        }catch(error){toast(error.message,'warning');}
      };
      dialog('删除计划',`<p>确定删除选中的 ${selection.length} 条计划？</p>`,'确认删除',remove);
    }
    function addRow() {
      const test=tab==='test';
      const id=newId(test?'TEST':'ROW');
      const row=(test?model.emptyTestRow:model.emptyRow)(id);
      save(latest=>{
        const plan=writableDraft(latest);
        plan.rows.unshift(newRow(latest,row));
      });
      selectedPlans.clear();
      showOwnDraft();
      savedMessage='已自动保存';render();root.querySelector(`[data-weekly-row="${id}"][data-weekly-field="spu"]`)?.focus();
    }
    function showOwnDraft() {
      const owner=filter.owner.includes(currentUser.id)?filter.owner:[];
      filter={...defaultFilter(),owner};pagination.page=1;
    }
    function submit() {
      const type=tab;
      const selection=checkedRows();
      if(!selection.length||selection.some(({plan})=>!canEdit(plan)))return;
      const groups=groupedSelection(selection);
      const keys=new Set(selection.map(({plan,row})=>selectionKey(plan.id,row.id)));
      function showIssues(issues) {
        errors=issues;errorMessage='请补齐标记字段后重新提交。';
        showOwnDraft();
        const index=visibleRows(scopedPlans()).findIndex(({row})=>row.id===issues[0]?.rowId);
        if(index>=0)pagination.page=Math.floor(index/pagination.size)+1;
        render();root.querySelector('[aria-invalid="true"]')?.focus();
      }
      let submissionSummary=`将提交选中的 ${selection.length} 条草稿计划，生成的视觉需求草稿使用同一 DDL。`;
      if(type==='test'){
        const issues=groups.flatMap(({plan,rows})=>validationIssues({...plan,rows}));
        if(issues.length){showIssues(issues);return;}
        const total=selection.reduce((sum,{row})=>sum+BigInt(row.testTotal),0n);
        submissionSummary=`选中的 ${selection.length} 条计划将按素材类型生成 ${total} 条视觉组制作草稿，统一使用所选 DDL。`;
      }
      const today=now().slice(0,10);
      const defaultDdl=model.addDays(model.monday(today),11);
      const submitWithDeadline=()=>{
        const form=visibleForm('weeklyDdlForm');
        if(!form.reportValidity())return;
        const ddl=new FormData(form).get('ddl');
        const submittedAt=now();
        if(!model.validDeadline(ddl,submittedAt.slice(0,10))){toast('请填写有效的 DDL 日期，且不得早于下需日期。','warning');return;}
        const invalid=[...root.querySelectorAll('[data-weekly-field]')].find(input=>
          keys.has(selectionKey(input.dataset.weeklyPlan,input.dataset.weeklyRow))&&!input.checkValidity());
        if(invalid){closeDialog();invalid.reportValidity();invalid.focus();return;}
        let latestIssues=[];
        const updatedRules=model.readGradeRules();
        if(JSON.stringify(updatedRules)!==JSON.stringify(gradeRules)){
          gradeRules=updatedRules;
          closeDialog();render();
          toast(type==='spu'?'自评等级规则已更新，请核对需求数量后重新提交。':'自评等级规则已更新，请核对测试批次后重新提交。','warning');
          return;
        }
        const submittedIds=[];
        try{save(latest=>{
          const targets=resolveSelection(latest,groups,type);
          if(targets.some(({plan})=>!canEdit(plan)))throw new Error('请选择本人本周的草稿计划。');
          latestIssues=targets.flatMap(({plan,rows})=>validationIssues({...plan,rows}));
          if(latestIssues.length)throw new Error('请补齐标记字段后重新提交。');
          for(const {plan,rows} of targets){
            const partial=rows.length<plan.rows.length;
            const id=partial?newId('PLAN'):plan.id;
            if(type==='test')for(const row of rows){
              row.testBatch=model.normalizeTestCell('testBatch',row.testBatch,gradeRules);
              row.testAllocation=allocationsFor(row,plan);
              row.testStatus='待制作';
            }
            const submitted={...plan,id,rows,settings:{...settings(plan,latest)},gradeRules,ddl,submittedAt,batch:`BATCH-${id}`};
            if(partial){
              const ids=new Set(rows.map(row=>row.id));
              plan.rows=plan.rows.filter(row=>!ids.has(row.id));
              latest.plans.unshift(submitted);
            }else Object.assign(plan,submitted);
            submittedIds.push(id);
          }
        });}catch(error){
          if(latestIssues.length){closeDialog();reload();showIssues(latestIssues);}
          else toast(error.message,'warning');
          return;
        }
        closeDialog();
        selectedPlans.clear();
        errors=[];errorMessage='';
        for(const id of submittedIds)generateDrafts(id);
      };
      dialog('提交计划',`<form id="weeklyDdlForm" class="weekly-config-form"><label>DDL日期<input name="ddl" type="date" min="${today}" value="${defaultDdl}" required></label></form><p>${h(submissionSummary)}</p>`,'确认',submitWithDeadline);
      visibleForm('weeklyDdlForm')?.addEventListener('submit',event=>{event.preventDefault();submitWithDeadline();});
    }
    function withdraw(planId) {
      const id=scopedPlan(planId)?.id;
      if(!id)return;
      save(latest=>{
        const plan=latest.plans.find(item=>item.id===id);
        if(!canWithdraw(plan))throw new Error('当前状态无法撤回。');
        if(kind(plan)==='test')for(const row of plan.rows)row.testStatus='未提交';
        delete plan.submittedAt;
        delete plan.settings;
        delete plan.gradeRules;
        delete plan.batch;
        delete plan.generationError;
        delete plan.confirmedAt;
      });
      errorMessage='';savedMessage='已撤回，可以修改';render();
    }
    function generateDrafts(planId) {
      let created=0,generationError='';
      try {
        const plan=read().plans.find(item=>item.id===planId);
        if(!canGenerateDrafts(plan))throw new Error('当前填报无法生成草稿。');
        const issues=validationIssues(plan);
        if(issues.length)throw new Error(issues[0].message);
        const result=visualDemands.createWeeklyDemandDrafts(plan,model.batchEntries(plan));
        created=result.created;
        generationError=result.failures.join('，');
      }catch(error){generationError=error.message||'无法写入视觉需求。';}
      try{save(latest=>{
        const plan=latest.plans.find(item=>item.id===planId);
        if(!canGenerateDrafts(plan))return;
        plan.generationError=generationError?`草稿生成未完成，${generationError}`:'';
        if(!generationError)plan.generationFinishedAt=now();
      });}catch(error){
        generationError||=error.message;
        errorMessage='更新生成结果失败，可重试生成以核对已创建的草稿。';
      }
      savedMessage=generationError?'已提交，草稿生成待重试':created?`已提交，新增 ${created} 条视觉需求草稿`:'已提交，草稿生成处理完成';
      render();
      toast(savedMessage,generationError?'warning':'success');
    }
    function retryGeneration(planId) {
      const item=scopedPlan(planId);
      if(!canGenerateDrafts(item))return;
      save(latest=>{
        const plan=latest.plans.find(entry=>entry.id===item.id);
        if(!canGenerateDrafts(plan))throw new Error('当前填报无法生成草稿。');
        const issues=validationIssues(plan);
        if(issues.length)throw new Error(issues[0].message);
        plan.settings??={...settings(plan,latest)};
        plan.batch??=`BATCH-${plan.id}`;
      });
      errorMessage='';
      generateDrafts(item.id);
    }
    function linkedDemands(rowId,planId) {
      const plan=scopedPlan(planId),row=plan?.rows.find(item=>item.id===rowId);
      if(!row)return;
      const rows=linkedRow(plan,row);
      const labels=new Map(model.planDirections(plan).map(({key,label})=>[key,label]));
      dialog('生成的视觉需求',`<ul class="weekly-linked-list">${rows.map(row=>`<li>${h(row.id)} · ${h(row.direction||labels.get(row.directionKey)||row.directionKey)} ${row.canOpen?`<button type="button" class="text-button" data-weekly-open-demand="${h(row.id)}">查看详情</button>`:''}</li>`).join('')}</ul>`,'关闭',closeDialog);
      document.querySelector('.weekly-linked-list').addEventListener('click',event=>{
        const id=event.target.closest('[data-weekly-open-demand]')?.dataset.weeklyOpenDemand;
        if(id){closeDialog();visualDemands.openWeeklyDemand(id);}
      });
    }
    function exportPlan() {
      const test=tab==='test';
      const reportColumns=columnOptions().filter(([key])=>key!=='actions');
      const headers=['填报周','计划周',...reportColumns.map(([,label])=>label)];
      const rows=scopedPlans().flatMap(plan=>activeRows(plan).map(row=>{
        const range=model.period(plan.week,settings(plan));
        const prefix=[range.week,range.planWeek];
        const records=linkedRow(plan,row);
        const value=test?testRowValues(row,plan,records):spuRowValues(row,plan,records);
        return [...prefix,...reportColumns.map(([key])=>value[key])];
      }));
      const escapeCell=value=>{const text=String(value??'');return /^[=+\-@\t\r]/.test(text)?`'${text}`:text;};
      const csv=demandModel.toCsv(headers,rows.map(row=>row.map(escapeCell)));
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');link.href=url;link.download=`周度素材计划_${tabs.get(tab)}_${now().slice(0,10)}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function clearFeedback() { errors=[];errorMessage='';savedMessage=''; }
    function normalizeFilters(fields) {
      const selected=(key,allowed)=>[...new Set((Array.isArray(fields[key])?fields[key]:[]).filter(value=>allowed.includes(value)))];
      const knownOwners=ownerOptions().map(([key])=>key);
      const owner=selected('owner',knownOwners);
      const count=value=>{
        const input=String(value??'').trim();
        if(input&&(!/^\d+$/.test(input)||!Number.isSafeInteger(Number(input))))throw new Error('关联需求数须为非负整数。');
        return input?Number(input):null;
      };
      const linkedDemandsMin=count(fields.linkedDemandsMin??fields.linkedDemands);
      const linkedDemandsMax=count(fields.linkedDemandsMax??fields.linkedDemands);
      if(linkedDemandsMin!==null&&linkedDemandsMax!==null&&linkedDemandsMin>linkedDemandsMax)
        throw new Error('关联需求数最小值不能大于最大值。');
      const next={
        status:selected('status',statuses),
        planId:typeof fields.planId==='string'?fields.planId.trim().slice(0,200):'',
        linkedDemandsMin,linkedDemandsMax,
        owner:fields.owner?.length&&!owner.length?[currentUser.id]:owner,
        stage:tab==='spu'?selected('stage',model.stages):[],
        grade:tab==='spu'?selected('grade',gradeFilterOptions().map(([key])=>key)):[],
        spu:typeof fields.spu==='string'?fields.spu.trim().slice(0,80):''
      };
      for(const [prefix,label] of dateFilters){
        const start=fields[prefix+'Start']||'',end=fields[prefix+'End']||'';
        if([start,end].some(value=>value&&demandModel.dateValue(value)!==value))throw new Error(`${label}日期无效。`);
        if(start&&end&&start>end)throw new Error(`${label}的开始日期不能晚于结束日期。`);
        next[prefix+'Start']=start;
        next[prefix+'End']=end;
      }
      return next;
    }
    function loadPreferences(fallback=defaultFilter()) {
      filter=normalizeFilters(fallback);
      hiddenColumns=[];
      try {
        const stored=JSON.parse(localStorage.getItem(preferenceKey()));
        if(!stored?.filter)return;
        filter=normalizeFilters(stored.filter);
        if(Array.isArray(stored.hiddenColumns))hiddenColumns=columnOptions().map(([key])=>key).filter(key=>!requiredColumns.includes(key)&&stored.hiddenColumns.includes(key));
      }catch{ /* A stale preference falls back to the default view. */ }
    }
    function readFilterForm(form) {
      const values=new FormData(form);
      return {...Object.fromEntries(values),status:values.getAll('status'),owner:values.getAll('owner'),stage:values.getAll('stage'),grade:values.getAll('grade')};
    }
    function applyFilters(fields,persist=false) {
      try {
        const next=normalizeFilters(fields);
        if(persist)localStorage.setItem(preferenceKey(),JSON.stringify({filter:next,hiddenColumns}));
        filter=next;pagination.page=1;highlightedRow='';selectedPlans.clear();clearFeedback();render();
        if(persist)toast('已保存筛选条件和显示列。','success');
      }catch(error){toast(error.message||'保存筛选失败，请重试。','warning');}
    }
    function setTab(next) {
      if(!tabs.has(next)||tab===next)return;
      const owner=filter.owner;
      tab=next;
      filtersExpanded=false;
      loadPreferences({...defaultFilter(),owner});
      pagination.page=1;highlightedRow='';selectedPlans.clear();clearFeedback();render();root.querySelector(`#weekly-tab-${tab}`)?.focus();
    }
    function openLinkedRow(planId,rowId,showPage) {
      reload();
      const plan=data.plans.find(item=>item.id===planId&&canViewPlan(item));
      if(storageProblem||!plan?.rows.some(row=>row.id===rowId)){
        toast('未找到可查看的来源计划行。','warning');
        return;
      }
      tab=kind(plan);
      filtersExpanded=false;
      loadPreferences();
      filter=normalizeFilters({planId,owner:[plan.authorId]});
      selectedPlans.clear();
      clearFeedback();
      highlightedRow=selectionKey(planId,rowId);
      const index=visibleRows(scopedPlans()).findIndex(({plan,row})=>selectionKey(plan.id,row.id)===highlightedRow);
      pagination.page=Math.floor(index/pagination.size)+1;
      showPage();
      const target=root.querySelector('[data-weekly-target] .weekly-status-cell');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    }
    const actions={add:addRow,submit,delete:deleteSelectedPlans,withdraw,'retry-generation':retryGeneration,export:exportPlan,reset:()=>applyFilters(defaultFilter())};
    const menus='[data-weekly-columns],[data-weekly-multi],[data-weekly-date-range]';
    document.addEventListener('click',event=>{
      const current=event.target.closest?.(menus);
      for(const menu of root.querySelectorAll('details[open]'))if(menu!==current&&menu.matches(menus))menu.open=false;
    });
    root.addEventListener('toggle',event=>{
      if(event.target.open&&event.target.matches('[data-weekly-columns]')){
        syncColumnPicker(event.target);
        window.positionGridColumnPicker(event.target);
      }
    },true);
    window.addEventListener('resize',()=>{
      const picker=root.querySelector('[data-weekly-columns][open]');
      if(picker)window.positionGridColumnPicker(picker);
      root.querySelector('[data-weekly-test-options]:popover-open')?.hidePopover();
    });
    root.addEventListener('scroll',event=>{
      if(event.target.matches('.weekly-grid-scroll'))root.querySelector('[data-weekly-test-options]:popover-open')?.hidePopover();
    },true);
    function positionTestPicker(button) {
      const popup=button.popoverTargetElement;
      const anchor=button.getBoundingClientRect();
      const below=window.innerHeight-anchor.bottom-14,above=anchor.top-14;
      const opensUp=below<240&&above>below;
      popup.style.left=`${Math.max(8,Math.min(anchor.left,window.innerWidth-248))}px`;
      popup.style.top=opensUp?'auto':`${anchor.bottom+6}px`;
      popup.style.bottom=opensUp?`${window.innerHeight-anchor.top+6}px`:'auto';
      popup.style.maxHeight=`${Math.min(280,opensUp?above:below)}px`;
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||button.disabled)return;
      const d=button.dataset;
      try{
        if(Object.hasOwn(d,'weeklyTestPicker'))positionTestPicker(button);
        if(Object.hasOwn(d,'weeklyDateClear')||Object.hasOwn(d,'weeklyDateClose')||Object.hasOwn(d,'weeklyDateOffset')){
          const range=button.closest('[data-weekly-date-range]');
          if(Object.hasOwn(d,'weeklyDateClose'))range.open=false;
          else{
            const [start,end]=range.querySelectorAll('input');
            if(Object.hasOwn(d,'weeklyDateOffset')){
              start.value=model.addDays(currentWeek(),Number(d.weeklyDateOffset));
              end.value=model.addDays(start.value,6);
            }else start.value=end.value='';
            updateDateRange(range);
          }
        }
        if(d.weeklyTab)setTab(d.weeklyTab);
        if(d.weeklyPage){pagination.page=Number(d.weeklyPage);selectedPlans.clear();render();}
        if(d.weeklyAction==='toggle-filters'){
          filtersExpanded=!filtersExpanded;
          button.closest('form').classList.toggle('is-collapsed',!filtersExpanded);
          button.setAttribute('aria-expanded',String(filtersExpanded));
          button.textContent=filtersExpanded?'收起 ⌃':'展开 ⌄';
          return;
        }
        if(d.weeklyAction)actions[d.weeklyAction]?.(d.weeklyPlan);
        if(d.weeklyStageRefresh)refreshStage(d.weeklyStageRefresh,d.weeklyPlan);
        if(d.weeklyLinks)linkedDemands(d.weeklyLinks,d.weeklyPlan);
      }catch(error){toast(error.message||'操作失败，请重试。','warning');}
    });
    root.addEventListener('input',event=>{
      const input=event.target;
      if(input.hasAttribute('data-weekly-test-type'))return;
      const range=input.type==='date'?input.closest('[data-weekly-date-range]'):null;
      if(range)updateDateRange(range);
      const context=cellContext(input);
      if(!context)return;
      const {plan,row,field}=context;
      input.setCustomValidity('');
      try{
        const value=field==='testAllocation'?updateTestAllocation(input,plan,row):normalizeValue(plan,field,input.value);
        const edited={...row,[field]:value};
        const preview={...plan,rows:plan.rows.map(item=>item.id===row.id?edited:item)};
        refreshNumbers(scopedPlans().map(item=>item.id===plan.id?preview:item),input.closest('tr'),edited,preview);
      }catch{ /* Invalid input stays visible until the cell is corrected. */ }
    });
    root.addEventListener('copy',event=>{
      if(!event.clipboardData)return;
      const cell=clipboardCell(event.target);
      if(!cell)return;
      const {control,field,choice,id,planId}=cell;
      let value=control.dataset.weeklyCopyValue;
      if(field==='materialType'||field==='demandPercent'){
        const plan=scopedPlan(planId),row=plan?.rows.find(item=>item.id===id);
        if(!row)return;
        const allocations=allocationsFor(row,plan);
        if(field==='materialType')value=allocationLabels(allocations);
        else if(choice){const percent=control.value.trim();value=!percent||/[%％]$/.test(percent)?percent:percent+'%';}
        else value=allocations.map(({percent})=>percent==null?'':percent+'%').join('、');
      }else if(field)value=control.tagName==='SELECT'?(control.value?control.selectedOptions[0]?.label:''):control.value;
      if(value===undefined)return;
      const escaped=/[\t\r\n"]/.test(value)?`"${value.replaceAll('"','""')}"`:value;
      event.preventDefault();event.clipboardData.setData('text/plain',escaped);
    });
    root.addEventListener('paste',pasteCells);
    root.addEventListener('change',event=>{
      const input=event.target,d=input.dataset;
      try{
        if(input.matches('[data-weekly-check],[data-weekly-check-all]')){changeSelection(input);return;}
        if(d.weeklyField)updateCell(input);
        if(input.id==='weeklyPageSize'&&pager.pageSizes.includes(Number(input.value))){
          pagination.size=Number(input.value);pagination.page=1;selectedPlans.clear();render();
        }
        if(d.weeklyColumn||input.hasAttribute('data-weekly-columns-all'))changeColumns(input);
        const multi=input.closest?.('[data-weekly-multi]');
        if(multi&&input.type==='checkbox'){
          const summary=multi.querySelector('summary span');
          const chosen=[...multi.querySelectorAll('input:checked')].map(option=>option.nextElementSibling.textContent);
          summary.textContent=chosen.join('、')||'全部';
          summary.title=summary.textContent;
        }
      }catch(error){toast(error.message||'保存失败，请重试。','warning');}
    });
    root.addEventListener('submit',event=>{
      if(!event.target.matches('[data-weekly-filters]'))return;
      event.preventDefault();applyFilters(readFilterForm(event.target),event.submitter?.value==='save');
    });
    root.addEventListener('keydown',event=>{
      const input=event.target;
      if(event.key==='Escape'){
        const menu=input.closest?.(menus);
        if(menu?.open){menu.open=false;menu.querySelector('summary')?.focus();}
      }
      if(input.dataset.weeklyField&&input.tagName==='INPUT'&&input.type!=='checkbox'&&event.key==='Enter'&&!event.isComposing){event.preventDefault();updateCell(input);}
      if(input.dataset.weeklyField&&input.type!=='checkbox'&&event.key==='Escape'){
        const context=cellContext(input);
        if(context){
          event.preventDefault();
          const value=context.field==='testAllocation'
            ?allocationsFor(context.row,context.plan).find(item=>item.key===input.dataset.weeklyTestPercent)?.percent
            :context.field==='testBatch'?testBatchValue(context.plan,context.row):context.row[context.field];
          input.value=value??'';
          input.setCustomValidity('');input.removeAttribute('aria-invalid');
          refreshNumbers(scopedPlans(),input.closest('tr'),context.row,context.plan);
        }
      }
      if(event.target.matches('[data-weekly-tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
        event.preventDefault();setTab(event.key==='Home'?'spu':event.key==='End'?'test':tab==='spu'?'test':'spu');
      }
    });
    reload();
    loadPreferences();
    return {openLinkedRow,render(){reload();gradeRules=model.readGradeRules();render();}};
  };
})();

})();