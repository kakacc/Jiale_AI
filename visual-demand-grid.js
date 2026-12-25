(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(){
  'use strict';
  const pageSizes=[20,50,100];
  const defaultPageSize=50;
  const pageCount=(total,size)=>Math.max(1,Math.ceil(total/size));
  function pageRows(rows,state){
    state.page=Math.max(1,Math.min(state.page,pageCount(rows.length,state.size)));
    return rows.slice((state.page-1)*state.size,state.page*state.size);
  }
  function paginationMarkup(total,state,{sizeId,pageAttribute,pendingCount=0}){
    const pages=pageCount(total,state.size);
    return `<div class="vg-bottom"><span>共 ${total} 条${pendingCount?`（含 ${pendingCount} 条待填写行）`:''}</span><div><label>每页 <select id="${sizeId}" aria-label="每页条数">${pageSizes.map(value=>`<option ${state.size===value?'selected':''}>${value}</option>`).join('')}</select> 条</label><button type="button" class="button secondary" ${pageAttribute}="${state.page-1}" ${state.page<=1?'disabled':''}>上一页</button><span>${state.page} / ${pages}</span><button type="button" class="button secondary" ${pageAttribute}="${state.page+1}" ${state.page>=pages?'disabled':''}>下一页</button></div></div>`;
  }
  window.VisualDemandGridPagination={pageSizes,defaultPageSize,pageRows,markup:paginationMarkup};
  const versionModel=window.VisualDemandRecordsModel;
  const escapeAttribute=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.VisualDemandVersionInput={
    markup(attributes,value){
      const digits=versionModel.versionDigits(value);
      const placeholder=value&&!digits?'请输入数字（原版本：'+value+'）':'请输入数字';
      return '<span class="vd-version-input"><span class="vd-version-prefix" aria-hidden="true">V</span><input '+attributes+
        ' data-vd-version-digits type="text" inputmode="numeric" pattern="[0-9]+" maxlength="'+(versionModel.demandVersionMaxLength-1)+'" value="'+digits+'" placeholder="'+escapeAttribute(placeholder)+'"></span>';
    },
    read(input){return input.hasAttribute('data-vd-version-digits')&&input.value?'V'+input.value:input.value;},
    write(input,value){input.value=input.hasAttribute('data-vd-version-digits')?versionModel.versionDigits(value):value;}
  };
  document.addEventListener('input',event=>{
    const input=event.target;
    if(input.matches('[data-vd-version-digits]'))input.value=input.value.replace(/[^0-9]/g,'');
  },true);

  const fullscreenIcon=active=>{
    const path=active?'M8 3v5H3m13-5v5h5M3 16h5v5m13-5h-5v5':'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5';
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  };
  function unselectedIdsAbove(ids,selection){
    const last=ids.findLastIndex(id=>selection.has(id));
    return last>0?ids.slice(0,last).filter(id=>!selection.has(id)):[];
  }
  window.VisualDemandTableTools={fullscreenIcon,unselectedIdsAbove};

  function positionColumnPicker(picker){
    const anchor=picker.querySelector('summary').getBoundingClientRect();
    const menu=picker.querySelector('.vg-column-menu'),list=picker.querySelector('.vg-column-options');
    list.style.maxHeight='';
    const topBoundary=Math.max(0,...['.prototype-control-deck','.system-header'].map(selector=>document.querySelector(selector)?.getBoundingClientRect().bottom||0));
    const below=window.innerHeight-anchor.bottom-18,above=anchor.top-topBoundary-18;
    const opensUp=menu.offsetHeight>below&&above>below;
    picker.classList.toggle('opens-up',opensUp);
    const available=opensUp?above:below;
    const menuPadding=menu.offsetHeight-list.offsetHeight;
    list.style.maxHeight=Math.max(80,Math.min(360,window.innerHeight*.44,available-menuPadding))+'px';
  }
  window.positionGridColumnPicker=positionColumnPicker;

  window.createVisualDemandGrid=function(ctx){
    const {api,M,root,h,storageKey:KEY='ai-visual-demand-business-records-v1'}=ctx,G=window.VisualDemandGridModel;
    const unifiedProgress=Boolean(api.openTab);
    const completesOnSubmit=type=>M.completesOnSubmit(type,unifiedProgress);
    const supportsSupplement=type=>M.supportsSupplement(type,unifiedProgress);
    const canSubmitDemand=d=>G.canSubmitDemand(d,unifiedProgress);
    const can=()=>api.currentUser.isOrgAdmin||api.currentUser.permissions?.includes('demand:manage');
    const defaultSort=api.demandOnly?'created-desc':'request-desc';
    const demandTypes=api.demandOnly?M.currentDemandTypes:M.demandTypes;
    const fileImport=api.visualDemandFileImport?window.VisualDemandFileImport:null;
    const customColumns=Boolean(api.visualDemandColumnLayout);
    const tableTools=Boolean(api.visualDemandTableTools);
    const typedBatchFields=Boolean(api.visualDemandTypedBatch);
    const compactDeliveryEditing=Boolean(api.compactDeliveryEditing);
    const completionVersions=Boolean(api.completionVersions);
    const state={page:1,size:defaultPageSize,sort:defaultSort,selected:new Set(),pending:[],newRows:[],pinned:new Set(),active:null,range:null,anchor:null,drag:false,fullscreen:false,status:unifiedProgress?'':'草稿自动保存；提交后进入制作流程',failed:false,drawerId:'',drawerTab:'base'};
    const submissionIssues=new Map();
    const $=s=>root.querySelector(s),label=(f,v,type)=>api.optionLabel(f,v,type)||v||'',record=id=>ctx.getStore().demands.find(d=>d.id===id&&G.canViewDemand(d,api.currentUser))||state.pending.find(d=>d.id===id&&G.canViewDemand(d,api.currentUser));
    const spec=G.fieldSpec,draftLabel=d=>G.isDraft(d)?'草稿':'已提交';
    const compactType=type=>api.demandOnly&&M.isCompactDemandType(type);
    const canReexecute=d=>api.demandOnly&&!completesOnSubmit(d.demandType)&&M.canReexecuteDemand(ctx.getStore(),d);
    const canExecute=d=>!completesOnSubmit(d.demandType)&&(d.status==='待分配'||M.canExecuteDemand(d)||canReexecute(d));
    const fieldLabel=(d,field)=>field==='owner'&&d.demandType===M.influencerDemandType?'帖子编号':
      field==='influencerHomepage'&&api.partnershipPostImport?'帖子链接':spec(field)?.label||systemLabels[field];
    const linkedPageAction=api.partnershipPostImport?'打开帖子 ↗':'打开红人主页 ↗';
    const ownerAction=d=>d.demandType===M.influencerDemandType?'填写帖子编号':'分配制作人';
    const systemLabels={submissionState:'行状态',id:'需求ID',status:'进度状态',demandType:'需求类型',
      completionDate:'完成日期',version:'版本',createdAt:'创建时间',creator:'创建人',productionDays:'制作周期',deliveryMaterial:'交付素材',actions:'操作'};
    const sortFields={completionDate:'completion',createdAt:'created'};
    const options=(values,value,empty='请选择')=>'<option value="">'+h(empty)+'</option>'+values.map(o=>'<option value="'+h(o.value)+'" '+(o.value===value?'selected':'')+'>'+h(o.label)+'</option>').join('');
    const optionCache=new Map();
    function fieldOptions(f,d){
      if(f==='priority')return ['P0','P1','P2'].map(value=>({value,label:value}));
      const configured=api.adOptions(f,d.demandType);
      if(compactType(d.demandType))return configured;
      const key=[f,d.demandType,d.businessChannel,JSON.stringify(configured)].join('|');if(optionCache.has(key))return optionCache.get(key).map(o=>({...o}));
      const template=document.createElement('template');template.innerHTML=ctx.formMarkup(d);const select=template.content.querySelector('select[name="'+f+'"]');
      const values=select?[...select.options].filter(o=>o.value&&!o.disabled).map(o=>({value:o.value,label:o.textContent.trim()})):configured;
      optionCache.set(key,values);return values.map(o=>({...o}));
    }
    const config={users:api.users.map(u=>u.name),options:fieldOptions,label,optionCode:api.optionCode,byType:api.demandOnly,directCompletion:unifiedProgress,
      requireInfluencerAccount:api.influencerAccountNaming,
      uniqueInfluencerPostNumber:api.uniqueInfluencerPostNumber,
      partnershipPostImport:api.partnershipPostImport,
      namingProvider:api.materialNamingState,materialAddress:ctx.executionMaterialAddress,useDraftMaterial:Boolean(ctx.materialMedia),
      numericVersions:api.materialTableUpdates,compactDeliveryEditing,completionVersions,versionConfig:ctx.versionConfig};
    const compactVersionField=d=>compactDeliveryEditing&&completesOnSubmit(d.demandType);
    const deliveryTarget=d=>M.compactDeliveryTarget(ctx.getStore(),d,ctx.versionConfig);
    const postWarning=(store,demand)=>M.postNumberWarning(store,demand,api.demandOnly,api.uniqueInfluencerPostNumber);
    const fieldRequired=(d,key)=>M.isDemandFieldRequired(d,key,unifiedProgress,config.requireInfluencerAccount);
    const progressTones={'待分配':'unassigned','待制作':'queued','制作中':'working','已完成':'completed','项目暂停':'paused',[M.supplementStatus]:'queued'};
    const bulkDeleteHint=api.compactDemandBulkDelete?'勾选后可批量删除。':'';
    const completedDeleteHint=api.compactDemandBulkDelete?'交付素材为空时，勾选后可批量删除。':'';
    const compactProgressHelp={title:'进度状态说明',rows:[['草稿','填写全部必填项并提交后，需求直接进入已完成。'+bulkDeleteHint],['已完成','需求已提交，基础信息只读。'+completedDeleteHint]]};
    const influencerProgressHelp={title:'进度状态说明',rows:[['草稿','仅创建人可见，提交时检查必填项。'+bulkDeleteHint],
      [M.supplementStatus,'已提交，仍有必填项待填写。其他人可见，补齐后可再次提交。无交付素材和关联广告时，勾选后可批量删除。'],['已完成','提交时必填项齐全，基础信息只读。'+completedDeleteHint]]};
    const influencerAccountHelp={title:'红人账号说明',text:'红人账号输入内容不会拼接进素材名称'};
    const helpContent={
      influencerAccount:influencerAccountHelp,
      submissionState:{title:'行状态说明',rows:[['草稿','草稿状态需求未进入执行流程，仅自己可见'],['已提交','需求进入执行流程（会有进度状态），数据他人可见']]},
      status:{title:'进度状态说明',rows:[['待分配','已提交，尚未指定制作人；分配后进入待制作。'],['待制作','已指定制作人，等待开始制作。'],['制作中','制作人正在执行需求，可更新执行及交付信息。'],['已完成','需求已完成，交付素材进入素材页；需求内容只读。'],['暂停','需求暂时停止，可通过「执行需求」流转。'],['草稿',unifiedProgress?'尚未提交，仅创建人可查看。':'尚未进入制作流程，进度状态留空。']]},
      actions:{title:'不同状态的操作说明',rows:[['草稿','直接编辑并自动保存；补齐必填项后提交，支持详情；勾选后可批量复制或删除。'],['待分配','可编辑、分配制作人、查看详情；勾选后可批量复制。'],['待制作 / 制作中','可编辑、执行需求、查看详情；勾选后可批量复制'+(api.demandOnly?'或批量执行':'')+'；已提交关键字段修改需确认。'],['已完成',api.demandOnly?'支持详情和批量复制；交付素材为空时支持重新执行和批量执行。':'支持详情；勾选后可批量复制。需求内容只读。'],['暂停','可执行需求、查看详情；勾选后可批量复制'+(api.demandOnly?'或批量执行':'')+'。需求基础信息只读。'],['批量删除','仅草稿、待分配、待制作、暂停可删除；存在交付素材或关联广告时不可删除，删除前需确认。']]}
    };
    function headerHelp(key){
      if(key==='deliveryMaterial'&&ctx.namingRules)return ctx.namingRules.icon(ctx.namingRules.materialKey(demandTypeView()));
      if(key==='influencerAccount'&&api.influencerAccountNaming)return '';
      const help=helpContent[key];
      return help?window.visualDemandHelpIcon('data-grid-help',key,help.title):'';
    }
    function rowLegend(){
      if(unifiedProgress)return '<p class="vg-visibility-note">草稿状态需求仅自己可见，其他状态需求他人可见</p>';
      return '<div class="vg-row-legend" aria-label="行状态图例"><span class="vg-legend-label">行状态图例</span><span><i class="vg-legend-dot draft"></i><b>草稿</b><small>草稿状态需求未进入执行流程，仅自己可见</small></span><span><i class="vg-legend-dot submitted"></i><b>已提交</b><small>需求进入执行流程（会有进度状态），数据他人可见</small></span></div>';
    }
    const demandTypeView=()=>ctx.getDemandType()||'all';
    const requiredMark='<em class="required-mark" title="必填" aria-label="必填">*</em>';
    const ownerRequiredHint='草稿、待分配选填，其余状态必填';
    const systemColumn=key=>({key,label:systemLabels[key],system:true,sortField:sortFields[key]});
    function compactColumns(type){
      const demand={demandType:type,submissionState:'draft'};
      const keys=G.compactFieldKeys(type,unifiedProgress);
      const column=key=>({key,label:fieldLabel(demand,key)});
      return [systemColumn('submissionState'),systemColumn('id'),column('title'),systemColumn('status'),systemColumn('demandType'),
        ...keys.slice(1).map(column),...['completionDate','version'].map(key=>({...systemColumn(key),system:!compactDeliveryEditing||(completionVersions&&key==='version')})),
        ...['createdAt','creator'].map(systemColumn),
        ...(unifiedProgress?[]:[systemColumn('productionDays')])];
    }
    function baseColumns(){
      const type=demandTypeView();
      if(compactType(type))return [...compactColumns(type),systemColumn('deliveryMaterial')];
      const currentVisual=api.demandOnly&&type==='visual-team';
      const keys=G.fieldKeysForType(type,unifiedProgress).filter(key=>key!=='title');
      const column=key=>{
        const field=spec(key);
        const visual=M.isDemandFieldRequired({demandType:'visual-team',submissionState:'draft'},key,unifiedProgress);
        const ad=M.isDemandFieldRequired({demandType:'ad-team',submissionState:'draft'},key,unifiedProgress);
        return {...field,label:currentVisual&&key==='requestDate'?'下需日期':field.label,
          required:type==='all'?visual&&ad:type==='ad-team'?ad:visual,
          requiredHint:key==='owner'?ownerRequiredHint:type==='all'&&visual&&!ad?'视觉组制作必填':''};
      };
      const detailColumns=keys.flatMap(key=>currentVisual&&key==='owner'
        ?[column(key),systemColumn('completionDate'),systemColumn('version'),systemColumn('createdAt'),systemColumn('creator')]:[column(key)]);
      return [systemColumn('submissionState'),systemColumn('id'),column('title'),systemColumn('status'),
        systemColumn('demandType'),...detailColumns,systemColumn('productionDays'),...(api.demandOnly?[systemColumn('deliveryMaterial')]:[])];
    }

    function dataColumns(){
      const columns=baseColumns();
      return unifiedProgress?[systemColumn('status'),...columns.filter(({key})=>!['status','submissionState'].includes(key))]:columns;
    }
    const normalizeColumnLayout=value=>G.normalizeColumnLayout(value,dataColumns().map(column=>column.key));
    const columnLayout=()=>normalizeColumnLayout(ctx.getColumnLayout());
    function columnOptions(layout){
      const data=dataColumns();
      if(!customColumns)return [...data,systemColumn('actions')];
      const byKey=new Map(data.map(column=>[column.key,column]));
      return [...layout.order.map((key,index)=>({...byKey.get(key),frozen:index<layout.frozenCount})),systemColumn('actions')];
    }
    const requiredColumn=unifiedProgress?'status':'submissionState';
    const columnVisible=key=>!api.demandOnly||key===requiredColumn||!ctx.getHiddenColumns().includes(key);
    function columns(layout=customColumns?columnLayout():null){
      const visible=columnOptions(layout).filter(c=>c.key!=='actions'&&columnVisible(c.key));
      const lastFrozen=visible.findLast(column=>column.frozen);
      if(lastFrozen)lastFrozen.frozenEdge=true;
      return visible;
    }
    const pinIcon='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2.5 13.5 7l-1.7.8-1.6 1.6-.6 2.8-2.3-2.3-4 4m7-9.7L7.7 6.8l-2.8.6 2.4 2.5"/></svg>';
    function columnOptionsMarkup(options){
      return options.map(c=>{
        const configurable=customColumns&&c.key!=='actions';
        const freezeLabel=c.frozen?'从此列取消冻结':'冻结至此列';
        const checkbox='<input type="checkbox" data-grid-column="'+h(c.key)+'" aria-label="'+h(c.label)+'" '+(columnVisible(c.key)?'checked ':'')+(c.key===requiredColumn?'disabled':'')+'><span>'+h(c.label)+'</span>';
        if(!customColumns)return '<label class="vg-column-option" data-grid-column-option>'+checkbox+'</label>';
        return '<div class="vg-column-option'+(c.frozen?' is-frozen':'')+'" data-grid-column-option data-grid-picker-column="'+h(c.key)+'">'+
          (configurable?'<button type="button" class="vg-column-grip" data-grid-column-drag="'+h(c.key)+'" draggable="true" aria-label="'+h('移动'+c.label)+'" title="拖动排序，或按 ↑ / ↓">⠿</button>':'')+
          '<label class="vg-column-check">'+checkbox+'</label>'+
          (configurable?'<button type="button" class="vg-column-pin" data-grid-column-pin="'+h(c.key)+'" aria-pressed="'+Boolean(c.frozen)+'" aria-label="'+h(freezeLabel+' · '+c.label)+'" title="'+h(freezeLabel)+'">'+pinIcon+'</button>':'')+'</div>';
      }).join('')+'<p class="vg-column-empty" hidden>未找到匹配的列</p>';
    }
    function columnPickerMarkup(){
      const options=columnOptions(customColumns?columnLayout():null);
      const allChecked=options.every(c=>columnVisible(c.key));
      return '<details class="vg-column-picker"><summary>显示列 <span class="vg-column-icon" aria-hidden="true"><i></i><i></i><i></i></span></summary>'+
        '<div class="vg-column-menu"><label class="vg-column-search"><span aria-hidden="true"></span><input type="search" data-grid-column-search aria-label="搜索列名" placeholder="搜索列名" autocomplete="off"></label>'+
        '<label class="vg-column-option vg-column-all"><input type="checkbox" data-grid-columns-all '+(allChecked?'checked':'')+'>全选 / 全不选</label>'+
        '<div class="vg-column-options">'+columnOptionsMarkup(options)+'</div></div></details>';
    }
    function syncColumnPicker(picker){
      const checks=[...picker.querySelectorAll('[data-grid-column]:not(:disabled)')];
      const all=picker.querySelector('[data-grid-columns-all]');
      const count=checks.filter(input=>input.checked).length;
      all.checked=count===checks.length;
      all.indeterminate=count>0&&count<checks.length;
    }
    function changeColumns(input){
      const picker=input.closest('.vg-column-picker');
      if(!picker)return;
      if(state.active&&!finishEdit()){input.checked=!input.checked;syncColumnPicker(picker);return;}
      const checks=[...picker.querySelectorAll('[data-grid-column]:not(:disabled)')];
      if(input.hasAttribute('data-grid-columns-all'))checks.forEach(check=>{check.checked=input.checked;});
      ctx.setHiddenColumns(checks.filter(check=>!check.checked).map(check=>check.dataset.gridColumn));
      syncColumnPicker(picker);
      refreshColumnTable();
    }
    function refreshColumnTable(){
      hideHelp();state.range=null;state.anchor=null;
      const table=$('.vg-table'),scroll=table?.parentElement;
      if(!table)return;
      const layout=customColumns?columnLayout():null,cols=columns(layout);
      const {visible}=rows();
      table.innerHTML=tableMarkup(visible,cols,visible.filter(d=>state.selected.has(d.id)),layout);
      $('.vg-workspace')?.classList.toggle('vg-actions-frozen',columnVisible('actions'));
      if(layout)applyColumnGeometry(scroll,cols,layout);
    }
    function saveColumnLayout(layout){
      ctx.setColumnLayout(normalizeColumnLayout(layout));
      const picker=$('.vg-column-picker');
      if(picker){
        const list=picker.querySelector('.vg-column-options'),scrollTop=list.scrollTop;
        list.innerHTML=columnOptionsMarkup(columnOptions(columnLayout()));
        filterColumnOptions(picker);
        list.scrollTop=scrollTop;
        syncColumnPicker(picker);
      }
      refreshColumnTable();
    }
    root.addEventListener('toggle',e=>{
      if(e.target.matches('.vg-column-picker')&&e.target.open){syncColumnPicker(e.target);positionColumnPicker(e.target);}
    },true);
    window.addEventListener('resize',()=>{
      const picker=$('.vg-column-picker[open]');
      if(picker)positionColumnPicker(picker);
      if(customColumns)updateFrozenShift($('.vg-scroll'));
    });
    function filterColumnOptions(picker){
      const query=picker.querySelector('[data-grid-column-search]').value.trim().toLowerCase();
      let matches=0;
      picker.querySelectorAll('[data-grid-column-option]').forEach(option=>{
        option.hidden=!option.querySelector('[data-grid-column]').getAttribute('aria-label').toLowerCase().includes(query);
        if(!option.hidden)matches++;
      });
      picker.querySelector('.vg-column-empty').hidden=matches>0;
    }
    root.addEventListener('input',e=>{
      if(e.target.matches('[data-grid-column-search]'))filterColumnOptions(e.target.closest('.vg-column-picker'));
    });
    document.addEventListener('pointerdown',e=>{
      const picker=$('.vg-column-picker[open]');
      if(picker&&!picker.contains(e.target))picker.open=false;
    });
    root.addEventListener('keydown',e=>{
      const picker=e.target.closest('.vg-column-picker[open]');
      if(picker&&e.key==='Escape'){e.preventDefault();picker.open=false;picker.querySelector('summary').focus();}
    });

    function rows(){
      const matches=ctx.filtered(),ids=new Set(matches.map(d=>d.id));
      const pinned=ctx.getStore().demands.filter(d=>G.canViewDemand(d,api.currentUser)&&state.pinned.has(d.id)&&!ids.has(d.id));
      const pending=api.demandOnly?state.pending.filter(d=>d.demandType===demandTypeView()):state.pending;
      const sorted=G.sortDemands([...pending,...pinned,...matches].filter((d,i,a)=>G.canViewDemand(d,api.currentUser)&&a.findIndex(v=>v.id===d.id)===i),state.sort);
      const fresh=state.newRows.map(id=>sorted.find(d=>d.id===id&&G.isDraft(d))).filter(Boolean),freshIds=new Set(fresh.map(d=>d.id)),all=[...fresh,...sorted.filter(d=>!freshIds.has(d.id))];
      return {all,visible:pageRows(all,state),pendingCount:pending.length};
    }
    function bulkButton(action,title,primary,reason=''){
      const disabled=!can()||Boolean(reason);return '<span class="vg-bulk-action" '+(reason?'title="'+h(reason)+'" tabindex="0" aria-label="'+h(reason)+'"':'')+'><button class="button '+(primary?'primary':'secondary')+'" data-grid-action="'+action+'" '+(disabled?'disabled':'')+'>'+title+'</button></span>';
    }
    function bulkActions(eligibility){
      if(!api.demandOnly)return bulkButton('batch-edit','批量修改',false,eligibility.editReason)+'<button class="button secondary" data-grid-action="copy" '+(!can()?'disabled':'')+'>批量复制</button>'+bulkButton('submit','批量提交',true,eligibility.submitReason)+'<button class="button secondary vg-danger" data-grid-action="delete" '+(!can()?'disabled':'')+'>批量删除</button>';
      if(!can())return '';
      const delivery=api.currentUser.isOrgAdmin||api.currentUser.permissions?.includes('demand:delivery:manage');
      return [
        ['batch-edit','批量修改',false,eligibility.canEdit],
        ['copy','批量复制',false,eligibility.canCopy],
        ['submit','批量提交',true,eligibility.canSubmit],
        ['batch-assign','批量分配制作人',true,eligibility.canAssign],
        ['batch-execute','批量执行',true,eligibility.canExecute&&delivery],
        ['delete','批量删除',false,eligibility.canDelete||api.compactDemandBulkDelete&&currentSelected().some(demand=>G.canViewDemand(demand,api.currentUser))]
      ].filter(action=>action[3]).map(([action,title,primary])=>'<button class="button '+(primary?'primary':'secondary')+(action==='delete'?' vg-danger':'')+'" data-grid-action="'+action+'">'+title+'</button>').join('');
    }
    function addButton(footer=false){
      const menuAttributes=api.openTab?'':' aria-haspopup="menu" aria-expanded="false"';
      const caret=api.openTab?'':' <span aria-hidden="true">⌄</span>';
      return '<button type="button" class="'+(footer?'text-button':'button primary')+' vg-add-trigger" data-grid-action="add"'+menuAttributes+(!can()?' disabled':'')+'>＋ 新增行'+caret+'</button>';
    }
    function openFileImport(){
      if(!fileImport||!can())return;
      const type=demandTypeView(),typeName=ctx.demandTypeLabel(type);
      const instructions='<ul>'+fileImport.instructions.map(line=>'<li>'+h(line)+'</li>').join('')+'</ul>';
      api.openDialog('导入视觉需求',typeName,'<div class="dialog-wide-content vg-file-import">'+instructions+
        '<form id="vgFileImportForm" class="vd-form-grid">'+
        '<div class="vd-form-full"><button type="button" class="button secondary" data-vg-download-template>下载模板</button> <button type="button" class="button secondary" data-vg-import-batches>导入批次</button></div>'+
        '<label class="vd-form-full">导入文件<input name="file" type="file" accept=".xlsx,.xls,.csv" required></label>'+
        '<p class="vd-form-full vd-warning" role="alert" hidden></p></form></div>','开始导入',async()=>{
        if(!form.reportValidity()||confirm.disabled)return;
        feedback.hidden=true;
        confirm.disabled=true;
        try{
          const files=form.elements.file.files;
          if(files.length!==1)throw new Error('每次仅支持上传 1 个文件。');
          const [file]=files;
          const data=fileImport.readRows(await file.arrayBuffer(),file.name);
          if(!form.isConnected||!form.closest('dialog')?.open)return;
          const next=latest(),result=fileImport.importRows(next,data,type,api.currentUser,config);
          if(result.ids.length){
            saveStore(next);
            result.ids.forEach(id=>state.pinned.add(id));
            state.newRows.unshift(...result.ids);
            state.page=1;
            state.selected.clear();
            state.range=null;
            rerender();
          }
          const summary='已成功导入 '+result.ids.length+' 条数据，'+result.issues.length+' 条数据导入失败。';
          const section=(title,rows,format)=>'<details><summary>'+title+'（'+rows.length+'）</summary><ul>'+
            rows.map(row=>'<li>'+h(format(row))+'</li>').join('')+'</ul></details>';
          api.openDialog('导入结果',typeName,'<div class="dialog-wide-content vg-file-import"><p role="status">'+h(summary)+'</p>'+
            (result.ids.length?'<p>批次 '+h(result.batchId)+'</p>':'')+
            section('成功行',result.successful,row=>'第 '+row.line+' 行 · '+row.id)+
            section('失败行',result.issues,row=>'第 '+row.line+' 行 · '+row.message)+
            section('置空字段',result.cleared,row=>'第 '+row.line+' 行 · '+row.field+' · '+row.message)+
            '<button type="button" class="button secondary" data-vg-download-import-result>下载行号及结果</button></div>','关闭',api.closeDialog);
          document.querySelector('[data-vg-download-import-result]').onclick=()=>downloadImportResult(result);
        }catch(error){
          if(!form.isConnected||!form.closest('dialog')?.open)return;
          feedback.textContent=error.name==='QuotaExceededError'?'浏览器存储空间不足，本次导入未保存。':error.message;
          feedback.hidden=false;
          confirm.disabled=false;
        }
      });
      const form=document.getElementById('vgFileImportForm'),confirm=document.getElementById('dialogConfirm');
      const feedback=form.querySelector('[role="alert"]');
      form.addEventListener('submit',event=>{event.preventDefault();confirm.click();});
      form.elements.file.addEventListener('change',()=>{feedback.hidden=true;});
      form.querySelector('[data-vg-import-batches]').onclick=()=>openImportBatches(type);
      form.querySelector('[data-vg-download-template]').addEventListener('click',()=>{
        try {fileImport.downloadTemplate(type);}
        catch(error) {feedback.textContent=error.message;feedback.hidden=false;}
      });
    }
    function downloadImportResult(batch){
      const rows=[...batch.successful.map(row=>[row.line,'成功','',row.id]),
        ...batch.issues.map(row=>[row.line,'失败','',row.message]),
        ...batch.cleared.map(row=>[row.line,'置空',row.field,row.message])].sort((a,b)=>a[0]-b[0]);
      const url=URL.createObjectURL(new Blob([M.toCsv(['行号','结果','字段','需求ID或原因'],rows)],{type:'text/csv;charset=utf-8;'}));
      const link=document.createElement('a');link.href=url;link.download='视觉需求导入结果.csv';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function openImportBatches(type){
      const batches=fileImport.ownedBatches(ctx.getStore(),type,api.currentUser);
      const rows=batches.map(batch=>'<tr><td>'+h(batch.id)+'</td><td>'+h(batch.at)+'</td><td>'+batch.ids.length+'</td><td>'+
        '<button type="button" class="table-link" data-vg-batch-result="'+h(batch.id)+'">下载结果</button> '+
        (batch.deletedAt?'已删除':'<button type="button" class="table-link vg-danger" data-vg-batch-remove="'+h(batch.id)+'">删除批次需求</button>')+'</td></tr>').join('');
      api.openDialog('导入批次',ctx.demandTypeLabel(type),'<div class="dialog-wide-content"><table class="vd-table"><thead><tr><th>批次</th><th>导入时间</th><th>导入条数</th><th>操作</th></tr></thead><tbody>'+
        (rows||'<tr><td colspan="4">暂无导入批次</td></tr>')+'</tbody></table></div>','返回导入',openFileImport);
      const body=document.getElementById('dialogBody');
      body.onclick=event=>{
        const button=event.target.closest('button');
        const batch=batches.find(item=>item.id===(button?.dataset.vgBatchResult||button?.dataset.vgBatchRemove));
        if(!batch)return;
        if(button.dataset.vgBatchResult){downloadImportResult(batch);return;}
        api.openDialog('删除导入批次',batch.id,'<p>删除此批次仍存在的需求。若批次中有需求不符合删除条件，整批保留。</p>','确认删除',()=>{
          try{
            const next=latest(),count=fileImport.deleteBatch(next,type,batch.id,api.currentUser);
            saveStore(next);gridAfterBatchDelete();api.toast('已删除 '+count+' 条本批次需求');openImportBatches(type);
          }catch(error){api.toast(error.message,'warning');}
        });
      };
    }
    function gridAfterBatchDelete(){state.selected.clear();state.range=null;rerender();}
    function text(d,f){if(f==='id')return d.id;if(completionVersions&&f==='version')return M.demandProgressStatus(d)==='已完成'?(d.version||''):'—';if(f==='demandType')return (api.demandOnly?ctx.demandTypeLabel?.(d.demandType):M.demandTypes.find(t=>t.value===d.demandType)?.label)||'';if(f==='submissionState')return draftLabel(d);if(f==='status')return M.progressLabel(unifiedProgress?M.demandProgressStatus(d):G.isDraft(d)?'':d.status)||'';if(f==='creator')return M.demandCreator(d);if(f==='productionDays'){const v=api.demandOnly?M.productionDays(d.requestDate,d.completionDate,true):M.demandDeliverySummary(ctx.getStore(),d.id)?.productionDays;return typeof v==='number'?v+'天':'';}if(f==='deliveryMaterial')return ctx.deliveryMaterials(d).map(m=>m.name+'\n'+m.id).join('\n');if(f==='reference')return G.referenceSummary(d);return ['select'].includes(spec(f)?.type)?label(f,d[f],d.demandType):d[f]||'';}
    const fieldAllowed=(d,key)=>G.allowed(d,key,api.demandOnly,unifiedProgress,compactDeliveryEditing);
    const readEditorValue=input=>window.VisualDemandVersionInput.read(input);
    const canEditRecord=d=>can()&&!d.deletedAt&&(G.isDraft(d)||M.canModifyDemand(d));
    function editable(d,f){return !(completionVersions&&f==='version')&&canEditRecord(d)&&fieldAllowed(d,f);}
    function homepageLink(value,linkText=value){
      const href=M.safeUrl(value);
      return href?'<a class="table-link vg-homepage-link" href="'+h(href)+'" target="_blank" rel="noopener noreferrer">'+h(linkText)+'</a>':'';
    }
    function rowCheckbox(d){return '<input type="checkbox" data-grid-check="'+h(d.id)+'" aria-label="选择 '+h(d.id)+'" '+(state.selected.has(d.id)?'checked':'')+'>';}
    const columnWidth=(layout,key)=>layout.widths[key]??G.defaultColumnWidth(key);
    function columnGeometry(cols,layout){
      const rules=[];
      let width=0,frozenWidth=0;
      for(const column of [...cols,...(columnVisible('actions')?[systemColumn('actions')]:[])]){
        const size=columnWidth(layout,column.key);
        rules.push(`--vg-width-${column.key}:${size}px`);
        if(column.frozen){
          rules.push(`--vg-left-${column.key}:${frozenWidth}px`);
          frozenWidth+=size;
        }
        width+=size;
      }
      return [...rules,`--vg-table-width:${width}px`,`--vg-frozen-width:${frozenWidth}px`].join(';');
    }
    function updateFrozenShift(scroll){
      if(!scroll?.clientWidth)return;
      const actionsWidth=parseFloat(scroll.style.getPropertyValue('--vg-width-actions'))||0;
      const actionOffset=actionsWidth<=scroll.clientWidth/2?actionsWidth:0;
      const frozenWidth=parseFloat(scroll.style.getPropertyValue('--vg-frozen-width'))||0;
      const budget=Math.max(0,scroll.clientWidth-actionOffset-96);
      scroll.classList.toggle('vg-actions-overflow',Boolean(actionsWidth&&!actionOffset));
      scroll.style.setProperty('--vg-frozen-shift',Math.min(scroll.scrollLeft,Math.max(0,frozenWidth-budget))+'px');
    }
    function applyColumnGeometry(scroll,cols,layout){
      scroll.style.cssText=columnGeometry(cols,layout);
      updateFrozenShift(scroll);
    }
    if(customColumns)root.addEventListener('scroll',event=>{
      if(event.target.matches('.vg-scroll'))updateFrozenShift(event.target);
    },true);
    function columnAttributes(c){
      if(!customColumns)return '';
      const width=`var(--vg-width-${c.key})`;
      const style=`width:${width};min-width:${width};max-width:${width}${c.frozen?`;--vg-sticky-left:var(--vg-left-${c.key})`:''}`;
      return ` style="${style}"${c.frozen?' data-grid-frozen':''}${c.frozenEdge?' data-grid-frozen-edge':''}`;
    }
    function resizeHandle(c,layout){
      if(!customColumns)return '';
      return '<span role="separator" tabindex="0" aria-orientation="vertical" aria-label="'+h('调整'+c.label+'列宽')+'" aria-valuemin="'+G.minimumColumnWidth(c.key)+'" aria-valuemax="'+G.maximumColumnWidth+'" aria-valuenow="'+columnWidth(layout,c.key)+'" data-grid-resize="'+c.key+'" title="拖动调整列宽"></span>';
    }
    function cell(d,c,index,rowIndex){const edit=!c.system&&editable(d,c.key),sys=c.system||!fieldAllowed(d,c.key);
      const versionField=c.key==='version'&&!completionVersions&&compactVersionField(d);
      const value=versionField&&edit?ctx.compactVersion(d):text(d,c.key);
      let content=h(value);
      if(c.key==='id')content='<button class="vg-id-link" data-grid-detail="'+h(d.id)+'">'+h(d.id)+'</button>';
      if(c.key==='submissionState')content='<span class="vg-tag '+(G.isDraft(d)?'draft':'submitted')+'">'+h(value)+'</span>';
      if(c.key==='status'){
        const tone=G.isDraft(d)?'draft':progressTones[d.status]||'';
        const badge=value?'<span class="vg-tag vg-progress '+tone+'">'+h(value)+'</span>':'';
        content=(unifiedProgress?rowCheckbox(d):'')+badge;
      }
      if(c.key==='demandType'&&value)content='<span class="vg-tag vg-demand-type '+(d.demandType==='ad-team'?'ad-team':'visual-team')+'">'+h(value)+'</span>';
      if(c.key==='reference'&&fieldAllowed(d,c.key)){
        if(api.visualDemandReferenceCards)content=window.VisualDemandReference.tableCell(d,edit);
        else if(value)content='<button class="table-link vg-reference-cell-link" data-grid-reference="'+h(d.id)+'">'+h(value)+'</button>';
      }
      if(c.key==='influencerHomepage'&&value)content=homepageLink(value)||content;
      if(versionField){
        const suggested=edit&&canSubmitDemand(d)&&!deliveryTarget(d).manual;
        content='<span class="vd-version-label vg-version-cell"><span>'+h(value||'—')+(suggested?' <small class="vg-version-suggestion" title="提交时自动分配">建议值</small>':'')+'</span>'+ctx.versionLookupButton()+'</span>';
      }
      if(c.key==='deliveryMaterial')content=ctx.deliveryMaterials(d).map(m=>'<div class="vg-delivery-item"><button type="button" class="table-link vg-delivery-link" data-grid-delivery-material="'+h(m.id)+'" title="'+h(m.name)+'">'+h(m.name)+'</button><small title="'+h(m.id)+'">'+h(m.id)+'</small></div>').join('');
      const issue=submissionIssues.get(d.id)?.get(c.key);
      const hint=sys&&!c.system?'此类型不填写该字段':!edit&&!c.system?'已完成或暂停，不能修改':value||(edit?'点击填写':'');
      return '<td class="vg-cell '+(c.key==='id'?'vg-id-cell ':'')+(edit?'vg-editable':'vg-readonly')+'" data-grid-cell data-id="'+h(d.id)+'" data-field="'+c.key+'" data-row="'+rowIndex+'" data-col="'+index+'" tabindex="0" aria-label="'+h(d.id+' '+c.label)+'" aria-readonly="'+(!edit)+'"'+(issue?' data-grid-submission-error aria-invalid="true" aria-description="'+h(issue)+'"':'')+' title="'+h(issue||hint)+'"'+columnAttributes(c)+'><div class="vg-cell-text">'+content+'</div></td>';
    }
    function columnHeader(c,selectionMarkup='',layout){
      let title=h(c.label),sortAttribute='';
      if(c.sortField){
        const active=state.sort.startsWith(c.sortField+'-');
        const ascending=active&&state.sort.endsWith('-asc');
        sortAttribute=' aria-sort="'+(active?(ascending?'ascending':'descending'):'none')+'"';
        title='<button type="button" class="vg-sort-header" data-grid-sort="'+c.sortField+'" aria-label="'+h('按'+c.label+(active&&!ascending?'升序':'倒序')+'排列')+'">'+title+' <span aria-hidden="true">'+(active?(ascending?'↑':'↓'):'↕')+'</span></button>';
      }
      const heading=selectionMarkup+title+(!api.demandOnly&&c.required?' '+requiredMark:'')+headerHelp(c.key);
      return '<th class="'+(c.key==='id'?'vg-id-col':'')+'" data-grid-col="'+c.key+'"'+sortAttribute+columnAttributes(c)+
        (customColumns?' data-grid-header-drag draggable="true"':'')+(c.requiredHint?' title="'+h(c.requiredHint)+'"':'')+'>'+
        (customColumns?'<div class="vg-column-heading">'+heading+'</div>'+resizeHandle(c,layout):heading)+'</th>';
    }
    function saveFeedback(){
      return '<span class="vg-save-status '+(state.failed?'is-error':'')+'" role="status">'+h(state.status)+'</span><button class="text-button" data-grid-action="retry" '+(state.failed?'':'hidden')+'>重试保存</button><button class="text-button" data-grid-action="refresh" '+(state.failed?'':'hidden')+'>读取最新</button>';
    }
    function fullscreenButton(){
      const label=state.fullscreen?'退出表格全屏':'全屏查看表格';
      return `<button type="button" class="button secondary vg-fullscreen-toggle" data-grid-action="fullscreen" aria-label="${label}" title="${label}">${fullscreenIcon(state.fullscreen)}</button>`;
    }
    function setFullscreen(value){
      const workspace=$('.vg-workspace');
      if(!workspace)return;
      hideHelp();closeAddMenu();
      state.fullscreen=value;
      workspace.classList.toggle('is-fullscreen',value);
      const button=workspace.querySelector('[data-grid-action="fullscreen"]');
      button.outerHTML=fullscreenButton();
      workspace.querySelector('[data-grid-action="fullscreen"]').focus({preventScroll:true});
      updateFrozenShift(workspace.querySelector('.vg-scroll'));
    }
    if(tableTools)document.addEventListener('keydown',event=>{
      const workspace=$('.vg-workspace.is-fullscreen');
      if(!workspace?.getClientRects().length||event.defaultPrevented||document.querySelector('dialog[open]'))return;
      if(event.key==='Escape'){
        if(state.active&&!finishEdit())return;
        event.preventDefault();
        setFullscreen(false);
      }
      if(event.key==='Tab'){
        const focusable=[...workspace.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex="0"]')]
          .filter(el=>!el.disabled&&(el.tabIndex>=0||el.tagName==='SUMMARY')&&el.getClientRects().length);
        const edge=event.shiftKey?focusable[0]:focusable.at(-1);
        if(event.target===edge||!workspace.contains(event.target)){
          event.preventDefault();
          (event.shiftKey?focusable.at(-1):focusable[0])?.focus();
        }
      }
    });
    const unselectedRowsAbove=visible=>unselectedIdsAbove(visible.map(d=>d.id),state.selected);
    function selectionShortcuts(visible,selectedCount){
      if(!tableTools||!selectedCount)return '';
      const count=unselectedRowsAbove(visible).length;
      const selectAbove=count?'<button type="button" class="vg-selection-weak" data-grid-action="select-above" title="'+h('当前页可补选 '+count+' 行')+'">勾选上方所有行</button>':'';
      return selectAbove+'<button type="button" class="vg-selection-weak" data-grid-action="clear">取消勾选已选行</button>';
    }
    function markup(){
      const layout=customColumns?columnLayout():null;
      if(layout)queueMicrotask(()=>updateFrozenShift($('.vg-scroll')));
      const {all,visible,pendingCount}=rows(),cols=columns(layout),selected=visible.filter(d=>state.selected.has(d.id)),eligibility=G.batchEligibility(selected,ctx.getStore(),unifiedProgress,api.compactDemandBulkDelete);
      const recovery=unifiedProgress?'<div class="vg-inline-recovery" '+(state.failed?'':'hidden')+'>'+saveFeedback()+'</div>':'';
      const saveBar=unifiedProgress?'':'<div class="vg-savebar">'+saveFeedback()+'<span class="vg-hint">计算字段只读 · 草稿不进入制作流程</span></div>';
      const showImportLog=Boolean(ctx.openPartnershipLogs&&demandTypeView()===M.influencerDemandType);
      const logButton=showImportLog?'<button type="button" class="button secondary vd-meta-log-button" data-grid-action="partnership-logs" aria-label="查看合创中心调度日志" title="查看合创中心调度日志"><span aria-hidden="true">▤</span></button>':'';
      const rightControls=showImportLog||tableTools?'<div class="vg-toolbar-view">'+columnPickerMarkup()+logButton+(tableTools?fullscreenButton():'')+'</div>':columnPickerMarkup();
      const sortControl='<div class="vg-toolbar-view"><select aria-label="表格排序" id="vgSort">'+[['request-desc','下需时间 · 最新'],['ddl-asc','DDL · 最近'],['created-desc','创建时间 · 最新'],['id-asc','需求ID · 升序']].map(([v,n])=>'<option value="'+v+'" '+(state.sort===v?'selected':'')+'>'+n+'</option>').join('')+'</select></div>';
      const count=selected.length?'已选择 '+selected.length+' 条':'勾选行进行批量操作；点击单元格编辑，Shift＋点击可选择区域';
      const legacyClear=tableTools?'':'<button class="text-button" data-grid-action="clear">取消选择</button>';
      const bulkBar=api.demandOnly&&!selected.length?'':'<div class="vg-bulkbar '+(selected.length?'has-selection':'')+'"><div class="vg-selection-summary"><span id="vgSelectionCount" aria-live="polite">'+count+'</span>'+selectionShortcuts(visible,selected.length)+'</div><div '+(selected.length?'':'hidden')+'>'+bulkActions(eligibility)+legacyClear+'</div></div>';
      const workspaceClass='vg-workspace'+(unifiedProgress?' vg-progress-frozen':'')+(customColumns?' vg-custom-columns':'')+(api.demandOnly&&columnVisible('actions')?' vg-actions-frozen':'')+(tableTools?' vg-table-tools':'')+(state.fullscreen?' is-fullscreen':'');
      return '<div class="'+workspaceClass+'"><div class="vg-toolbar"><div class="vg-toolbar-main">'+addButton()+(fileImport?'<button type="button" class="button secondary" data-grid-action="file-import" '+(!can()?'disabled':'')+'>导入</button>':'')+'<button class="button secondary" data-grid-action="export">导出</button></div>'+(api.demandOnly?rightControls:sortControl)+recovery+'</div>'+bulkBar+saveBar+rowLegend()+
        '<div class="vg-scroll"'+(layout?' style="'+columnGeometry(cols,layout)+'"':'')+' data-runtime-copy><table class="vg-table" role="grid" aria-label="视觉需求在线表格">'+tableMarkup(visible,cols,selected,layout)+'</table></div>'+paginationMarkup(all.length,state,{sizeId:'vgPageSize',pageAttribute:'data-grid-page',pendingCount})+'</div>';
    }
    function tableMarkup(visible,cols,selected,layout){
      const actions=systemColumn('actions');
      const showActions=columnVisible(actions.key);
      const colgroup=layout?'<colgroup>'+[...cols,...(showActions?[actions]:[])].map(c=>'<col style="width:var(--vg-width-'+c.key+')">').join('')+'</colgroup>':'';
      const actionTitle=compactType(demandTypeView())?'':'操作'+headerHelp('actions');
      const actionHeader='<th class="vg-actions-col" aria-label="操作"'+columnAttributes(actions)+'>'+actionTitle+resizeHandle(actions,layout)+'</th>';
      const emptyMessage='暂无符合条件的需求，点击「新增行」开始填写。';
      const selectAll='<input type="checkbox" id="vgSelectAll" aria-label="全选当前页" '+(visible.length&&selected.length===visible.length?'checked':'')+'>';
      const selectionHeader=unifiedProgress?'':'<th class="vg-check-col">'+selectAll+'</th>';
      return colgroup+'<thead><tr>'+selectionHeader+cols.map(col=>columnHeader(col,unifiedProgress&&col.key==='status'?selectAll:'',layout)).join('')+(showActions?actionHeader:'')+'</tr></thead><tbody>'+visible.map((d,i)=>'<tr data-grid-row="'+h(d.id)+'" class="'+(G.isDraft(d)?'is-draft':'')+'"'+(tableTools?' aria-selected="'+state.selected.has(d.id)+'"':'')+'>'+(unifiedProgress?'':'<td class="vg-check-col">'+rowCheckbox(d)+'</td>')+cols.map((c,j)=>cell(d,c,j,i)).join('')+(showActions?'<td class="vg-row-actions"'+columnAttributes(actions)+'>'+(canSubmitDemand(d)?'<button class="table-link" data-grid-submit="'+h(d.id)+'" '+(!can()?'disabled':'')+'>提交</button>':canExecute(d)?'<button class="table-link" data-grid-execute="'+h(d.id)+'">'+(d.status==='待分配'?ownerAction(d):canReexecute(d)?'重新执行':'执行需求')+'</button>':'')+'<button class="table-link" data-grid-detail="'+h(d.id)+'">详情</button>'+(api.productionDemo&&d.demandType==='visual-team'&&!G.isDraft(d)&&['待制作','制作中'].includes(d.status)&&d.owner&&(['VID','视频'].includes(d.materialType)||api.optionLabel('materialType',d.materialType,d.demandType)==='视频')?'<button class="table-link" data-grid-ai-production="'+h(d.id)+'">AI制作</button>':'')+'</td>':'')+'</tr>').join('')+(!visible.length?'<tr><td colspan="'+(cols.length+Number(!unifiedProgress)+Number(showActions))+'"><div class="vd-empty">'+emptyMessage+'</div></td></tr>':'')+'</tbody>';
    }
    function bindColumnLayout(){
      let drag=null,dropMarker=null,resize=null;
      const headerDrag='[data-grid-header-drag]',pickerDrag='[data-grid-column-drag]';

      function setDropMarker(target,after){
        dropMarker?.removeAttribute('data-grid-drop');
        dropMarker=target;
        if(target)target.dataset.gridDrop=after?'after':'before';
      }
      function endDrag(){
        drag?.element.removeAttribute('data-grid-dragging');
        drag=null;
        setDropMarker(null);
      }
      function dropLocation(event){
        if(!drag)return null;
        const target=event.target.closest(drag.inTable?headerDrag:'[data-grid-picker-column]');
        const key=drag.inTable?target?.dataset.gridCol:target?.dataset.gridPickerColumn;
        if(!key||key===drag.key||key==='actions')return null;
        const rect=target.getBoundingClientRect();
        const after=drag.inTable?event.clientX>rect.left+rect.width/2:event.clientY>rect.top+rect.height/2;
        return {target,key,after};
      }
      function reorder(key,target,after,inTable){
        const layout=columnLayout(),visible=inTable?layout.order.filter(columnVisible):layout.order;
        const next=G.moveLayoutColumn(layout,key,target,after,visible);
        if(next.frozenCount!==layout.frozenCount||next.order.some((column,index)=>column!==layout.order[index]))saveColumnLayout(next);
      }
      root.addEventListener('click',event=>{
        const button=event.target.closest('[data-grid-column-pin]');
        if(!button)return;
        const key=button.dataset.gridColumnPin,layout=columnLayout();
        const index=layout.order.indexOf(key);
        saveColumnLayout({...layout,frozenCount:index+(index<layout.frozenCount?0:1)});
        $(`[data-grid-column-pin="${key}"]`)?.focus({preventScroll:true});
      });
      root.addEventListener('dragstart',event=>{
        const element=event.target.closest(`${pickerDrag},${headerDrag}`);
        if(!element)return;
        if(resize||state.active){event.preventDefault();return;}
        const inTable=element.matches(headerDrag);
        drag={element,inTable,key:inTable?element.dataset.gridCol:element.dataset.gridColumnDrag};
        element.setAttribute('data-grid-dragging','');
        event.dataTransfer.effectAllowed='move';
        event.dataTransfer.setData('text/plain',drag.key);
      });
      root.addEventListener('dragover',event=>{
        const location=dropLocation(event);
        if(!location){setDropMarker(null);return;}
        event.preventDefault();
        event.dataTransfer.dropEffect='move';
        setDropMarker(location.target,location.after);
      });
      root.addEventListener('dragleave',event=>{
        if(dropMarker&&!dropMarker.contains(event.relatedTarget))setDropMarker(null);
      });
      root.addEventListener('drop',event=>{
        const current=drag,location=dropLocation(event);
        endDrag();
        if(!location)return;
        event.preventDefault();
        reorder(current.key,location.key,location.after,current.inTable);
      });
      root.addEventListener('dragend',endDrag);

      function resizeColumn(handle,layout,width){
        const key=handle.dataset.gridResize;
        const size=G.clampColumnWidth(key,width);
        const next={...layout,widths:{...layout.widths,[key]:size}};
        applyColumnGeometry(handle.closest('.vg-scroll'),columns(layout),next);
        handle.setAttribute('aria-valuenow',size);
        return next;
      }
      root.addEventListener('pointerdown',event=>{
        const handle=event.target.closest('[data-grid-resize]');
        if(!handle||event.button!==0||resize)return;
        if(state.active&&!finishEdit())return;
        if(!handle.isConnected)return;
        event.preventDefault();
        const key=handle.dataset.gridResize,direction=key==='actions'?-1:1,layout=columnLayout();
        resize={handle,direction,layout,pointer:event.pointerId,x:event.clientX,width:columnWidth(layout,key),next:layout};
        handle.setPointerCapture(event.pointerId);
        handle.closest('.vg-scroll').classList.add('vg-is-resizing');
      });
      root.addEventListener('pointermove',event=>{
        if(event.pointerId!==resize?.pointer)return;
        resize.next=resizeColumn(resize.handle,resize.layout,resize.width+(event.clientX-resize.x)*resize.direction);
      });
      function endResize(event){
        if(event.pointerId!==resize?.pointer)return;
        const {layout,next,handle}=resize,scroll=handle.closest('.vg-scroll');
        resize=null;
        scroll.classList.remove('vg-is-resizing');
        if(event.type==='pointerup')ctx.setColumnLayout(normalizeColumnLayout(next));
        else{
          applyColumnGeometry(scroll,columns(layout),layout);
          handle.setAttribute('aria-valuenow',columnWidth(layout,handle.dataset.gridResize));
        }
      }
      for(const event of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(event,endResize);
      root.addEventListener('keydown',event=>{
        const grip=event.target.closest(pickerDrag),handle=event.target.closest('[data-grid-resize]');
        if(grip&&['ArrowUp','ArrowDown'].includes(event.key)){
          event.preventDefault();
          const key=grip.dataset.gridColumnDrag,order=columnLayout().order;
          const down=event.key==='ArrowDown',target=order[order.indexOf(key)+(down?1:-1)];
          if(target){reorder(key,target,down,false);$(`[data-grid-column-drag="${key}"]`)?.focus({preventScroll:true});}
        }
        if(handle&&['ArrowLeft','ArrowRight'].includes(event.key)){
          event.preventDefault();
          const layout=columnLayout(),key=handle.dataset.gridResize;
          const direction=(event.key==='ArrowLeft'?-1:1)*(key==='actions'?-1:1);
          const next=resizeColumn(handle,layout,columnWidth(layout,key)+direction*(event.shiftKey?24:8));
          ctx.setColumnLayout(normalizeColumnLayout(next));
        }
      });
    }
    if(customColumns)bindColumnLayout();
    function rerender(){hideHelp();closeAddMenu();const scroll=$('.vg-scroll'),x=scroll?.scrollLeft||0,y=scroll?.scrollTop||0;ctx.render();const next=$('.vg-scroll');if(next){next.scrollLeft=x;next.scrollTop=y;}}
    function refreshRow(id){state.range=null;rerender();}
    function status(message,error=false){state.status=message;state.failed=error;const recovery=$('.vg-inline-recovery');if(recovery)recovery.hidden=!error;const el=$('.vg-save-status');if(el){el.textContent=message;el.classList.toggle('is-error',error);}for(const name of ['retry','refresh']){const button=$('[data-grid-action="'+name+'"]');if(button)button.hidden=!error;}}
    function latest(){const raw=localStorage.getItem(KEY);if(!raw)return M.clone(ctx.getStore());const value=JSON.parse(raw);if(value.version!==1||!['demands','materials','namings','batches'].every(k=>Array.isArray(value[k])))throw new Error('业务数据格式异常，已停止写入。');if(unifiedProgress)M.normalizeProgressStore(value,true,completionVersions);return value;}
    function saveStore(next){
      const before=ctx.getStore();
      ctx.persistBusiness(next);
      for(const id of submissionIssues.keys()){
        const updated=next.demands.find(d=>d.id===id);
        if(!canSubmitDemand(updated)){submissionIssues.delete(id);continue;}
        const expected=G.version(updated);
        if(expected===G.version(before.demands.find(d=>d.id===id)))continue;
        submissionIssues.delete(id);
        try{perform(M.clone(next),{kind:'submit',id,expected});}
        catch(error){setSubmissionFields(id,submissionFieldIssues(error));}
      }
    }
    function permission(){if(!can())throw new Error('当前账号没有需求管理权限。');}
    function perform(store,plan){permission();if(plan.blocked)throw new Error(plan.blocked);const target=store.demands.find(d=>d.id===plan.id)||plan.record;if(target)G.assertDraftAccess(target,api.currentUser);if(plan.kind==='submit')return G.submit(store,plan,api.currentUser,config);if(plan.kind==='delete')return G.deleteRecord(store,plan,api.currentUser,api.compactDemandBulkDelete);if(plan.kind==='copy'){
        const old=store.demands.find(d=>d.id===plan.id&&!d.deletedAt);if(!old)throw new Error('源需求不存在。');G.assertVersion(old,plan.expected);const next=G.copyRecord(old,api.currentUser,api.demandOnly,unifiedProgress,api.uniqueInfluencerPostNumber,compactDeliveryEditing,completionVersions);next.id=plan.copy.id;next.createdAt=plan.copy.createdAt;if(store.demands.some(d=>d.id===next.id))throw new Error('复制的草稿已经创建，不能重复执行。');next.revision=1;M.appendLog(next,'复制需求','复制来源：'+old.id+'；新草稿，对接人为当前用户，制作周期自动计算',api.currentUser.name);store.demands.unshift(next);return next;
      }return G.savePatch(store,plan,api.currentUser,config).record;}
    function enrich(plan,source){try{source??=latest();const before=source.demands.find(d=>d.id===plan.id)||plan.record;
        const from=before&&M.demandProgressStatus(before);perform(source,{...plan,confirmed:true});const after=source.demands.find(d=>d.id===plan.id);
        const influencerSubmit=plan.kind==='submit'&&supportsSupplement(after?.demandType);
        const warning=influencerSubmit&&after.status===M.supplementStatus?'提交后其他人可见；请补充：'+G.requiredIssues(after,config).join('；')
          :plan.kind==='patch'&&G.isDraft(after)?G.requiredIssues(after,config).join('；'):'';
        const description=influencerSubmit?from+' 提交 → '+after.status:plan.description;
        const duplicate=plan.isNew&&after?.spu&&after.channelCategory&&source.demands.some(d=>d.id!==after.id&&!d.deletedAt&&d.spu===after.spu&&api.optionCode('channelCategory',d.channelCategory)===api.optionCode('channelCategory',after.channelCategory)&&d.requestDate===after.requestDate);
        const post=api.uniqueInfluencerPostNumber&&plan.kind==='patch'?M.activeInfluencerPostNumber(after):'';
        const newPost=post&&(plan.isNew||post!==M.activeInfluencerPostNumber(before))?post:'';
        return {...plan,description,error:'',newPost,warning:[warning,after?postWarning(source,after):'',duplicate?'存在相同SPU、渠道及下需时间，请核对是否重复':'',!canSubmitDemand(before)&&plan.kind==='patch'?'将修改已提交需求，请确认执行影响':''].filter(Boolean).join('；')};
      }catch(error){return {...plan,error:error.message,warning:''};}}
    function executePlans(plans,title,excluded=[],{onValidationError,silentSuccess=false}={}){
      let working;try{permission();working=latest();}catch(e){api.toast(e.message,'warning');return false;}
      const completed=[];
      const retry=[...excluded],results=excluded.map(p=>({id:p.id,line:p.line,success:false,skipped:true,error:p.error}));for(const plan of orderedSubmissions(plans,working)){
        // Copy writes to the working store only after the draft and its log are ready.
        const candidate=plan.kind==='copy'?working:M.clone(working);
        try{
          const saved=perform(candidate,{...plan,confirmed:true});
          if(plan.submissionPreview&&JSON.stringify(submissionPreview(saved))!==JSON.stringify(plan.submissionPreview)){
            throw new Error('素材预览已变化，请重新提交并核对最新预览。');
          }
          if(completionVersions&&plan.kind==='submit'&&saved.status==='已完成'&&working.demands.find(d=>d.id===plan.id)?.status!=='已完成')completed.push(saved);
          working=candidate;
          results.push({id:plan.id,line:plan.line,success:true,createdId:plan.copy?.id,status:plan.kind==='submit'&&supportsSupplement(saved.demandType)?saved.status:undefined});
        }catch(e){results.push({id:plan.id,line:plan.line,success:false,error:e.message});retry.push({...plan,error:e.message,fieldIssues:submissionFieldIssues(e)});}
      }
      if(onValidationError&&retry.length){onValidationError(retry);return false;}
      const good=results.filter(r=>r.success);if(good.length){working.gridOperations=working.gridOperations||[];working.gridOperations.unshift({id:M.uid('BULK'),action:title,actor:api.currentUser.name,at:M.now(),results:M.clone(results)});
        try{saveStore(working);}catch(e){status('保存失败：'+(e.name==='QuotaExceededError'?'存储空间不足':e.message)+'；输入已保留',true);api.toast('保存失败，未写入记录。请保留当前内容后重试','warning');return false;}
        good.forEach(r=>{state.pinned.add(r.createdId||r.id);state.pending=state.pending.filter(d=>d.id!==r.id);});
      }
      state.selected.clear();state.active=null;status(silentSuccess?'':'已保存 · 成功 '+good.length+' 条，未执行 / 失败 '+(results.length-good.length)+' 条');rerender();
      if(completed.length){ctx.confirmCompleted(completed);return true;}
      if(silentSuccess)return Boolean(good.length);
      api.openDialog(title+'结果','本次共 '+results.length+' 条','<div class="vg-result"><p>成功 <b>'+good.length+'</b> 条，未执行 <b>'+results.filter(r=>r.skipped).length+'</b> 条，失败 <b>'+results.filter(r=>!r.success&&!r.skipped).length+'</b> 条。</p>'+results.map(r=>'<div class="vg-result-row '+(r.success?'':'is-error')+'"><span>'+h(r.id)+'</span><b>'+h(r.success?(r.status||'成功'):(r.skipped?'未执行：':'')+r.error)+'</b></div>').join('')+(retry.some(p=>p.kind==='patch')?'<button class="button secondary" data-grid-retry-plans>修正未通过的记录</button>':'')+'</div>','关闭',api.closeDialog);
      document.querySelector('[data-grid-retry-plans]')?.addEventListener('click',()=>retryPatchPlans(retry.filter(p=>p.kind==='patch'),title));
      return Boolean(good.length);
    }
    function retryPatchPlans(plans,title){api.openDialog('修正未通过的记录','保留原输入；已成功的记录不会再次创建','<form id="vgRetryForm" class="dialog-wide-content vg-retry-form">'+plans.map((p,i)=>'<section><h3>第 '+(p.line||i+1)+' 行 · '+h(p.id)+'</h3><div class="vg-retry-fields">'+Object.entries(p.patch).map(([field,value])=>'<label>'+h(spec(field)?.label||field)+inputMarkup({...p.record,...record(p.id),[field]:value},field).replace('data-grid-editor','data-retry-index="'+i+'" data-retry-field="'+field+'"')+'</label>').join('')+'</div></section>').join('')+'</form>','重新校验',()=>{const updated=plans.map(p=>({...p,patch:{...p.patch},blocked:''}));document.querySelectorAll('[data-retry-field]').forEach(el=>updated[Number(el.dataset.retryIndex)].patch[el.dataset.retryField]=readEditorValue(el));preview(updated,title);});}
    function orderedSubmissions(plans,source){
      if(completionVersions||!config.compactDeliveryEditing||!plans.every(plan=>plan.kind==='submit'))return plans;
      const demands=new Map(source.demands.map(demand=>[demand.id,demand]));
      const manual=plan=>{
        const demand=demands.get(plan.id)||plan.record;
        return Boolean(demand&&completesOnSubmit(demand.demandType)&&M.compactDeliveryTarget(source,demand,config.versionConfig).manual);
      };
      return [...plans.filter(manual),...plans.filter(plan=>!manual(plan))];
    }
    function submissionPreview(demand){
      const name=demand.status==='已完成'?demand.executionMaterialName||'':'';
      return {
        title:demand.title||'',status:demand.status,
        name,version:demand.version||'',completionDate:demand.completionDate||'',
        namePreview:name?null:api.materialNamingState(demand)
      };
    }
    function submissionFieldIssues(error){
      return error.fieldIssues||(error.field?[{field:error.field,message:error.message}]:[]);
    }
    function setSubmissionFields(id,issues){
      if(issues.length)submissionIssues.set(id,new Map(issues.map(({field,message})=>[field,message])));
    }
    function notifySubmissionIssues(issues){
      const content=issues.map(({id,error})=>id+'  '+error).join('\n');
      api.toast('提交校验未通过\n'+content,'warning vg-submission-toast',9000);
    }
    function showSubmissionIssues(issues){
      issues.forEach(({id,fieldIssues})=>setSubmissionFields(id,fieldIssues));
      rerender();
      const firstIssue=[...root.querySelectorAll('[data-grid-submission-error]')].find(cell=>issues.some(issue=>issue.id===cell.dataset.id));
      firstIssue?.scrollIntoView({block:'nearest',inline:'center'});
      notifySubmissionIssues(issues);
    }
    function submitDemands(plans,title){
      if(!plans.length)return;
      if(!unifiedProgress){preview(plans,title);return;}
      const visualOnly=plans.every(plan=>record(plan.id)?.demandType==='visual-team');
      const markedCount=submissionIssues.size;
      plans.forEach(plan=>submissionIssues.delete(plan.id));
      if(submissionIssues.size!==markedCount)rerender();
      if(completionVersions||visualOnly){
        executePlans(plans,title,[],{onValidationError:showSubmissionIssues,silentSuccess:true});
        return;
      }
      let simulation;
      try{simulation=latest();}catch(error){api.toast(error.message,'warning');return;}
      const previews=new Map(),issues=[];
      for(const plan of orderedSubmissions(plans,simulation)){
        const candidate=M.clone(simulation);
        try{
          const saved=perform(candidate,plan);
          if(completesOnSubmit(saved.demandType))previews.set(plan.id,submissionPreview(saved));
          simulation=candidate;
        }catch(error){issues.push({id:plan.id,error:error.message,fieldIssues:submissionFieldIssues(error)});}
      }
      if(issues.length){showSubmissionIssues(issues);return;}
      const previewPlans=plans.map(plan=>({...plan,submissionPreview:previews.get(plan.id)}));
      const rows=previewPlans.filter(plan=>plan.submissionPreview).map(({id,submissionPreview:row})=>
        '<tr><td><strong>'+h(row.title||'—')+'</strong><small>'+h(id)+'</small></td>'+
        '<td>'+(row.name?'<div class="vd-copyable-material-name"><span>'+h(row.name)+'</span><button type="button" class="table-link vd-copy-material-name" data-grid-copy-submission-name="'+h(id)+'" aria-label="复制素材名称">复制</button></div>':api.namingPreviewMarkup(row.namePreview))+'</td>'+
        '<td>'+h(row.version||'—')+'</td><td>'+h(row.completionDate||'—')+'</td></tr>').join('');
      const supplements=[...previews.values()].filter(row=>row.status===M.supplementStatus).length;
      const subtitle=(plans.length!==previews.size?'将同时提交 '+(plans.length-previews.size)+' 条视觉组制作需求':'共 '+plans.length+' 条需求')+
        (supplements?' · '+supplements+' 条提交后进入待补充':'');
      const dialogTitle=title==='提交需求'?'提交预览':'批量提交预览';
      api.openDialog(dialogTitle,subtitle,'<div class="dialog-wide-content vg-preview vg-submit-preview"><div class="vg-preview-scroll"><table><thead><tr><th scope="col">需求名称/ID</th><th scope="col">素材名称</th><th scope="col">版本</th><th scope="col">完成日期</th></tr></thead><tbody>'+rows+'</tbody></table></div></div>',
        '确认提交'+(plans.length>1?' '+plans.length+' 条':''),()=>executePlans(previewPlans,title,[],{
          onValidationError:issues=>{api.closeDialog();showSubmissionIssues(issues);}
        }));
      document.querySelectorAll('[data-grid-copy-submission-name]').forEach(button=>{
        button.addEventListener('click',()=>ctx.copyMaterialName(previews.get(button.dataset.gridCopySubmissionName).name));
      });
    }
    function preview(plans,title){
      const batchPosts=new Map();
      const checked=plans.map(plan=>{
        const result=enrich(plan);
        if(result.error||!result.newPost)return result;
        const claimant=batchPosts.get(result.newPost);
        if(claimant&&claimant!==result.id)return {...result,error:'本次操作中帖子编号重复，请填写唯一的帖子编号。'};
        batchPosts.set(result.newPost,result.id);
        return result;
      });
      const valid=checked.filter(p=>!p.error),errors=checked.length-valid.length;
      api.openDialog(title+'预览','共 '+checked.length+' 条 · 可操作 '+valid.length+' 条 · 不可操作 '+errors+' 条','<div class="vg-preview"><p>确认后才写入数据；未通过的记录保持原值。</p><div class="vg-preview-scroll"><table><thead><tr><th>行 / 需求ID</th><th>操作内容</th><th>校验结果</th></tr></thead><tbody>'+checked.map((p,i)=>'<tr class="'+(p.error?'is-error':'')+'"><td>'+(p.line||i+1)+'<small>'+h(p.id)+'</small></td><td>'+h(p.description||title)+'</td><td>'+h(p.error||p.warning||'通过')+'</td></tr>').join('')+'</tbody></table></div>'+(checked.every(p=>p.kind==='patch')?'<button class="button secondary" data-grid-back-to-edit>返回修改</button>':'')+(errors?'<div class="vg-preview-actions"><button class="button secondary" data-grid-valid-only '+(!valid.length?'disabled':'')+'>仅'+h(title.replace(/^批量/,''))+'校验通过的 '+valid.length+' 条</button></div>':'')+'</div>',errors?'全部校验通过后可执行':'确认'+title+' '+valid.length+' 条',()=>executePlans(checked,title));
      document.getElementById('dialogConfirm').disabled=errors>0||!checked.length;
      document.querySelector('[data-grid-valid-only]')?.addEventListener('click',()=>executePlans(valid,title,checked.filter(p=>p.error)));
      document.querySelector('[data-grid-back-to-edit]')?.addEventListener('click',()=>retryPatchPlans(checked,title));
    }
    function confirmBatchAction(kind){
      const plans=selectedPlans(kind);if(!plans.length)return;
      if(kind==='copy'&&api.copyQuantity){chooseCopyQuantity(plans);return;}
      const copying=kind==='copy',title=copying?'批量复制':'批量删除';
      const blocked=copying?[]:plans.flatMap(plan=>{
        const demand=record(plan.id);
        const error=demand?G.deleteRecordIssue(ctx.getStore(),demand,api.compactDemandBulkDelete):'记录已失效';
        return error?[{...plan,error}]:[];
      });
      const eligible=plans.filter(plan=>!blocked.some(item=>item.id===plan.id));
      const question='当前页已选 '+plans.length+' 条，确认'+(copying?'复制':'删除')+'？';
      const note=copying?'复制后保存为草稿':'可删除 '+eligible.length+' 条，'+blocked.length+' 条不符合删除条件。已清理文件但仍关联素材记录的需求须保留。';
      api.openDialog(title,'','<div class="vg-count-confirm '+(copying?'':'is-delete')+'"><p class="vg-count-question">'+h(question)+'</p><p class="vg-count-note">'+h(note)+'</p></div>',copying?'确认复制':'确认删除 '+eligible.length+' 条',()=>executePlans(eligible,title,blocked));
      document.getElementById('dialogConfirm').disabled=!eligible.length;
    }
    function chooseCopyQuantity(plans){
      const title='批量复制';
      // Use the smallest possible serialized payload to reject counts that cannot fit in localStorage.
      const draftSize=plans.reduce((size,plan)=>size+JSON.stringify(plan.copy).length,0);
      const storageCapacity=5*1024*1024;
      api.openDialog(title,'已选择 '+plans.length+' 条原记录',`<form class="vg-count-confirm vg-copy-quantity" novalidate>
        <label for="vgCopiesPerRow">每行复制条数</label>
        <input id="vgCopiesPerRow" type="number" min="1" step="1" value="1" required aria-describedby="vgCopyTotal">
        <p id="vgCopyTotal" class="vg-count-note" role="status"></p>
      </form>`,'确认复制',()=>{
        const quantity=updateTotal();
        if(!quantity)return;
        const copies=plans.flatMap(plan=>Array.from({length:quantity},(_,index)=>
          index===0?plan:{...plan,copy:{id:M.uid('VD'),createdAt:plan.copy.createdAt}}));
        executePlans(copies,title);
      });
      const input=document.getElementById('vgCopiesPerRow');
      const total=document.getElementById('vgCopyTotal');
      const confirm=document.getElementById('dialogConfirm');
      function updateTotal(){
        const quantity=input.valueAsNumber;
        const error=!Number.isSafeInteger(quantity)||quantity<1?'请输入大于 0 的整数。'
          :quantity*draftSize>storageCapacity?'所需存储空间超过原型容量，请减少复制条数。':'';
        input.setAttribute('aria-invalid',String(Boolean(error)));
        total.classList.toggle('is-error',Boolean(error));
        total.textContent=error||'预计新增 '+(plans.length*quantity)+' 条草稿';
        confirm.disabled=Boolean(error);
        return error?0:quantity;
      }
      input.addEventListener('input',updateTotal);
      input.form.addEventListener('submit',event=>{event.preventDefault();confirm.click();});
      updateTotal();
      input.focus();
    }
    function chooseNewType(callback){api.openDialog('选择新增需求类型','「全部」显示字段全集；新需求需选择具体制作类型','<label class="vg-type-choice">需求类型<select id="vgChooseType" aria-label="具体需求类型">'+demandTypes.map(t=>'<option value="'+t.value+'">'+h(t.label)+'</option>').join('')+'</select></label>','继续',()=>{const type=document.getElementById('vgChooseType').value;api.closeDialog();callback(type);});}
    let addMenu=null,addAnchor=null;
    function closeAddMenu(){addAnchor?.setAttribute('aria-expanded','false');addAnchor?.removeAttribute('aria-controls');addMenu?.remove();addMenu=null;addAnchor=null;}
    function showAddMenu(anchor){
      if(addAnchor===anchor){closeAddMenu();return;}closeAddMenu();hideHelp();addAnchor=anchor;
      addMenu=document.createElement('div');addMenu.className='vg-add-menu';addMenu.id='vgAddTypeMenu';addMenu.setAttribute('role','menu');addMenu.setAttribute('aria-label','新增需求类型');
      addMenu.innerHTML=demandTypes.map(t=>'<button type="button" role="menuitem" data-grid-new-type="'+t.value+'">'+h(t.label)+'</button>').join('');document.body.append(addMenu);anchor.setAttribute('aria-expanded','true');anchor.setAttribute('aria-controls',addMenu.id);
      const box=anchor.getBoundingClientRect(),rect=addMenu.getBoundingClientRect();addMenu.style.left=Math.max(12,Math.min(box.left,innerWidth-rect.width-12))+'px';addMenu.style.top=(box.bottom+rect.height+6<innerHeight?box.bottom+6:box.top-rect.height-6)+'px';
      addMenu.onclick=e=>{const button=e.target.closest('[data-grid-new-type]');if(button)addRow(button.dataset.gridNewType);};
      addMenu.onkeydown=e=>{const buttons=[...addMenu.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}if(e.key==='Escape'){e.preventDefault();const anchor=addAnchor;closeAddMenu();anchor?.focus();}};
    }
    function addRow(type=api.openTab?demandTypeView():undefined,anchor){
      if(!can())return;if(!demandTypes.some(t=>t.value===type)){showAddMenu(anchor||$('[data-grid-action="add"]'));return;}
      closeAddMenu();if(api.demandOnly&&type!==demandTypeView())state.sort=defaultSort;ctx.setDemandType(type);const d=G.emptyDraft(type,api.currentUser,config);state.pending.unshift(d);state.newRows.unshift(d.id);state.pinned.add(d.id);state.selected.clear();state.range=null;state.active=null;
      state.page=1;rerender();const td=root.querySelector('[data-id="'+d.id+'"][data-field="title"]');td?.scrollIntoView({block:'nearest',inline:'nearest'});if(td)startEdit(td);else if(api.demandOnly)drawer(d.id);
    }
    document.addEventListener('pointerdown',e=>{if(addMenu&&!addMenu.contains(e.target)&&!addAnchor?.contains(e.target))closeAddMenu();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAddMenu();});
    root.addEventListener('scroll',closeAddMenu,true);window.addEventListener('resize',closeAddMenu);
    function openReference(id){
      if(state.active&&!finishEdit())return;
      const d=record(id);if(!d||!G.allowed(d,'reference'))return;
      const snapshot=M.clone(d),expected=G.version(d);state.referenceEditing=true;
      window.VisualDemandReference.open({record:snapshot,readonly:!editable(d,'reference'),enhancedCards:api.visualDemandReferenceCards,onSave:value=>{
        const plan={kind:'patch',id,expected,isNew:!ctx.getStore().demands.some(x=>x.id===id),record:snapshot,patch:{reference:value}};
        const next=latest();perform(next,plan);saveStore(next);state.pending=state.pending.filter(x=>x.id!==id);state.pinned.add(id);status('制作参考已自动保存');refreshRow(id);
        if(document.getElementById('vgDrawer')?.open)drawer(id,'base');
      },onClose:()=>{state.referenceEditing=false;}});
    }
    function inputMarkup(d,f,drawer=false,required=fieldRequired(d,f),name=fieldLabel(d,f)){const s=spec(f),value=d[f]||'',attrs=(drawer?'data-grid-drawer-field="'+f+'" data-id="'+h(d.id)+'"':'data-grid-editor')+' aria-label="'+h(name)+'"'+(required?' aria-required="true"':'');
      if(s.type==='select'){const vals=fieldOptions(f,d);let selected=value;try{selected=G.normalize(f,value,config,d);}catch{}if(selected&&!vals.some(v=>v.value===selected))vals.push({value:selected,label:label(f,selected,d.demandType)+'（原值）'});return '<select '+attrs+'>'+options(vals,selected)+'</select>';}
      if(f==='owner'&&M.usesDemandPostNumber(d,api.demandOnly))return '<input '+attrs+' value="'+h(value)+'" data-post-owner placeholder="请输入帖子编号" autocomplete="off" maxlength="200"><small class="vg-post-warning" role="status" hidden></small>';
      if(s.type==='person')return '<input '+attrs+' value="'+h(value)+'" list="vgPeople" placeholder="搜索平台人员" autocomplete="off" maxlength="200">';
      if(s.type==='reference'&&drawer)return window.VisualDemandReference.control(d,editable(d,f));
      if(['long','reference'].includes(s.type))return '<textarea '+attrs+' rows="4" maxlength="1500">'+h(value)+'</textarea>';
      if(s.type==='url')return '<input '+attrs+' value="'+h(value)+'" type="url" placeholder="https://" maxlength="2048">';
      if(f==='version')return api.materialTableUpdates?window.VisualDemandVersionInput.markup(attrs,value):'<input '+attrs+' value="'+h(value)+'" type="text" maxlength="'+M.demandVersionMaxLength+'" placeholder="例如：'+h(M.defaultDemandVersion)+'">';
      return '<input '+attrs+' value="'+h(value)+'" type="'+(s.type==='date'?'date':'text')+'" maxlength="'+(f==='title'?120:200)+'">';}
    function selectRange(td,extend=false){const p={row:Number(td.dataset.row),col:Number(td.dataset.col)};if(!extend||!state.range)state.range={start:p,end:p};else state.range.end=p;paintRange();}
    function paintRange(){const r=state.range;root.querySelectorAll('[data-grid-cell]').forEach(td=>{const row=Number(td.dataset.row),col=Number(td.dataset.col);td.classList.toggle('vg-selected-cell',!!r&&row>=Math.min(r.start.row,r.end.row)&&row<=Math.max(r.start.row,r.end.row)&&col>=Math.min(r.start.col,r.end.col)&&col<=Math.max(r.start.col,r.end.col));});}
    function startEdit(td){const d=record(td.dataset.id),f=td.dataset.field;if(!d||td.getAttribute('aria-readonly')==='true'||!editable(d,f)){selectRange(td);return;}if(state.active){if(state.active.id===d.id&&state.active.field===f)return;if(!finishEdit())return;td=root.querySelector('[data-id="'+d.id+'"][data-field="'+f+'"]');if(!td)return;}
      if(f==='reference'){openReference(d.id);return;}
      const scroller=$('.vg-scroll');
      if(scroller){
        const bounds=scroller.getBoundingClientRect(),box=td.getBoundingClientRect();
        const actions=api.demandOnly?$('.vg-actions-col'):null;
        const right=actions?Math.min(bounds.right,actions.getBoundingClientRect().left):bounds.right;
        const frozenStatus=unifiedProgress?$('th[data-grid-col="status"]'):null;
        const left=frozenStatus?.getBoundingClientRect().right??bounds.left;
        if(box.left<left)scroller.scrollLeft-=left-box.left+4;
        else if(box.right>right)scroller.scrollLeft+=box.right-right+4;
      }
      const versionField=f==='version'&&compactVersionField(d),value=versionField?ctx.compactVersion(d):d[f];
      const markup=inputMarkup(versionField?{...d,version:value}:d,f);
      selectRange(td);td.classList.add('vg-editing');
      td.innerHTML=versionField?'<div class="vd-version-label vg-version-cell">'+markup+ctx.versionLookupButton()+'</div>':markup;
      const input=td.querySelector('[data-grid-editor]'),original=versionField?readEditorValue(input):String(d[f]||'');
      state.active={id:d.id,field:f,base:G.version(d),record:M.clone(d),original,value:original};
      input.focus();if(input.type!=='date'&&input.tagName!=='SELECT')input.select();status('正在编辑 · '+spec(f).label);}
    function finishEdit(cancel=false){const active=state.active;if(!active)return true;const input=$('[data-grid-editor]');if(input)active.value=readEditorValue(input);if(cancel){state.active=null;status('已取消本次未保存输入');refreshRow(active.id);return true;}
      if(active.field==='completionDate'&&input?.validity.badInput){status('完成日期格式无效，请使用YYYY-MM-DD。',true);return false;}
      if(active.value===active.original){state.active=null;status('已保存');refreshRow(active.id);return true;}
      const d=active.record,plan={kind:'patch',id:d.id,patch:{[active.field]:active.value},expected:active.base,isNew:!ctx.getStore().demands.some(r=>r.id===d.id),record:d,description:spec(active.field).label+'：'+(active.original||'空')+' → '+(active.value||'空')};
      const checked=enrich(plan);if(checked.error){status(checked.error+'；输入已保留，可修正后重试',true);input?.setAttribute('aria-invalid','true');return false;}
      if(!canSubmitDemand(d)&&G.keyFields.includes(active.field)){state.active=null;status('等待确认关键字段变更');refreshRow(active.id);preview([plan],'变更关键字段');return false;}
      try{status('保存中…');const latestStore=latest();perform(latestStore,plan);saveStore(latestStore);state.pending=state.pending.filter(r=>r.id!==d.id);state.pinned.add(d.id);state.active=null;const warning=postWarning(latestStore,latestStore.demands.find(x=>x.id===d.id));status('已自动保存 · '+M.now().slice(11,19)+(warning?' · '+warning:''));if(warning)api.toast(warning,'warning');refreshRow(active.id);return true;}catch(e){status('保存失败：'+e.message+'；输入已保留',true);return false;}
    }
    function move(td,rowDelta,colDelta,editing=false){const target=root.querySelector('[data-grid-cell][data-row="'+(Number(td.dataset.row)+rowDelta)+'"][data-col="'+(Number(td.dataset.col)+colDelta)+'"]');if(target){target.focus();if(editing)startEdit(target);else selectRange(target);}}
    function currentSelected(){return rows().visible.filter(d=>state.selected.has(d.id));}
    function selectedPlans(kind,ids){
      const records=ids?ids.map(record).filter(Boolean):currentSelected();
      return records.map((d,i)=>{
        const plan={kind,id:d.id,expected:G.version(d),line:i+1};
        if(kind==='submit'){
          const isNew=unifiedProgress&&state.pending.some(draft=>draft.id===d.id);
          const source=isNew&&{isNew,record:d};
          if(supportsSupplement(d.demandType)){
            return {...plan,...source,description:'按必填项完成情况更新进度'};
          }
          const needsPostNumber=!completesOnSubmit(d.demandType)&&d.demandType===M.influencerDemandType&&!String(d.owner||'').trim();
          const nextStatus=needsPostNumber?'补充帖子编号后进入待制作':M.submittedDemandStatus(d,unifiedProgress);
          return {...plan,...source,description:'草稿提交 → '+nextStatus};
        }
        if(kind==='copy')return {...plan,copy:G.copyRecord(d,api.currentUser,api.demandOnly,unifiedProgress,api.uniqueInfluencerPostNumber,compactDeliveryEditing,completionVersions),description:'复制其余业务字段为草稿；新需求ID、当前用户对接人、周期自动计算'};
        return {...plan,description:'确认逻辑删除，不级联删除下游记录'};
      });
    }
    function batchEdit(){
      const selected=currentSelected();
      if(!selected.length)return;
      const eligibility=G.batchEligibility(selected,ctx.getStore(),unifiedProgress);
      if(!eligibility.canEdit){api.toast(eligibility.editReason||'仅支持批量修改当前可编辑的需求','warning');return;}
      const type=selected[0].demandType;
      const available=G.batchFields(selected,api.demandOnly,unifiedProgress,config.requireInfluencerAccount,{
        detailFields:typedBatchFields,useDraftMaterial:config.useDraftMaterial,
        uniqueInfluencerPostNumber:typedBatchFields&&api.uniqueInfluencerPostNumber,compactDeliveryEditing,completionVersions
      });
      const patches=Object.fromEntries(available.map(f=>[f.key,{enabled:false,clear:false,required:f.required,value:f.type==='reference'?{text:'',items:[]}:''}]));
      const compactKeys=G.compactFieldKeys(type,unifiedProgress);
      const usesPostLink=type===M.influencerDemandType;
      const groups=(typedBatchFields?[{title:'基础信息',fields:available.map(f=>f.key)}]:
        compactType(type)?[{title:'基础信息',fields:compactKeys}]:
        type==='ad-team'?M.adTeamDemandFormSections:[
          {title:'基础信息',fields:['title','spu','demandDirection','businessChannel','productLevel','demandSource','requestDate','ddl','channelCategory','materialType']},
          {title:'内容与制作要求',fields:['expression','mainSellingPoint','scene','secondarySellingPoint','bodyType','materialCategory','requirements','reference','fbInfo','edmInfo']},
          {title:'协作信息',fields:['requester','priority','owner','remark']}
        ]).map(group=>({...group,fields:group.fields.filter(key=>patches[key]&&(typedBatchFields||key!=='demandDirection'))})).filter(group=>group.fields.length);
      const fieldName=key=>fieldLabel(selected[0],key);
      const batchValues=()=>Object.fromEntries(available.filter(f=>f.type!=='media'&&patches[f.key].enabled&&(patches[f.key].clear||patches[f.key].value))
        .map(f=>[f.key,patches[f.key].clear?'':patches[f.key].value]));
      const effectiveBatchRecord=()=>({...selected[0],...(patches.expression?.enabled&&patches.expression.value?{expression:patches.expression.value}:{})});
      const applyMedia=(d,patch,value)=>{
        const updated={...d,...patch};
        return {...value,url:value.urlMode==='auto'?ctx.executionMaterialAddress(updated,updated.completionDate||M.now().slice(0,10)):value.url};
      };
      function fieldMarkup(key){
        const f=spec(key),p=patches[key],media=f.type==='media';
        let control;
        if(media){
          const help=usesPostLink?'留空时，各条素材使用对应的帖子链接。':'自动生成时，按各条需求的信息分别生成素材URL。';
          const urlField=ctx.materialUrlField('vgBatchMaterialUrl','',help,false,'',!usesPostLink,usesPostLink?'使用帖子链接':undefined);
          control='<fieldset class="vg-batch-media" disabled>'+ctx.materialMedia.markup(urlField)+'</fieldset>';
        }else if(f.type==='reference')control=window.VisualDemandReference.control({reference:p.value.text,referenceItems:p.value.items},true);
        else control=inputMarkup({...effectiveBatchRecord(),[key]:p.value},key,false,p.required,fieldName(key)).replace('data-grid-editor','data-batch-value="'+key+'"');
        const lookup=key==='version'&&compactVersionField(selected[0])?ctx.versionLookupButton():'';
        return '<section class="vg-batch-field '+(['long','reference','media'].includes(f.type)?'wide':'')+'" data-batch-field="'+key+'"><div class="vd-version-label vg-batch-field-heading"><label class="vg-batch-enable"><input type="checkbox" data-batch-enable="'+key+'">'+h(fieldName(key))+(p.required?' '+requiredMark:'')+'</label>'+lookup+'</div><div class="vg-batch-control">'+control+'</div>'+(p.required?'':'<label class="vg-batch-clear"><input type="checkbox" data-batch-clear="'+key+'" disabled>清空字段</label>')+'</section>';
      }
      function collectPatch(){
        const patch={};
        for(const f of available){
          const p=patches[f.key];
          if(!p.enabled||f.type==='media')continue;
          const name=fieldName(f.key);
          if(p.required&&p.clear){api.toast(name+'为必填项，不可清空','warning');return null;}
          const blank=f.type==='reference'?!p.value.text.trim()&&!p.value.items.length:!String(p.value).trim();
          if(!p.clear&&blank){api.toast('请填写'+name+(p.required?'':'，或勾选清空字段'),'warning');return null;}
          patch[f.key]=p.clear?(f.type==='reference'?{text:'',items:[]}: ''):p.value;
        }
        return patch;
      }
      function showErrors(errors){
        const message=body.querySelector('.vg-batch-errors');
        message.innerHTML=errors.map(p=>'<p>第'+p.line+'条 · '+h(p.id)+'：'+h(p.error)+'</p>').join('');
        message.hidden=false;
        message.scrollIntoView({block:'nearest'});
      }
      function saveBatch(patch,material){
        const current=selected.map(d=>record(d.id)).filter(Boolean);
        if(current.length!==selected.length||!G.batchEligibility(current,ctx.getStore(),unifiedProgress).canEdit){api.toast('所选需求已更新，请重新选择后操作','warning');return false;}
        const plans=selected.map((d,i)=>{
          const values=material?{...patch,draftMaterial:applyMedia(d,patch,material)}:patch;
          const describe=(key,value)=>patches[key].clear?'清空':spec(key).type==='reference'?G.referenceSummary({reference:value.text,referenceItems:value.items}):spec(key).type==='media'?value.media.files.length+' 个文件'+(value.url?' · '+value.url:''):value;
          return {kind:'patch',id:d.id,expected:G.version(d),patch:M.clone(values),batchEdit:true,line:i+1,
            description:Object.entries(values).map(([key,value])=>fieldName(key)+' → '+describe(key,value)).join('；')};
        });
        const checked=plans.map(plan=>{
          const value=plan.patch.draftMaterial;
          if(value?.urlMode==='auto'&&!value.url&&!value.media.files.length)
            return {...plan,error:'当前需求无法自动生成素材URL，请补齐制作人或手动填写素材URL。'};
          return enrich(plan);
        }),errors=checked.filter(p=>p.error);
        if(errors.length){showErrors(errors);return false;}
        return executePlans(checked,'批量修改',[],{onValidationError:material?showErrors:undefined});
      }
      api.openDialog('批量修改 · '+demandTypes.find(t=>t.value===type).label,'已选择 '+selected.length+' 条；勾选要修改的字段，未勾选的字段保留原值','<div class="vg-batch-all-fields dialog-wide-content">'+groups.map((group,index)=>'<section class="vg-batch-group"><div class="vg-batch-group-head"><h3>'+h(group.title)+'</h3><label class="vg-batch-select-module"><input type="checkbox" data-batch-module="'+index+'" aria-label="全选'+h(group.title)+'模块">全选模块</label></div><div class="vg-batch-fields">'+group.fields.map(fieldMarkup).join('')+'</div></section>').join('')+'<div class="vg-batch-errors" role="alert" hidden></div></div>','确认修改',()=>{
        if(mediaControl?.busy)return;
        const patch=collectPatch();if(!patch)return;
        const mediaPatch=patches.draftMaterial;
        if(!Object.keys(patch).length&&!mediaPatch?.enabled){api.toast('请至少勾选一个需要修改的字段','warning');return;}
        if(!mediaPatch?.enabled){saveBatch(patch);return;}
        if(mediaPatch.clear){saveBatch(patch,{url:'',urlMode:'manual',media:{mode:'local',files:[],coverId:''}});return;}
        mediaControl.save(value=>{
          if(!value.url&&!value.media.files.length){api.toast('请上传素材、填写素材URL，或勾选清空字段','warning');return false;}
          return saveBatch(patch,value);
        });
      });
      const body=document.getElementById('dialogBody');
      if(patches.version&&compactVersionField(selected[0]))ctx.bindVersionLookup(body.querySelector('.vg-batch-all-fields'),()=>selected.map(d=>deliveryTarget({...d,...batchValues()})));
      const mediaControl=patches.draftMaterial?ctx.materialMedia.connect(body.querySelector('[data-material-input]'),{
        generate:()=>{
          const values=Object.fromEntries(available.filter(f=>f.type!=='media'&&patches[f.key].enabled).map(f=>[f.key,patches[f.key].clear?'':patches[f.key].value]));
          const updated={...selected[0],...values};
          return ctx.executionMaterialAddress(updated,updated.completionDate||M.now().slice(0,10));
        }
      }):null;
      function enableField(key){
        const p=patches[key],field=body.querySelector('[data-batch-field="'+key+'"]');
        field.classList.toggle('is-enabled',p.enabled);
        const clear=field.querySelector('[data-batch-clear]');if(clear)clear.disabled=!p.enabled;
        const media=field.querySelector('.vg-batch-media');
        if(media){media.disabled=!p.enabled||p.clear;return;}
        field.querySelectorAll('.vg-batch-control input,.vg-batch-control select,.vg-batch-control textarea,.vg-batch-control button').forEach(el=>el.disabled=!p.enabled||p.clear);
      }
      let batchPostMode=M.usesDemandPostNumber(effectiveBatchRecord(),api.demandOnly);
      function refreshBatchOwner(){
        if(!patches.owner)return;
        const mode=M.usesDemandPostNumber(effectiveBatchRecord(),api.demandOnly);
        if(mode!==batchPostMode){patches.owner.value='';batchPostMode=mode;}
        body.querySelector('[data-batch-field="owner"] .vg-batch-control').innerHTML=inputMarkup({...effectiveBatchRecord(),owner:patches.owner.value},'owner',false,patches.owner.required).replace('data-grid-editor','data-batch-value="owner"');
        enableField('owner');
      }
      function syncModuleSelections(){groups.forEach((group,index)=>{const selectedCount=group.fields.filter(key=>patches[key].enabled).length,input=body.querySelector('[data-batch-module="'+index+'"]');input.checked=selectedCount===group.fields.length;input.indeterminate=selectedCount>0&&selectedCount<group.fields.length;});}
      available.filter(f=>body.querySelector('[data-batch-field="'+f.key+'"]')).forEach(f=>enableField(f.key));syncModuleSelections();
      body.onchange=e=>{
        if(e.target.hasAttribute('data-batch-module')){const keys=groups[Number(e.target.dataset.batchModule)].fields;keys.forEach(key=>{patches[key].enabled=e.target.checked;body.querySelector('[data-batch-enable="'+key+'"]').checked=e.target.checked;enableField(key);});if(keys.includes('expression'))refreshBatchOwner();}
        if(e.target.dataset.batchEnable){patches[e.target.dataset.batchEnable].enabled=e.target.checked;enableField(e.target.dataset.batchEnable);}
        if(e.target.dataset.batchClear){const key=e.target.dataset.batchClear,p=patches[key];p.clear=!p.required&&e.target.checked;e.target.checked=p.clear;enableField(key);}
        if(e.target.dataset.batchValue)patches[e.target.dataset.batchValue].value=readEditorValue(e.target);
        if(e.target.dataset.batchEnable==='expression'||e.target.dataset.batchValue==='expression')refreshBatchOwner();
        mediaControl?.updateGenerated();
        syncModuleSelections();body.querySelector('.vg-batch-errors').hidden=true;
      };
      body.oninput=e=>{if(e.target.dataset.batchValue)patches[e.target.dataset.batchValue].value=readEditorValue(e.target);if(e.target.dataset.batchValue==='owner'&&e.target.hasAttribute('data-post-owner'))showPostWarning(e.target,effectiveBatchRecord(),e.target.value,selected.length>1&&e.target.value.trim()
          ?'批量应用后多条需求将使用相同帖子编号，仍可保存。':'');};
      body.onclick=e=>{const button=e.target.closest('[data-reference-open]');if(!button||button.disabled)return;const p=patches.reference;window.VisualDemandReference.open({enhancedCards:api.visualDemandReferenceCards,record:{title:'批量修改制作参考',reference:p.value.text,referenceItems:p.value.items},onSave:value=>{p.value=value;body.querySelector('[data-batch-field="reference"] .vg-batch-control').innerHTML=window.VisualDemandReference.control({reference:value.text,referenceItems:value.items},true);enableField('reference');}});};
    }
    function previewPaste(value,startRow=null,startField=null,newType=demandTypeView()){
      let matrix;try{matrix=G.parseClipboard(value);}catch(e){api.toast(e.message,'warning');return;}
      const visible=[...root.querySelectorAll('[data-grid-row]')].map(el=>record(el.dataset.gridRow)).filter(Boolean),cols=columns(),baseRow=startRow===null?visible.length:startRow,startCol=startField?cols.findIndex(c=>c.key===startField):cols.findIndex(c=>c.key==='spu');
      if(baseRow+matrix.length>visible.length){
        if(newType==='all'){chooseNewType(type=>previewPaste(value,startRow,startField,type));return;}
        if(!demandTypes.some(type=>type.value===newType)){api.toast('请选择支持新增需求的类型','warning');return;}
      }
      const plans=matrix.map((values,i)=>{const existing=visible[baseRow+i],d=existing||G.emptyDraft(newType,api.currentUser,config),patch={},notes=[],blocked=[];values.forEach((v,j)=>{const col=cols[startCol+j];if(!col){blocked.push('粘贴超过当前可见字段范围');return;}notes.push(col.label+'：'+(v||'空'));if(col.system||!fieldAllowed(d,col.key))blocked.push(col.label+'只读');else patch[col.key]=v;});
        return {kind:'patch',id:d.id,patch,record:d,isNew:!ctx.getStore().demands.some(r=>r.id===d.id),expected:existing?G.version(existing):undefined,line:i+1,description:(existing?'覆盖已有记录；':'新增草稿；')+notes.join('；'),blocked:blocked.join('；')};});
      // A blocked column remains a row error, even when other mapped cells are valid.
      preview(plans,'批量粘贴');
    }
    function exportGrid(){const selected=currentSelected(),cols=dataColumns(),data=selected.length?selected:rows().all,blob=new Blob([M.toCsv(cols.map(c=>c.label),data.map(d=>cols.map(c=>text(d,c.key))))],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='视觉需求表格_'+M.now().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);api.toast('已导出'+(selected.length?'选中记录':'当前筛选结果')+'，可使用Excel打开');}
    function drawerFieldMarkup(d,f){
      if(f.type==='reference')return '<div class="vg-drawer-reference wide"><span>制作参考</span>'+window.VisualDemandReference.control(d,editable(d,f.key))+'</div>';
      if(f.key==='version'&&completionVersions&&canEditRecord(d))return ctx.versionEditor(ctx.compactVersion(d),'vgDrawerVersion');
      const edit=editable(d,f.key),value=text(d,f.key);
      if(!edit&&f.key==='demandDirection'){
        return '<label><span>'+h(fieldLabel(d,f.key))+'</span><b>'+h(value||'—')+'</b></label>';
      }
      const name='<span>'+h(fieldLabel(d,f.key))+(fieldRequired(d,f.key)?' '+requiredMark:'')+'</span>';
      if(f.key==='version'&&(completionVersions||compactVersionField(d))){
        return '<div class="vg-drawer-version"><div class="vd-version-label">'+name+ctx.versionLookupButton()+'</div>'+
          (edit?inputMarkup({...d,version:ctx.compactVersion(d)},f.key,true):'<b>'+h(value||'—')+'</b>')+'</div>';
      }
      if(f.type==='url'){
        const field=edit?'<label>'+name+inputMarkup(d,f.key,true)+'</label>':'<div class="vg-drawer-field-label">'+name+'</div>';
        return '<div class="vg-drawer-homepage">'+field+'<div data-drawer-homepage>'+homepageLink(value,linkedPageAction)+'</div></div>';
      }
      if(f.key==='influencerAccount'&&!api.influencerAccountNaming){
        return '<div class="vg-drawer-account"><div class="vg-drawer-field-label">'+name+headerHelp(f.key)+'</div>'+
          (edit?inputMarkup(d,f.key,true):'<b>'+h(value)+'</b>')+'</div>';
      }
      return '<label class="'+(f.type==='long'?'wide':'')+'">'+name+(edit?inputMarkup(d,f.key,true):'<b>'+h(['version','remark'].includes(f.key)&&!value?'—':value)+'</b>')+'</label>';
    }
    let hideDrawerHelp=()=>{};
    function drawer(id,tab='base'){
      const d=record(id);if(!d)return;state.drawerId=id;state.drawerTab=tab;
      let dialog=document.getElementById('vgDrawer');if(!dialog){
        dialog=document.createElement('dialog');dialog.id='vgDrawer';dialog.className='vg-drawer';dialog.setAttribute('aria-label','视觉需求详情');document.body.append(dialog);
        if(!api.influencerAccountNaming){
          hideDrawerHelp=window.bindVisualDemandHeaderHelp(dialog,{selector:'[data-grid-help]',id:'vgDrawerFieldTooltip',host:dialog,render:()=>h(influencerAccountHelp.text)});
          dialog.addEventListener('close',hideDrawerHelp);
        }
      }
      hideDrawerHelp();
      const supplement=supportsSupplement(d.demandType),canSubmitHere=supplement&&can()&&canSubmitDemand(d);
      const detailFields=G.orderedDetailFields(d,api.demandOnly,unifiedProgress,compactDeliveryEditing);
      const fields=completionVersions&&d.demandType==='visual-team'?[...detailFields,G.fieldSpec('version')]:detailFields;
      const requiredForDrawer=record=>canSubmitDemand(record)?G.requiredIssues(record,config):[];
      const issueText=issues=>issues.length?'待补充：'+issues.join('；'):'';
      const issues=requiredForDrawer(d);
      const footer=canSubmitHere?'<button class="button primary" data-drawer-submit>提交</button>':G.isDraft(d)||['待制作','制作中'].includes(d.status)?'':'<button class="button secondary" data-drawer-close>关闭</button>'+
          (!completesOnSubmit(d.demandType)&&(d.status==='待分配'||canReexecute(d))?'<button class="button primary" data-drawer-execute>'+(canReexecute(d)?'重新执行':ownerAction(d))+'</button>':'');
      const progressSummary=G.isDraft(d)?(supplement?'草稿 · 提交时检查必填项':completesOnSubmit(d.demandType)?'草稿 · 补齐必填项后提交为已完成':'草稿 · 填写后自动保存，提交后可执行')
        :supplement&&d.status===M.supplementStatus?'待补充 · 补齐必填项后再次提交':(unifiedProgress?'':'已提交 · ')+text(d,'status');
      const weekly=unifiedProgress&&M.weeklyPlanSource(d);
      const weeklySource=weekly
        ?`<section class="vg-weekly-plan" aria-label="周度素材计划来源"><span>来源：周度素材计划</span><span>计划ID：<button type="button" class="table-link" data-drawer-weekly-plan>${h(weekly.id)}</button></span></section>`
        :'';
      const draftMedia=tab==='base'&&ctx.materialMedia&&can()&&fieldAllowed(d,'draftMaterial');
      const usesPostLink=d.demandType===M.influencerDemandType;
      const draftAddress=()=>{const current=record(id)||d;return ctx.executionMaterialAddress(current,current.completionDate||M.now().slice(0,10));};
      const draftMaterial=d.draftMaterial;
      const draftManual=draftMaterial?.urlMode==='manual'&&(!usesPostLink||Boolean(draftMaterial.url));
      const addressHelp=usesPostLink?(draftManual?'已填写素材URL。':'留空时使用帖子链接。'):
        (draftManual?'已手动修改。':'已按规则生成，可手动修改。');
      const draftMaterialMarkup=draftMedia?ctx.materialMedia.markup(ctx.materialUrlField(
        'vdDraftMaterialUrl',draftManual?draftMaterial.url:draftAddress(),addressHelp,false,'',!usesPostLink,usesPostLink?'使用帖子链接':undefined
      ),{hideAddressLabel:true}):'';
      const influencerRemark=tableTools&&usesPostLink?fields.find(field=>field.key==='influencerNotes'):null;
      const baseFields=influencerRemark?fields.filter(field=>field!==influencerRemark):fields;
      const remark=influencerRemark||(tableTools&&fieldAllowed(d,G.demandRemark.key)?G.demandRemark:null);
      const remarkMarkup=tab==='base'&&remark
        ?'<div class="vg-drawer-fields vg-drawer-remark">'+drawerFieldMarkup(d,remark)+'</div>':'';
      dialog.innerHTML='<div class="vg-drawer-head"><div><span>'+h(d.id)+'</span><h2>'+h(d.title||(G.isDraft(d)?'新需求草稿':'未命名需求'))+'</h2><p>'+h(progressSummary)+'</p></div><button class="dialog-close" data-drawer-close aria-label="关闭详情">×</button></div><div class="vg-drawer-tabs">'+[['base','基础信息'],['materials','交付素材'],['history','变更记录']].map(([key,title])=>'<button data-drawer-tab="'+key+'" class="'+(tab===key?'active':'')+'">'+title+'</button>').join('')+'</div><div class="vg-drawer-content">'+(tab==='base'?'<div class="vg-drawer-type">需求类型：'+h(text(d,'demandType'))+'（创建后不可修改）</div>'+weeklySource+(supplement?'<p class="vd-alert" data-drawer-required-issues '+(issues.length?'':'hidden')+'>'+h(issueText(issues))+'</p>':issues.length?'<p class="vd-alert">提交前请补充：'+h(issues.join('；'))+'</p>':'')+'<div class="vg-drawer-fields">'+baseFields.map(f=>drawerFieldMarkup(d,f)).join('')+'</div>'+draftMaterialMarkup+remarkMarkup:tab==='materials'?ctx.deliveryMarkup(d):'<div class="vg-history">'+(d.logs||[]).map(log=>'<section><p><b>'+h(log.action)+'</b><span>'+h(log.at)+' · '+h(log.actor)+'</span></p><div>'+h(log.detail||'')+'</div></section>').join('')+(!(d.logs||[]).length?'<p>暂无变更记录</p>':'')+'</div>')+'</div><div class="vg-drawer-status" role="status">已保存的内容在刷新后保留</div>'+(footer?'<div class="vg-drawer-footer">'+footer+'</div>':'');
      if(!document.getElementById('vgPeople')){const list=document.createElement('datalist');list.id='vgPeople';list.innerHTML=api.users.map(u=>'<option value="'+h(u.name)+'">'+h(u.department||'')+'</option>').join('');document.body.append(list);}
      if(!dialog.open)dialog.showModal();
      let viewRecord=M.clone(d);const drawerValues=new Map([...dialog.querySelectorAll('[data-grid-drawer-field]')].map(el=>[el.dataset.gridDrawerField,readEditorValue(el)]));
      if(tab==='base'&&(completionVersions||compactVersionField(d))){
        const content=dialog.querySelector('.vg-drawer-content');
        ctx.bindVersionLookup(content,()=>[deliveryTarget({...viewRecord,...Object.fromEntries(
          [...content.querySelectorAll('[data-grid-drawer-field]')].map(input=>[input.dataset.gridDrawerField,readEditorValue(input)]))})],{showDemandIds:completionVersions});
      }
      let mediaDirty=false,mediaSaveRequested=false;
      const saveDraftMaterial=value=>{
        const isNew=!ctx.getStore().demands.some(record=>record.id===id);
        if(isNew&&!value.url&&!value.media.files.length)return true;
        const next=latest();
        perform(next,{kind:'patch',id,expected:G.version(viewRecord),record:viewRecord,isNew,patch:{draftMaterial:value}});
        saveStore(next);
        state.pending=state.pending.filter(item=>item.id!==id);state.pinned.add(id);
        viewRecord=M.clone(record(id));
        dialog.querySelector('.vg-drawer-status').textContent='素材已自动保存';
        ctx.render();
        return true;
      };
      const mediaControl=draftMedia?ctx.materialMedia.connect(dialog.querySelector('[data-material-input]'),{
        initial:draftMaterial?.media,url:draftMaterial?.url,manual:draftManual,auto:draftMaterial?.urlMode==='auto',generate:draftAddress,
        onChange:async ()=>{
          mediaDirty=true;
          mediaSaveRequested=true;
          if(mediaControl.busy)return;
          while(mediaSaveRequested){
            mediaSaveRequested=false;
            mediaDirty=!(await mediaControl.save(saveDraftMaterial));
          }
        }
      }):null;
      if(tab==='materials')ctx.connectDeliveryFiles(dialog);
      const hasUnsaved=()=>mediaDirty||[...dialog.querySelectorAll('[data-grid-drawer-field]')].some(el=>readEditorValue(el)!==drawerValues.get(el.dataset.gridDrawerField));
      const closeDrawer=()=>{if(hasUnsaved()){dialog.querySelector('.vg-drawer-status').textContent='存在未保存输入，请先修正，或在输入框按Esc取消本次修改。';return false;}dialog.close();return true;};
      dialog.oncancel=e=>{if(hasUnsaved())e.preventDefault();};
      dialog.onclick=e=>{
        if(e.target.closest('[data-drawer-weekly-plan]')){
          if(closeDrawer())api.openWeeklyPlan(weekly.id,weekly.rowId);
          return;
        }
        if(e.target.closest('[data-reference-open]')&&!hasUnsaved())openReference(id);
        if(e.target.closest('[data-drawer-close]'))closeDrawer();
        if(e.target.closest('[data-drawer-submit]')){
          if(closeDrawer())submitDemands(selectedPlans('submit',[id]),'提交需求');
          return;
        }
        const button=e.target.closest('[data-drawer-tab]');
        if(button&&(!hasUnsaved()||closeDrawer()))drawer(id,button.dataset.drawerTab);
        if(e.target.closest('[data-drawer-execute]')&&closeDrawer())ctx.execute(id);
        const copy=e.target.closest('[data-vd-copy-material-name],[data-vd-copy-address]');
        if(copy)navigator.clipboard.writeText(copy.dataset.vdCopyMaterialName||copy.dataset.vdCopyAddress).then(()=>api.toast('已复制')).catch(()=>api.toast('复制失败，请手动复制','warning'));
      };
      let baseline=null;if(dialog._vgFocusIn)dialog.removeEventListener('focusin',dialog._vgFocusIn);dialog._vgFocusIn=e=>{if(e.target.dataset.gridDrawerField)baseline={snapshot:G.version(viewRecord),record:M.clone(viewRecord),field:e.target.dataset.gridDrawerField,value:e.target.value};};dialog.addEventListener('focusin',dialog._vgFocusIn);
      dialog.onchange=e=>{const f=e.target.dataset.gridDrawerField;if(!f)return;const value=readEditorValue(e.target);if(value===drawerValues.get(f))return;const before=baseline?.field===f?baseline:{snapshot:G.version(viewRecord),record:viewRecord};const plan={kind:'patch',id,expected:before.snapshot,record:before.record,isNew:!ctx.getStore().demands.some(x=>x.id===id),patch:{[f]:value},description:fieldLabel(d,f)+' → '+(value||'空')};const checked=enrich(plan),message=dialog.querySelector('.vg-drawer-status');if(checked.error){if(f==='version')e.target.setAttribute('aria-invalid','true');message.textContent=checked.error+'；输入未保存，请修正';message.classList.add('is-error');return;}
        if(!canSubmitDemand(viewRecord)&&G.keyFields.includes(f)){dialog.close();preview([plan],'变更关键字段');return;}
        try{const next=latest();perform(next,plan);saveStore(next);state.pending=state.pending.filter(x=>x.id!==id);state.pinned.add(id);drawerValues.set(f,value);viewRecord=M.clone(record(id));
          const versionInput=dialog.querySelector('[data-grid-drawer-field="version"]');
          if(compactVersionField(viewRecord)&&versionInput&&readEditorValue(versionInput)===drawerValues.get('version')){
            window.VisualDemandVersionInput.write(versionInput,ctx.compactVersion(viewRecord));
            drawerValues.set('version',readEditorValue(versionInput));
          }
          if(f==='version')e.target.removeAttribute('aria-invalid');
          mediaControl?.updateGenerated();if(f==='influencerHomepage')dialog.querySelector('[data-drawer-homepage]').innerHTML=homepageLink(viewRecord[f],linkedPageAction);const issueNote=dialog.querySelector('[data-drawer-required-issues]');if(issueNote){const remaining=requiredForDrawer(viewRecord);issueNote.textContent=issueText(remaining);issueNote.hidden=!remaining.length;}dialog.querySelector('.vg-drawer-head h2').textContent=viewRecord.title||'';message.textContent='已自动保存 · '+M.now().slice(11,19)+(postWarning(next,viewRecord)?' · '+postWarning(next,viewRecord):'');message.classList.remove('is-error');baseline=null;ctx.render();if(f==='expression')drawer(id,'base');}catch(error){message.textContent='保存失败：'+error.message+'；输入已保留';message.classList.add('is-error');}
      };
      dialog.oninput=e=>{
        if(e.target.dataset.gridDrawerField==='owner'&&e.target.hasAttribute('data-post-owner'))showPostWarning(e.target,record(id),e.target.value);
      };
      if(dialog._vgFocusOut)dialog.removeEventListener('focusout',dialog._vgFocusOut);dialog._vgFocusOut=e=>{const input=e.target,field=input.dataset.gridDrawerField;if(field&&dialog.open&&readEditorValue(input)!==drawerValues.get(field))queueMicrotask(()=>{if(dialog.open&&input.isConnected&&readEditorValue(input)!==drawerValues.get(field))dialog.onchange?.({target:input});});};dialog.addEventListener('focusout',dialog._vgFocusOut);
      dialog.onkeydown=e=>{if(e.key==='Escape'&&e.target.matches('[data-grid-drawer-field]')&&baseline){e.preventDefault();window.VisualDemandVersionInput.write(e.target,drawerValues.get(e.target.dataset.gridDrawerField)||'');e.target.removeAttribute('aria-invalid');const status=dialog.querySelector('.vg-drawer-status');status.textContent='已取消当前未保存输入';status.classList.remove('is-error');}};
    }
    const hideHelp=window.bindVisualDemandHeaderHelp(root,{
      selector:'[data-grid-help]',id:'vgHeaderTooltip',
      render(button){
        const key=button.dataset.gridHelp;
        const help=key==='status'&&completesOnSubmit(demandTypeView())
          ?(supportsSupplement(demandTypeView())?influencerProgressHelp:compactProgressHelp):helpContent[key];
        return help?.text?h(help.text):help?'<strong>'+h(help.title)+'</strong><dl>'+help.rows.map(([name,description])=>'<div><dt>'+h(name)+'</dt><dd>'+h(description)+'</dd></div>').join('')+'</dl>':'';
      }
    });
    root.addEventListener('click',e=>{
      if(!state.active||!e.target.closest('button,select')||e.target.closest('.vg-cell,[data-grid-action="retry"],[data-grid-action="refresh"]'))return;
      if(finishEdit())return;
      e.preventDefault();e.stopImmediatePropagation();
      if(unifiedProgress&&state.active&&e.target.closest('[data-grid-submit],[data-grid-action="submit"]')){
        const editor=$('[data-grid-editor]');
        editor?.setAttribute('aria-invalid','true');
        editor?.closest('[data-grid-cell]')?.setAttribute('data-grid-submission-error','');
        notifySubmissionIssues([{id:state.active.id,error:state.status}]);
      }
    },true);
    root.addEventListener('submit',e=>{if(state.active&&!finishEdit()){e.preventDefault();e.stopImmediatePropagation();}},true);
    root.addEventListener('click',e=>{
      const button=e.target.closest('button');if(button?.disabled)return;const action=button?.dataset.gridAction;
      if(action==='fullscreen'){setFullscreen(!state.fullscreen);return;}
      if(action==='select-above'){
        unselectedRowsAbove(rows().visible).forEach(id=>state.selected.add(id));
        rerender();
        $('[data-grid-action="clear"]')?.focus({preventScroll:true});
        return;
      }
      if(action==='clear'){
        state.selected.clear();
        rerender();
        if(tableTools)$('#vgSelectAll')?.focus({preventScroll:true});
        return;
      }
      const sortField=button?.dataset.gridSort;
      if(sortField){
        state.sort=sortField+(state.sort===sortField+'-desc'?'-asc':'-desc');
        state.page=1;state.newRows=[];state.selected.clear();state.range=null;rerender();
        $('[data-grid-sort="'+sortField+'"]')?.focus({preventScroll:true});return;
      }
      if(action==='add')addRow(undefined,button);if(action==='export')exportGrid();if(action==='batch-edit')batchEdit();
      if(action==='batch-assign')ctx.batchAssign(currentSelected());
      if(action==='batch-execute')ctx.batchExecute(currentSelected());
      if(action==='partnership-logs')ctx.openPartnershipLogs?.();
      if(action==='file-import')openFileImport();
      if(action==='copy'||action==='delete')confirmBatchAction(action);
      if(action==='submit'){const eligibility=G.batchEligibility(currentSelected(),ctx.getStore(),unifiedProgress);if(!eligibility.canSubmit){api.toast(eligibility.submitReason||'请先填写并保存新增的需求。','warning');return;}submitDemands(selectedPlans(action),'批量提交');}
      if(action==='retry')finishEdit();if(action==='refresh')api.openDialog('读取最新数据','未保存的当前输入将放弃','<p>确认读取其他页面已保存的最新记录？</p>','读取最新',()=>{try{ctx.replaceStore(latest());state.active=null;status('已读取最新记录');rerender();api.closeDialog();}catch(error){api.toast(error.message,'warning');}});
      if(button?.dataset.gridReference)openReference(button.dataset.gridReference);
      if(button?.dataset.gridDetail)drawer(button.dataset.gridDetail);
      if(button?.dataset.gridDeliveryMaterial){if(!state.active||finishEdit())ctx.openDeliveryMaterial(button.dataset.gridDeliveryMaterial);return;}
      if(button?.dataset.gridSubmit)submitDemands(selectedPlans('submit',[button.dataset.gridSubmit]),'提交需求');
      if(button?.dataset.gridExecute)ctx.execute(button.dataset.gridExecute);
      if(button?.dataset.gridAiProduction)api.openAiProduction?.(button.dataset.gridAiProduction);
      if(button?.dataset.gridPage){state.page=Number(button.dataset.gridPage);state.selected.clear();state.range=null;state.pending=state.pending.filter(d=>!!Object.keys(d).find(k=>G.fields.some(f=>f.key===k)&&d[k]));rerender();}
      const td=e.target.closest('[data-grid-cell]');if(td&&!e.target.closest('a,button,input,select,textarea')){if(state.drag){state.drag=false;return;}if(e.shiftKey){selectRange(td,true);return;}startEdit(td);}
    });
    if(compactDeliveryEditing&&!completionVersions){
      const closeVersionLookup=ctx.bindVersionLookup(root,button=>{
        const cell=button.closest('[data-grid-cell]');
        const demand=cell&&record(cell.dataset.id);
        return demand?[deliveryTarget(demand)]:[];
      });
      root.addEventListener('pointerdown',e=>{
        if(e.target.closest('.vg-editing [data-vd-related-versions]'))e.preventDefault();
      });
      root.addEventListener('input',e=>{if(e.target.matches('[data-grid-editor]'))closeVersionLookup();});
    }
    root.addEventListener('change',e=>{
      const el=e.target;
      if(el.matches('[data-grid-column],[data-grid-columns-all]')){changeColumns(el);return;}
      if(el.id==='vgSort'){state.sort=el.value;state.newRows=[];state.selected.clear();state.range=null;rerender();}
      if(el.id==='vgPageSize'){state.size=Number(el.value);state.page=1;state.selected.clear();state.range=null;rerender();}
      if(el.id==='vgSelectAll'){rows().visible.forEach(d=>el.checked?state.selected.add(d.id):state.selected.delete(d.id));rerender();if(tableTools)$('#vgSelectAll')?.focus({preventScroll:true});}
      if(el.dataset.gridCheck){
        const id=el.dataset.gridCheck;
        el.checked?state.selected.add(id):state.selected.delete(id);
        rerender();
        if(tableTools)$('[data-grid-check="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
      }
      if(el.matches('[data-grid-editor]')&&state.active){state.active.value=readEditorValue(el);finishEdit();}
    });
    root.addEventListener('focusout',e=>{if(e.target.matches('[data-grid-editor]')&&state.active){state.active.value=readEditorValue(e.target);queueMicrotask(()=>{if(state.active&&!root.querySelector('[data-grid-editor]:focus'))finishEdit();});}});
    function showPostWarning(input,d,value,extra=''){
      const warning=postWarning(ctx.getStore(),{...d,owner:value})||extra,note=input.parentElement.querySelector('.vg-post-warning');
      if(note){note.textContent=warning;note.hidden=!warning;}
      input.setAttribute('aria-description',warning);
      if(api.uniqueInfluencerPostNumber&&d.demandType===M.influencerDemandType)input.setAttribute('aria-invalid',String(Boolean(warning)));
      return warning;
    }
    root.addEventListener('input',e=>{if(e.target.matches('[data-grid-editor]')&&state.active){state.active.value=readEditorValue(e.target);const warning=e.target.hasAttribute('data-post-owner')?showPostWarning(e.target,record(state.active.id),e.target.value):'';status(warning||'正在编辑 · 离开单元格后自动保存');}});
    root.addEventListener('keydown',e=>{
      const td=e.target.closest('[data-grid-cell]');if(!td||e.target.closest('a,[data-grid-check],[data-vd-related-versions]'))return;
      if(e.target.matches('[data-grid-editor]')){
        if(e.key==='Escape'){e.preventDefault();finishEdit(true);return;}
        if(e.key==='Enter'&&!e.shiftKey&&(td.dataset.field!=='influencerNotes'||e.ctrlKey||e.metaKey)){e.preventDefault();const pos={id:td.dataset.id,field:td.dataset.field};if(finishEdit())root.querySelector('[data-id="'+pos.id+'"][data-field="'+pos.field+'"]')?.focus();return;}
        if(e.key==='Tab'){e.preventDefault();const pos={row:Number(td.dataset.row),col:Number(td.dataset.col)};if(finishEdit()){const cols=columns(),nextCol=pos.col+(e.shiftKey?-1:1),nextRow=nextCol>=cols.length?pos.row+1:nextCol<0?pos.row-1:pos.row;const target=root.querySelector('[data-grid-cell][data-row="'+nextRow+'"][data-col="'+((nextCol+cols.length)%cols.length)+'"]');target?.focus();if(target)startEdit(target);}return;}
      }else{
        if(e.key==='Enter'){e.preventDefault();startEdit(td);}
        const shifts={ArrowDown:[1,0],ArrowUp:[-1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};if(shifts[e.key]){e.preventDefault();move(td,...shifts[e.key]);}
        if(['Delete','Backspace'].includes(e.key)&&td.getAttribute('aria-readonly')!=='true'&&editable(record(td.dataset.id),td.dataset.field)){e.preventDefault();startEdit(td);const input=$('[data-grid-editor]');if(input&&state.active){input.value='';state.active.value='';finishEdit();}}
      }
    });
    root.addEventListener('paste',e=>{const td=e.target.closest('[data-grid-cell]');if(!td||e.target.matches('[data-grid-check]'))return;const value=e.clipboardData?.getData('text/plain');if(value===undefined)return;if(e.target.tagName==='TEXTAREA'&&!value.includes('\t'))return;
      let matrix;try{matrix=G.parseClipboard(value);}catch(error){e.preventDefault();api.toast(error.message,'warning');return;}
      if(matrix.length===1&&matrix[0].length===1){if(e.target.matches('[data-grid-editor]'))return;e.preventDefault();const d=record(td.dataset.id);if(td.getAttribute('aria-readonly')==='true'||!editable(d,td.dataset.field)){api.toast('该字段只读，不能粘贴覆盖','warning');return;}if(td.dataset.field==='reference'){previewPaste(value,Number(td.dataset.row),td.dataset.field);return;}
        let pasted=matrix[0][0];
        if(td.dataset.field==='version'&&api.materialTableUpdates){
          try{pasted=M.validateDemandVersion(pasted,true);}catch(error){api.toast(error.message,'warning');return;}
        }
        if(td.dataset.field==='completionDate'){
          try{pasted=G.normalize('completionDate',pasted,config,d);}catch(error){api.toast(error.message,'warning');return;}
        }
        startEdit(td);const input=$('[data-grid-editor]');
        if(input){window.VisualDemandVersionInput.write(input,pasted);state.active.value=readEditorValue(input);finishEdit();}return;}
      e.preventDefault();state.active=null;rerender();previewPaste(value,Number(td.dataset.row),td.dataset.field);
    });
    root.addEventListener('copy',e=>{if(e.target.matches('input,textarea'))return;const td=e.target.closest('[data-grid-cell]');if(!td)return;const range=state.range||{start:{row:Number(td.dataset.row),col:Number(td.dataset.col)},end:{row:Number(td.dataset.row),col:Number(td.dataset.col)}};const data=rows().visible,cols=columns(),out=[];for(let i=Math.min(range.start.row,range.end.row);i<=Math.max(range.start.row,range.end.row);i++)out.push(cols.slice(Math.min(range.start.col,range.end.col),Math.max(range.start.col,range.end.col)+1).map(c=>{const value=text(data[i],c.key);return /[\t\r\n"]/.test(value)?'"'+value.replaceAll('"','""')+'"':value;}).join('\t'));e.preventDefault();e.clipboardData.setData('text/plain',out.join('\n'));});
    root.addEventListener('pointerdown',e=>{const td=e.target.closest('[data-grid-cell]');if(td&&!e.target.closest('a,input,select,textarea,button')){state.anchor=td;state.drag=false;}});
    root.addEventListener('pointerover',e=>{const td=e.target.closest('[data-grid-cell]');if(e.buttons===1&&state.anchor&&td&&td!==state.anchor&&!state.active){if(!state.drag)selectRange(state.anchor);state.drag=true;selectRange(td,true);}});
    if(!document.getElementById('vgPeople')){const list=document.createElement('datalist');list.id='vgPeople';list.innerHTML=api.users.map(u=>'<option value="'+h(u.name)+'">'+h(u.department||'')+'</option>').join('');document.body.append(list);}
    window.addEventListener('beforeunload',e=>{if(state.active&&state.active.value!==state.active.original){e.preventDefault();e.returnValue='';}});
    const columnOrder=()=>columnOptions(customColumns?columnLayout():null).map(column=>column.key);
    return {markup,addRow,drawer,exportGrid,finishEdit,normalizeColumnLayout,columnOrder,isEditing:()=>!!state.active||!!state.referenceEditing,onExternal:()=>status('记录已在其他页面更新；保存时将再次校验版本',true),clearSelection:({resetPage=false,resetSort=false}={})=>{state.selected.clear();state.range=null;state.pinned.clear();state.newRows=[];if(resetPage)state.page=1;if(resetSort)state.sort=defaultSort;},config};
  };
})();

})();