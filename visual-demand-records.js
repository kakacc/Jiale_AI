(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';
  window.createVisualDemandRecords = function (api) {
    const M=window.VisualDemandRecordsModel, h=api.escapeHtml, root=document.getElementById('visualDemandRecords');
    const media=api.materialUpload?window.VisualDemandMedia:null;
    const namingRules=api.materialUpload?window.VisualDemandNamingRules:null;
    const metaBackfill=api.metaAdIdBackfill?window.VisualDemandMetaBackfill:null;
    const partnershipImport=api.partnershipPostImport?window.VisualDemandPartnershipImport:null;
    const materialAdCounts=Boolean(api.materialAdCounts);
    const tableUpdates=Boolean(api.materialTableUpdates);
    const completionVersions=Boolean(api.completionVersions);
    const followsColumnOrder=type=>tableUpdates&&type==='visual-team';
    const tableTools=window.VisualDemandTableTools;
    const versionInput=window.VisualDemandVersionInput;
    let recordFullscreen=false;
    const materialAdCountLabel='投放广告数';
    const materialCleanupTimeLabel='素材清理时间';
    const landingPageSourceHelp='数据来源为Shopify的登陆页面路径（landing_page_path）';
    const materialTableHelp={
      ads:'<span class="vd-material-ad-count-help">根据 <strong>广告命名</strong> 菜单中的投放平台对应的广告ID去重计数</span>',
      cleanup:'到达素材清理时间后，素材将被清理，请提前将素材下载至本地保存，以免遗失无法找回'
    };
    const hideMaterialTableHelp=media||materialAdCounts?window.bindVisualDemandHeaderHelp(root,{
      selector:'[data-vd-material-help]',id:'vdMaterialTableTooltip',hoverCell:true,showOnClick:false,
      tooltipClass:'vd-material-table-tooltip',
      render:anchor=>anchor.dataset.vdMaterialAds?h(anchor.dataset.vdMaterialHelp):materialTableHelp[anchor.dataset.vdMaterialHelp]
    }):null;
    if(api.searchableLandingPage)window.bindVisualDemandHeaderHelp(document.getElementById('mainDialog'),{
      selector:'[data-vd-landing-help]',id:'vdLandingPageSourceTooltip',topLayer:true,
      tooltipClass:'vd-landing-help-tooltip',
      render:()=>h(landingPageSourceHelp)
    });
    const metaAdIdLabel=metaBackfill?'Meta Ads 广告ID':'广告ID';
    const ruleIcon=key=>namingRules?.icon(key)||'';
    const hideNamingRule=namingRules?.bind(document);
    function listMaterialRule() {
      const types=M.filterValues(materialFilters.demandType);
      if(!types.length)return 'material-all';
      const keys=new Set(types.map(namingRules.materialKey));
      return keys.size===1?[...keys][0]:'material-all';
    }
    const storageKey=api.storageKey||((key,scope)=>scope?`${key}:${scope}`:key);
    const KEY=storageKey('ai-visual-demand-business-records-v1');
    const tabs=[['list','视觉需求'],['materials','素材'],['ads','广告命名']];
    const $=selector=>document.querySelector(selector);
    const unifiedProgress=Boolean(api.openTab);
    const completesOnSubmit=type=>M.completesOnSubmit(type,unifiedProgress);
    const progressFilterStatuses=type=>M.supportsSupplement(type,unifiedProgress)?['草稿',M.supplementStatus,'已完成']
      :completesOnSubmit(type)?['草稿','已完成']:unifiedProgress?M.draftProgressStatuses:M.statuses;
    const demandTypeTabs=api.demandOnly?M.currentDemandTypes:[];
    const defaultDemandType=demandTypeTabs[0]?.value;
    let demandTypeTab=defaultDemandType;
    const actor=api.currentUser.name;
    const materialSelection=new Set();
    const adSelection=new Set();
    const materialDeleteHint='仅支持批量删除未创建过广告命名的素材，请先取消勾选广告命名数>0的素材';
    const googleAdMultiFields=Object.entries(M.googleAdvertisingMultiFilters);
    const googleDateLabel=api.demandOnly?'广告上线日期':'广告创建时间';
    const namingConfig=()=>({users:api.users.map(u=>u.name),pageValues:api.adOptions('adPage').map(o=>o.value),sourceValues:api.adOptions('adMaterialSource').map(o=>o.value),landingPageValues:api.searchableLandingPage?landingPageOptions():undefined,googleOptions:Object.fromEntries(googleAdMultiFields.map(([key])=>[key,api.adOptions(key).map(o=>o.value)])),googleDateLabel,producerInitials:api.producerInitials,categoryCode:value=>api.optionCode('materialCategory',value),numericVersions:tableUpdates,omitAdvertisingUrl:tableUpdates});
    function readLatestBusiness(){const saved=localStorage.getItem(KEY);if(!saved)throw new Error('记录已更新，请刷新后重试。');const next=JSON.parse(saved);if(next.version!==1||!['demands','materials','namings','batches'].every(k=>Array.isArray(next[k])))throw new Error('记录无法读取，请刷新后重试。');if(unifiedProgress)M.normalizeProgressStore(next,true,completionVersions);return next;}
    const can=code=>api.currentUser.isOrgAdmin||api.currentUser.permissions?.includes(code);
    const guard=code=>{if(can(code))return true;api.toast('当前账号没有此操作权限','warning');return false;};
    const options=(values,selected='',empty='全部')=>(empty===null?'':'<option value="">'+h(empty)+'</option>')+values.map(v=>{const value=typeof v==='object'?v.value:v,label=typeof v==='object'?v.label:v;return '<option value="'+h(value)+'" '+(value===selected?'selected':'')+'>'+h(label)+'</option>';}).join('');
    const namingState=(d,values={})=>api.materialNamingState(d,values);
    function materialNaming(m,d={},values={}) {
      d=d||{};
      if(api.influencerAccountNaming&&d.demandType===M.influencerDemandType&&m.name&&!Object.keys(values).length)return {name:m.name,missing:[]};
      const version=completionVersions&&d.status!=='已完成'?'':M.materialVersion(m,d);
      return namingState({...d,...m},{owner:m.deliveredBy||d.owner,completionDate:m.deliveredAt||d.completionDate,version,materialType:m.type||m.materialType||d.materialType,...values});
    }
    const versionConfig=api.materialVersionIncrement?{naming:namingState,materialNaming,numericVersions:tableUpdates,completionVersions}:null;
    let versionPreviewEntries;
    function materialName(m,d) {return materialNaming(m,d).name||(!d?m.name:'')||'待补全命名信息';}
    function namingField(state,id,demandType) {
      const output='<output id="'+id+'" class="naming-preview-field" data-runtime-copy>'+api.namingPreviewMarkup(state)+'</output>';
      if(!api.demandOnly)return '<label class="vd-form-full vd-material-name">素材名称'+output+'</label>';
      return '<div class="vd-form-full vd-material-name vd-execution-material-name"><div class="vd-execution-name-heading"><span class="vd-rule-label"><label for="'+id+'">素材名称</label>'+(demandType&&namingRules?ruleIcon(namingRules.materialKey(demandType)):'')+'</span><button type="button" class="table-link vd-copy-material-name" data-vd-copy-execution-name aria-label="复制素材名称" '+(state.name?'':'disabled')+'>复制</button></div>'+output+'</div>';
    }
    function materialAddressMarkup(value,empty='—') {
      const url=M.safeUrl(value);
      if(url)return '<a class="table-link" href="'+h(url)+'" target="_blank" rel="noopener noreferrer">查看素材 ↗</a>';
      if(M.isUncPath(value))return '<a class="table-link vd-share-path" href="'+h(M.materialLinkTarget(value))+'" target="_blank" rel="noopener noreferrer">'+h(value)+' ↗</a> <button type="button" class="table-link vd-copy-address" data-vd-copy-address="'+h(value)+'">复制地址</button>';
      return '<span class="vd-optional">'+h(empty)+'</span>';
    }
    function materialTableAddressMarkup(value) {
      const target=M.materialLinkTarget(value);
      if(!target)return '<span class="vd-optional">'+(media?'—':'URL 待补充')+'</span>';
      return '<div class="vd-material-address-actions"><a class="table-link" href="'+h(target)+'" target="_blank" rel="noopener noreferrer">点击跳转</a><button type="button" class="table-link" data-vd-copy-address="'+h(value)+'">复制地址</button></div>';
    }
    function materialEditMode(material,namingCount) {
      if(namingCount>0){
        if(api.lockNamedMaterialUrl)return null;
        if(api.demandOnly)return tableUpdates&&!material.url?'url':null;
      }
      return api.demandOnly?'details':'url';
    }
    function materialEditButton(material,namingCount) {
      const mode=materialEditMode(material,namingCount);
      if(!mode)return '';
      const label=mode==='details'?'编辑':api.demandOnly?'补录URL':'编辑URL';
      return '<button class="table-link" data-vd-material-edit="'+h(material.id)+'" '+(!can('demand:delivery:manage')?'disabled':'')+'>'+label+'</button>';
    }
    function materialFilesCell(record,namingCount) {
      const files=media.mediaFiles(record.media);
      if(!files.length){
        if(namingCount>0||M.materialUploadExpired(record))return '<span class="vd-optional">—</span>';
        const allowed=can('demand:delivery:manage');
        return '<button type="button" class="vd-material-upload-empty" data-vd-material-upload="'+h(record.id)+'" '+
          (allowed?'':'disabled title="当前账号没有上传权限"')+'>+ 点击上传</button>';
      }
      const label=files.every(file=>file.cleanedAt)?'查看文件信息':'查看 '+files.length+' 个文件';
      return '<button type="button" class="table-link vd-material-file-link" data-vd-material-detail="'+h(record.id)+'">'+label+'</button>';
    }
    function materialUrlField(id, value, help, required=false, helpId='', includeRule=false, resetLabel='按规则重新生成') {
      return '<div class="vd-form-full vd-address-field"><label for="'+id+'">素材URL'+(required?' <em class="required-mark">*</em>':'')+'</label>'+
        '<input id="'+id+'" name="url" type="text" aria-label="素材URL" '+(required?'required ':'')+'maxlength="2048" value="'+h(value)+'" placeholder="支持局域网共享路径或 HTTP/HTTPS 链接">'+
        '<div class="vd-address-actions"><small class="vd-type-help" data-material-address-state '+(helpId?'id="'+helpId+'"':'')+'>'+h(help)+'</small>'+
        '<span class="vd-url-rule-action"><button type="button" class="text-button" data-vd-regenerate-address>'+h(resetLabel)+'</button>'+(includeRule?ruleIcon('url'):'')+'</span></div></div>';
    }
    async function copyMaterialName(value) {try{await navigator.clipboard.writeText(value);api.toast('素材名称已复制');}catch{api.toast('复制失败，请选中素材名称手动复制','warning');}}
    async function copyMaterialAddress(value) {try{await navigator.clipboard.writeText(value);api.toast('素材地址已复制');}catch{api.toast('复制失败，请手动选择并复制素材地址','warning');}}
    const badge=status=>'<span class="vd-status vd-status-'+({'待处理':'pending','进行中':'running','已交付':'delivered','已关闭':'closed','已取消':'cancelled','制作中':'running','已完成':'delivered','项目暂停':'paused','待制作':'pending','待分配':'pending'}[status]||'pending')+'">'+h(M.progressLabel(status))+'</span>';
    const label=(field,value,demandType)=>value===null||value===undefined||value===''?'':api.optionLabel(field,value,demandType)||value;
    const typeLabel=value=>(api.demandOnly?demandTypeTabs:M.demandTypes).find(t=>t.value===value)?.label||'待补充';
    function ownerControl(d,value='',required=false){return M.usesDemandPostNumber(d,api.demandOnly)?'<input name="owner" type="text" maxlength="200" value="'+h(value)+'" placeholder="请输入帖子编号" data-post-owner '+(required?'required':'')+'><small class="vd-warning" data-post-warning role="status" hidden></small>':'<select name="owner" '+(required?'required':'')+'>'+options(api.users.map(u=>({value:u.name,label:u.name+' · '+u.department})),value,'请选择制作人')+'</select>';}
    function bindPostWarning(form,d){const input=form?.elements.owner;if(!input||!M.usesDemandPostNumber(d,api.demandOnly))return;const update=()=>{const message=M.postNumberWarning(store,{...d,owner:input.value},api.demandOnly,api.uniqueInfluencerPostNumber),note=form.querySelector('[data-post-warning]');if(note){note.textContent=message;note.hidden=!message;}input.setAttribute('aria-description',message);};input.addEventListener('input',update);update();}
    const userOptions=selected=>options(api.users.map(u=>({value:u.name,label:u.name+' · '+u.department})),selected,null);
    let storageProblem='', filters=M.normalizeDemandFilters({},api.demandOnly), savedFilters=null, filterProblem='', page=1, pageTab='list', filtersExpanded=false, adPage=1, adFilters=M.normalizeAdvertisingFilters({},api.demandOnly), savedAdFilters=null, adFilterProblem='', adPreferenceKey='', materialPage=1, materialFilters=M.normalizeMaterialFilters({},api.demandOnly), savedMaterialFilters=null, materialFilterProblem='', materialPreferenceKey='';
    let grid;
    let materialView='table';
    const fileBrowser=api.materialFileTabs&&media?window.createMaterialFileBrowser({
      root,escapeHtml:h,media,getRows:materialFiltered,nameFor:materialName,
      readStore:()=>M.materialRows(readLatestBusiness()),today:()=>M.now().slice(0,10),toast:api.toast
    }):null;
    let materialFiltersExpanded=false,adFiltersExpanded=false;
    let linkedAdMaterialId='';
    const collapsedFilterClass=expanded=>api.demandOnly&&!expanded?' vd-filter-collapsed':'';
    const filterExpansionLabel=expanded=>expanded?'收起 ⌃':'展开 ⌄';
    const filterExpansionButton=(action,expanded)=>api.demandOnly?'<button class="text-button" type="button" data-vd-action="'+action+'" aria-expanded="'+expanded+'">'+filterExpansionLabel(expanded)+'</button>':'';
    let preferenceKey='';
    let hiddenColumns=[],savedHiddenColumns=[],columnLayout,savedColumnLayout;
    const normalizeHiddenColumns=value=>Array.isArray(value)?M.filterValues(value).filter(key=>key!=='submissionState'&&(!unifiedProgress||key!=='status')):[];
    const demandPreferences=new Map();
    function loadDemandPreferences(type){
      let key='',saved=null,problem='',columns=[],layout;
      try {
        const baseKey=storageKey(M.filterStorageKey(api.currentUser.id));
        key=type?storageKey(M.filterStorageKey(api.currentUser.id),type):baseKey;
        const stored=localStorage.getItem(key)??(type===defaultDemandType&&type?localStorage.getItem(baseKey):null);
        if(stored){
          const preference=JSON.parse(stored);
          const statuses=M.filterValues(preference?.filters?.status);
          const available=progressFilterStatuses(type);
          if(statuses.some(status=>!available.includes(status))){
            const updated=completesOnSubmit(type)?statuses.filter(status=>available.includes(status))
              :statuses.filter(status=>!['待处理','待创建任务'].includes(status)).map(status=>available.includes(status)?status:M.canonicalProgressStatus(status));
            preference.filters.status=api.demandOnly?updated:updated[0]||'';
            problem='旧状态筛选已更新，请核对后保存筛选';
          }
          saved=scopedDemandFilters(M.decodeFilterPreference(api.currentUser.id,JSON.stringify(preference),api.demandOnly,unifiedProgress),type);
          if(api.demandOnly)columns=normalizeHiddenColumns(preference.hiddenColumns);
          if(api.visualDemandColumnLayout)layout=preference.columnLayout;
        }
      } catch(error){problem=error.message||'已保存的筛选条件暂时无法读取。';}
      return {key,saved,problem,applied:saved?{...saved}:M.normalizeDemandFilters({},api.demandOnly),hidden:columns,savedHidden:columns,layout,savedLayout:layout};
    }
    function useDemandPreferences(type){
      const preference=demandPreferences.get(type)||loadDemandPreferences(type);
      ({key:preferenceKey,saved:savedFilters,problem:filterProblem,applied:filters,hidden:hiddenColumns,savedHidden:savedHiddenColumns,layout:columnLayout,savedLayout:savedColumnLayout}=preference);
    }
    function switchDemandType(type){
      if(!api.demandOnly||type===demandTypeTab)return;
      demandPreferences.set(demandTypeTab,{key:preferenceKey,saved:savedFilters,problem:filterProblem,applied:filters,hidden:hiddenColumns,savedHidden:savedHiddenColumns,layout:columnLayout,savedLayout:savedColumnLayout});
      demandTypeTab=type;
      useDemandPreferences(type);
      page=1;grid?.clearSelection({resetPage:true,resetSort:true});
    }
    useDemandPreferences(demandTypeTab);
    try {materialPreferenceKey=storageKey(M.materialFilterStorageKey(api.currentUser.id));const saved=localStorage.getItem(materialPreferenceKey);if(saved){savedMaterialFilters=M.decodeMaterialFilterPreference(api.currentUser.id,saved,api.demandOnly);materialFilters={...savedMaterialFilters};}}
    catch(error){materialFilterProblem=error.message||'已保存的素材筛选条件暂时无法读取。';}
    try {adPreferenceKey=storageKey(M.advertisingFilterStorageKey(api.currentUser.id));const saved=localStorage.getItem(adPreferenceKey);if(saved){savedAdFilters=M.decodeAdvertisingFilterPreference(api.currentUser.id,saved,api.demandOnly);adFilters={...savedAdFilters};}}
    catch(error){adFilterProblem=error.message||'已保存的广告筛选条件暂时无法读取。';}
    function readFilterForm(form) {
      const data=new FormData(form),values=Object.fromEntries(data);
      form.querySelectorAll('[data-vd-filter-key]').forEach(field=>{const key=field.dataset.vdFilterKey;values[key]=data.getAll(key);});
      return values;
    }
    const sameMaterialFilters=(a,b)=>JSON.stringify(M.normalizeMaterialFilters(a,api.demandOnly))===JSON.stringify(M.normalizeMaterialFilters(b,api.demandOnly));
    function materialFilterSaveLabel(value=materialFilters) {return materialFilterProblem||(!savedMaterialFilters?'可保存为下次默认筛选':sameMaterialFilters(value,savedMaterialFilters)?'已保存为此账号的默认筛选':'条件已变更，尚未保存');}
    function applyMaterialFilters(save=false) {
      const form=$('#vdMaterialFilter');if(!form.reportValidity())return;
      try {
        const next=M.validateMaterialFilters(readFilterForm(form),api.demandOnly);
        if(save){if(!materialPreferenceKey)throw new Error('缺少登录人员标识，暂时无法保存筛选。');localStorage.setItem(materialPreferenceKey,M.encodeMaterialFilterPreference(api.currentUser.id,next,api.demandOnly));savedMaterialFilters={...next};materialFilterProblem='';}
        materialFilters=next;materialPage=1;materialSelection.clear();fileBrowser?.reset();render();if(save)api.toast('已保存素材筛选，下次进入将自动应用');
      }catch(error){api.toast(error.name==='QuotaExceededError'?'浏览器存储空间不足，素材筛选未保存。':error.message||'素材筛选保存失败，请稍后重试','warning');}
    }
    function updateMaterialFilterSaveState() {const form=$('#vdMaterialFilter'),state=$('#vdMaterialFilterSaveState');if(form&&state)state.textContent=materialFilterSaveLabel(readFilterForm(form));}
    function normalizeAdFilterOptions(input) {
      const filters=M.normalizeAdvertisingFilters(input,api.demandOnly);
      if(filters.platform===M.GOOGLE_ADS)for(const [key] of googleAdMultiFields){
        filters[key]=M.googleAdFieldValues(filters[key].map(value=>adDimensionValue(key,value))).sort();
      }
      if(api.demandOnly&&filters.platform===M.META_ADS){
        filters.adPage=M.filterValues(filters.adPage.map(value=>adDimensionValue('adPage',value)));
        filters.materialSource=M.filterValues(filters.materialSource.map(value=>adDimensionValue('adMaterialSource',value)));
      }
      return filters;
    }
    const sameAdFilters=(a,b)=>JSON.stringify(normalizeAdFilterOptions(a))===JSON.stringify(normalizeAdFilterOptions(b));
    function adFilterSaveLabel(value=adFilters) {return adFilterProblem||(!savedAdFilters?'可保存为下次默认筛选':sameAdFilters(value,savedAdFilters)?'已保存为此账号的默认筛选':'条件已变更，尚未保存');}
    function applyAdFilters(save=false) {
      const form=$('#vdAdvertisingFilter');if(!form.reportValidity())return;
      try {
        const next=M.validateAdvertisingFilters(readFilterForm(form),api.demandOnly);
        if(save){if(!adPreferenceKey)throw new Error('缺少登录人员标识，暂时无法保存筛选。');localStorage.setItem(adPreferenceKey,M.encodeAdvertisingFilterPreference(api.currentUser.id,next,api.demandOnly));savedAdFilters={...next};adFilterProblem='';}
        if(next.platform!==M.GOOGLE_ADS&&next.materialId!==linkedAdMaterialId)linkedAdMaterialId='';
        adFilters=next;adPage=1;adSelection.clear();render();if(save)api.toast('已保存广告筛选，下次进入将自动应用');
      }catch(error){api.toast(error.name==='QuotaExceededError'?'浏览器存储空间不足，广告筛选未保存。':error.message||'广告筛选保存失败，请稍后重试','warning');}
    }
    function updateAdFilterSaveState() {const form=$('#vdAdvertisingFilter'),state=$('#vdAdFilterSaveState');if(form&&state)state.textContent=adFilterSaveLabel(readFilterForm(form));}
    function demandDimensionFilterValues(field,value,type=demandTypeTab) {
      return M.filterValues(M.filterValues(value).map(option=>api.optionCode(field,option,type)));
    }
    function dimensionFilterOptions(key,type,values) {
      const options=new Map(api.adOptions(key,type).map(option=>[option.value,option]));
      for(const value of values)if(value&&!options.has(value))options.set(value,{value,label:label(key,value,type)});
      return [...options.values()];
    }
    function comparableDemandFilters(input){
      const value=scopedDemandFilters(input);
      for(const field of M.demandDimensionFilters)value[field]=api.demandOnly?demandDimensionFilterValues(field,value[field]):api.optionCode(field,value[field],demandTypeTab);
      return JSON.stringify(value);
    }
    const sameFilters=(a,b)=>comparableDemandFilters(a)===comparableDemandFilters(b);
    function filterSaveLabel(value=filters) {
      const sameVisibility=!api.demandOnly||JSON.stringify([...hiddenColumns].sort())===JSON.stringify([...savedHiddenColumns].sort());
      const sameLayout=!api.visualDemandColumnLayout||JSON.stringify(grid?.normalizeColumnLayout(columnLayout))===JSON.stringify(grid?.normalizeColumnLayout(savedColumnLayout));
      if(filterProblem)return filterProblem;
      if(!sameVisibility||!sameLayout)return '列设置'+(!savedFilters||sameFilters(value,savedFilters)?'':'及筛选条件')+'已变更，尚未保存';
      return !savedFilters?'可保存为下次默认筛选':sameFilters(value,savedFilters)?'已保存为此账号的默认筛选':'条件已变更，尚未保存';
    }
    function setHiddenColumns(value){
      hiddenColumns=normalizeHiddenColumns(value);
      updateFilterSaveState();
    }
    function setColumnLayout(value){
      columnLayout=value;
      if(followsColumnOrder(demandTypeTab)){
        const form=$('#vdFilterForm'),footer=form?.querySelector('.vd-demand-filter-footer');
        if(footer){
          const controls=new Map([...form.querySelectorAll('[data-vd-demand-filter-field]')].map(field=>[field.dataset.vdDemandFilterField,field]));
          orderedDemandFilterFields(demandTypeTab).forEach(([key],index)=>{
            const field=controls.get(key);
            const advanced=index>=5;
            field.hidden=advanced&&!filtersExpanded;
            field.classList.toggle('vd-filter-advanced',advanced);
            footer.before(field);
          });
        }
      }
      updateFilterSaveState();
    }
    function applyFilters(save=false) {
      const form=$('#vdFilterForm');if(!form.reportValidity())return;
      try {
        const next=M.validateDemandFilters(scopedDemandFilters(readFilterForm(form)),api.demandOnly,unifiedProgress);
        if(save){
          if(!preferenceKey)throw new Error('缺少登录人员标识，暂时无法保存筛选。');
          const layout=api.visualDemandColumnLayout?grid.normalizeColumnLayout(columnLayout):undefined;
          localStorage.setItem(preferenceKey,M.encodeFilterPreference(api.currentUser.id,next,api.demandOnly,hiddenColumns,unifiedProgress,layout));
          savedFilters={...next};savedHiddenColumns=[...hiddenColumns];savedColumnLayout=layout;filterProblem='';
        }
        filters=next;page=1;
        grid?.clearSelection({resetPage:api.demandOnly});render();
        if(save)api.toast('已保存筛选，下次进入将自动应用');
        return true;
      }catch(error){api.toast(error.name==='QuotaExceededError'?'浏览器存储空间不足，筛选未保存。':error.message||'筛选保存失败，请稍后重试','warning');}
    }
    function rangeText(start,end) {return start||end?(start||'不限')+' 至 '+(end||'不限'):'请选择日期区间';}
    function rangeMarkup(prefix,name,values=filters) {
      const start=values[prefix+'Start'],end=values[prefix+'End'];
      return '<div class="vd-filter-field"><span>'+name+'</span><details class="vd-date-range" data-range="'+prefix+'"><summary aria-label="'+name+'区间"><span class="vd-range-value '+(!start&&!end?'is-empty':'')+'">'+h(rangeText(start,end))+'</span><span aria-hidden="true">▦</span></summary><div class="vd-range-popover"><div class="vd-range-dates"><label>开始日期<input type="date" name="'+prefix+'Start" value="'+h(start)+'" aria-label="'+name+'开始日期"></label><span>至</span><label>结束日期<input type="date" name="'+prefix+'End" value="'+h(end)+'" aria-label="'+name+'结束日期"></label></div><div class="vd-range-actions"><button type="button" class="text-button" data-vd-range-clear="'+prefix+'">清空</button><button type="button" class="button secondary" data-vd-range-close="'+prefix+'">完成选择</button></div></div></details></div>';
    }
    function seed() {
      const demands=api.seedDemands.map((v,i)=>({...M.clone(v),id:'VD-DEMO-'+String(i+1).padStart(3,'0'),demandType:i===4?'ad-team':'visual-team',status:M.canonicalProgressStatus(v.status,v.owner),executionMethod:i===2?'混合制作':'人工制作',historical:false,linkedTaskIds:[],source:{system:'DEMO'},logs:[{id:M.uid('LOG'),at:v.createdAt,actor:'管理员',action:'创建演示记录',detail:'用于演示一期需求、交付素材及广告命名流程'}]}));
      const materials=[{id:'MAT-DEMO-001',demandId:demands[0]?.id,name:'Modal 四大卖点 · EDM 主图',originalCode:'EDM-MODAL-01',type:'图片',url:'',deliveredBy:'THD',deliveredAt:'2026-09-02',sourceType:'人工制作',remark:'演示记录，文件地址待补充',source:{system:'DEMO'},createdAt:'2026-09-02 18:20:00',createdBy:'管理员'}].filter(v=>v.demandId);
      const namings=materials.length?[{id:'ADN-DEMO-001',materialId:materials[0].id,adName:'DEMO_Modal_Benefits_US_01',platform:'Meta',adAccountId:'',adId:'',createdBy:'张三',createdAt:'2026-09-03 10:00:00',source:{system:'DEMO'},remark:'示意名称，未套用飞书命名公式'}]:[];
      return {version:1,demands,materials,namings,batches:[]};
    }
    function ensureStatusExamples(store){
      let changed=false;const G=window.VisualDemandGridModel,visible=()=>store.demands.filter(d=>G.canViewDemand(d,api.currentUser)),date=M.now().slice(0,10);
      for(const state of ['草稿','待分配','待制作','制作中','已完成','项目暂停']){
        if(visible().some(d=>state==='草稿'?d.submissionState==='draft':d.submissionState!=='draft'&&d.status===state))continue;
        const index=['草稿','待分配','待制作','制作中','已完成','项目暂停'].indexOf(state),id='VD-DEMO-V23-'+String(index).padStart(2,'0');if(store.demands.some(d=>d.id===id))continue;
        const type=!unifiedProgress&&['待制作','项目暂停'].includes(state)?'ad-team':'visual-team',base=M.clone(api.seedDemands[0]||{}),draft=G.emptyDraft(type,api.currentUser);
        const d={...base,...draft,id,title:'示例 · '+state+'需求',submissionState:state==='草稿'?'draft':'submitted',status:state==='草稿'?'':state,owner:state==='待分配'||state==='草稿'?'':['待制作','制作中'].includes(state)?'POST-EXAMPLE-'+index:'THD',expression:state==='待制作'?'IG-UGC':state==='制作中'?'TTS-UGC':'Campaign',requestDate:date,ddl:date,requester:api.currentUser.name,source:{system:'DEMO',exampleRule:'visual-states-v23'},linkedTaskIds:[],logs:[]};
        if(state==='已完成'){const materialId='MAT-DEMO-V23-COMPLETED',url='https://example.com/materials/visual-demand-v23',productionDays=M.productionDays(date,date,api.demandOnly);Object.assign(d,{completionDate:date,version:'V1',executionOwner:d.owner,executionUrl:url,executionUpdatedAt:M.now(),executionMaterialId:materialId,productionDays});store.materials.push({id:materialId,demandId:id,name:d.title,type:'图片',url,deliveredBy:d.owner,deliveredAt:date,version:'V1',productionDays,source:{system:'DEMO'},createdAt:M.now(),createdBy:api.currentUser.name});}
        M.appendLog(d,'创建演示记录','补充'+state+'状态展示；既有需求保留',api.currentUser.name);store.demands.push(d);changed=true;
      }return changed;
    }
    let store;
    try {
      const saved=localStorage.getItem(KEY);
      store=saved?JSON.parse(saved):seed();
      if(!store||store.version!==1||!['demands','materials','namings','batches'].every(k=>Array.isArray(store[k])))throw new Error('记录格式异常');
      if(!saved)localStorage.setItem(KEY,JSON.stringify(store));
    } catch(error) {storageProblem='本地记录暂时无法读取或保存，请保留当前浏览器数据并稍后重试。';store={version:1,demands:[],materials:[],namings:[],batches:[]};}
    try{const progressChanged=M.normalizeProgressStore(store,unifiedProgress,completionVersions),adsChanged=M.normalizeAdvertisingRelations(store),draftsChanged=window.VisualDemandGridModel.normalizeDraftOwnership(store,api.users),samplesChanged=ensureStatusExamples(store);if((progressChanged||adsChanged||draftsChanged||samplesChanged)&&!storageProblem)localStorage.setItem(KEY,JSON.stringify(store));}catch(error){storageProblem='记录更新暂时无法保存，请保留浏览器数据后重试。';}
    store.demands.forEach(d=>{if(!d.demandType&&d.source?.system==='DEMO')d.demandType=d.id==='VD-DEMO-005'?'ad-team':'visual-team';});
    function persistBusiness(next) {
      if(completionVersions)M.normalizeProgressStore(next,unifiedProgress,true);
      const previous=api.wecom||api.uniqueInfluencerPostNumber?readLatestBusiness().demands:null;
      if(api.uniqueInfluencerPostNumber)M.assertUniqueInfluencerPostChanges(previous,next.demands);
      localStorage.setItem(KEY,JSON.stringify(next));
      store=next;
      if(api.wecom)queueMicrotask(()=>api.wecom.previewNotifications(previous,next.demands));
    }
    function commit(action) {
      if(storageProblem){api.toast(storageProblem,'warning');return false;}
      const previous=M.clone(store);
      try {action();persistBusiness(store);return true;}
      catch(error){store=previous;api.toast(error.name==='QuotaExceededError'?'浏览器存储空间不足，请先导出记录后重试。':error.message||'保存失败，请稍后重试','warning');return false;}
    }
    function weeklyDemandRecords(planIds,{fresh=false}={}) {
      const source=fresh?readLatestBusiness():store;
      const ids=new Set(planIds);
      const G=window.VisualDemandGridModel;
      return source.demands.filter(d=>ids.has(d.weeklyPlan?.id)).map(d=>({
        id:d.id, planId:d.weeklyPlan.id, rowId:d.weeklyPlan.rowId, batch:d.weeklyPlan.batch,
        directionKey:d.weeklyPlan.directionKey, direction:d.weeklyPlan.direction, status:M.demandProgressStatus(d), isDraft:G.isDraft(d), deleted:Boolean(d.deletedAt),
        cancelledBy:d.weeklyPlan.cancelledBy, canOpen:G.canViewDemand(d,api.currentUser),
        completed:d.status==='已完成'&&source.materials.some(material=>material.demandId===d.id&&!material.deletedAt)
      }));
    }
    function weeklySpuInventory() {
      const deployed=new Set(store.namings.filter(naming=>!naming.deletedAt&&naming.materialId&&
        (tableUpdates||String(naming.adId??'').trim())).map(naming=>naming.materialId));
      const demands=new Map(store.demands.filter(demand=>!demand.deletedAt&&M.demandProgressStatus(demand)==='已完成').map(demand=>[demand.id,demand]));
      const bySpu=new Map();
      const seen=new Set();
      for(const material of store.materials){
        if(!material.id||material.deletedAt||deployed.has(material.id)||seen.has(material.id))continue;
        const demand=demands.get(material.demandId);
        const direction=demand?.weeklyPlan?.directionKey;
        const spu=String(material.spu||demand?.spu||'').trim().toUpperCase();
        if(!spu||!['copy','creative'].includes(direction))continue;
        if(!bySpu.has(spu))bySpu.set(spu,{inventoryCopy:0,inventoryCreative:0});
        const stock=bySpu.get(spu);
        stock[direction==='copy'?'inventoryCopy':'inventoryCreative']++;
        seen.add(material.id);
      }
      return bySpu;
    }
    function createWeeklyDemandDrafts(plan,entries) {
      const test=plan.kind==='test';
      const allowed=plan.authorId===api.currentUser.id||can('weekly-plan:manage');
      const valid=plan.submittedAt&&plan.batch&&(!plan.kind||['spu','test'].includes(plan.kind))&&entries.every(entry=>
        entry.planId===plan.id&&entry.batch===plan.batch&&entry.authorId===plan.authorId
      );
      if(!unifiedProgress||!allowed||!valid)throw new Error('当前填报无法生成视觉需求草稿。');
      const G=window.VisualDemandGridModel,next=readLatestBusiness();
      const indexed=new Map(next.demands.map(d=>[d.id,d]));
      const failures=[];
      const created=[];
      const mapOption=(field,value)=>api.optionCode(field,value,'visual-team')||value;
      const configuredOption=(field,code,displayLabel)=>{
        const mapped=mapOption(field,code);
        const available=api.adOptions(field,'visual-team');
        return available.find(option=>option.value===mapped)?.value
          ||available.find(option=>option.label===displayLabel)?.value||mapped;
      };
      const materialType=configuredOption('materialType','VID','视频');
      const demandSource=configuredOption('demandSource','MATERIALREQUEST','素材下需');
      for(const entry of entries){
        const existing=indexed.get(entry.id);
        if(existing){
          const origin=existing.weeklyPlan;
          if(origin?.id!==plan.id||origin.batch!==entry.batch||(test&&(origin.rowId!==entry.rowId||origin.directionKey!==entry.directionKey)))
            failures.push(`${entry.spu} ${entry.direction} 第 ${entry.sequence} 条：需求编号冲突。`);
          continue;
        }
        const draft=G.emptyDraft('visual-team',{id:entry.authorId,name:entry.author});
        Object.assign(draft,{
          id:entry.id, title:`${entry.spu} · ${entry.direction} · ${entry.sequence}`,
          spu:entry.spu, priority:entry.priority, materialType,demandSource,
          ...(entry.materialCategory?{materialCategory:mapOption('materialCategory',entry.materialCategory)}:{}),
          ...(entry.demandDirection?{demandDirection:mapOption('demandDirection',entry.demandDirection)}:{}),
          requestDate:entry.requestDate, ddl:entry.ddl, requester:entry.author,
          source:{system:'WEEKLY_PLAN',label:'周度素材计划'},
          weeklyPlan:{id:plan.id,rowId:entry.rowId,batch:entry.batch,direction:entry.direction,directionKey:entry.directionKey,week:entry.planWeek,stage:entry.stage,grade:entry.grade,...(entry.testBatch?{testBatch:entry.testBatch}:{})}
        });
        M.appendLog(draft,'由周度计划生成草稿',`计划 ${plan.id} · ${entry.batch} · ${entry.direction}`,actor);
        created.push(draft);indexed.set(draft.id,draft);
      }
      if(test&&failures.length){
        store=next;
        return {created:0,failures};
      }
      if(created.length){
        next.demands.unshift(...created);
        persistBusiness(next);
      }else store=next;
      return {created:created.length,failures};
    }
    function openWeeklyDemand(id) {
      if(!demand(id))return false;
      switchDemandType('visual-team');openTab('list');grid.drawer(id);
      return true;
    }
    const visibleDemands=()=>store.demands.filter(d=>window.VisualDemandGridModel.canViewDemand(d,api.currentUser));
    const demand=id=>visibleDemands().find(v=>v.id===id);
    const materialsFor=id=>store.materials.filter(v=>v.demandId===id&&!v.deletedAt);
    const deletedDelivery=d=>!materialsFor(d.id).length&&store.materials.some(m=>m.demandId===d.id&&m.deletedAt);
    const incomplete=d=>!completesOnSubmit(d.demandType)&&['已交付','已关闭','已完成'].includes(d.status)&&Boolean(M.completionIssue(store,d));
    const completionWarning=d=>deletedDelivery(d)?'素材已删除':!d.demandType?'需求类型待补充':'素材地址待补充';
    function filtered() {
      const activeFilters=api.demandOnly?{...filters,demandType:demandTypeTab}:filters;
      return visibleDemands().filter(d=>M.demandMatchesFilters(d,activeFilters,(field,value)=>api.optionCode(field,value,demandTypeTab),api.demandOnly,unifiedProgress)).sort((a,b)=>(b.requestDate||'').localeCompare(a.requestDate||'')||(b.createdAt||'').localeCompare(a.createdAt||''));
    }

    function download(name,headers,rows) {
      const blob=new Blob([M.toCsv(headers,rows)],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function demandCycleText(d) {
      const days=api.demandOnly?M.productionDays(d.requestDate,d.completionDate,true):M.demandDeliverySummary(store,d.id)?.productionDays;
      return typeof days==='number'&&days>=0?days+(api.demandOnly?'天':' 天'):api.demandOnly?'':'—';
    }
    function exportDemands() {
      download('视觉需求_'+M.now().slice(0,10)+'.csv',['平台需求ID','需求名称','需求类型','SPU','业务渠道','优先级','需求对接人','制作人','下需时间','DDL','制作周期','进度状态'],filtered().map(d=>[d.id,d.title,typeLabel(d.demandType),d.spu,label('businessChannel',d.businessChannel),d.priority,d.requester,d.owner,d.requestDate,d.ddl,demandCycleText(d),d.status]));
      api.toast('已导出当前筛选范围内的需求记录');
    }
    function demandFilterFields(type){
      const text=(key,title,placeholder='输入'+title)=>[key,title,'text',placeholder];
      const common=[text('demandId','需求ID'),text('title','需求名称'),text('spu',followsColumnOrder(type)?'需求SPU':'SPU')];
      const creative=[['channelCategory','渠道归类'],['materialType','素材格式'],['expression','表达方式'],
        ['mainSellingPoint','主卖点'],['scene','场景']];
      const audits=[['completion','完成日期','range'],['version','版本'],['materialCategory','素材类型'],
        ['created','创建时间','range'],['creator','创建人']];
      if(M.isCompactDemandType(type)){
        const assignee=type===M.influencerDemandType
          ?[text('postNumber','帖子编号'),...(unifiedProgress?[text('influencerAccount','红人账号')]:[])]
          :[['owner','制作人']];
        return [...common,...creative,['materialCategory','素材类型'],...assignee,...(unifiedProgress?[['status','进度状态']]:[]),...audits.filter(([key])=>key!=='materialCategory')];
      }
      return [...common,...(followsColumnOrder(type)?[['demandDirection','需求方向']]:[]),
        ['businessChannel','业务渠道'],['productLevel','产品级别'],['demandSource','需求来源'],
        ['request','下需日期','range'],['ddl','DDL','range'],...creative,['requester','需求对接人'],
        ['priority','优先级'],['status','进度状态'],['owner','制作人'],...audits,
        ...(unifiedProgress&&type==='visual-team'?[text('planId','计划ID')]:[])];
    }
    function orderedDemandFilterFields(type){
      const fields=demandFilterFields(type);
      if(!followsColumnOrder(type)){
        const quick=['demandId','title','spu','expression',M.isCompactDemandType(type)?'channelCategory':'status'];
        return [...quick.map(key=>fields.find(field=>field[0]===key)),...fields.filter(([key])=>!quick.includes(key))];
      }
      const filterKeys={id:'demandId',requestDate:'request',completionDate:'completion',createdAt:'created'};
      const byKey=new Map(fields.map(field=>[field[0],field]));
      const ordered=grid.columnOrder().map(key=>byKey.get(filterKeys[key]||key)).filter(Boolean);
      return [...ordered,...fields.filter(field=>!ordered.includes(field))];
    }
    function scopedDemandFilters(input,type=demandTypeTab){
      if(!type)return M.normalizeDemandFilters(input,api.demandOnly);
      const keys=demandFilterFields(type).flatMap(([key,_title,control])=>control==='range'?[key+'Start',key+'End']:[key]);
      const scoped=M.normalizeDemandFilters(Object.fromEntries(keys.map(key=>[key,input[key]])),api.demandOnly);
      if(unifiedProgress)scoped.status=scoped.status.filter(status=>progressFilterStatuses(type).includes(status));
      return scoped;
    }
    function currentDemandFilterMarkup(){
      const rows=visibleDemands().filter(d=>d.demandType===demandTypeTab);
      function fieldOptions(key,selected){
        if(key==='status')return progressFilterStatuses(demandTypeTab).map(value=>({value,label:M.progressLabel(value)}));
        if(key==='priority')return ['P0','P1','P2'];
        if(M.demandDimensionFilters.includes(key))return dimensionFilterOptions(key,demandTypeTab,
          [...rows.map(d=>api.optionCode(key,d[key],demandTypeTab)),...selected]);
        return [...new Set([...rows.map(d=>key==='creator'?M.demandCreator(d):d[key]),...selected].filter(Boolean))];
      }
      return orderedDemandFilterFields(demandTypeTab).map(([key,title,control,placeholder],index)=>{
        let markup;
        if(control==='range')markup=rangeMarkup(key,title);
        else if(control==='text')markup='<label'+(followsColumnOrder(demandTypeTab)?' class="vd-filter-field"':'')+'>'+title+'<input name="'+key+'" placeholder="'+h(placeholder)+'" maxlength="200" value="'+h(filters[key])+'"></label>';
        else {
          const selected=M.demandDimensionFilters.includes(key)?demandDimensionFilterValues(key,filters[key]):M.filterValues(filters[key]);
          markup=filterDropdownMarkup('vdDemandFilter',key,title,fieldOptions(key,selected),selected);
        }
        const advanced=index>=5;
        if(followsColumnOrder(demandTypeTab))return '<div class="vd-type-filter-field'+(advanced?' vd-filter-advanced':'')+'" data-vd-demand-filter-field="'+key+'" '+(advanced&&!filtersExpanded?'hidden':'')+'>'+markup+'</div>';
        return advanced?'<div class="vd-filter-advanced vd-type-filter-field" '+(filtersExpanded?'':'hidden')+'>'+markup+'</div>':markup;
      }).join('');
    }
    function legacyDemandFilterMarkup(typeDropdown){
      return [['demandId','需求ID','输入需求ID'],['title','需求名称','输入需求名称'],['spu','SPU','输入SPU']].map(([key,name,placeholder])=>'<label>'+name+'<input name="'+key+'" placeholder="'+placeholder+'" maxlength="200" value="'+h(filters[key])+'"></label>').join('')+typeDropdown+'<label>进度状态<select name="status">'+options(M.statuses.map(value=>({value,label:M.progressLabel(value)})),filters.status)+'</select></label><label class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>行状态<select name="submissionState">'+options([{value:'draft',label:'草稿'},{value:'submitted',label:'已提交'}],filters.submissionState)+'</select></label><label class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>优先级<select name="priority">'+options(['P0','P1','P2'],filters.priority)+'</select></label>'+'<div class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>'+rangeMarkup('request','下需日期')+'</div><div class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>'+rangeMarkup('ddl','DDL')+'</div>'+'<label class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>制作人<select name="owner">'+options([...new Set([...api.users.map(u=>u.name),...visibleDemands().map(d=>d.owner).filter(Boolean)])],filters.owner)+'</select></label><label class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>需求对接人<select name="requester">'+options([...new Set([...api.users.map(u=>u.name),...visibleDemands().map(d=>d.requester).filter(Boolean)])],filters.requester)+'</select></label>'+[['productLevel','产品级别'],['channelCategory','渠道归类'],['demandSource','需求来源']].map(([key,name])=>'<label class="vd-filter-advanced" '+(filtersExpanded?'':'hidden')+'>'+name+'<select name="'+key+'">'+options([...new Set(visibleDemands().map(d=>api.optionCode(key,d[key])).filter(Boolean))].map(v=>({value:v,label:label(key,v)})),api.optionCode(key,filters[key]))+'</select></label>').join('');
    }
    function pageTabPanel(label,panelId,attribute,entries,active,content){
      const selectedIndex=entries.findIndex(({value})=>value===active);
      const tabId=index=>panelId+'-tab-'+index;
      const buttons=entries.map(({value,label},index)=>{
        const selected=index===selectedIndex;
        return '<button type="button" role="tab" id="'+tabId(index)+'" aria-controls="'+panelId+'" aria-selected="'+selected+'" tabindex="'+(selected?'0':'-1')+'" class="'+(selected?'active':'')+'" '+attribute+'="'+h(value)+'">'+h(label)+'</button>';
      }).join('');
      return '<div class="vd-main-tabs vd-page-tabs" role="tablist" aria-label="'+h(label)+'">'+buttons+'</div><div id="'+panelId+'" role="tabpanel" aria-labelledby="'+tabId(selectedIndex)+'" tabindex="0">'+content+'</div>';
    }
    function demandListMarkup() {
      const typeTabs=api.demandOnly&&!api.openTab?'<div class="vd-demand-type-filter" role="group" aria-label="需求类型"><span aria-hidden="true">需求类型</span><div class="vd-demand-type-tabs">'+
        demandTypeTabs.map(({value,label})=>'<button type="button" data-vd-demand-type="'+h(value)+'" aria-pressed="'+(demandTypeTab===value)+'">'+h(label)+'</button>').join('')+'</div></div>':'';
      const typeDropdown=api.demandOnly?'':'<label>需求类型<select name="demandType">'+options(M.demandTypes,filters.demandType)+'</select></label>';
      const content='<form id="vdFilterForm" class="vd-filters vd-demand-filters'+(api.demandOnly?' vd-demand-filters-with-tabs':'')+'">'+typeTabs+(api.demandOnly?currentDemandFilterMarkup():legacyDemandFilterMarkup(typeDropdown))+'<div class="vd-demand-filter-footer"><span id="vdFilterSaveState" class="vd-filter-save-state">'+h(filterSaveLabel())+'</span><div class="vd-filter-actions"><button class="button primary" type="submit">搜索</button><button class="button secondary" type="button" data-vd-action="reset">重置</button><button class="button secondary" type="button" data-vd-action="save-filters" '+(!preferenceKey?'disabled':'')+'>保存筛选</button><button class="text-button" type="button" data-vd-action="toggle-filters" aria-expanded="'+filtersExpanded+'">'+(filtersExpanded?'收起 ⌃':'展开 ⌄')+'</button></div></div></form>'+
        grid.markup();
      return api.openTab?pageTabPanel('需求类型','vdDemandTypeContent','data-vd-demand-type',demandTypeTabs,demandTypeTab,content):content;
    }

    let cleanupReturnFilters=null,cleanupViewAt=null;
    function materialFiltered() {
      return M.materialRows(store,{countAds:materialAdCounts||tableUpdates}).filter(({material:m,demand:d,namingCount,adCounts})=>
        (!cleanupViewAt||M.isMaterialCleanupUpcoming(m,cleanupViewAt))&&
        M.materialMatchesFilters(m,d,materialFilters,materialName(m,d),api.demandOnly,{adCount:totalMaterialAds(adCounts),namingCount},api.optionCode)
      ).sort((a,b)=>(b.material.createdAt||b.material.deliveredAt||'').localeCompare(a.material.createdAt||a.material.deliveredAt||'')||a.material.id.localeCompare(b.material.id));
    }
    const totalMaterialAds=counts=>(counts?.[M.META_ADS]||0)+(counts?.[M.GOOGLE_ADS]||0);
    function materialAdCountCell(id,counts) {
      const total=totalMaterialAds(counts);
      const shortcuts=M.advertisingPlatforms.map(platform=>'<button type="button" class="table-link" data-vd-material-ads="'+h(id)+
        '" data-vd-ad-target="'+h(platform)+'">'+h(platform)+'：'+counts[platform]+' 条</button>').join('');
      return '<td class="vd-material-ad-count"><span class="vd-ad-count-breakdown"><button type="button" class="table-link" data-vd-material-ads="'+h(id)+
        '" aria-label="'+h('查看素材 '+id+' 的广告命名，投放广告数 '+total)+'">'+total+'</button><span class="vd-ad-count-platforms">'+shortcuts+'</span></span></td>';
    }
    function openMaterialAdvertising(id,platform=M.META_ADS) {
      linkedAdMaterialId=id;
      adFilters=normalizeAdFilterOptions({platform,materialId:id});
      adPage=1;
      adSelection.clear();
      openTab('ads');
      $('#vdAdvertisingFilter [name="materialId"]')?.focus({preventScroll:true});
    }
    function updateMaterialCleanupBanner() {
      const banner=$('#vdMaterialCleanupBanner');
      if(!banner)return;
      const at=Date.now();
      banner.hidden=!M.materialRows(store).some(({material})=>M.isMaterialCleanupUpcoming(material,at));
    }
    function showUpcomingMaterialCleanup() {
      cleanupReturnFilters??={...materialFilters};
      cleanupViewAt=Date.now();
      materialFilters=M.normalizeMaterialFilters(M.materialCleanupWindow(cleanupViewAt),api.demandOnly);
      materialFiltersExpanded=true;
      materialPage=1;
      materialSelection.clear();
      fileBrowser?.reset();
      render();
      $('#vdMaterialFilter [data-range="cleanup"] summary')?.focus();
    }
    let materialCleanupTimer,materialCleanupRunning=false;
    async function runMaterialCleanup() {
      clearTimeout(materialCleanupTimer);
      if(materialCleanupRunning)return;
      materialCleanupRunning=true;
      try {
        if(storageProblem)return;
        const next=readLatestBusiness();
        const cleaned=M.stageMaterialCleanup(next,Date.now());
        if(cleaned.size){
          if(!commit(()=>{store=next;}))return;
          media.invalidateCleanedPreviews(cleaned);
          if(pageTab==='materials')render();
        }
        if(!next.pendingMaterialFileCleanup?.length)return;
        const activeIds=new Set([
          ...next.materials.flatMap(m=>media.mediaFiles(m.media).filter(file=>!file.cleanedAt).map(file=>file.id)),
          ...next.demands.filter(d=>!d.deletedAt).flatMap(d=>media.mediaFiles(d.draftMaterial?.media).map(file=>file.id))
        ]);
        const pending=new Set(next.pendingMaterialFileCleanup.filter(id=>!activeIds.has(id)));
        if(!pending.size)return;
        await media.removeUploadedFiles(pending);
        const latest=readLatestBusiness();
        const queued=latest.pendingMaterialFileCleanup||[];
        const remaining=queued.filter(id=>!pending.has(id));
        if(remaining.length!==queued.length){
          latest.pendingMaterialFileCleanup=remaining;
          commit(()=>{store=latest;});
        }
      } catch {
        // Keep the queued file IDs so a failed browser storage operation is retried.
      } finally {
        materialCleanupRunning=false;
        updateMaterialCleanupBanner();
        const at=Date.now();
        materialCleanupTimer=setTimeout(runMaterialCleanup,Math.min(60000,M.materialCleanupSchedule(at).next-at));
      }
    }
    function deliveryMaterials(d){
      if(d.submissionState==='draft'||d.status!=='已完成')return [];
      return materialsFor(d.id).map(m=>({id:m.id,name:materialName(m,d)}));
    }
    function openDeliveryMaterial(id){
      const material=store.materials.find(m=>m.id===id&&!m.deletedAt);
      const source=material&&demand(material.demandId);
      if(!source||!deliveryMaterials(source).some(m=>m.id===id)){api.toast('交付素材不存在或需求尚未完成','warning');return;}
      materialSelection.clear();grid.clearSelection();materialFiltersExpanded=false;
      const index=materialFiltered().findIndex(({material:m})=>m.id===id);
      if(index>=0)materialPage=Math.floor(index/10)+1;
      openTab('materials');materialDetail(id);
      if(document.body.classList.contains('spec-panel-open'))$('.workspace').scrollTo({top:0});else window.scrollTo({top:0});
    }
    function materialFilterFields(){
      const all=M.materialRows(store),people=api.users.map(u=>u.name),prefix='vdMaterialFilter';
      const text=(key,title,placeholder='输入'+title)=>'<label>'+title+'<input name="'+key+'" value="'+h(materialFilters[key])+'" maxlength="200" placeholder="'+h(placeholder)+'"></label>';
      const values=(key,fromRecord,configured=[])=>[...new Set([...configured,...all.map(fromRecord),...M.filterValues(materialFilters[key])].filter(Boolean))];
      const dropdown=(key,title,choices)=>filterDropdownMarkup(prefix,key,title,choices,materialFilters[key]);
      const producer=dropdown('producer','制作人',values('producer',({material:m,demand:d})=>m.deliveredBy||d.executionOwner||d.owner,people));
      const type=dropdown('demandType','需求类型',api.demandOnly?M.currentDemandTypes:M.demandTypes);
      if(!api.demandOnly)return text('materialId','素材ID')+text('name','素材名称')+text('sourceDemand','来源需求','输入需求ID或名称')+type+text('spu','SPU')+producer+rangeMarkup('completion','完成日期',materialFilters);
      const direction=tableUpdates?materialDirectionFilter(prefix,all):'';
      return text('materialId','素材ID')+text('name','素材名称')+text('sourceDemandId','来源需求ID')+text('sourceDemandName','来源需求名称')+type+dropdown('spu','需求SPU',values('spu',({demand:d})=>d.spu))+
        direction+dropdown('requester','需求对接人',values('requester',({demand:d})=>d.requester,people))+producer+
        dropdown('version','版本',values('version',({material:m,demand:d})=>M.materialVersion(m,d)))+
        (tableUpdates?M.materialCountFilters.map(([key,title])=>materialCountRange(key,title)).join(''):'')+
        rangeMarkup('started','开始日期',materialFilters)+rangeMarkup('created','创建时间',materialFilters)+
        dropdown('creator','创建人',values('creator',({material:m,demand:d})=>M.materialCreator(m,d),people))+
        (media?rangeMarkup('cleanup','素材清理日期',materialFilters):'');
    }
    function materialDirectionFilter(prefix,rows){
      const key='demandDirection',type='visual-team';
      const selected=demandDimensionFilterValues(key,materialFilters[key],type);
      const options=dimensionFilterOptions(key,type,[...rows.map(({demand})=>api.optionCode(key,demand[key],type)),...selected]);
      return filterDropdownMarkup(prefix,key,'需求方向',options,selected);
    }
    function materialCountRange(key,label){
      const bound=(suffix,name)=>'<input type="number" min="0" step="1" name="'+key+suffix+'" value="'+h(materialFilters[key+suffix])+'" aria-label="'+label+name+'" placeholder="'+name+'">';
      return '<fieldset class="weekly-count-range vd-material-count-range"><legend>'+label+'</legend><div>'+bound('Min','最小值')+'<span>至</span>'+bound('Max','最大值')+'</div></fieldset>';
    }
    function materialTableHeader(title) {
      let help='';
      if(namingRules&&title==='素材名称')help=ruleIcon(listMaterialRule());
      if(title===materialAdCountLabel)help=window.visualDemandHelpIcon('data-vd-material-help','ads',title+'说明');
      if(title===materialCleanupTimeLabel)help=window.visualDemandHelpIcon('data-vd-material-help','cleanup',title+'说明');
      return '<th>'+h(title)+help+'</th>';
    }
    function recordFullscreenButton() {
      const label=recordFullscreen?'退出表格全屏':'全屏查看表格';
      return '<button type="button" class="button secondary vg-fullscreen-toggle" data-vd-action="record-fullscreen" aria-label="'+label+'" title="'+label+'">'+tableTools.fullscreenIcon(recordFullscreen)+'</button>';
    }
    function recordTableWorkspace(kind,visible,selection,{main,right='',batch='',table,footer=''}) {
      const count=visible.filter(id=>selection.has(id)).length;
      const upper=tableTools.unselectedIdsAbove(visible,selection).length;
      const selectAbove=upper?'<button type="button" class="vg-selection-weak" data-vd-action="record-select-above" title="补选当前页上方未勾选的 '+upper+' 行">勾选上方所有行</button>':'';
      const selectionBar=count?'<div class="vg-bulkbar has-selection"><div class="vg-selection-summary"><span aria-live="polite">已选择 '+count+' 条</span>'+selectAbove+'<button type="button" class="vg-selection-weak" data-vd-action="record-clear">取消勾选已选行</button></div><div>'+batch+'</div></div>':'';
      return '<section class="vg-workspace vg-table-tools vd-record-workspace'+(recordFullscreen?' is-fullscreen':'')+'" data-vd-record-workspace="'+kind+'"><div class="vg-toolbar"><div class="vg-toolbar-main">'+main+'</div><div class="vg-toolbar-view">'+right+recordFullscreenButton()+'</div></div>'+selectionBar+table+footer+'</section>';
    }
    function recordSelectionContext() {
      const isMaterial=pageTab==='materials';
      const idAttribute=isMaterial?'data-vd-material-check':'data-vd-ad-check';
      return {selection:isMaterial?materialSelection:adSelection,ids:[...root.querySelectorAll('.vd-record-workspace ['+idAttribute+']')].map(input=>input.getAttribute(idAttribute)),selectAll:isMaterial?'#vdMaterialSelectAll':'#vdAdSelectAll'};
    }
    function renderRecordSelection(focusSelector) {
      const before=root.querySelector('.vd-record-workspace .vd-table-scroll');
      const left=before?.scrollLeft||0,top=before?.scrollTop||0;
      render();
      const after=root.querySelector('.vd-record-workspace .vd-table-scroll');
      if(after)after.scrollTo(left,top);
      if(focusSelector)root.querySelector(focusSelector)?.focus({preventScroll:true});
    }
    function toggleRecordFullscreen() {
      const workspace=root.querySelector('.vd-record-workspace');
      if(!workspace)return;
      hideNamingRule?.();hideMaterialTableHelp?.();
      recordFullscreen=!recordFullscreen;
      workspace.classList.toggle('is-fullscreen',recordFullscreen);
      const selector='[data-vd-action="record-fullscreen"]';
      workspace.querySelector(selector).outerHTML=recordFullscreenButton();
      workspace.querySelector(selector).focus({preventScroll:true});
    }
    if(tableUpdates)document.addEventListener('keydown',event=>{
      const workspace=root.querySelector('.vd-record-workspace.is-fullscreen');
      if(!workspace?.getClientRects().length||event.defaultPrevented||document.querySelector('dialog[open]'))return;
      if(event.key==='Escape'){event.preventDefault();toggleRecordFullscreen();}
      if(event.key==='Tab'){
        const focusable=[...workspace.querySelectorAll('button,input,select,summary,a[href]')].filter(el=>!el.disabled&&el.getClientRects().length);
        const edge=event.shiftKey?focusable[0]:focusable.at(-1);
        if(event.target===edge||!workspace.contains(event.target)){
          event.preventDefault();(event.shiftKey?focusable.at(-1):focusable[0])?.focus();
        }
      }
    });
    const materialViews=[['table','数据表格'],['files','素材文件']];
    function materialMarkup() {
      const rows=materialFiltered();
      const filterArea=(cleanupReturnFilters?'<div class="vd-material-note">仅显示即将清理的素材 <button class="table-link" data-vd-action="return-material-filters">返回原筛选</button></div>':'')+(media?'<div id="vdMaterialCleanupBanner" class="vd-material-cleanup-banner" role="status" hidden><span>部分素材即将被清理，请尽快下载至本地保存，</span><button type="button" class="table-link" data-vd-action="upcoming-material-cleanup">点击查看</button></div>':'')+'<form id="vdMaterialFilter" class="vd-filters vd-material-filters'+collapsedFilterClass(materialFiltersExpanded)+'">'+materialFilterFields()+'<div class="vd-material-filter-footer"><span id="vdMaterialFilterSaveState" class="vd-filter-save-state">'+h(materialFilterSaveLabel())+'</span><div class="vd-filter-actions"><button class="button primary" type="submit">搜索</button><button class="button secondary" type="button" data-vd-action="reset-materials">重置</button><button class="button secondary" type="button" data-vd-action="save-material-filters" '+(!materialPreferenceKey?'disabled':'')+'>保存筛选</button>'+filterExpansionButton('toggle-material-filters',materialFiltersExpanded)+'</div></div></form><p class="vd-material-note">已完成状态的需求，对应的素材信息会在此处显示（即只有已完成状态的需求产生的素材才能创建广告命名）</p>';
      if(!fileBrowser)return filterArea+materialTableMarkup(rows);
      const tabs=materialViews.map(([key,label])=>{
        const active=key===materialView;
        return '<button type="button" role="tab" id="vdMaterialViewTab-'+key+'" data-vd-material-view="'+key+
          '" aria-controls="vdMaterialViewPanel" aria-selected="'+active+'" tabindex="'+(active?0:-1)+'" class="'+(active?'active':'')+'">'+label+'</button>';
      }).join('');
      return filterArea+'<div class="vd-main-tabs vd-page-tabs vd-material-view-tabs" role="tablist" aria-label="素材视图">'+tabs+
        '</div><div id="vdMaterialViewPanel" role="tabpanel" aria-labelledby="vdMaterialViewTab-'+materialView+'">'+
        (materialView==='files'?fileBrowser.markup(rows):materialTableMarkup(rows))+'</div>';
    }
    function switchMaterialView(view) {
      const panel=root.querySelector('#vdMaterialViewPanel');
      if(!panel||view===materialView||!materialViews.some(([key])=>key===view))return;
      hideNamingRule?.();hideMaterialTableHelp?.();
      recordFullscreen=false;
      materialView=view;
      for(const tab of root.querySelectorAll('[data-vd-material-view]')){
        const active=tab.dataset.vdMaterialView===view;
        tab.classList.toggle('active',active);
        tab.setAttribute('aria-selected',String(active));
        tab.tabIndex=active?0:-1;
      }
      const tabId='vdMaterialViewTab-'+view;
      panel.setAttribute('aria-labelledby',tabId);
      const rows=materialFiltered();
      panel.innerHTML=view==='files'?fileBrowser.markup(rows):materialTableMarkup(rows);
      media.hydrate(panel);
      fileBrowser.sync();
      root.querySelector('#'+tabId)?.focus({preventScroll:true});
    }
    function materialTableMarkup(rows) {
      const pages=Math.max(1,Math.ceil(rows.length/10));materialPage=Math.min(materialPage,pages);
      const visible=rows.slice((materialPage-1)*10,materialPage*10),valid=new Set(rows.map(r=>r.material.id));
      [...materialSelection].forEach(id=>{if(!valid.has(id))materialSelection.delete(id);});
      const selected=rows.filter(r=>materialSelection.has(r.material.id)),blocked=selected.some(r=>r.namingCount>0);
      const current=api.demandOnly;
      const headers=[...(media?['缩略图','素材名称']:['素材']),'需求类型','制作人',...(current?['版本']:[]),'完成日期',...(media?['素材文件']:[]),'素材URL',...(materialAdCounts?[materialAdCountLabel]:[]),'广告命名数',...(current?['创建时间','创建人']:[]),...(media?[materialCleanupTimeLabel]:[]),'操作'];
      const widths=[42,...(media?[94]:[]),220,125,100,...(current?[85]:[]),115,...(media?[132]:[]),170,...(materialAdCounts?[120]:[]),100,...(current?[165,115]:[]),...(media?[180]:[]),140];
      const main='<button class="button secondary" data-vd-action="export">导出</button>';
      const batch='<button class="button primary" data-vd-action="batch-naming" '+(!can('demand:naming:manage')?'disabled':'')+'>批量创建广告命名</button><span class="vd-disabled-tip" title="'+h(blocked?materialDeleteHint:!can('demand:delivery:manage')?'当前账号没有删除权限':'')+'"><button class="button secondary vd-delete-material" data-vd-action="batch-delete-materials" '+(blocked||!can('demand:delivery:manage')?'disabled':'')+'>批量删除</button></span>';
      const table='<div class="vd-table-scroll" data-runtime-copy><table class="vd-table vd-material-table vd-material-table-v24'+(current?' vd-material-table-current':'')+(media?' vd-material-table-cleanup':'')+(materialAdCounts?' vd-material-table-ad-count':'')+'"><colgroup>'+widths.map(width=>'<col style="width:'+width+'px">').join('')+'</colgroup><thead><tr><th><input type="checkbox" id="vdMaterialSelectAll" aria-label="全选当前页素材" '+(visible.length&&visible.every(r=>materialSelection.has(r.material.id))?'checked':'')+'></th>'+headers.map(materialTableHeader).join('')+'</tr></thead><tbody>'+visible.map(({material:m,demand:d,namingCount,adCounts})=>'<tr class="'+(materialSelection.has(m.id)?'is-selected':'')+'"><td><input type="checkbox" data-vd-material-check="'+h(m.id)+'" aria-label="选择素材 '+h(m.id)+'" '+(materialSelection.has(m.id)?'checked':'')+'></td>'+(media?'<td>'+media.thumbnailMarkup(m)+'</td>':'')+'<td><b class="vd-truncated-name" title="'+h(materialName(m,d))+'">'+h(materialName(m,d))+'</b><small>素材ID：'+h(m.id)+'</small></td><td><span class="vd-demand-type">'+h(typeLabel(d.demandType))+'</span></td><td>'+h(m.deliveredBy||d.executionOwner||d.owner||'')+'</td>'+(current?'<td>'+h(M.materialVersion(m,d))+'</td>':'')+'<td>'+h(m.deliveredAt||d.completionDate||'')+'</td>'+(media?'<td>'+materialFilesCell(m,namingCount)+'</td>':'')+'<td>'+materialTableAddressMarkup(m.url)+'</td>'+(materialAdCounts?materialAdCountCell(m.id,adCounts):'')+'<td>'+namingCount+'</td>'+(current?'<td>'+h(m.createdAt||'')+'</td><td>'+h(M.materialCreator(m,d))+'</td>':'')+(media?'<td class="vd-cleanup-date">'+h(M.materialCleanupDate(m)||'—')+'</td>':'')+'<td><div class="vd-row-actions"><button class="table-link" data-vd-material-detail="'+h(m.id)+'">详情</button>'+materialEditButton(m,namingCount)+'</div></td></tr>').join('')+(rows.length?'':'<tr><td colspan="'+(headers.length+1)+'"><div class="vd-empty">暂无符合条件的素材。视觉需求完成后，交付素材将自动显示在此处。</div></td></tr>')+'</tbody></table></div>';
      const footer='<div class="vd-pagination" data-runtime-copy><span>共 '+rows.length+' 条，每页 10 条</span><button class="button" data-vd-material-page="'+(materialPage-1)+'" '+(materialPage===1?'disabled':'')+'>上一页</button><span>'+materialPage+' / '+pages+'</span><button class="button" data-vd-material-page="'+(materialPage+1)+'" '+(materialPage===pages?'disabled':'')+'>下一页</button></div>';
      if(tableUpdates)return recordTableWorkspace('materials',visible.map(r=>r.material.id),materialSelection,{main,batch,table,footer});
      return '<div class="vd-record-toolbar">'+main+'<div class="vd-material-bulk" '+(selected.length?'':'hidden')+'><span>已选择 '+selected.length+' 条</span>'+batch+'<button class="text-button" data-vd-action="clear-materials">取消选择</button></div></div>'+table+footer;
    }
    function exportMaterials() {
      download('素材记录_'+M.now().slice(0,10)+'.csv',['素材ID','素材名称','需求类型','制作人',...(api.demandOnly?['版本']:[]),'完成日期',...(media?['素材文件']:[]),'素材URL',...(materialAdCounts?[materialAdCountLabel]:[]),'广告命名数',...(api.demandOnly?['创建时间','创建人']:[]),...(media?[materialCleanupTimeLabel]:[])],materialFiltered().map(({material:m,demand:d,namingCount,adCounts})=>[m.id,materialName(m,d),typeLabel(d.demandType),m.deliveredBy||d.executionOwner||d.owner||'',...(api.demandOnly?[M.materialVersion(m,d)]:[]),m.deliveredAt||d.completionDate||'',...(media?[media.mediaFiles(m.media).map(file=>file.name).join('、')]:[]),m.url||'',...(materialAdCounts?[totalMaterialAds(adCounts)]:[]),namingCount,...(api.demandOnly?[m.createdAt||'',M.materialCreator(m,d)]:[]),...(media?[M.materialCleanupDate(m)]:[])]));
      api.toast('已导出当前筛选范围内的素材记录');
    }
    const advertisingPlatform=value=>M.normalizeAdvertisingPlatform(value)||M.META_ADS;
    const adDimensionValue=(field,value)=>api.adOptionValue(field,value)||value||'';
    function adContext(n,m) {
      const context=M.advertisingRecordContext(store,n,m);
      return {...context,materialName:m?materialName(m,store.demands.find(d=>d.id===m.demandId)):'',adPage:adDimensionValue('adPage',context.adPage),materialSource:adDimensionValue('adMaterialSource',context.materialSource),
        campaignType:adDimensionValue('campaignType',context.campaignType),materialCategory:adDimensionValue('materialCategory',context.materialCategory),
        sublevelType:M.googleAdFieldValues(M.googleAdFieldValues(context.sublevelType).map(value=>adDimensionValue('sublevelType',value)))};
    }
    function adDimensionOptions(field,key,all) {
      const values=api.adOptions(field).map(o=>({...o}));
      [...all.map(({naming:n,material:m})=>adContext(n,m)[key]),...M.filterValues(adFilters[key])].filter(Boolean).forEach(value=>{if(!values.some(o=>o.value===value))values.push({value,label:label(field,value)});});
      return values;
    }
    function adMultiFilterMarkup(key,title,contexts) {
      const selected=adFilters[key];
      const configured=api.demandOnly||key==='materialCategory'?api.adOptions(key).map(option=>option.value):[];
      const values=M.googleAdFieldValues([...configured,...contexts.flatMap(context=>M.googleAdFieldValues(context[key])),...selected])
        .map(value=>({value,label:label(key,value)}));
      if(key!=='materialCategory')values.sort((a,b)=>a.label.localeCompare(b.label,'zh-CN'));
      return adMultiSelectMarkup({id:'vdAdFilter-'+key,key,title,values,selected});
    }
    function filterDropdownMarkup(prefix,key,title,values,selected) {
      if(!api.demandOnly)return '<label>'+h(title)+'<select name="'+h(key)+'">'+options(values,selected)+'</select></label>';
      const choices=values.map(option=>typeof option==='string'?{value:option,label:option}:option);
      return adMultiSelectMarkup({id:prefix+'-'+key,key,title,values:choices,selected:M.filterValues(selected)});
    }
    function adMultiSelectMarkup({id,key,title,values,selected,empty='全部',required=false}) {
      const summary=values.filter(option=>selected.includes(option.value)).map(option=>option.label).join('、')||empty;
      const checkboxes=values.map(option=>'<label class="asset-multi-option" title="'+h(option.label)+'"><input type="checkbox" name="'+key+'" value="'+h(option.value)+'"'+(selected.includes(option.value)?' checked':'')+'><span>'+h(option.label)+'</span></label>').join('');
      const labelId=id,valueId=id+'-value';
      return '<div class="vd-ad-multi-field"><span id="'+labelId+'">'+fieldLabel(title,required)+'</span><details class="asset-multi-select" data-vd-ad-multi data-vd-filter-key="'+h(key)+'" data-empty-label="'+h(empty)+'"'+(required?' data-vd-required-multi':'')+'><summary aria-labelledby="'+labelId+' '+valueId+'"><span id="'+valueId+'" title="'+h(summary)+'">'+h(summary)+'</span><i aria-hidden="true">⌄</i></summary><div class="asset-multi-menu"><div class="asset-multi-options" role="group" aria-labelledby="'+labelId+'">'+(checkboxes||'<div class="asset-multi-empty">暂无选项</div>')+'</div></div></details>'+
        (required?'<small id="'+id+'-error" class="vd-warning" data-vd-multi-error role="alert" hidden>'+h(empty)+'</small>':'')+'</div>';
    }
    function updateAdMultiSummary(details) {
      const summary=details.querySelector('summary'),value=summary.querySelector('span');
      const selected=[...details.querySelectorAll('input:checked')].map(input=>input.nextElementSibling.textContent);
      value.textContent=selected.join('、')||details.dataset.emptyLabel;
      value.title=value.textContent;
      const error=details.parentElement.querySelector('[data-vd-multi-error]');
      if(error&&selected.length){error.hidden=true;summary.removeAttribute('aria-invalid');summary.removeAttribute('aria-describedby');}
    }
    function advertisingFiltered() {
      const filters=normalizeAdFilterOptions(adFilters);
      return M.advertisingRows(store).filter(({naming:n,material:m})=>
        (!linkedAdMaterialId||m?.id===linkedAdMaterialId)&&M.advertisingMatchesFilters(adContext(n,m),filters,api.demandOnly)).sort((a,b)=>{
        const time=row=>adFilters.platform===M.GOOGLE_ADS?adContext(row.naming,row.material).adCreatedAt:row.naming.createdAt||'';
        return time(b).localeCompare(time(a))||(b.naming.createdAt||'').localeCompare(a.naming.createdAt||'')||a.naming.id.localeCompare(b.naming.id);
      });
    }
    const metaColumns=['广告名称','SPU','投放平台','投放主页','素材来源','素材','素材URL','推广人','素材完成日期','广告账户',metaAdIdLabel];
    const googleColumns=['广告名称','广告系列类型','子层级类型','SPU','素材类型','素材版本','落地页','推广人',googleDateLabel,'素材URL','广告账户','广告ID'];
    const advertisingAuditColumns=api.demandOnly?['创建时间','创建人']:[];
    function accountLines(account) {
      return account.value?'<span class="vd-account-lines"><strong>'+h(account.label)+'</strong><small>'+h(account.value)+'</small></span>':'';
    }
    function adRowActions(n) {
      const disabled=can('demand:naming:manage')?'':' disabled';
      return '<div class="vd-row-actions"><button class="table-link" data-vd-ad-copy="'+h(n.id)+'" '+(!n.adName?'disabled':'')+'>复制</button><button class="table-link" data-vd-ad-edit="'+h(n.id)+'"'+disabled+'>编辑</button><button class="table-link vd-delete-ad" data-vd-ad-delete="'+h(n.id)+'"'+disabled+'>删除</button></div>';
    }
    function adRow({naming:n,material:m,demand:d},google) {
      const c=adContext(n,m),name='<b>'+h(n.adName||'待补充命名信息')+'</b><small>'+h(n.id)+'</small>',account=accountLines(M.advertisingAccount(n));
      const cells=google?[name,h(label('campaignType',c.campaignType)),h(c.sublevelType.map(value=>label('sublevelType',value)).join('、')),h(c.spu),h(label('materialCategory',c.materialCategory)),h(c.materialVersion),h(n.landingPage||''),h(c.promoter),h(c.adCreatedAt),materialTableAddressMarkup(c.materialUrl),account,h(n.adId||'')]:
        [name,h(c.spu),h(c.platform),h(label('adPage',c.adPage)),h(label('adMaterialSource',c.materialSource)),'<button class="table-link vd-ad-material-name vd-truncated-name" title="'+h(materialName(m,d))+'" data-vd-ad-material-view="'+h(m.id)+'">'+h(materialName(m,d))+'</button><small>素材ID：'+h(m.id)+'</small>',materialTableAddressMarkup(m.url),h(c.promoter),h(c.completionDate),account,h(n.adId||'')];
      if(tableUpdates)cells.splice(adUrlColumn(google),1);
      const checked=adSelection.has(n.id);
      const select=api.demandOnly?'<td class="vd-ad-check-col"><input type="checkbox" data-vd-ad-check="'+h(n.id)+'" aria-label="选择广告命名 '+h(n.id)+'" '+(checked?'checked':'')+'></td>':'';
      return '<tr data-vd-ad-row="'+h(n.id)+'" class="'+(checked?'is-selected':'')+'">'+select+[...cells,...(api.demandOnly?[h(c.createdAt),h(c.creator)]:[]),adRowActions(n)].map(cell=>'<td>'+cell+'</td>').join('')+'</tr>';
    }
    const adUrlColumn=google=>google?googleColumns.indexOf('素材URL'):metaColumns.indexOf('素材URL');
    function advertisingFilterFields(google,all){
      const contexts=all.map(({naming,material})=>adContext(naming,material)),people=api.users.map(u=>u.name);
      const input=(key,title)=>'<label>'+title+'<input name="'+key+'" value="'+h(adFilters[key])+'" maxlength="200" placeholder="输入'+title+'"></label>';
      const choices=(key,configured=[])=>M.filterValues([...configured,...contexts.map(context=>context[key]),...M.filterValues(adFilters[key])]);
      const dropdown=(key,title,values)=>filterDropdownMarkup('vdAdFilter',key,title,values,adFilters[key]);
      const promoter=dropdown('promoter','推广人',choices('promoter',people));
      const dimensions=googleAdMultiFields.map(([key,title])=>google?adMultiFilterMarkup(key,title,contexts):'').join('');
      const metaOptions=()=>dropdown('adPage','投放主页',adDimensionOptions('adPage','adPage',all))+
        dropdown('materialSource','素材来源',adDimensionOptions('adMaterialSource','materialSource',all));
      if(!api.demandOnly){
        const platformFields=google?input('spu','SPU')+dimensions:input('materialId','素材ID')+input('spu','SPU')+metaOptions();
        return input('adName','广告名称')+platformFields+promoter+rangeMarkup(google?'created':'completion',google?googleDateLabel:'素材完成日期',adFilters);
      }
      const commonTail=rangeMarkup('recordCreated','创建时间',adFilters)+dropdown('creator','创建人',choices('creator',people));
      if(google)return input('adName','广告名称')+input('spu','SPU')+dimensions+dropdown('materialVersion','素材版本',choices('materialVersion'))+
        input('landingPage','落地页')+promoter+rangeMarkup('launch',googleDateLabel,adFilters)+input('adId','广告ID')+commonTail;
      const accounts=new Map(M.advertisingAccounts.map(account=>[account.value,account]));
      for(const {naming} of all){const account=M.advertisingAccount(naming);if(account.value&&!accounts.has(account.value))accounts.set(account.value,account);}
      for(const id of M.filterValues(adFilters.adAccountId))if(!accounts.has(id))accounts.set(id,{value:id,label:id});
      const accountChoices=[...accounts.values()].map(account=>({value:account.value,label:account.label===account.value?account.value:account.label+' · '+account.value}));
      return input('adName','广告名称')+input('materialId','素材ID')+input('materialName','素材名称')+input('spu','SPU')+metaOptions()+
        input('landingPage','落地页')+promoter+dropdown('adAccountId','广告账户',accountChoices)+input('adId',metaAdIdLabel)+
        rangeMarkup('completion','素材完成日期',adFilters)+commonTail;
    }
    const metaLogButton='<button type="button" class="button secondary vd-meta-log-button" data-vd-action="meta-ad-id-logs" aria-label="查看 Meta Ads 广告ID回填日志" title="查看回填日志"><span aria-hidden="true">▤</span></button>';
    function metaLogResult(attempt) {
      if(attempt.status==='failed')return '失败';
      return attempt.total?'成功':'无待处理记录';
    }
    function dailyLogRecordTable(label,headers,rows) {
      return '<div class="vd-table-scroll vd-daily-log-records"><table class="vd-table" aria-label="'+h(label)+'"><thead><tr>'+
        headers.map(header=>'<th scope="col">'+h(header)+'</th>').join('')+'</tr></thead><tbody>'+
        (rows||'<tr><td class="vd-empty" colspan="'+headers.length+'">暂无明细数据</td></tr>')+'</tbody></table></div>';
    }
    async function openMetaAdIdLogs() {
      if(!metaBackfill||adFilters.platform!==M.META_ADS)return;
      const hasRecordedRuns=Boolean(store.metaAdIdRuns?.length);
      const rowLabels={manual:'保留人工值',matched:'已回填',unmatched:'未匹配',ambiguous:'同名冲突',skipped:'记录已变更，跳过'};
      openDailyLogs({
        title:'Meta Ads 广告ID回填',tableLabel:'每日回填执行日志',subtitle:hasRecordedRuns?'北京时间':'原型演示 · 北京时间',
        description:'每日处理前一自然日创建的 Meta Ads 广告命名。按同一广告账户下的完整广告名称匹配；未匹配或同名冲突时，广告ID留空。失败后重试原批次。',
        runs:hasRecordedRuns?store.metaAdIdRuns:await metaBackfill.demoLogs(),
        columns:[['matched','已回填'],['unmatched','未匹配'],['ambiguous','同名冲突'],['manual','保留人工值']],
        renderRecords:rows=>dailyLogRecordTable('Meta Ads 广告ID回填明细',['广告名称','状态','Meta Ads广告ID'],rows.map(row=>
          '<tr><td>'+h(row.name||'未填写广告名称')+'</td><td>'+h(rowLabels[row.status]||row.status||'—')+'</td><td>'+h(row.adId||'—')+'</td></tr>'
        ).join(''))
      });
    }
    function partnershipLogRecords(records) {
      const rows=records.map(row=>{
        const url=M.safeUrl(row.postUrl),label=h(row.postUrl||'—');
        const link=url?'<a class="table-link" href="'+h(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>':label;
        return '<tr><td>'+h(row.demandId||'—')+'</td><td>'+h(row.postNumber||'—')+'</td><td>'+h(row.influencerAccount||'—')+'</td><td>'+link+'</td><td>'+h(row.status)+'</td></tr>';
      }).join('');
      return dailyLogRecordTable('帖子导入明细',['需求ID','帖子编号','红人账号','帖子链接','导入结果'],rows);
    }
    function openPartnershipLogs() {
      if(!partnershipImport||demandTypeTab!==M.influencerDemandType)return;
      const recorded=store.partnershipImportRuns;
      openDailyLogs({
        title:'合创中心帖子导入',detailLabel:'导入执行明细',tableLabel:'合创中心每日执行日志',subtitle:recorded?.length?'北京时间':'原型演示 · 北京时间',
        description:'每日06:00（UTC+8，北京时间）拉取 合创中心 前1日创建的帖子。每个帖子只新增一条待补充需求，失败后重试原批次。',
        runs:recorded?.length?recorded:store.partnershipImportDemoRuns||[],
        columns:[['created','已新增'],['updated','已导入原草稿'],['duplicate','重复跳过'],['invalid','无效跳过']],
        renderRecords:partnershipLogRecords,
        runDemo:!recorded?.length&&can('demand:manage')?runPartnershipDemo:null
      });
    }
    async function runPartnershipDemo(button) {
      button.disabled=true;
      try{
        const baseline=localStorage.getItem(KEY),next=readLatestBusiness();
        const before=next.demands.length;
        await partnershipImport.runDemo(next);
        if(baseline!==localStorage.getItem(KEY))throw new Error('需求已在其他页面更新，请重新运行演示。');
        if(!commit(()=>{store=next;}))return;
        render();
        if(button.isConnected)openPartnershipLogs();
        const imported=next.partnershipImportDemoRuns?.[0]?.attempts.at(-1)?.updated||0;
        api.toast(next.demands.length>before||imported?'已新增 '+(next.demands.length-before)+' 条，更新 '+imported+' 条草稿':'本日演示已执行，需求已去重');
      }catch(error){api.toast(error.message,'warning');}
      finally{button.disabled=false;}
    }
    function openDailyLogs({title,tableLabel,subtitle,description,runs,columns,renderRecords,runDemo,detailLabel='回填执行明细'}) {
      runs=runs.slice().sort((a,b)=>b.runDate.localeCompare(a.runDate));
      const dataDateLabel='数据创建日期';
      const dateFields=[['runDate','调度日期'],['dataDate',dataDateLabel]];
      const pageSize=10;
      let page=1,applied={},draft={};
      function renderResults(container) {
        const filtered=runs.filter(run=>dateFields.every(([key])=>{
          const start=applied[key+'Start'],end=applied[key+'End'];
          return (!start||run[key]>=start)&&(!end||run[key]<=end);
        }));
        const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
        page=Math.min(page,pages);
        const records=filtered.slice((page-1)*pageSize,page*pageSize).map(run=>{
          const latest=run.attempts.at(-1),retryCount=Math.max(0,run.attempts.length-1);
          const status=!latest?'执行中':retryCount&&latest.status==='success'?'重试成功':metaLogResult(latest);
          const count=value=>latest?.status==='success'?(value??0):'—';
          const details='<button type="button" class="table-link" data-meta-log-date="'+h(run.runDate)+'" aria-label="查看 '+h(run.runDate)+' 执行明细">明细</button>';
          return '<tr><td>'+h(run.runDate)+'</td><td>'+h(run.dataDate)+'</td><td>'+h(status)+'</td><td>'+(latest?.total??'—')+'</td>'+columns.map(([key])=>'<td>'+count(latest?.[key])+'</td>').join('')+'<td>'+retryCount+'</td><td>'+details+'</td></tr>';
        }).join('');
        container.innerHTML='<div class="vd-table-scroll"><table class="vd-table" aria-label="'+h(tableLabel)+'"><thead><tr><th>调度日期</th><th>'+h(dataDateLabel)+'</th><th>执行结果</th><th>待处理</th>'+columns.map(([,label])=>'<th>'+h(label)+'</th>').join('')+'<th>重试次数</th><th>操作</th></tr></thead><tbody>'+
          (records||'<tr><td colspan="'+(columns.length+6)+'" class="vd-empty">暂无符合条件的执行日志</td></tr>')+'</tbody></table></div>'+
          '<nav class="vd-pagination" aria-label="执行日志分页"><span role="status">共 '+filtered.length+' 条，每页 '+pageSize+' 条</span>'+
          '<button type="button" class="button secondary" data-meta-log-page="prev" '+(page<=1?'disabled':'')+'>上一页</button>'+
          '<span aria-label="当前页与总页数">'+page+' / '+pages+'</span>'+
          '<button type="button" class="button secondary" data-meta-log-page="next" '+(page>=pages?'disabled':'')+'>下一页</button></nav>';
      }
      function showTable(returnDate) {
        const dateControls=dateFields.map(([key,label])=>'<fieldset><legend>'+label+'</legend><div class="vd-meta-log-range">'+
          '<input type="date" name="'+key+'Start" aria-label="'+label+'开始" value="'+h(draft[key+'Start']||'')+'">'+
          '<span aria-hidden="true">至</span><input type="date" name="'+key+'End" aria-label="'+label+'结束" value="'+h(draft[key+'End']||'')+'"></div></fieldset>').join('');
        api.openDialog(title+'日志',subtitle,'<div class="dialog-wide-content vd-meta-log vd-meta-log-list">'+
          '<p>'+h(description)+'</p>'+
          (runDemo?'<div class="vd-meta-log-filter-actions"><button type="button" class="button secondary" data-vd-run-partnership-demo>运行演示调度</button><small>演示需求会出现在当前原型表格中。</small></div>':'')+
          '<form class="vd-meta-log-filters" aria-label="执行日志日期筛选">'+dateControls+
          '<div class="vd-meta-log-filter-actions"><button type="submit" class="button primary">搜索</button><button type="reset" class="button secondary">重置</button></div>'+
          '<p class="vd-warning vd-meta-log-filter-error" role="alert" hidden></p></form>'+
          '<div class="vd-meta-log-results"></div></div>','关闭',api.closeDialog);
        const list=$('.vd-meta-log-list'),form=list.querySelector('form'),results=list.querySelector('.vd-meta-log-results');
        const demoButton=list.querySelector('[data-vd-run-partnership-demo]');
        demoButton?.addEventListener('click',()=>runDemo(demoButton));
        const notify=form.querySelector('[role="alert"]');
        const readDraft=()=>Object.fromEntries(new FormData(form));
        function clearError(){
          notify.hidden=true;
          form.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
        }
        form.addEventListener('input',clearError);
        form.addEventListener('submit',event=>{
          event.preventDefault();
          clearError();
          draft=readDraft();
          const invalid=dateFields.find(([key])=>draft[key+'Start']&&draft[key+'End']&&draft[key+'Start']>draft[key+'End']);
          if(invalid){
            const field=form.elements[invalid[0]+'End'];
            notify.textContent=invalid[1]+'的结束日期不能早于开始日期。';
            notify.hidden=false;
            field.setAttribute('aria-invalid','true');
            field.focus();
            return;
          }
          applied=draft;
          page=1;
          renderResults(results);
        });
        form.addEventListener('reset',event=>{
          event.preventDefault();
          form.querySelectorAll('input[type="date"]').forEach(input=>{input.value='';});
          clearError();
          draft={};
          applied={};
          page=1;
          renderResults(results);
        });
        results.addEventListener('click',event=>{
          const detail=event.target.closest('[data-meta-log-date]');
          if(detail){
            draft=readDraft();
            showDetails(runs.find(run=>run.runDate===detail.dataset.metaLogDate));
            return;
          }
          const pagination=event.target.closest('[data-meta-log-page]');
          if(!pagination||pagination.disabled)return;
          const direction=pagination.dataset.metaLogPage;
          page+=direction==='next'?1:-1;
          renderResults(results);
          (results.querySelector('[data-meta-log-page="'+direction+'"]:not(:disabled)')||
            results.querySelector('[data-meta-log-page]:not(:disabled)'))?.focus();
        });
        renderResults(results);
        if(returnDate)[...results.querySelectorAll('[data-meta-log-date]')].find(button=>button.dataset.metaLogDate===returnDate)?.focus();
      }
      function showDetails(run) {
        const finalAttempt=run.attempts.at(-1);
        const finalMessage=finalAttempt?.message||(finalAttempt?.status==='failed'?'本次调度执行失败。':'');
        api.openDialog(title+'明细',subtitle,'<section class="dialog-wide-content vd-meta-log" aria-label="'+h(detailLabel)+'">'+
          '<button type="button" class="table-link vd-meta-log-back"><span aria-hidden="true">←</span> 返回表格</button>'+
          '<p>调度日期 '+h(run.runDate)+'　·　'+h(dataDateLabel)+' '+h(run.dataDate)+'</p>'+
          (finalAttempt?(finalMessage?'<p class="vd-warning">'+h(finalMessage)+'</p>':'')+renderRecords(finalAttempt.records||[]):'<p>本次调度正在执行。</p>')+'</section>','关闭',api.closeDialog);
        const back=$('.vd-meta-log-back');
        back.addEventListener('click',()=>showTable(run.runDate));
        back.focus();
      }
      showTable();
    }
    function advertisingMarkup() {
      adFilters=normalizeAdFilterOptions(adFilters);
      const google=adFilters.platform===M.GOOGLE_ADS,rows=advertisingFiltered(),pages=Math.max(1,Math.ceil(rows.length/10));adPage=Math.min(adPage,pages);
      const visible=rows.slice((adPage-1)*10,adPage*10),visibleIds=new Set(visible.map(r=>r.naming.id));
      [...adSelection].forEach(id=>{if(!visibleIds.has(id))adSelection.delete(id);});
      const selected=visible.filter(r=>adSelection.has(r.naming.id));
      const batch=can('demand:naming:manage')?'<button class="button secondary vd-delete-ad" data-vd-action="batch-delete-ads">批量删除</button>':'';
      const bulk=api.demandOnly&&selected.length?'<div class="vd-material-bulk"><span>已选择 '+selected.length+' 条</span>'+batch+'<button class="text-button" data-vd-action="clear-ads">取消选择</button></div>':'';
      const checkHeader=api.demandOnly?'<th class="vd-ad-check-col"><input type="checkbox" id="vdAdSelectAll" aria-label="全选当前页广告命名" '+(visible.length&&selected.length===visible.length?'checked':'')+'></th>':'';
      const all=M.advertisingRows(store).filter(r=>advertisingPlatform(r.naming.platform)===adFilters.platform);
      const linkedIds=new Set(all.map(r=>r.naming.id));
      const unlinked=store.namings.filter(n=>!n.deletedAt&&advertisingPlatform(n.platform)===adFilters.platform&&!linkedIds.has(n.id));
      const fields=advertisingFilterFields(google,all);
      const headers=[...(google?googleColumns:metaColumns),...advertisingAuditColumns];
      const widths=[...(api.demandOnly?[42]:[]),...(google?[270,120,120,120,130,100,145,100,165,170,150,130]:[300,120,100,130,130,220,170,100,120,150,metaBackfill?160:140]),...(api.demandOnly?[165,115]:[]),150];
      if(tableUpdates){headers.splice(adUrlColumn(google),1);widths.splice(adUrlColumn(google)+Number(api.demandOnly),1);}
      const platformHint=google?'按'+googleDateLabel+'筛选，点击「新增」手动创建。':'按素材完成日期筛选，可从「素材」批量创建。';
      const platformField=api.openTab?'<input type="hidden" name="platform" value="'+h(adFilters.platform)+'">':'';
      const filterArea='<form id="vdAdvertisingFilter" class="vd-filters vd-ad-filters'+collapsedFilterClass(adFiltersExpanded)+'">'+fields+'<div class="vd-ad-filter-footer"><span id="vdAdFilterSaveState" class="vd-filter-save-state">'+h(adFilterSaveLabel())+'</span><div class="vd-filter-actions"><button class="button primary" type="submit">搜索</button><button class="button secondary" type="button" data-vd-action="reset-ads">重置</button><button class="button secondary" type="button" data-vd-action="save-ad-filters" '+(!adPreferenceKey?'disabled':'')+'>保存筛选</button>'+filterExpansionButton('toggle-ad-filters',adFiltersExpanded)+'</div></div>'+platformField+'</form>';
      const main=(google&&can('demand:naming:manage')?'<button class="button primary" data-vd-action="new-google-ad">新增</button>':'')+'<button class="button secondary" data-vd-action="export">导出</button>';
      const table='<div class="vd-table-scroll" data-runtime-copy><table class="vd-table vd-ad-table vd-ad-table-v24'+(google?' vd-google-ad-table':'')+(api.demandOnly?' vd-ad-table-current':'')+'"><colgroup>'+widths.map(width=>'<col style="width:'+width+'px">').join('')+'</colgroup><thead><tr>'+checkHeader+[...headers,'操作'].map((title,index)=>'<th>'+title+(index===0?ruleIcon(google?'google':'meta'):'')+'</th>').join('')+'</tr></thead><tbody>'+visible.map(r=>adRow(r,google)).join('')+'</tbody></table></div>';
      const empty=(rows.length?'':'<div class="vd-empty" role="status" data-runtime-copy>暂无符合条件的广告命名。'+(google?'点击「新增」录入。':api.openTab?'可在「素材」菜单勾选素材，批量创建广告命名。':'可在「素材」页签勾选素材，批量创建广告命名。')+'</div>');
      const footer='<div class="vd-pagination" data-runtime-copy><span>共 '+rows.length+' 条，每页 10 条</span><button class="button" data-vd-ad-page="'+(adPage-1)+'" '+(adPage===1?'disabled':'')+'>上一页</button><span>'+adPage+' / '+pages+'</span><button class="button" data-vd-ad-page="'+(adPage+1)+'" '+(adPage===pages?'disabled':'')+'>下一页</button></div>';
      const unmatched=(unlinked.length?'<details class="vd-unlinked-ads"><summary>'+unlinked.length+' 条历史广告待关联素材</summary><p>历史记录已保留；继续使用前请由研发核对素材ID，也可删除无效广告。</p><ul>'+unlinked.map(n=>'<li>'+h(n.adName||'未命名')+' · '+h(n.id)+' <button class="table-link vd-delete-ad" data-vd-ad-delete="'+h(n.id)+'" '+(!can('demand:naming:manage')?'disabled':'')+'>删除</button></li>').join('')+'</ul></details>':'');
      const right=!google&&metaBackfill?metaLogButton:'';
      const tableArea=tableUpdates?recordTableWorkspace('ads',visible.map(r=>r.naming.id),adSelection,{main,right,batch,table,footer:empty+footer}):
        '<div class="vd-record-toolbar vd-ad-record-toolbar"><div class="vd-ad-tools">'+main+'</div>'+bulk+right+(api.demandOnly?'':'<span class="vd-ad-count" data-runtime-copy>共 '+rows.length+' 条广告命名</span>')+'</div>'+table+empty+footer;
      const linkedNotice=linkedAdMaterialId?'<div class="vd-material-note">素材 ID '+h(linkedAdMaterialId)+
        ' <button type="button" class="table-link" data-vd-action="clear-linked-ad-material">清除素材筛选</button></div>':'';
      const content=filterArea+linkedNotice+tableArea+unmatched;
      if(api.openTab){
        const entries=M.advertisingPlatforms.map(platform=>({value:platform,label:platform}));
        const hint='<p id="vdAdPlatformHint" class="vd-ad-platform-hint vd-ad-tab-hint" data-runtime-copy>'+platformHint+'</p>';
        return pageTabPanel('投放平台','vdAdPlatformContent','data-vd-ad-platform-tab',entries,adFilters.platform,hint+content);
      }
      const platformChoices=M.advertisingPlatforms.map(platform=>'<label class="vd-ad-platform-choice"><input type="radio" name="platform" form="vdAdvertisingFilter" data-vd-ad-platform value="'+h(platform)+'" required'+(platform===adFilters.platform?' checked':'')+'><span>'+h(platform)+'</span></label>').join('');
      return '<div class="vd-ad-platform-bar"><span id="vdAdPlatformLabel">投放平台</span><div class="vd-ad-platform-choices" role="radiogroup" aria-labelledby="vdAdPlatformLabel" aria-describedby="vdAdPlatformHint" aria-controls="vdAdPlatformContent" data-runtime-copy>'+platformChoices+'</div><span id="vdAdPlatformHint" class="vd-ad-platform-hint" data-runtime-copy>'+platformHint+'</span></div>'+
        '<section id="vdAdPlatformContent" aria-label="'+h(adFilters.platform)+' 广告命名">'+content+'</section>';
    }
    function exportAdvertising() {
      const google=adFilters.platform===M.GOOGLE_ADS;
      const headers=[...(google?['广告命名ID',...googleColumns.slice(0,-1),'广告账户ID','广告ID']:['广告命名ID','广告名称','SPU','投放平台','投放主页','素材来源','素材ID','素材名称','素材URL','推广人','素材完成日期','广告账户','广告账户ID',metaAdIdLabel]),...advertisingAuditColumns];
      if(tableUpdates)headers.splice(headers.indexOf('素材URL'),1);
      download('广告命名_'+adFilters.platform.replace(' ','_')+'_'+M.now().slice(0,10)+'.csv',headers,advertisingFiltered().map(({naming:n,material:m,demand:d})=>{
        const c=adContext(n,m),a=M.advertisingAccount(n);
        const values=[...(google?[n.id,n.adName,label('campaignType',c.campaignType),c.sublevelType.map(value=>label('sublevelType',value)).join('、'),c.spu,label('materialCategory',c.materialCategory),c.materialVersion,n.landingPage,c.promoter,c.adCreatedAt,c.materialUrl,a.label,a.value,n.adId]:[n.id,n.adName,c.spu,c.platform,label('adPage',c.adPage),label('adMaterialSource',c.materialSource),m.id,materialName(m,d),m.url,c.promoter,c.completionDate,a.label,a.value,n.adId]),...(api.demandOnly?[c.createdAt,c.creator]:[])];
        if(tableUpdates)values.splice(google?10:8,1);
        return values;
      }));
      api.toast('已导出当前筛选范围内的广告命名');
    }
    function openTab(tab) {
      if(api.openTab)api.openTab(tab);
      else render(tab);
    }
    function render(tab=pageTab) {
      versionPreviewEntries=undefined;
      hideNamingRule?.();
      hideMaterialTableHelp?.();
      if(pageTab!==tab){recordFullscreen=false;materialView='table';fileBrowser?.reset();materialFiltersExpanded=false;adFiltersExpanded=false;materialSelection.clear();adSelection.clear();grid.clearSelection();pageTab=tab;}
      if(!can('demand:view')){root.innerHTML='<div class="vd-empty">当前账号没有查看视觉需求的权限。</div>';return;}
      const list=filtered(),count=list.length,pages=Math.max(1,Math.ceil(count/10));page=Math.min(page,pages);
      const tabButtons=api.openTab?'':tabs.map(([key,label])=>'<button type="button" data-vd-action="'+key+'" class="'+(pageTab===key?'active':'')+'">'+label+'</button>').join('');
      const tabCaption=api.demandOnly?'':'<span>需求 → 素材 → 广告命名</span>';
      const pageTitle=api.openTab?tabs.find(([key])=>key===pageTab)[1]:'视觉需求';
      const sectionLabel=api.demandOnly&&pageTab==='list'?'视觉需求在线表格':api.openTab?pageTitle+'列表':'需求、素材及广告命名';
      const pageBadge=api.demandOnly?'':'<span class="vd-phase-label">一期 · 业务记录</span>';
      const pageIntro=api.demandOnly?'':'<p>按制作分工管理视觉需求，每个需求记录一份素材信息。</p>';
      const tabBar=api.openTab?'':'<div class="vd-main-tabs">'+tabButtons+tabCaption+'</div>';
      const optionButton=api.openTab?'':'<div class="vd-page-actions"><button class="button secondary" data-vd-action="config" '+(!can('demand:config:manage')?'disabled':'')+'>配置维度选项值</button></div>';
      root.innerHTML='<header class="page-head vd-page-head"><div><div class="title-row"><h1>'+pageTitle+'</h1>'+pageBadge+'</div>'+pageIntro+'</div>'+optionButton+'</header>'+(storageProblem?'<div class="vd-alert">'+h(storageProblem)+'</div>':'')+'<section class="panel vd-list-panel" data-spec-id="demand-records-list" data-spec-label="'+sectionLabel+'">'+tabBar+(pageTab==='ads'?advertisingMarkup():pageTab==='materials'?materialMarkup():demandListMarkup())+'</section>';
      if(media&&pageTab==='materials'){media.hydrate(root);fileBrowser?.sync();updateMaterialCleanupBanner();}
    }
    function businessDemandForm(item) {
      const markup=api.formMarkup(item,{allowUnassignedOwner:!M.isDemandFieldRequired(item,'owner'),requireRequester:M.isDemandFieldRequired(item,'requester')});
      const anchor='<label class="field"><span class="field-label">需求SPU';
      const typeField=item.id?'<label class="field"><span class="field-label">需求类型</span><input value="'+h(typeLabel(item.demandType))+'" readonly aria-readonly="true"><input type="hidden" name="demandType" value="'+h(item.demandType||'')+'"><small class="vd-type-help">需求创建后不可修改类型。</small></label>':'<label class="field"><span class="field-label">需求类型 <em class="required-mark">*</em></span><select name="demandType" required>'+options(M.demandTypes,item.demandType||'','请选择需求类型')+'</select><small class="vd-type-help">后续支持通过平台任务流程制作。</small></label>';
      const full=markup.replace(anchor,typeField+anchor);
      const template=document.createElement('template');template.innerHTML=full;
      if(item.demandType!=='ad-team'){
        const reference=template.content.querySelector('[name="reference"]');if(reference){const wrapper=reference.closest('.field');wrapper.classList.add('vg-legacy-reference');reference.hidden=true;wrapper.insertAdjacentHTML('beforeend',window.VisualDemandReference.control(item,true));}
        return template.innerHTML;
      }
      const form=template.content.querySelector('form');form.classList.add('vd-ad-team-demand-form');
      const sections=[...form.querySelectorAll('.demand-form-section')];
      M.adTeamDemandFormSections.forEach((section,index)=>{
        const fields=(index===0?['demandType',...section.fields]:section.fields).map(name=>form.querySelector('[name="'+name+'"]')?.closest('.field')).filter(Boolean);
        sections[index].querySelector('.demand-form-grid').replaceChildren(...fields);
        sections[index].querySelector('.demand-form-section-title b').textContent=section.title;
      });
      for(const name of ['requestDate','ddl','priority']){const input=form.elements[name];input.required=M.isDemandFieldRequired(item,name);if(!input.required)input.closest('.field').querySelector('.required-mark')?.remove();}
      form.elements.requestDate.value=item.requestDate||'';
      // These dimensions are selected directly when the business-channel input is absent.
      ['channelCategory','materialType','expression'].forEach(field=>{
        const select=form.elements[field],selected=api.optionCode(field,item[field]||select.value||'',item.demandType);
        select.innerHTML=options(api.adOptions(field,item.demandType),selected,'请选择');
      });
      return template.innerHTML;
    }
    function bindBusinessDemandForm(existing,draft) {
      api.bindForm(existing);
      const form=$('#visualDemandForm');
      const applyOwnerMode=(initial=false)=>{const expression=form.elements.expression?.value||'',post=M.usesPostNumber(expression),field=form.elements.owner?.closest('.field');if(!field)return;
        const old=field.dataset.ownerMode,mode=post?'post':'person',required=M.isDemandFieldRequired(existing||draft,'owner');if(old===mode)return;field.dataset.ownerMode=mode;
        if(post||old){const value=initial?form.elements.owner.value:'';field.innerHTML='<span class="field-label">制作人'+(required?' <em class="required-mark">*</em>':'')+'</span>'+ownerControl({expression},value,required);}
        bindPostWarning(form,{...existing,...draft,expression,id:existing?.id});
      };applyOwnerMode(true);form.addEventListener('change',event=>{if(event.target.name==='expression')applyOwnerMode();});
      bindReference();
      function bindReference(){const button=form.querySelector('[data-reference-open]');if(button)button.onclick=event=>{event.preventDefault();window.VisualDemandReference.open({enhancedCards:api.visualDemandReferenceCards,record:{...existing,...draft,reference:form.querySelector('[name="reference"]').value},onSave:value=>{draft.reference=value.text;draft.referenceItems=value.items;form.querySelector('[name="reference"]').value=value.text;form.querySelector('.vg-reference-control').outerHTML=window.VisualDemandReference.control(draft,true);bindReference();}});};}
      if(existing)return;
      form.addEventListener('change',event=>{
        if(event.target.name!=='demandType')return;
        Object.assign(draft,Object.fromEntries(new FormData(form)));
        $('#dialogBody').innerHTML=businessDemandForm(draft);
        bindBusinessDemandForm(null,draft);
      });
    }
    function assignProducer(id) {
      if(!guard('demand:manage'))return;
      const d=demand(id);if(!d)return;
      if(d.status!=='待分配'){api.toast('需求已不处于待分配状态，请刷新列表','warning');return;}
      const influencer=d.demandType===M.influencerDemandType;
      api.openDialog(influencer?'填写帖子编号':'分配制作人',d.title+' · '+id,'<form id="vdAssignProducerForm" class="dialog-wide-content vd-form-grid"><label class="vd-form-full"><span>'+(influencer?'帖子编号':'制作人')+' <em class="required-mark">*</em></span>'+ownerControl(d,'',true)+'<small class="vd-type-help">分配成功后，需求进度状态更新为「待制作」。</small></label></form>','确认分配',()=>{
        const form=$('#vdAssignProducerForm');if(!form.reportValidity())return;
        if(!commit(()=>M.assignDemandProducer(store,id,form.elements.owner.value,actor,api.users.map(u=>u.name),api.demandOnly)))return;
        api.closeDialog();render();const warning=M.postNumberWarning(store,d,api.demandOnly,api.uniqueInfluencerPostNumber);api.toast((influencer?'帖子编号已保存':'制作人已分配')+'，需求已转为待制作'+(warning?'；'+warning:''),warning?'warning':'success');
      });bindPostWarning($('#vdAssignProducerForm'),d);
    }
    function batchSelection(records,operation) {
      if(!api.demandOnly||!guard('demand:manage'))return null;
      const G=window.VisualDemandGridModel;
      if(!G.batchEligibility(records,store,unifiedProgress)[operation]){api.toast('所选需求已不满足批量操作条件，请重新选择。','warning');return null;}
      return records.map(d=>({id:d.id,expected:G.version(d)}));
    }
    function saveBatchSelection(selection,operation,apply) {
      if(!guard('demand:manage')||(operation==='canExecute'&&!guard('demand:delivery:manage')))return false;
      const G=window.VisualDemandGridModel;
      return commit(()=>{
        const next=readLatestBusiness();
        const current=selection.map(({id,expected})=>{
          const d=next.demands.find(row=>row.id===id&&!row.deletedAt);
          if(!d||G.version(d)!==expected)throw new Error(id+'：需求已更新，请重新选择后操作。');
          return d;
        });
        if(!G.batchEligibility(current,next,unifiedProgress)[operation])throw new Error('所选需求已不满足批量操作条件，请重新选择。');
        current.forEach((d,index)=>{try{apply(next,d,index);}catch(error){throw new Error(d.id+'：'+error.message);}});
        store=next;
      });
    }
    function finishBatchDemand(message) {
      grid.clearSelection();api.closeDialog();render();api.toast(message);
    }
    function confirmCompleted(records){
      const rows=records.map(d=>{
        const material=materialsFor(d.id).find(item=>item.id===d.executionMaterialId);
        const name=d.executionMaterialName||material?.name||'';
        const preview=name?null:namingState(d,{owner:d.executionOwner??d.owner,completionDate:d.completionDate,version:d.version});
        return '<tr><td><strong>'+h(d.title||'—')+'</strong><small>'+h(d.id)+'</small></td><td>'+
          (name?'<div class="vd-copyable-material-name"><span>'+h(name)+'</span><button type="button" class="table-link vd-copy-material-name" data-vd-copy-completed-name="'+h(name)+'" aria-label="复制素材名称">复制</button></div>':api.namingPreviewMarkup(preview))+
          '</td><td>'+h(d.version||'—')+'</td><td>'+h(d.completionDate||'—')+'</td></tr>';
      }).join('');
      api.openDialog(records.length===1?'完成确认':'批量完成确认','以下 '+records.length+' 条需求已完成',
        '<div class="dialog-wide-content vg-preview vg-submit-preview vd-completion-confirm"><div class="vg-preview-scroll"><table><thead><tr><th scope="col">需求名称/ID</th><th scope="col">素材名称</th><th scope="col">版本</th><th scope="col">完成日期</th></tr></thead><tbody>'+rows+'</tbody></table></div></div>',
        '确认',api.closeDialog,'business',api.closeDialog);
      $('#mainDialog .dialog-cancel').hidden=true;
      $('#dialogBody').onclick=event=>{
        const copy=event.target.closest('[data-vd-copy-completed-name]');
        if(copy)copyMaterialName(copy.dataset.vdCopyCompletedName);
      };
    }
    function batchAssignProducer(records) {
      const selection=batchSelection(records,'canAssign');if(!selection)return;
      const users=api.users.map(u=>({value:u.name,label:u.name+' · '+u.department}));
      api.openDialog('批量分配制作人','已选择 '+selection.length+' 条待分配需求','<form id="vdBatchAssignForm" class="dialog-wide-content vd-form-grid"><label class="vd-form-full"><span>制作人 <em class="required-mark">*</em></span><select name="owner" required>'+options(users,'','请选择制作人')+'</select><small class="vd-type-help">将所选需求分配给同一制作人，进度状态更新为「待制作」。</small></label></form>','确认分配',()=>{
        const form=$('#vdBatchAssignForm');if(!form.reportValidity())return;
        const owner=form.elements.owner.value,validOwners=api.users.map(u=>u.name);
        if(!validOwners.includes(owner)){api.toast('请选择平台内的制作人。','warning');return;}
        if(!saveBatchSelection(selection,'canAssign',(next,d)=>M.assignDemandProducer(next,d.id,owner,actor,validOwners,api.demandOnly)))return;
        finishBatchDemand('已为 '+selection.length+' 条需求分配制作人');
      });
    }
    function executionMaterialAddress(d,date) {
      if(api.compactDeliveryEditing&&d.demandType===M.influencerDemandType)
        return M.safeUrl(d.influencerHomepage)?String(d.influencerHomepage).trim():'';
      return d.owner?M.generateMaterialAddress({completionDate:date,producer:d.owner,businessChannel:label('businessChannel',d.businessChannel),channelCategory:label('channelCategory',d.channelCategory),spu:d.spu||''}):'';
    }
    function executionStatusMenu(id,currentStatus='') {
      const items=M.executionStatuses.map(status=>'<button type="button" data-vd-flow-status="'+h(status)+'"'+(status===currentStatus?' aria-current="true"':'')+'>'+h(M.progressLabel(status))+'</button>').join('');
      return '<div id="'+id+'" class="vd-execution-status-menu" popover role="group" aria-label="流转进度状态">'+items+'</div>';
    }
    function showExecutionStatusMenu(id) {
      const menu=$('#'+id),trigger=$('#dialogConfirm'),rect=trigger.getBoundingClientRect();
      menu.style.right=(window.innerWidth-rect.right)+'px';menu.style.bottom=(window.innerHeight-rect.top+6)+'px';
      menu.togglePopover({source:trigger});
      if(menu.matches(':popover-open'))(menu.querySelector('[aria-current]')||menu.querySelector('button'))?.focus();
    }
    function versionLookupButton() {
      const label='查看除版本外同命名素材';
      return '<button type="button" data-vd-related-versions aria-expanded="false" aria-label="'+label+'" title="'+label+'"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="10" height="12" rx="1.8"/><path d="M6 5.5h4M6 8h4M6 10.5h3"/></svg></button>';
    }
    function versionEditor(value,id,accessibleName='版本') {
      if(completionVersions)return '<div class="vd-version-editor"><div class="vd-version-label"><label for="'+id+'">版本</label>'+versionLookupButton()+
        '</div><input id="'+id+'" name="version" aria-label="'+h(accessibleName)+'" value="'+h(value)+'" placeholder="完成后自动生成" readonly></div>';
      return '<div class="vd-version-editor"><div class="vd-version-label"><label for="'+id+'">版本 <em class="required-mark">*</em></label>'+
        versionLookupButton()+'</div>'+
        (tableUpdates?versionInput.markup('id="'+id+'" name="version" aria-label="'+h(accessibleName)+'" aria-describedby="'+id+'-error" required',value):
          '<input id="'+id+'" name="version" aria-label="'+h(accessibleName)+'" aria-describedby="'+id+'-error" required maxlength="'+M.demandVersionMaxLength+'" value="'+h(value)+'">')+
        '<small id="'+id+'-error" class="vd-version-error" data-vd-version-error role="alert" hidden></small></div>';
    }
    function executionVersionTarget(d,defaults,material,values){
      const previous=material?M.materialVersion(material,d):defaults.version,digits=M.versionDigits(previous);
      return {demandId:d.id,materialId:material?.id,preferredVersion:tableUpdates?(digits?'V'+digits:M.defaultDemandVersion):previous,
        nameFor:version=>namingState(d,{...values,owner:defaults.owner,version}).name};
    }
    const versionEntries=()=>M.materialVersionEntries(readLatestBusiness(),versionConfig);
    function compactVersion(d){
      if(completionVersions)return d.status==='已完成'?d.version||'':'';
      const target=M.compactDeliveryTarget(store,d,versionConfig);
      versionPreviewEntries??=M.materialVersionEntries(store,versionConfig);
      return M.planMaterialVersions(versionPreviewEntries,[target])[0].version;
    }
    const relatedVersionPageSize=5;
    function relatedVersionTable(rows,page=1,emptyMessage='暂无数据'){
      const pages=Math.ceil(rows.length/relatedVersionPageSize),start=(page-1)*relatedVersionPageSize;
      const pageRows=rows.slice(start,start+relatedVersionPageSize);
      const pagination=pages>1?'<nav class="vd-related-versions-pages" aria-label="同命名素材分页">'+
        '<button type="button" class="button secondary" data-vd-version-page="prev"'+(page===1?' disabled':'')+'>上一页</button>'+
        '<span role="status">'+page+' / '+pages+'</span>'+
        '<button type="button" class="button secondary" data-vd-version-page="next"'+(page===pages?' disabled':'')+'>下一页</button></nav>':'';
      return '<p class="vd-related-versions-intro">以下为当前素材命名除版本外同命名素材名称：</p>'+
        '<p class="vd-related-versions-note">不包含未完成的需求素材命名</p>'+
        '<table aria-label="同命名素材"><thead><tr><th scope="col">需求ID</th><th scope="col">素材名称</th></tr></thead><tbody>'+
        (pageRows.map(({demandId,name})=>'<tr><td>'+h(demandId||'—')+'</td><td>'+h(name)+'</td></tr>').join('')||
          '<tr><td class="vd-related-versions-empty" colspan="2">'+h(emptyMessage)+'</td></tr>')+'</tbody></table>'+pagination;
    }
    function bindVersionLookup(scope,getTargets,{showDemandIds=false}={}){
      const bubble=document.createElement('div');
      bubble.id=M.uid('vd-related-versions');bubble.className='vd-related-versions';bubble.setAttribute('popover','auto');
      if(showDemandIds)bubble.classList.add('vd-related-versions-with-table');
      bubble.setAttribute('role','region');bubble.setAttribute('aria-label','除版本外同命名素材');
      let trigger=null,relatedRows=[],relatedPage=1;
      const close=()=>{if(bubble.matches(':popover-open'))bubble.hidePopover();};
      const position=()=>{
        const rect=trigger.getBoundingClientRect(),box=bubble.getBoundingClientRect();
        bubble.style.left=Math.max(12,Math.min(rect.left,innerWidth-box.width-12))+'px';
        bubble.style.top=(rect.bottom+8+box.height<=innerHeight?rect.bottom+8:Math.max(12,rect.top-box.height-8))+'px';
      };
      bubble.addEventListener('beforetoggle',event=>{
        if(event.newState==='closed'){trigger?.setAttribute('aria-expanded','false');trigger=null;relatedRows=[];bubble.replaceChildren();}
      });
      if(showDemandIds)bubble.addEventListener('click',event=>{
        const control=event.target.closest('[data-vd-version-page]');
        if(!control||control.disabled)return;
        const direction=control.dataset.vdVersionPage;
        relatedPage+=direction==='next'?1:-1;
        bubble.innerHTML=relatedVersionTable(relatedRows,relatedPage);
        position();
        bubble.scrollTop=0;
        const preferred=bubble.querySelector('[data-vd-version-page="'+direction+'"]:enabled');
        (preferred||bubble.querySelector('[data-vd-version-page]:enabled'))?.focus({preventScroll:true});
      });
      scope.addEventListener('keydown',event=>{
        if(event.key!=='Escape'||!bubble.matches(':popover-open'))return;
        event.preventDefault();event.stopPropagation();
        const button=trigger;
        close();button?.focus();
      },true);
      scope.addEventListener('click',event=>{
        const button=event.target.closest('[data-vd-related-versions]');
        if(!button||!scope.contains(button))return;
        const wasOpen=trigger===button&&bubble.matches(':popover-open');
        close();
        if(wasOpen)return;
        let content;
        try{
          const existing=versionEntries();
          const matches=getTargets(button).map(target=>M.matchingMaterialEntries(existing,target));
          const entries=matches.flatMap(list=>list||[]);
          if(showDemandIds){
            const unique=new Map(entries.map(entry=>[JSON.stringify([entry.demandId,entry.name]),entry]));
            relatedRows=[...unique.values()];
            relatedPage=1;
            content=relatedVersionTable(relatedRows,relatedPage);
          }
          else{
            const names=[...new Set(entries.map(entry=>entry.name))];
            content=names.length?'<ul>'+names.map(name=>'<li>'+h(name)+'</li>').join('')+'</ul>':
              '<p>'+(matches.some(Boolean)?'暂无同命名素材':'请先补齐素材命名信息')+'</p>';
          }
        }catch{content=showDemandIds?relatedVersionTable([],1,'暂时无法读取素材，请重试'):'<p>暂时无法读取素材，请重试</p>';}
        if(!bubble.isConnected)scope.append(bubble);
        bubble.innerHTML=content;trigger=button;
        bubble.showPopover({source:button});
        position();
        button.setAttribute('aria-controls',bubble.id);button.setAttribute('aria-expanded','true');
      });
      return close;
    }
    function bindMaterialVersionFields(form,controls,describe,update,{automatic=false}={}){
      const inputs=controls.map(control=>control.querySelector('input[name="version"]'));
      const edited=new Set();
      const targets=()=>inputs.map((input,index)=>({...describe(index),version:versionInput.read(input),manual:!automatic||edited.has(input)}));
      const close=bindVersionLookup(form,button=>[targets()[controls.indexOf(button.closest('.vd-version-editor'))]]);
      const refresh=()=>{
        const candidates=targets();
        let existing;
        try{existing=versionEntries();}catch{existing=M.materialVersionEntries(store,versionConfig);}
        M.planMaterialVersions(existing,candidates).forEach(({version,error},index)=>{
          const input=inputs[index],message=controls[index].querySelector('[data-vd-version-error]');
          if(!candidates[index].manual)versionInput.write(input,version);
          input.setCustomValidity(error);
          input.setAttribute('aria-invalid',String(Boolean(error)));
          message.textContent=error;
          message.hidden=!error;
          update(index);
        });
      };
      form.addEventListener('input',event=>{
        if(!['version','completionDate'].includes(event.target.name))return;
        if(event.target.name==='version')edited.add(event.target);
        close();refresh();
      });
      form.addEventListener('change',event=>{if(event.target.name==='materialId'){close();refresh();}});
      refresh();
      return {refresh};
    }
    function batchExecutionVersions(rows,values,editedVersions) {
      const versions=rows.map(({defaults},index)=>editedVersions.has(index)?values[index].version:defaults.version);
      const nameFor=(index,version)=>{
        const {d,defaults}=rows[index];
        return namingState(d,{...values[index],owner:defaults.owner,version}).name;
      };
      const groups=new Map();
      rows.forEach((_,index)=>{
        const baseName=nameFor(index,'V1');if(!baseName)return;
        if(!groups.has(baseName))groups.set(baseName,[]);
        groups.get(baseName).push(index);
      });
      for(const group of groups.values()){
        if(group.length<2)continue;
        const usedNames=new Set(group.filter(index=>editedVersions.has(index)).map(index=>nameFor(index,versions[index])));
        const automatic=[];
        for(const index of group){
          if(editedVersions.has(index))continue;
          const {d}=rows[index];
          const savedName=d.executionUpdatedAt&&String(d.version??'').trim()&&nameFor(index,versions[index]);
          if(savedName&&!usedNames.has(savedName))usedNames.add(savedName);
          else automatic.push(index);
        }
        let sequence=1;
        for(const index of automatic){
          let version,name;
          do{version='V'+sequence++;name=nameFor(index,version);}while(usedNames.has(name));
          versions[index]=version;
          usedNames.add(name);
        }
      }
      return versions;
    }
    function batchExecuteDemand(records) {
      const selection=batchSelection(records,'canExecute');if(!selection||!guard('demand:delivery:manage'))return;
      const rows=[];
      for(const d of records){
        const mats=materialsFor(d.id),material=mats.length===1?mats[0]:mats.find(m=>m.id===d.executionMaterialId);
        if(mats.length>1&&!material){api.toast(d.id+' 存在多份历史素材，请单独执行该需求并选择要更新的素材。','warning');return;}
        rows.push({d,material,defaults:{...M.visualExecutionDefaults(d,actor),owner:d.owner||''}});
      }
      const rowAddress=({d,material},date)=>{
        if(media&&d.demandType==='visual-team'&&material?.media&&d.executionUrlMode!=='auto')
          return {url:material.url||'',urlMode:'manual'};
        return {url:executionMaterialAddress(d,date),urlMode:'auto'};
      };
      const currentStatus=records.every(d=>d.status===records[0].status)?records[0].status:'';
      const menuId='vdBatchExecutionStatusMenu';
      const editedVersions=new Set();
      const initialVersions=versionConfig?rows.map(({d,defaults})=>completionVersions?compactVersion(d):defaults.version):batchExecutionVersions(rows,rows.map(({defaults})=>defaults),editedVersions);
      const rowMarkup=({d,defaults},index)=>{
        const version=initialVersions[index];
        const state=namingState(d,{...defaults,version});
        const versionLabel=h(d.id+' 版本');
        const versionField=completionVersions?'<input name="version" aria-label="'+versionLabel+'" placeholder="完成后自动生成" readonly>':
          versionConfig?versionEditor(version,'vdBatchVersion'+index,d.id+' 版本'):
          '<input name="version" aria-label="'+versionLabel+'" required maxlength="200" value="'+h(version)+'">';
        const copy=completionVersions?'':'<button type="button" class="vd-batch-name-copy" data-batch-copy-execution-name="'+h(state.name||'')+'" title="复制素材名称" aria-label="'+h('复制素材名称 '+d.id)+'"'+(state.name?'':' disabled')+'></button>';
        return '<tr data-vd-batch-execution-row><td><strong>'+h(d.title||'未命名需求')+'</strong><small>'+h(d.id)+'</small></td>'+
          '<td><div class="naming-preview-field vd-batch-name-preview"><output data-batch-execution-name aria-label="素材名称">'+api.namingPreviewMarkup(state)+'</output>'+copy+'</div></td>'+
          '<td><output class="naming-preview-field" data-batch-execution-url aria-label="素材URL">'+h(rowAddress(rows[index],defaults.completionDate).url)+'</output></td>'+
          '<td>'+versionField+'</td>'+
          '<td><input name="completionDate" aria-label="'+h(d.id+' 完成日期')+'" type="date" required value="'+h(defaults.completionDate)+'"></td></tr>';
      };
      const body='<form id="vdBatchExecutionForm" class="dialog-wide-content vd-visual-execution vd-batch-execution"><div class="vd-batch-execution-scroll"><table class="vd-batch-execution-table"><thead><tr><th>需求名称 / ID</th><th>素材名称</th><th>素材URL</th><th>版本'+(completionVersions?'':' *')+'</th><th>完成日期 *</th></tr></thead><tbody>'+rows.map(rowMarkup).join('')+'</tbody></table></div>'+executionStatusMenu(menuId,currentStatus)+'</form>';
      api.openDialog('批量执行需求','已选择 '+rows.length+' 条需求',body,'批量流转进度状态',()=>showExecutionStatusMenu(menuId));
      const form=$('#vdBatchExecutionForm'),menu=$('#'+menuId),controls=[...form.querySelectorAll('[data-vd-batch-execution-row]')];
      const versionControls=controls.map(control=>control.querySelector('[name="version"]'));
      const readRow=index=>({version:completionVersions?initialVersions[index]:versionInput.read(versionControls[index]),completionDate:controls[index].querySelector('[name="completionDate"]').value});
      const updateRow=index=>{
        const {d,defaults}=rows[index],values=readRow(index),control=controls[index];
        const state=namingState(d,{...values,owner:defaults.owner});
        control.querySelector('[data-batch-execution-name]').innerHTML=api.namingPreviewMarkup(state);
        const copy=control.querySelector('[data-batch-copy-execution-name]');
        if(copy){copy.dataset.batchCopyExecutionName=state.name||'';copy.disabled=!state.name;}
        control.querySelector('[data-batch-execution-url]').textContent=rowAddress(rows[index],values.completionDate).url;
      };
      const versionTarget=index=>{
        const {d,defaults,material}=rows[index];
        return executionVersionTarget(d,defaults,material,readRow(index));
      };
      const versionFields=versionConfig&&!completionVersions?bindMaterialVersionFields(form,controls,versionTarget,updateRow,{automatic:true}):null;
      if(completionVersions){
        form.oninput=event=>{if(event.target.name==='completionDate')updateRow(controls.indexOf(event.target.closest('[data-vd-batch-execution-row]')));};
      }else if(!versionConfig)form.oninput=event=>{
        if(!['version','completionDate'].includes(event.target.name))return;
        const index=controls.indexOf(event.target.closest('[data-vd-batch-execution-row]'));
        if(index<0)return;
        if(event.target.name==='version')editedVersions.add(index);
        const values=rows.map((_,rowIndex)=>readRow(rowIndex));
        const versions=batchExecutionVersions(rows,values,editedVersions);
        versions.forEach((version,rowIndex)=>{
          const changed=versionControls[rowIndex].value!==version;
          if(changed)versionControls[rowIndex].value=version;
          if(changed||rowIndex===index)updateRow(rowIndex);
        });
      };
      form.onsubmit=event=>{event.preventDefault();$('#dialogConfirm').click();};
      form.onclick=event=>{
        const copy=event.target.closest('[data-batch-copy-execution-name]');
        if(copy){if(copy.dataset.batchCopyExecutionName)copyMaterialName(copy.dataset.batchCopyExecutionName);return;}
        const choice=event.target.closest('[data-vd-flow-status]');if(!choice)return;
        menu.hidePopover();versionFields?.refresh();if(!form.reportValidity())return;
        const status=choice.dataset.vdFlowStatus,values=rows.map((_,index)=>readRow(index));
        if(!saveBatchSelection(selection,'canExecute',(next,d,index)=>{
          const row=rows[index];
          const input={...values[index],status,materialId:row.material?.id||'',...rowAddress({...row,d},values[index].completionDate)};
          if(media&&d.demandType==='visual-team'&&row.material?.media)input.media=row.material.media;
          M.saveDemandExecution(next,d.id,input,actor,[],namingState,api.demandOnly,versionConfig);
        }))return;
        const completed=completionVersions&&status==='已完成'?rows.filter(({d})=>d.status!=='已完成').map(({d})=>demand(d.id)):[];
        if(completed.length){grid.clearSelection();render();confirmCompleted(completed);return;}
        finishBatchDemand('已将 '+selection.length+' 条需求的进度状态更新为「'+M.progressLabel(status)+'」');
      };
    }
    function executeDemand(id) {
      const d=demand(id);if(!d)return;
      if(completesOnSubmit(d.demandType))return;
      if(d.submissionState==='draft'){api.toast('请先提交需求，再执行制作','warning');return;}
      if(d.status==='待分配'){assignProducer(id);return;}
      const reexecuting=api.demandOnly&&M.canReexecuteDemand(store,d);
      if((!M.canExecuteDemand(d)&&!reexecuting)||!guard('demand:manage')||!guard('demand:delivery:manage'))return;
      if(!(api.demandOnly?M.currentDemandTypes:M.demandTypes).some(type=>type.value===d.demandType)){api.toast('该需求缺少需求类型，请联系管理员补齐','warning');return;}
      const expectedVersion=window.VisualDemandGridModel.version(d);
      const defaults={...M.visualExecutionDefaults(d,actor),owner:d.owner||''};
      if(completionVersions)defaults.version=compactVersion(d);
      const mats=materialsFor(id),selected=mats.length===1?mats[0]:mats.find(m=>m.id===d.executionMaterialId);
      const useMedia=media&&d.demandType==='visual-team'&&!reexecuting;
      const urlRequired=!useMedia&&!M.isCompactDemandType(d.demandType);
      const generated=date=>executionMaterialAddress(d,date);
      const initialAuto=generated(defaults.completionDate);
      const savedAddress=useMedia&&selected?selected.url||'':(d.executionUpdatedAt||d.materialUrlUpdatedAt)?(d.executionUrl??selected?.url??''):'';
      let manualAddress=d.executionUrlMode==='manual'||Boolean(savedAddress)&&(!d.executionUrlMode&&savedAddress!==initialAuto);
      const address=manualAddress?savedAddress:initialAuto;
      const addressMode=()=>manualAddress?'已手动修改；变更完成日期时保留当前地址。':'已按规则生成，可手动修改。';
      const cycle=date=>{
        const days=M.productionDays(d.requestDate,date,api.demandOnly);
        if(api.demandOnly)return days===null?'':days+'天';
        return days===null?(!urlRequired&&!d.requestDate?'':'待补充日期'):days<0?'完成日期早于下需日期':String(days);
      };
      const required='<em class="required-mark">*</em>';
      const materialField=mats.length>1
        ?'<label class="vd-form-full">本次更新的素材记录 <select name="materialId" required>'+options(mats.map(m=>({value:m.id,label:m.name+' · '+m.id})),selected?.id||'','请选择历史素材记录')+'</select><small class="vd-warning">该需求有多份历史素材，选择本次要更新的记录；其余记录保留。</small></label>'
        :'<input type="hidden" name="materialId" value="'+h(selected?.id||'')+'">';
      const urlField=materialUrlField('vdExecutionAddress',address,addressMode(),urlRequired,'vdExecutionAddressMode',Boolean(useMedia));
      let previewState=namingState(d,defaults);
      const body='<form id="vdVisualExecutionForm" class="dialog-wide-content vd-form-grid vd-visual-execution">'+
        '<section class="vd-execution-priority vd-form-full"><div class="vd-execution-priority-fields">'+
        '<label><span>进度状态</span><input name="status" readonly value="'+h(M.progressLabel(d.status))+'"></label>'+
        '<label><span>完成日期 '+required+'</span><input type="date" name="completionDate" required value="'+h(defaults.completionDate)+'"></label></div></section>'+
        (versionConfig?versionEditor(defaults.version,'vdExecutionVersion'):'<label><span>版本 '+required+'</span><input name="version" required maxlength="'+M.demandVersionMaxLength+'" value="'+h(defaults.version)+'" placeholder="例如：'+h(M.defaultDemandVersion)+'"></label>')+
        '<label>制作周期 <div class="vd-cycle-control"><input name="productionDays" readonly value="'+h(cycle(defaults.completionDate))+'">'+(api.demandOnly?'':'<span>天</span>')+'</div>'+
        '<small class="vd-type-help">下需日期：'+h(M.dateValue(d.requestDate)||(!urlRequired?'未填写，制作周期不计算':'待补充'))+(api.demandOnly?'；按周一至周五计算，工作日数减 1，最少 1 天。':'；按完成日期与下需日期的自然日差自动计算，同日为0天。')+'</small></label>'+
        materialField+namingField(previewState,'vdExecutionMaterialName',d.demandType)+
        (useMedia ? media.markup(urlField,{hideAddressLabel:true}) : urlField)+
        executionStatusMenu('vdExecutionStatusMenu',d.status)+'</form>';
      api.openDialog(reexecuting?'重新执行需求':'执行需求',d.title+' · '+id,body,'流转进度状态',()=>showExecutionStatusMenu('vdExecutionStatusMenu'));
      const form=$('#vdVisualExecutionForm'),menu=$('#vdExecutionStatusMenu');
      const materialControl=useMedia?media.connect(form.querySelector('[data-material-input]'),{
        initial:selected?.media,url:savedAddress,manual:manualAddress,generate:()=>generated(form.elements.completionDate.value)
      }):null;
      const copyButton=form.querySelector('[data-vd-copy-execution-name]');
      const update=()=>{
        const {completionDate,version,productionDays,url}=form.elements;
        productionDays.value=cycle(completionDate.value);
        previewState=namingState(d,{owner:defaults.owner,completionDate:completionDate.value,version:versionInput.read(version)});
        $('#vdExecutionMaterialName').innerHTML=api.namingPreviewMarkup(previewState);
        if(copyButton)copyButton.disabled=!previewState.name;
        if(!manualAddress)url.value=generated(completionDate.value);
        $('#vdExecutionAddressMode').textContent=addressMode();
      };
      const versionTarget=()=>executionVersionTarget(d,defaults,
        mats.find(item=>item.id===form.elements.materialId.value),{completionDate:form.elements.completionDate.value});
      const versionFields=versionConfig&&!completionVersions?bindMaterialVersionFields(form,[form],versionTarget,update,{automatic:true}):null;
      if(completionVersions)bindVersionLookup(form,()=>[versionTarget()]);
      form.oninput=event=>{
        if(event.target.name==='url')manualAddress=true;
        if(event.target.name==='url'||(!versionFields&&['completionDate','version'].includes(event.target.name)))update();
      };
      if(materialControl&&mats.length>1)form.elements.materialId.addEventListener('change',()=>{
        const target=mats.find(item=>item.id===form.elements.materialId.value);
        const url=target?.url||'',auto=generated(form.elements.completionDate.value);
        manualAddress=Boolean(url&&url!==auto);
        materialControl.loadRecord(target?.media,url,manualAddress);
        update();
      });
      form.onsubmit=event=>{event.preventDefault();$('#dialogConfirm').click();};
      form.onclick=async event=>{
        if(event.target.closest('[data-vd-copy-execution-name]')){if(previewState.name)copyMaterialName(previewState.name);return;}
        if(event.target.closest('[data-vd-regenerate-address]')){manualAddress=false;update();return;}
        const choice=event.target.closest('[data-vd-flow-status]');
        if(!choice||materialControl?.busy)return;
        menu.hidePopover();
        versionFields?.refresh();
        if(!form.reportValidity())return;
        const input=Object.fromEntries(new FormData(form));
        input.version=versionInput.read(form.elements.version);
        input.status=choice.dataset.vdFlowStatus;
        input.urlMode=manualAddress?'manual':'auto';
        const saveDelivery=payload=>commit(()=>{
          store=readLatestBusiness();
          const current=demand(id);
          if(!current||window.VisualDemandGridModel.version(current)!==expectedVersion)throw new Error('需求已更新，请重新打开执行需求。');
          if(reexecuting&&!M.canReexecuteDemand(store,current))throw new Error('交付素材已发生变化，请重新打开需求。');
          M.saveDemandExecution(store,id,{...input,...payload},actor,[],namingState,api.demandOnly,versionConfig);
        });
        if(!(materialControl?await materialControl.save(saveDelivery):saveDelivery()))return;
        api.closeDialog();render();
        if(completionVersions&&input.status==='已完成'&&d.status!=='已完成'){confirmCompleted([demand(id)]);return;}
        api.toast(reexecuting?'已重新执行需求，进度状态为「'+M.progressLabel(input.status)+'」':input.status===d.status?'执行信息已保存':'进度状态已更新为「'+M.progressLabel(input.status)+'」');
      };
      form.elements.completionDate.focus();
    }
    function confirmDeleteDemand(id) {
      if(!guard('demand:manage'))return;const d=demand(id);if(!d)return;
      if(!M.canDeleteDemand(d)){api.toast('仅待分配、待制作、项目暂停的需求支持删除','warning');return;}
      api.openDialog('删除视觉需求',d.id,'<div class="vd-delete-confirm"><p>确认删除该视觉需求？</p><dl><dt>需求名称</dt><dd>'+h(d.title)+'</dd><dt>需求ID</dt><dd>'+h(d.id)+'</dd><dt>进度状态</dt><dd>'+h(d.status)+'</dd></dl><small>删除后，该需求将从视觉需求列表移除。</small></div>','确认删除',()=>{
        if(!commit(()=>M.deleteDemand(store,id,actor)))return;
        api.closeDialog();render();api.toast('视觉需求已删除');
      });
    }
    function editDemand(id='',returnToDetail=false) {
      if(!guard('demand:manage'))return;
      const existing=id?demand(id):null;
      if(existing){try{M.assertDemandMutable(existing);}catch(error){api.toast(error.message,'warning');return;}}
      const draft={...existing};
      api.openDialog(existing?'编辑视觉需求':'新建视觉需求',existing?existing.id:'登记需求后，可直接记录人工或 AI 制作的交付素材。',businessDemandForm(existing||{}),existing?'保存修改':'保存需求',()=>{
        const type=$('#visualDemandForm').elements.demandType.value;const raw=api.readForm(existing,{allowUnassignedOwner:!M.isDemandFieldRequired(existing||{},'owner'),requireRequester:M.isDemandFieldRequired({demandType:type},'requester')});if(!raw)return;try{M.validateProducer(raw,raw.owner,api.users.map(u=>u.name),false);}catch(error){api.toast(error.message,'warning');return;}
        if(raw.demandType!=='ad-team')raw.referenceItems=M.clone(draft.referenceItems||existing?.referenceItems||[]);
        const value=M.prepareAdTeamDemandValues(existing,raw,label('channelCategory',raw.channelCategory));
        let prepared;try{prepared=M.prepareDemandRecord(existing,value);}catch(error){api.toast(error.message,'warning');return;}
        const record={...prepared,id:existing?.id||M.uid('VD'),source:existing?.source||{system:'PLATFORM'},executionMethod:existing?.executionMethod||'人工制作',logs:existing?.logs||[]};
        if(!commit(()=>{if(existing)M.assertDemandMutable(demand(existing.id));if(record.executionUpdatedAt&&record.completionDate){const days=M.productionDays(record.requestDate,record.completionDate,api.demandOnly);if((days===null&&(M.isDemandFieldRequired(record,'requestDate')||String(record.requestDate??'').trim()))||M.dateValue(record.requestDate)>M.dateValue(record.completionDate))throw new Error('下需日期须有效且不能晚于已记录的完成日期。');record.productionDays=days;}if(['已交付','已关闭','已完成'].includes(record.status))M.assertCompletion(store,record);if(existing)store.demands.splice(store.demands.findIndex(v=>v.id===existing.id),1,record);else store.demands.unshift(record);const changes=existing?Object.keys(value).filter(k=>!['updatedAt','linkedTaskIds','logs'].includes(k)&&JSON.stringify(value[k])!==JSON.stringify(existing[k])):[];M.appendLog(record,existing?'编辑需求':'创建需求',existing?'更新字段：'+(changes.join('、')||'基础信息'):'需求已登记，可分配制作并记录交付',actor);}))return;
        api.closeDialog();render();api.toast('需求已保存');if(returnToDetail)detail(record.id,'base');
      });bindBusinessDemandForm(existing,draft);
    }
    const field=(name,value,wide=false,empty='—')=>'<div class="detail-field'+(wide?' detail-field-wide':'')+'"><span>'+h(name)+'</span><b>'+h(value||empty)+'</b></div>';
    function baseMarkup(d) {
      const direction=tableUpdates&&d.demandType==='visual-team'
        ?[['需求方向',label('demandDirection',d.demandDirection,d.demandType)]]:[];
      const pairs=[['需求名称',d.title],['需求类型',typeLabel(d.demandType)],['需求 ID',d.id],['需求 SPU',d.spu],...direction,['业务渠道',label('businessChannel',d.businessChannel)],['产品级别',label('productLevel',d.productLevel)],['需求来源',label('demandSource',d.demandSource)],['下需时间',d.requestDate],['DDL',d.ddl],['渠道归类',label('channelCategory',d.channelCategory)],['素材格式',label('materialType',d.materialType)],['表达方式',label('expression',d.expression,d.demandType)],['主卖点',label('mainSellingPoint',d.mainSellingPoint)],['辅助卖点',label('secondarySellingPoint',d.secondarySellingPoint)],['场景',label('scene',d.scene)],['模特体型',label('bodyType',d.bodyType)],['素材类型',label('materialCategory',d.materialCategory)],['需求对接人',d.requester],['制作人',d.owner],['优先级',d.priority],['创建时间',d.createdAt]];
      return '<section class="detail-section"><h3 class="detail-section-title">需求信息</h3><div class="detail-fields">'+pairs.map(([n,v])=>field(n,v)).join('')+'</div></section><section class="detail-section"><h3 class="detail-section-title">制作与投放说明</h3><div class="detail-fields">'+[['制作要求',d.requirements],['FB 信息',d.fbInfo],['EDM 信息',d.edmInfo]].map(([n,v])=>field(n,v,true)).join('')+'<div class="detail-field detail-field-wide"><span>制作参考</span>'+window.VisualDemandReference.control(d,false)+'</div>'+'</div></section>';
    }
    function deliveryMarkup(d) {
      const info=completesOnSubmit(d.demandType)&&d.submissionState==='draft'&&!d.completionDate&&!d.executionUrl
        ?null:M.demandDeliverySummary(store,d.id);
      const url=info?.url||'',safe=M.safeUrl(url);
      const linked=info?store.materials.find(m=>m.id===d.executionMaterialId&&m.demandId===d.id):null;
      const nameState=info?(linked?materialNaming(linked,d):namingState(d,info)):null;
      const deliveryName=nameState?.name||'';
      const nameField='<div class="detail-field detail-field-wide"><span>素材名称</span><b class="vd-copyable-material-name"><span>'+(deliveryName?h(deliveryName):nameState?api.namingPreviewMarkup(nameState):'—')+'</span>'+(deliveryName?'<button type="button" class="table-link vd-copy-material-name" data-vd-copy-material-name="'+h(deliveryName)+'" aria-label="复制素材名称">复制</button>':'')+'</b></div>';
      const urlField='<div class="detail-field detail-field-wide vd-delivery-url"><span>素材URL</span><b>'+(safe?'<a class="table-link" href="'+h(safe)+'" target="_blank" rel="noopener noreferrer">'+h(url)+' ↗</a>':materialAddressMarkup(url))+'</b></div>';
      const cycle=api.demandOnly?demandCycleText(d):info&&info.productionDays!==null?info.productionDays+' 天':'';
      const fileMaterials=media?materialsFor(d.id).filter(material=>media.mediaFiles(material.media).length):[];
      const fileSections=fileMaterials.map(material=>media.fileSectionMarkup(material.media,{
        materialId:material.id,label:fileMaterials.length>1?'素材文件 · '+materialName(material,d):'素材文件'
      })).join('')||(media&&linked&&!linked.deletedAt?field('素材文件','',true):'');
      return (!info&&!fileMaterials.length?'<p class="vd-delivery-empty">'+(completesOnSubmit(d.demandType)?'暂无交付素材。':'尚未通过「执行需求」填写交付信息。')+'</p>':'')+'<section class="detail-section vd-delivery-summary"><h3 class="detail-section-title">交付素材</h3><div class="detail-fields">'+nameField+fileSections+urlField+field('版本',info?.version)+field(d.demandType===M.influencerDemandType?'帖子编号':'制作人',info?.owner)+field('完成日期',info?.completionDate)+(completesOnSubmit(d.demandType)?'':field('制作周期',cycle,false,api.demandOnly?'':'—'))+'</div></section>';
    }
    function connectDeliveryFiles(scope){
      if(!media)return;
      media.hydrate(scope);
      for(const button of scope.querySelectorAll('[data-delivery-package]'))button.onclick=()=>{
        const material=store.materials.find(item=>item.id===button.dataset.deliveryPackage&&!item.deletedAt);
        if(!material){api.toast('素材已删除，请刷新后重试','warning');return;}
        media.downloadPackage(button,material.media,materialName(material,demand(material.demandId)));
      };
    }
    function detail(id,tab='base') {
      const d=demand(id);if(!d)return;
      if(!['base','materials'].includes(tab))tab='base';
      const content=tab==='materials'?deliveryMarkup(d):baseMarkup(d);
      api.openDialog('视觉需求详情',d.id,'<div class="dialog-wide-content vd-detail"><div class="vd-detail-summary"><div><h2>'+h(d.title)+'</h2><p>'+h(d.requester||'未分配对接人')+' → '+h(d.owner||'未分配制作人')+' · DDL '+h(d.ddl||'待补充')+'</p></div><div>'+badge(d.status)+(M.canModifyDemand(d)?' <button class="button secondary" data-vd-command="edit-demand" '+(!can('demand:manage')?'disabled':'')+'>编辑需求</button>':'')+'</div></div>'+(incomplete(d)?'<div class="vd-alert">'+h(deletedDelivery(d)?'交付素材已从素材页删除；需求完成状态与原交付记录保留。':!d.demandType?'既有需求未填写需求类型，请联系管理员补齐。':'既有需求已完成，素材地址待补充；原完成记录予以保留。')+'</div>':'')+'<div class="vd-detail-tabs">'+[['base','基础信息'],['materials','交付素材']].map(([key,name])=>'<button data-vd-detail-tab="'+key+'" class="'+(key===tab?'active':'')+'">'+name+'</button>').join('')+'</div><div class="vd-detail-content" data-runtime-copy>'+content+'</div></div>','关闭',api.closeDialog);
      $('#dialogBody').onclick=event=>{
        const button=event.target.closest('button');if(!button)return;
        if(button.hasAttribute('data-reference-open'))window.VisualDemandReference.open({enhancedCards:api.visualDemandReferenceCards,record:d,readonly:true});
        if(button.dataset.vdDetailTab){detail(id,button.dataset.vdDetailTab);return;}
        if(button.dataset.vdCommand==='edit-demand')editDemand(id,true);
        if(button.dataset.vdCopyMaterialName)copyMaterialName(button.dataset.vdCopyMaterialName);
        if(button.dataset.vdCopyAddress)copyMaterialAddress(button.dataset.vdCopyAddress);
      };
      if(tab==='materials')connectDeliveryFiles($('#dialogBody'));
    }
    function uploadMaterialFiles(id) {
      if(!media||!guard('demand:delivery:manage'))return;
      const row=M.materialRows(store).find(item=>item.material.id===id),material=row?.material;
      if(!material||row.namingCount>0||M.materialUploadExpired(material)||media.mediaFiles(material.media).length){
        api.toast('素材已更新，请刷新列表后重试。','warning');
        return;
      }
      const body='<form id="vdMaterialFilesForm" class="dialog-wide-content vd-form-grid">'+media.markup('',{filesOnly:true})+'</form>';
      api.openDialog('上传素材文件',id,body,'确认上传',async ()=>{
        if(!control.hasFiles||control.busy)return;
        const saved=await control.save(payload=>commit(()=>{
          const next=readLatestBusiness();
          M.attachMaterialFiles(next,id,payload.media,actor);
          store=next;
        }));
        if(!saved)return;
        api.closeDialog();
        renderRecordSelection('.vd-material-file-link[data-vd-material-detail="'+CSS.escape(id)+'"]');
        api.toast('素材文件已上传');
      });
      const form=$('#vdMaterialFilesForm'),confirm=$('#dialogConfirm');
      const control=media.connect(form.querySelector('[data-material-input]'),{onChange:()=>{confirm.disabled=!control.hasFiles;}});
      confirm.disabled=true;
      form.onsubmit=event=>{event.preventDefault();confirm.click();};
      form.querySelector('[data-material-pick]').focus();
    }
    function editMaterial(id) {
      if(!guard('demand:delivery:manage'))return;
      const material=store.materials.find(m=>m.id===id&&!m.deletedAt),d=material?demand(material.demandId):null;
      if(!material||!d){api.toast('素材或来源需求不存在，请刷新后重试','warning');return;}
      const mode=materialEditMode(material,M.activeMaterialAdvertisements(store,id).length);
      if(!mode){api.toast('广告命名数大于 0 的素材不支持补录或修改 URL。','warning');return;}
      if(mode==='details'){editMaterialDetails(material,d);return;}
      api.openDialog('编辑素材URL',materialName(material,d)+' · '+material.id,'<form id="vdMaterialUrlForm" class="dialog-wide-content vd-form-grid"><label class="vd-form-full"><span>素材URL <em class="required-mark">*</em></span><input name="url" type="text" required maxlength="2048" value="'+h(material.url||'')+'" placeholder="支持 HTTP/HTTPS 链接或局域网共享路径"><small class="vd-type-help">保存后同步更新来源需求中的素材URL。</small>'+(materialsFor(d.id).length>1?'<small class="vd-type-help">该需求有多份历史素材；保存后，需求交付地址将指向当前这份素材，其余素材记录保留。</small>':'')+'</label></form>','保存URL',()=>{
        const form=$('#vdMaterialUrlForm');if(!form.reportValidity())return;
        if(!commit(()=>{
          const next=readLatestBusiness();
          const current=next.materials.find(item=>item.id===id&&!item.deletedAt);
          if(!current||materialEditMode(current,M.activeMaterialAdvertisements(next,id).length)!=='url')
            throw new Error('素材的编辑权限已变化，请刷新后查看。');
          M.updateMaterialUrl(next,id,form.elements.url.value,actor,{allowNamedMaterial:!api.lockNamedMaterialUrl});
          store=next;
        }))return;
        api.closeDialog();render();api.toast('素材URL已保存，并同步至来源需求');
      });
    }
    function editMaterialDetails(material,d){
      const id=material.id,expectedMaterial=JSON.stringify(material),expectedDemand=JSON.stringify(d);
      const version=M.materialVersion(material,d),completionDate=M.dateValue(material.deliveredAt||d.completionDate)||'';
      const urlRequired=!media&&!M.isCompactDemandType(d.demandType),required='<em class="required-mark">*</em>';
      const generated=date=>executionMaterialAddress({...d,...material,owner:material.deliveredBy||d.executionOwner||d.owner},date);
      const originalUrl=material.url||'';
      const primary=d.executionMaterialId===id||materialsFor(d.id).length===1;
      let manualAddress=primary&&d.executionUrlMode?d.executionUrlMode!=='auto':Boolean(originalUrl&&originalUrl!==generated(completionDate));
      const addressMode=()=>manualAddress?'已手动修改，变更完成日期时保留当前地址。':'按规则生成，可手动修改。';
      let preview=materialNaming(material,d,{version,completionDate});
      const previousName=material.name||preview.name;
      const urlField=materialUrlField('vdMaterialEditUrl',originalUrl,addressMode(),urlRequired,'vdMaterialEditAddressMode');
      const body='<form id="vdMaterialEditForm" class="dialog-wide-content vd-form-grid vd-visual-execution">'+
        (versionConfig?versionEditor(version,'vdMaterialEditVersion'):'<label><span>版本 '+required+'</span><input name="version" required maxlength="200" value="'+h(version)+'"></label>')+
        '<label><span>完成日期 '+required+'</span><input name="completionDate" type="date" required value="'+h(completionDate)+'"></label>'+
        namingField(preview,'vdMaterialEditName',versionConfig?d.demandType:undefined)+
        (media?media.markup(urlField):urlField)+'</form>';
      api.openDialog('编辑素材',id,body,'保存',async ()=>{
        versionFields?.refresh();
        if(materialControl?.busy||!form.reportValidity())return;
        const input={...Object.fromEntries(new FormData(form)),version:versionInput.read(form.elements.version),urlMode:manualAddress?'manual':'auto'};
        const saveMaterial=payload=>commit(()=>{
          const next=readLatestBusiness();
          if(JSON.stringify(next.materials.find(m=>m.id===id))!==expectedMaterial||JSON.stringify(next.demands.find(item=>item.id===d.id))!==expectedDemand)
            throw new Error('素材或来源需求已更新，请重新打开编辑。');
          M.updateMaterialDetails(next,id,{...input,...payload},actor,{naming:materialNaming,versionConfig});store=next;
        });
        if(!(materialControl?await materialControl.save(saveMaterial):saveMaterial()))return;
        api.closeDialog();render();api.toast('素材信息已保存');
      });
      const form=$('#vdMaterialEditForm'),copyButton=form.querySelector('[data-vd-copy-execution-name]');
      const materialControl=media?media.connect(form.querySelector('[data-material-input]'),{initial:material.media,url:originalUrl,manual:manualAddress,
        allowUpload:!M.materialUploadExpired(material),generate:()=>generated(form.elements.completionDate.value)}):null;
      const editVersionTarget=()=>({demandId:d.id,materialId:id,
        nameFor:value=>materialNaming(material,d,{version:value,completionDate:form.elements.completionDate.value}).name});
      const update=()=>{
        if(completionVersions){
          const target=editVersionTarget();
          try {
            form.elements.version.value=M.completionVersion(store,versionConfig,{
              demand:d,material,nameFor:target.nameFor,previousName
            });
          }catch{form.elements.version.value=version;}
        }
        preview=materialNaming(material,d,{version:versionInput.read(form.elements.version),completionDate:form.elements.completionDate.value});
        $('#vdMaterialEditName').innerHTML=api.namingPreviewMarkup(preview);
        if(copyButton)copyButton.disabled=!preview.name;
        $('#vdMaterialEditAddressMode').textContent=addressMode();
      };
      const versionFields=versionConfig&&!completionVersions?bindMaterialVersionFields(form,[form],editVersionTarget,update):null;
      if(completionVersions)bindVersionLookup(form,()=>[editVersionTarget()]);
      form.oninput=event=>{
        if(event.target.name==='url')manualAddress=true;
        if(event.target.name==='completionDate'&&!manualAddress)form.elements.url.value=generated(form.elements.completionDate.value);
        if(!versionFields||!['version','completionDate'].includes(event.target.name))update();
      };
      form.onclick=event=>{
        if(event.target.closest('[data-vd-regenerate-address]')){manualAddress=false;form.elements.url.value=generated(form.elements.completionDate.value);update();}
        if(event.target.closest('[data-vd-copy-execution-name]')&&preview.name)copyMaterialName(preview.name);
      };
      form.onsubmit=event=>{event.preventDefault();$('#dialogConfirm').click();};
    }
    function materialDetail(id) {
      const m=store.materials.find(m=>m.id===id&&!m.deletedAt);if(!m){api.toast('素材已删除，请刷新列表','warning');return;}
      const d=demand(m.demandId),combined={...(d||{}),...m},G=window.VisualDemandGridModel;
      let drawer=document.getElementById('vdMaterialDrawer');if(!drawer){drawer=document.createElement('dialog');drawer.id='vdMaterialDrawer';drawer.className='vg-drawer vd-material-drawer';document.body.append(drawer);}
      const valueField=(name,value,wide=false)=>'<div class="detail-field '+(wide?'detail-field-wide':'')+'"><span>'+h(name)+'</span><b>'+h(value??'')+'</b></div>';
      const section=(title,body)=>'<section class="detail-section"><h3>'+h(title)+'</h3><div class="detail-fields">'+body+'</div></section>';
      const related=M.activeMaterialAdvertisements(store,id);
      const days=M.productionDays(d?.requestDate,m.deliveredAt||d?.completionDate,api.demandOnly);
      const cycle=api.demandOnly?(days===null?'':days+'天'):(m.productionDays??d?.productionDays??days);
      const basics=valueField('素材名称',materialName(m,d),true)+valueField('素材ID',m.id)+valueField('需求类型',d?typeLabel(d.demandType):'')+valueField('SPU',combined.spu)+valueField('素材格式',label('materialType',combined.materialType||m.type))+valueField('素材类型',label('materialCategory',combined.materialCategory))+valueField('制作人',m.deliveredBy||d?.executionOwner||d?.owner)+valueField('完成日期',m.deliveredAt||d?.completionDate)+valueField('版本',api.demandOnly?M.materialVersion(m,d):m.version||d?.version)+valueField('制作周期',cycle)+valueField('广告命名数',related.length)+(media?media.fileSectionMarkup(m.media,{materialId:m.id}):'')+'<div class="detail-field detail-field-wide"><span>素材URL</span><b>'+materialAddressMarkup(m.url,'')+'</b></div>';
      const source=valueField('来源需求ID',d?.id||m.demandId)+valueField('来源需求名称',d?.title,true)+valueField('进度状态',d?.status)+G.fields.filter(f=>!['spu','materialType','materialCategory','owner','title','reference'].includes(f.key)).map(f=>valueField(f.label,f.type==='select'?label(f.key,combined[f.key],d?.demandType):combined[f.key],f.type==='long')).join('')+'<div class="detail-field detail-field-wide"><span>制作参考</span>'+window.VisualDemandReference.control(combined,false)+'</div>';
      drawer.innerHTML='<header class="vg-drawer-head"><div><span>素材详情 · '+h(m.id)+'</span><h2>'+h(materialName(m,d))+'</h2></div><button class="text-button" data-material-close aria-label="关闭素材详情">✕</button></header><div class="vg-drawer-content">'+section('素材信息',basics)+section('来源需求与制作内容',source)+section('广告命名',related.length?related.map(n=>valueField(n.id,n.adName||'待补充命名信息',true)).join(''):valueField('广告命名','暂无'))+section('记录信息',valueField('创建时间',m.createdAt)+valueField('更新时间',m.updatedAt)+valueField('创建人',api.demandOnly?M.materialCreator(m,d):m.createdBy)+(media?valueField(materialCleanupTimeLabel,M.materialCleanupDate(m)||'—'):''))+'</div><footer class="vg-drawer-footer"><button class="button secondary" data-material-close>关闭</button></footer>';
      drawer.onclick=e=>{
        if(e.target.closest('[data-material-close]'))drawer.close();
        const copy=e.target.closest('[data-vd-copy-address]');
        if(copy)copyMaterialAddress(copy.dataset.vdCopyAddress);
        if(e.target.closest('[data-reference-open]'))window.VisualDemandReference.open({enhancedCards:api.visualDemandReferenceCards,record:combined,readonly:true});
      };
      if(!drawer.open)drawer.showModal();
      connectDeliveryFiles(drawer);
    }
    const fieldLabel=(label,required=false)=>'<span>'+h(label)+(required?' <em class="required-mark" aria-label="必填">*</em>':'')+'</span>';
    const namingInput=(name,label,value='',required=false,type='text',limit=200,placeholder='')=>'<label>'+fieldLabel(label,required)+'<input name="'+name+'" type="'+type+'" '+(type==='text'?'maxlength="'+limit+'" ':'')+(required?'required ':'')+'value="'+h(value??'')+'" placeholder="'+h(placeholder)+'"></label>';
    const namingSelect=(name,label,values,selected,required=true,empty='请选择'+label)=>'<label>'+fieldLabel(label,required)+'<select name="'+name+'" '+(required?'required':'')+'>'+options(values,selected,empty)+'</select></label>';
    let fetchedLandingPages;
    async function refreshLandingPages(){
      if(!api.searchableLandingPage)return true;
      try{
        const options=api.fetchLandingPageOptions?await api.fetchLandingPageOptions():api.adOptions('landingPage');
        if(!Array.isArray(options))throw new Error('落地页接口返回的数据无效。');
        fetchedLandingPages=options.filter(option=>option?.enabled!==false).map(option=>typeof option==='string'?option:option?.landing_page_path??option?.label);
        return true;
      }catch(error){
        api.toast(error.message||'无法获取落地页选项，请重试。','warning');
        return false;
      }
    }
    function landingPageOptions() {
      const values=fetchedLandingPages||api.adOptions('landingPage').map(option=>option.label);
      return [...new Set(values.map(value=>String(value??'').trim()).filter(value=>value&&value.length<=200))];
    }
    function landingPageField(value,showSourceHelp=false) {
      if(!api.searchableLandingPage)return namingInput('landingPage','落地页',value,true,'text',200,'输入落地页');
      const selected=String(value??'').trim();
      const values=landingPageOptions();
      if(selected&&!values.includes(selected))values.push(selected);
      const sourceHelp=showSourceHelp?window.visualDemandHelpIcon('data-vd-landing-help','source','落地页数据来源'):'';
      return '<div class="vd-account-field vd-landing-field"><div>'+fieldLabel('落地页',true)+sourceHelp+'</div>'+
        '<select name="landingPage" data-vd-landing-select aria-label="落地页" required>'+options(values,selected,'请选择落地页')+'</select>'+
        '<small id="vdLandingPageError" class="vd-warning" role="status" hidden>请选择落地页</small></div>';
    }
    function positionNamingDropdown(picker,opensUpClass,spaceProperty) {
      const body=picker.closest('.dialog-body');
      if(!body)return;
      const viewport=body.getBoundingClientRect(),control=picker.getBoundingClientRect();
      const below=viewport.bottom-control.bottom-6,above=control.top-viewport.top-6;
      const opensUp=below<210&&above>below;
      picker.classList.toggle(opensUpClass,opensUp);
      picker.style.setProperty(spaceProperty,Math.max(48,opensUp?above:below)+'px');
    }
    function bindNamingLandingPage(form) {
      const select=form.querySelector('[data-vd-landing-select]');
      if(!select)return;
      api.enhanceDemandSearchableSelects(form,{
        selector:'[data-vd-landing-select]',fieldLabel:'落地页',
        emptyMessage:'暂无可选落地页。'
      });
      const picker=select.closest('.demand-search-select'),trigger=picker.querySelector('summary');
      const error=form.querySelector('#vdLandingPageError');
      picker.addEventListener('toggle',()=>{if(picker.open)positionNamingDropdown(picker,'vd-landing-opens-up','--vd-landing-menu-space');});
      form.addEventListener('click',event=>{if(!picker.contains(event.target))picker.open=false;});
      select.addEventListener('invalid',event=>{
        event.preventDefault();
        error.hidden=false;
        trigger.setAttribute('aria-invalid','true');
        trigger.setAttribute('aria-describedby',error.id);
        trigger.focus();
      });
      select.addEventListener('change',()=>{
        error.hidden=true;
        trigger.removeAttribute('aria-invalid');
        trigger.removeAttribute('aria-describedby');
      });
    }
    const promoterOptions=()=>api.users.map(u=>({value:u.name,label:u.name+(u.department?' · '+u.department:'')}));
    function accountField(platform,n={}) {
      const google=platform===M.GOOGLE_ADS;
      const recorded=n.adAccountId?M.advertisingAccount(n):null;
      const selected=google?recorded||M.googleAdvertisingAccount:M.advertisingAccounts.find(a=>a.value===recorded?.value)||recorded;
      return '<div class="vd-account-field">'+fieldLabel('广告账户',true)+'<input type="hidden" name="adAccountId" value="'+h(selected?.value||'')+'">'+
        (google?'<div class="vd-account-fixed" aria-label="广告账户，固定不可更改">'+accountLines(selected)+'<span class="vd-account-locked">固定账户</span></div>':
        '<details class="vd-account-picker"><summary aria-label="选择广告账户"><span data-vd-selected-account>'+ (selected?accountLines(selected):'<span class="vd-account-placeholder">请选择广告账户</span>')+'</span><span aria-hidden="true">⌄</span></summary><div class="vd-account-options">'+M.advertisingAccounts.map(a=>'<button type="button" data-vd-pick-account="'+h(a.value)+'" aria-pressed="'+(selected?.value===a.value)+'">'+accountLines(a)+'</button>').join('')+'</div></details><small class="vd-warning" data-vd-account-error hidden>请选择广告账户</small>')+'</div>';
    }
    function bindNamingAccount(form,refresh) {
      form.addEventListener('toggle',event=>{
        const picker=event.target;
        if(!picker.matches('.vd-account-picker[open]'))return;
        positionNamingDropdown(picker,'vd-account-opens-up','--vd-account-menu-space');
      },true);
      form.onclick=event=>{
        const button=event.target.closest('[data-vd-pick-account]');if(!button)return;
        const picker=button.closest('.vd-account-picker'),field=picker.closest('.vd-account-field');
        field.querySelector('[name="adAccountId"]').value=button.dataset.vdPickAccount;
        picker.querySelector('[data-vd-selected-account]').innerHTML=button.innerHTML;
        picker.querySelectorAll('[data-vd-pick-account]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
        field.querySelector('[data-vd-account-error]').hidden=true;picker.open=false;picker.querySelector('summary').focus();
        refresh?.();
      };
      form.addEventListener('keydown',event=>{const picker=event.target.closest('.vd-account-picker[open]');if(picker&&event.key==='Escape'){event.preventDefault();event.stopPropagation();picker.open=false;picker.querySelector('summary').focus();}});
    }
    function validateNamingForm(form) {
      if(!form.reportValidity())return false;
      const multi=form.querySelector('[data-vd-required-multi]');
      if(multi&&!multi.querySelector('input:checked')){
        const summary=multi.querySelector('summary'),error=multi.parentElement.querySelector('[data-vd-multi-error]');
        error.hidden=false;summary.setAttribute('aria-invalid','true');summary.setAttribute('aria-describedby',error.id);summary.focus();return false;
      }
      const error=form.querySelector('[data-vd-account-error]');
      if(error&&!form.elements.adAccountId.value){error.hidden=false;form.querySelector('.vd-account-picker summary').focus();return false;}
      return true;
    }
    function metaFields(n={}, {showLandingSource=false}={}) {
      const withHistory=(field,value)=>{const values=api.adOptions(field).slice();if(value&&!values.some(o=>o.value===value))values.push({value,label:label(field,value)});return values;};
      return namingSelect('adPage','投放主页',withHistory('adPage',n.adPage),n.adPage)+namingSelect('materialSource','素材来源',withHistory('adMaterialSource',n.materialSource),n.materialSource)+
        landingPageField(n.landingPage,showLandingSource)+namingSelect('promoter','推广人',promoterOptions(),n.promoter)+accountField(M.META_ADS,n)+namingInput('adId',metaAdIdLabel,n.adId,false,'text',200,'选填');
    }
    function googleFields(n={}, {materialUrlRequired=true,showLandingSource=false}={}) {
      const deliveryFields=namingInput('adCreatedAt',googleDateLabel,M.dateValue(n.adCreatedAt||M.now()),true,'date')+
        (tableUpdates?'':namingInput('materialUrl','素材URL',n.materialUrl,materialUrlRequired,'text',2048,materialUrlRequired?'输入素材URL':'输入素材URL（选填）'));
      return landingPageField(n.landingPage,showLandingSource)+namingSelect('promoter','推广人',promoterOptions(),n.promoter)+
        deliveryFields+accountField(M.GOOGLE_ADS,n)+namingInput('adId','广告ID',n.adId,false,'text',200,'选填');
    }
    const readNamingInput=form=>Object.fromEntries(new FormData(form));
    function showSavedAdvertising(platform,message) {
      adPage=1;adFiltersExpanded=false;adSelection.clear();adFilters=M.normalizeAdvertisingFilters({platform},api.demandOnly);api.closeDialog();openTab('ads');api.toast(message);
    }
    async function batchNaming() {
      if(!guard('demand:naming:manage')||!await refreshLandingPages())return;
      const selected=materialFiltered().filter(r=>materialSelection.has(r.material.id));if(!selected.length)return;
      const ids=selected.map(r=>r.material.id);
      const platformField='<label class="vd-form-full">'+fieldLabel('投放平台',true)+'<input name="platform" value="'+M.META_ADS+'" readonly></label>';
      api.openDialog('批量创建广告命名','已选择 '+ids.length+' 份素材','<form id="vdBatchNamingForm" class="dialog-wide-content vd-form-grid vd-ad-naming-form"><p class="vd-form-full vd-type-help">落地页、推广人等信息将应用到所有选中素材，标 * 的字段必填。</p>'+platformField+'<div id="vdNamingPlatformFields" class="vd-platform-form-fields">'+metaFields({promoter:actor},{showLandingSource:true})+'</div><section class="vd-form-full vd-batch-naming-preview"><h3 class="vd-rule-label">广告命名预览'+ruleIcon('meta')+'</h3><div id="vdBatchNamingPreview" data-runtime-copy></div></section></form>','创建 '+ids.length+' 条广告命名',()=>{
        const form=$('#vdBatchNamingForm');if(!validateNamingForm(form))return;
        const input=readNamingInput(form);
        if(!commit(()=>{store=readLatestBusiness();M.createAdvertisingNamings(store,ids,input,actor,namingConfig());}))return;
        materialSelection.clear();showSavedAdvertising(M.META_ADS,'已创建 '+ids.length+' 条广告命名');
      });
      const form=$('#vdBatchNamingForm');
      const update=()=>{
        const input=readNamingInput(form),config=namingConfig();
        $('#vdBatchNamingPreview').innerHTML=selected.map(({material:m,demand:d})=>{
          const state=M.advertisingNameState({...M.advertisingNamingContext(store,m.id,null,config),...input,promoterCode:input.promoter?api.producerInitials(input.promoter):''});
          const duplicate=state.name&&store.namings.some(n=>!n.deletedAt&&advertisingPlatform(n.platform)===M.META_ADS&&n.adName===state.name);
          const materialState=materialNaming(m,d);
          return '<div class="vd-batch-preview-item"><strong class="vd-ad-preview-name">'+api.namingPreviewMarkup(state)+'</strong><small class="vd-ad-preview-material">素材名称：'+(materialState.name?h(materialState.name):api.namingPreviewMarkup(materialState))+'</small>'+(duplicate?'<small class="vd-warning">已存在相同名称，仍可保存。</small>':'')+'</div>';
        }).join('');
      };
      bindNamingAccount(form,update);
      bindNamingLandingPage(form);
      form.oninput=update;
      form.onchange=update;
      update();
    }
    async function editGoogleNaming(existing=null,material=null) {
      if(!guard('demand:naming:manage')||!await refreshLandingPages())return;
      const context=existing?adContext(existing,material):{};
      const generatesName=!existing||existing.namingRuleVersion===M.googleAdvertisingNameRuleVersion;
      const usesOptions=generatesName||Array.isArray(existing.sublevelType);
      const n={promoter:actor,...existing,spu:context.spu,materialVersion:context.materialVersion,materialUrl:context.materialUrl,adCreatedAt:context.adCreatedAt};
      n.promoter=existing?(existing.promoter??existing.createdBy??actor):actor;
      const account=existing?.adAccountId?M.advertisingAccount(existing):M.googleAdvertisingAccount;
      const platformField=existing?'':'<label>'+fieldLabel('投放平台',true)+'<input name="platform" value="'+M.GOOGLE_ADS+'" readonly></label>';
      const nameField=generatesName?'':'<div class="vd-form-full">'+namingInput('adName','广告名称',n.adName,true,'text',2048,'输入广告名称')+'</div>';
      const detailFields=Object.entries(M.googleAdvertisingFields).map(([key,title])=>{
        if(tableUpdates&&key==='materialVersion')return '<label>'+fieldLabel(title,generatesName)+versionInput.markup('name="materialVersion" aria-label="素材版本" '+(generatesName?'required':''),n[key])+'</label>';
        if(!Object.hasOwn(M.googleAdvertisingMultiFilters,key)||(!usesOptions&&key!=='materialCategory')){
          const placeholder=key==='spu'&&generatesName?'多个 SPU 用顿号或逗号分隔':'';
          return namingInput(key,title,n[key],generatesName,'text',200,placeholder);
        }
        const selected=M.googleAdFieldValues(context[key]);
        const choices=api.adOptions(key).slice();
        selected.forEach(value=>{if(!choices.some(option=>option.value===value))choices.push({value,label:label(key,value)});});
        if(key==='sublevelType')return adMultiSelectMarkup({id:'vdGoogleSublevelType',key,title,values:choices,selected,empty:'请选择'+title,required:generatesName});
        return namingSelect(key,title,choices,selected[0],generatesName);
      }).join('');
      const preview=generatesName?'<section class="vd-form-full vd-batch-naming-preview" aria-labelledby="vdGooglePreviewHeading"><h3 id="vdGooglePreviewHeading" class="vd-rule-label">广告命名预览'+ruleIcon('google')+'</h3><div class="vd-batch-preview-item"><strong id="vdGoogleAdNamePreview" class="vd-ad-preview-name" data-runtime-copy></strong></div></section>':'';
      const createClass=generatesName?' vd-google-ad-create':'';
      const materialUrlRequired=M.googleAdRequiresMaterialUrl(existing?.materialId,existing?.materialUrl);
      api.openDialog(existing?'编辑 Google Ads 广告命名':'新增 Google Ads 广告命名','广告账户：'+account.label+' · '+account.value,'<form id="vdGoogleNamingForm" class="dialog-wide-content vd-form-grid vd-ad-naming-form'+createClass+'">'+platformField+nameField+
        detailFields+googleFields(n,{materialUrlRequired,showLandingSource:!existing})+preview+'</form>',existing?'保存命名':'新增',()=>{
        const form=$('#vdGoogleNamingForm');if(!validateNamingForm(form))return;
        const data=new FormData(form),input={...Object.fromEntries(data),platform:M.GOOGLE_ADS,id:existing?.id};
        if(tableUpdates)input.materialVersion=versionInput.read(form.elements.materialVersion);
        if(usesOptions)input.sublevelType=data.getAll('sublevelType');
        if(!commit(()=>{store=readLatestBusiness();M.saveAdvertisingNaming(store,material?.id||'',input,actor,{...namingConfig(),allowStandalone:true});}))return;
        showSavedAdvertising(M.GOOGLE_ADS,existing?'广告命名已保存':'已新增 Google Ads 广告命名');
      });
      const form=$('#vdGoogleNamingForm'),multi=form.querySelector('[data-vd-ad-multi]');
      bindNamingLandingPage(form);
      const previewName=form.querySelector('#vdGoogleAdNamePreview');
      if(previewName){
        const updatePreview=()=>{
          const data=new FormData(form);
          const fields={...Object.fromEntries(data),sublevelType:data.getAll('sublevelType')};
          if(tableUpdates)fields.materialVersion=versionInput.read(form.elements.materialVersion);
          previewName.innerHTML=api.namingPreviewMarkup(M.googleAdvertisingNameState(fields,googleDateLabel));
        };
        form.addEventListener('input',updatePreview);
        form.addEventListener('change',updatePreview);
        updatePreview();
      }
      if(multi){
        multi.addEventListener('change',()=>updateAdMultiSummary(multi));
        form.addEventListener('click',event=>{if(!multi.contains(event.target))multi.open=false;});
        multi.addEventListener('keydown',event=>{if(event.key==='Escape'&&multi.open){event.preventDefault();event.stopPropagation();multi.open=false;multi.querySelector('summary').focus();}});
      }
    }
    function confirmDeleteMaterials() {
      if(!guard('demand:delivery:manage'))return;
      const selected=materialFiltered().filter(r=>materialSelection.has(r.material.id));if(!selected.length)return;
      if(selected.some(r=>r.namingCount>0)){api.toast(materialDeleteHint,'warning');return;}
      const ids=selected.map(r=>r.material.id);
      api.openDialog('批量删除素材','已选择 '+ids.length+' 份素材','<div class="vd-delete-confirm"><p>确认删除以下 '+ids.length+' 份素材？</p><ul>'+selected.map(({material:m,demand:d})=>'<li>'+h(materialName(m,d))+'<small> '+h(m.id)+'</small></li>').join('')+'</ul><small>来源需求及历史交付记录保留。</small></div>','确认删除',()=>{
        if(!commit(()=>{store=readLatestBusiness();M.deleteMaterials(store,ids,actor);}))return;
        materialSelection.clear();api.closeDialog();render();api.toast('已删除 '+ids.length+' 份素材');
      });
    }
    async function editNaming(materialId,id) {
      if(!guard('demand:naming:manage'))return;
      const n=store.namings.find(n=>n.id===id&&!n.deletedAt),m=store.materials.find(m=>m.id===materialId&&!m.deletedAt),d=m?demand(m.demandId):null;
      if(!n)return;
      if(advertisingPlatform(n.platform)===M.GOOGLE_ADS){editGoogleNaming(n,m);return;}
      if(!m){api.toast('关联素材不可用','warning');return;}
      if(!await refreshLandingPages())return;
      const config=namingConfig(),context=M.advertisingNamingContext(store,m.id,n,config);
      const defaults={...n,adPage:adDimensionValue('adPage',n.adPage),materialSource:adDimensionValue('adMaterialSource',n.materialSource),promoter:n.promoter??n.createdBy??actor};
      let adIdEdited=false;
      api.openDialog('编辑广告命名',materialName(m,d)+' · '+m.id,'<form id="vdNamingForm" class="dialog-wide-content vd-form-grid vd-ad-naming-form"><input type="hidden" name="platform" value="'+M.META_ADS+'"><label class="vd-form-full">素材<input value="'+h(materialName(m,d))+'" readonly></label><label>SPU<input value="'+h(context.spu)+'" readonly></label><label>投放平台<input value="'+M.META_ADS+'" readonly></label>'+metaFields(defaults)+'<label class="vd-form-full vd-ad-generated-name">广告名称<output id="vdAdName" class="naming-preview-field" data-runtime-copy></output><small class="vd-warning" id="vdDuplicateName" hidden>已存在相同名称，请核对平台及账户；仍可保存。</small></label><label class="vd-form-full">备注<textarea name="remark" rows="3" maxlength="1500">'+h(n.remark||'')+'</textarea></label></form>','保存命名',()=>{
        const form=$('#vdNamingForm');if(!validateNamingForm(form))return;
        const input={...readNamingInput(form),id,markManualAdId:adIdEdited};
        if(!commit(()=>{
          store=readLatestBusiness();
          // Saving other fields should not overwrite an ID returned while the editor was open.
          if(metaBackfill&&!adIdEdited&&input.adId===String(n.adId??''))input.adId=store.namings.find(row=>row.id===id)?.adId??'';
          M.saveAdvertisingNaming(store,m.id,input,actor,namingConfig());
        }))return;
        showSavedAdvertising(M.META_ADS,'广告命名已保存');
      });
      const form=$('#vdNamingForm');
      form.elements.adId.addEventListener('input',()=>{adIdEdited=true;});
      const update=()=>{
        const input=readNamingInput(form),state=M.advertisingNameState({...context,...input,promoterCode:config.producerInitials(input.promoter)||''});
        $('#vdAdName').innerHTML=api.namingPreviewMarkup(state);
        $('#vdDuplicateName').hidden=!state.name||!store.namings.some(row=>!row.deletedAt&&row.id!==id&&advertisingPlatform(row.platform)===M.META_ADS&&row.adName===state.name);
      };
      bindNamingAccount(form,update);bindNamingLandingPage(form);form.oninput=update;form.onchange=update;update();
    }
    function confirmDeleteAdvertising(id) {
      if(!guard('demand:naming:manage'))return;
      const n=store.namings.find(n=>n.id===id&&!n.deletedAt);if(!n){api.toast('广告记录已删除，请刷新列表','warning');return;}
      api.openDialog('删除广告命名',n.id,'<div class="vd-delete-confirm"><p>确认删除该广告命名？</p><dl><dt>广告名称</dt><dd>'+h(n.adName)+'</dd><dt>广告ID</dt><dd>'+h(n.id)+'</dd><dt>素材ID</dt><dd>'+h(n.materialId||'未关联素材')+'</dd></dl><small>删除后，该广告记录将从广告命名页移除，关联素材仍保留。</small></div>','确认删除',()=>{
        if(!commit(()=>M.deleteAdvertisingNaming(store,id,actor)))return;
        api.closeDialog();render();api.toast('广告命名已删除，关联素材已保留');
      });
    }
    function confirmBatchDeleteAdvertising(){
      if(!api.demandOnly||!guard('demand:naming:manage'))return;
      const selected=advertisingFiltered().filter(({naming:n})=>adSelection.has(n.id));
      if(!selected.length)return;
      const ids=selected.map(({naming:n})=>n.id),expected=new Map(selected.map(({naming:n})=>[n.id,JSON.stringify(n)]));
      const records=selected.map(({naming:n})=>'<li>'+h(n.adName||'未命名')+'<small> '+h(n.id)+'</small></li>').join('');
      api.openDialog('批量删除广告命名','已选择 '+ids.length+' 条广告命名','<div class="vd-delete-confirm"><p>确认删除以下 '+ids.length+' 条广告命名？</p><ul>'+records+'</ul><small>关联素材仍保留。</small></div>','确认删除',()=>{
        if(!commit(()=>{
          const next=readLatestBusiness();
          if(ids.some(id=>JSON.stringify(next.namings.find(n=>n.id===id))!==expected.get(id)))throw new Error('广告命名记录已更新，请重新选择后操作。');
          M.deleteAdvertisingNamings(next,ids,actor);store=next;
        }))return;
        adSelection.clear();api.closeDialog();render();api.toast('已删除 '+ids.length+' 条广告命名');
      });
    }
    async function copyName(id) {const n=store.namings.find(n=>n.id===id&&!n.deletedAt);if(!n)return;try{await navigator.clipboard.writeText(n.adName);api.toast('广告名称已复制');}catch{api.toast('复制失败，请选中广告名称手动复制','warning');}}
    function switchAdvertisingPlatform(input){
      adFilters=normalizeAdFilterOptions({...input,...(linkedAdMaterialId&&{materialId:linkedAdMaterialId})});
      adPage=1;adSelection.clear();adFiltersExpanded=false;
      render();
      const selected=api.openTab?'[data-vd-ad-platform-tab][aria-selected="true"]':'[data-vd-ad-platform]:checked';
      root.querySelector(selected)?.focus({preventScroll:true});
    }
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||button.disabled)return;
      if(button.dataset.vdMaterialView){switchMaterialView(button.dataset.vdMaterialView);return;}
      const nextDemandType=button.dataset.vdDemandType;
      if(nextDemandType&&demandTypeTabs.some(type=>type.value===nextDemandType)){
        if(nextDemandType!==demandTypeTab){
          switchDemandType(nextDemandType);render();
          const selected=api.openTab?'aria-selected':'aria-pressed';
          root.querySelector('[data-vd-demand-type]['+selected+'="true"]')?.focus({preventScroll:true});
        }
        return;
      }
      const platform=button.dataset.vdAdPlatformTab;
      if(api.openTab&&M.advertisingPlatforms.includes(platform)){
        if(platform!==adFilters.platform)switchAdvertisingPlatform({...readFilterForm($('#vdAdvertisingFilter')),platform});
        return;
      }
      const action=button.dataset.vdAction;
      if(action==='record-fullscreen'){toggleRecordFullscreen();return;}
      if(action==='record-select-above'||action==='record-clear'){
        const {selection,ids,selectAll}=recordSelectionContext();
        if(action==='record-clear')selection.clear();
        else tableTools.unselectedIdsAbove(ids,selection).forEach(id=>selection.add(id));
        renderRecordSelection(action==='record-clear'?selectAll:'[data-vd-action="record-clear"]');
        return;
      }
      if(button.dataset.vdCopyAddress)copyMaterialAddress(button.dataset.vdCopyAddress);
      if(action==='create'){if(pageTab==='list')grid.addRow();else editDemand();}
      if(action==='config'&&guard('demand:config:manage'))api.openOptions();
      if(action==='export'){if(pageTab==='ads')exportAdvertising();else if(pageTab==='materials')exportMaterials();else grid.exportGrid();}
      if(action==='toggle-filters'){try{filters=M.validateDemandFilters(scopedDemandFilters(readFilterForm($('#vdFilterForm'))),api.demandOnly,unifiedProgress);filtersExpanded=!filtersExpanded;render();}catch(error){api.toast(error.message,'warning');}}
      if(action==='toggle-material-filters'||action==='toggle-ad-filters'){
        const material=action==='toggle-material-filters';
        if(material)materialFiltersExpanded=!materialFiltersExpanded;else adFiltersExpanded=!adFiltersExpanded;
        const expanded=material?materialFiltersExpanded:adFiltersExpanded;
        button.closest('form').classList.toggle('vd-filter-collapsed',!expanded);
        button.setAttribute('aria-expanded',String(expanded));button.textContent=filterExpansionLabel(expanded);
      }
      if(action==='save-filters')applyFilters(true);
      if(button.dataset.vdRangeClear){const range=button.closest('.vd-date-range');range.querySelectorAll('input').forEach(input=>input.value='');updateRange(range);updateFilterSaveState();updateMaterialFilterSaveState();updateAdFilterSaveState();}
      if(button.dataset.vdRangeClose)button.closest('.vd-date-range').open=false;
      if(!api.openTab&&tabs.some(([key])=>key===action)){materialSelection.clear();adSelection.clear();grid.clearSelection();render(action);if(document.body.classList.contains('spec-panel-open'))$('.workspace').scrollTo({top:0});else window.scrollTo({top:0});}
      if(action==='reset'){if(!api.openTab)switchDemandType(defaultDemandType);filters=M.normalizeDemandFilters({},api.demandOnly);page=1;grid.clearSelection({resetPage:api.demandOnly});render();}

      if(button.dataset.vdPage){page=Number(button.dataset.vdPage);render();}
      if(button.dataset.vdDetail)detail(button.dataset.vdDetail,button.dataset.vdTab||'base');
      if(button.dataset.vdEdit)editDemand(button.dataset.vdEdit);
      if(button.dataset.vdAssign)assignProducer(button.dataset.vdAssign);
      if(button.dataset.vdExecute)executeDemand(button.dataset.vdExecute);
      if(button.dataset.vdDelete)confirmDeleteDemand(button.dataset.vdDelete);
      if(action==='reset-materials'){cleanupViewAt=null;cleanupReturnFilters=null;materialFilters=M.normalizeMaterialFilters({},api.demandOnly);materialPage=1;materialSelection.clear();fileBrowser?.reset();render();}
      if(action==='upcoming-material-cleanup')showUpcomingMaterialCleanup();
      if(action==='return-material-filters'&&cleanupReturnFilters){
        materialFilters=cleanupReturnFilters;cleanupReturnFilters=null;cleanupViewAt=null;materialPage=1;materialSelection.clear();fileBrowser?.reset();render();
      }
      if(button.dataset.vdMaterialAds){openMaterialAdvertising(button.dataset.vdMaterialAds,button.dataset.vdAdTarget);return;}
      if(action==='save-material-filters')applyMaterialFilters(true);
      if(button.dataset.vdMaterialPage){materialPage=Number(button.dataset.vdMaterialPage);materialSelection.clear();render();}
      if(action==='batch-naming')batchNaming();
      if(action==='batch-delete-materials')confirmDeleteMaterials();
      if(action==='clear-materials'){materialSelection.clear();render();}
      if(button.dataset.vdMaterialUpload){uploadMaterialFiles(button.dataset.vdMaterialUpload);return;}
      if(button.dataset.vdMaterialDetail)materialDetail(button.dataset.vdMaterialDetail);
      if(button.dataset.vdMaterialEdit){const m=store.materials.find(m=>m.id===button.dataset.vdMaterialEdit);if(m)editMaterial(m.id);}
      if(action==='new-google-ad'&&adFilters.platform===M.GOOGLE_ADS)editGoogleNaming();
      if(action==='reset-ads'){linkedAdMaterialId='';adFilters=M.normalizeAdvertisingFilters({platform:adFilters.platform},api.demandOnly);adPage=1;adSelection.clear();render();}
      if(action==='clear-linked-ad-material'){linkedAdMaterialId='';adFilters=normalizeAdFilterOptions({...adFilters,materialId:''});adPage=1;adSelection.clear();render();}
      if(action==='batch-delete-ads')confirmBatchDeleteAdvertising();
      if(action==='meta-ad-id-logs')openMetaAdIdLogs();
      if(action==='clear-ads'){adSelection.clear();render();}
      if(action==='save-ad-filters')applyAdFilters(true);
      if(button.dataset.vdAdMaterialView)materialDetail(button.dataset.vdAdMaterialView);
      if(button.dataset.vdAdPage){adPage=Number(button.dataset.vdAdPage);adSelection.clear();render();}
      if(button.dataset.vdAdCopy)copyName(button.dataset.vdAdCopy);
      if(button.dataset.vdAdDelete)confirmDeleteAdvertising(button.dataset.vdAdDelete);
      if(button.dataset.vdAdEdit){const row=M.advertisingRows(store).find(r=>r.naming.id===button.dataset.vdAdEdit);if(row)editNaming(row.material?.id,row.naming.id);}
    });
    function updateFilterSaveState() {const form=$('#vdFilterForm'),state=$('#vdFilterSaveState');if(form&&state)state.textContent=filterSaveLabel(readFilterForm(form));}
    function updateRange(range) {const values=[...range.querySelectorAll('input')].map(input=>input.value),value=range.querySelector('.vd-range-value');value.textContent=rangeText(...values);value.classList.toggle('is-empty',!values.some(Boolean));}
    root.addEventListener('input',event=>{if(event.target.closest('#vdFilterForm,#vdMaterialFilter,#vdAdvertisingFilter')){const range=event.target.closest('.vd-date-range');if(range)updateRange(range);updateFilterSaveState();updateMaterialFilterSaveState();updateAdFilterSaveState();}});
    root.addEventListener('change',event=>{
      const target=event.target;
      if(target.matches('[data-vd-ad-platform]:checked')){
        switchAdvertisingPlatform(readFilterForm(target.form));return;
      }
      if(target.id==='vdAdSelectAll'){
        advertisingFiltered().slice((adPage-1)*10,adPage*10).forEach(({naming:n})=>{if(target.checked)adSelection.add(n.id);else adSelection.delete(n.id);});
        if(tableUpdates)renderRecordSelection('#vdAdSelectAll');else render();return;
      }
      if(target.dataset.vdAdCheck){
        const id=target.dataset.vdAdCheck;if(target.checked)adSelection.add(id);else adSelection.delete(id);
        if(tableUpdates)renderRecordSelection('[data-vd-ad-check="'+CSS.escape(id)+'"]');else render();return;
      }
      if(target.id==='vdMaterialSelectAll'){
        materialFiltered().slice((materialPage-1)*10,materialPage*10).forEach(r=>{if(target.checked)materialSelection.add(r.material.id);else materialSelection.delete(r.material.id);});
        if(tableUpdates)renderRecordSelection('#vdMaterialSelectAll');else render();return;
      }
      if(target.dataset.vdMaterialCheck){
        const id=target.dataset.vdMaterialCheck;if(target.checked)materialSelection.add(id);else materialSelection.delete(id);
        if(tableUpdates)renderRecordSelection('[data-vd-material-check="'+CSS.escape(id)+'"]');else render();return;
      }
      const multi=target.closest('[data-vd-ad-multi]');
      if(multi)updateAdMultiSummary(multi);
      if(target.closest('#vdFilterForm,#vdMaterialFilter,#vdAdvertisingFilter')){const range=target.closest('.vd-date-range');if(range)updateRange(range);updateFilterSaveState();updateMaterialFilterSaveState();updateAdFilterSaveState();}
    });
    const filterMenus='.vd-date-range,[data-vd-ad-multi]',openFilterMenus='.vd-date-range[open],[data-vd-ad-multi][open]';
    root.addEventListener('toggle',event=>{if(event.target.matches(filterMenus)&&event.target.open)root.querySelectorAll(openFilterMenus).forEach(menu=>{if(menu!==event.target)menu.open=false;});},true);
    document.addEventListener('click',event=>root.querySelectorAll(openFilterMenus).forEach(menu=>{if(!menu.contains(event.target))menu.open=false;}));
    root.addEventListener('keydown',event=>{if(event.key==='Escape'){const menu=event.target.closest(filterMenus);if(menu?.open){menu.open=false;menu.querySelector('summary').focus();}}});
    root.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const tab=event.target.closest('.vd-page-tabs [role="tab"]');
      if(!tab)return;
      const tabs=[...tab.parentElement.querySelectorAll('[role="tab"]')];
      const index=tabs.indexOf(tab), last=tabs.length-1;
      const next=event.key==='Home'?0:event.key==='End'?last:(index+(event.key==='ArrowRight'?1:last))%tabs.length;
      event.preventDefault();
      tabs[next].click();
    });
    root.addEventListener('submit',event=>{if(event.target.id==='vdMaterialFilter'){event.preventDefault();applyMaterialFilters();return;}if(event.target.id==='vdAdvertisingFilter'){event.preventDefault();applyAdFilters();return;}if(event.target.id!=='vdFilterForm')return;event.preventDefault();applyFilters();});

    window.addEventListener('storage',event=>{if(event.key!==KEY||!event.newValue)return;try{const incoming=JSON.parse(event.newValue);if(incoming.version===1&&['demands','materials','namings','batches'].every(k=>Array.isArray(incoming[k]))){M.normalizeProgressStore(incoming,unifiedProgress,completionVersions);M.normalizeAdvertisingRelations(incoming);window.VisualDemandGridModel.normalizeDraftOwnership(incoming,api.users);if(media){const cleaned=new Set(incoming.materials.flatMap(m=>media.mediaFiles(m.media).filter(file=>file.cleanedAt).map(file=>file.id)));media.invalidateCleanedPreviews(cleaned);}store=incoming;if(grid?.isEditing())grid.onExternal();else render();}}catch{api.toast('其他页面的记录更新无法读取，请保留当前数据','warning');}});
    grid=window.createVisualDemandGrid({api,M,root,h,storageKey:KEY,materialMedia:media,materialUrlField,namingRules,versionConfig,compactVersion,versionEditor,versionLookupButton,bindVersionLookup,copyMaterialName,confirmCompleted,getStore:()=>store,replaceStore:value=>{store=value;},persistBusiness,render,filtered,demandTypeLabel:typeLabel,getDemandType:()=>demandTypeTab||filters.demandType||'all',setDemandType:type=>{if(api.demandOnly)switchDemandType(type);else filters.demandType=type==='all'?'':type;},formMarkup:businessDemandForm,deliveryMarkup,connectDeliveryFiles,deliveryMaterials,openDeliveryMaterial,openPartnershipLogs:partnershipImport?openPartnershipLogs:null,executionMaterialAddress,getHiddenColumns:()=>hiddenColumns,setHiddenColumns,getColumnLayout:()=>columnLayout,setColumnLayout,execute:executeDemand,batchAssign:batchAssignProducer,batchExecute:batchExecuteDemand});
    render();
    api.wecom?.startSchedule(readLatestBusiness);
    if(media){
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)runMaterialCleanup();});
      runMaterialCleanup();
    }
    function productionCandidates(){
      if(!api.productionDemo)return [];
      return readLatestBusiness().demands.filter(d=>d.demandType==='visual-team'&&!d.deletedAt&&['待制作','制作中'].includes(M.demandProgressStatus(d))&&d.owner&&(['VID','视频'].includes(d.materialType)||['VID','视频'].includes(api.optionLabel('materialType',d.materialType,d.demandType)))).map(d=>({id:d.id,title:d.title,spu:d.spu,owner:d.owner,status:d.status,requirements:d.requirements,mainSellingPoint:d.mainSellingPoint}));
    }
    function ensureProductionSample(){
      if(!api.productionDemo)return null;
      const id='VR-AI-DEMO-SAMPLE-V2';
      let sample=readLatestBusiness().demands.find(d=>d.id===id);
      if(sample)return sample;
      const date=new Date().toLocaleDateString('sv-SE');
      const option=(field,code)=>api.adOptions(field,'visual-team').find(o=>o.value===code||o.label===code)?.value||code;
      const template=store.demands.find(row=>row.demandType==='visual-team'&&row.owner&&!row.deletedAt);
      sample={id,title:'[AI演示] 黑色圆领T恤 · 弹力卖点短视频',spu:'FI-20250621',demandType:'visual-team',status:'待制作',submissionState:'submitted',owner:template?.owner||actor,requester:actor,requestDate:date,ddl:date,priority:'P1',materialType:option('materialType','VID'),businessChannel:template?.businessChannel||'DTC',channelCategory:template?.channelCategory||'Paid Social',expression:option('expression','AI-MP'),scene:option('scene','都市通勤'),materialCategory:option('materialCategory','UGC'),mainSellingPoint:'高弹力面料，活动不受限',requirements:'保持商品颜色、版型及面料真实，突出日常穿着舒适与弹力。',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),source:{system:'AI_DEMO'},logs:[]};
      if(!commit(()=>{store=readLatestBusiness();store.demands.unshift(sample);}))return null;
      return sample;
    }
    function deliverProduction(task,url){
      if(!api.productionDemo||!guard('demand:manage')||!guard('demand:delivery:manage'))return null;
      let result=null;
      if(!commit(()=>{
        store=readLatestBusiness();
        let d=store.demands.find(row=>row.id===task.demandId);
        const date=new Date().toLocaleDateString('sv-SE');
        if(!task.demandId){
          const id='VR-AI-DEMO-'+task.id;
          d=store.demands.find(row=>row.id===id);
          if(!d){
            const option=(field,code)=>api.adOptions(field,'visual-team').find(o=>o.value===code||api.optionCode(field,o.value)===code)?.value||code;
            const template=store.demands.find(row=>row.demandType==='visual-team'&&row.owner&&!row.deletedAt);
            d={id,title:'[AI演示] '+task.name,spu:task.spu,demandType:'visual-team',status:'待制作',submissionState:'submitted',owner:template?.owner||actor,requester:actor,requestDate:date,ddl:date,priority:'P1',materialType:option('materialType','VID'),businessChannel:template?.businessChannel||'DTC',channelCategory:template?.channelCategory||'Paid Social',expression:option('expression','AI-MP'),scene:option('scene','都市通勤'),materialCategory:option('materialCategory','UGC'),mainSellingPoint:task.selling,requirements:'V2.0.0 模拟交付；仅分镜预览，不含实际视频文件。',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),source:{system:'AI_DEMO'},logs:[]};
            store.demands.unshift(d);
          }
        }
        if(!d||d.deletedAt||d.status==='已完成'||!M.canExecuteDemand(d)||!d.owner)throw new Error('需求状态已变化，不能交付。');
        if(store.materials.some(m=>m.demandId===d.id&&!m.deletedAt))throw new Error('需求已有关联素材，不能重复交付。');
        d.executionMethod='AI 制作';
        let version=1;
        while(version<100&&store.materials.some(m=>!m.deletedAt&&m.name===namingState(d,{owner:d.owner,completionDate:date,version:'V'+version}).name))version++;
        const saved=M.saveDemandExecution(store,d.id,{status:'已完成',completionDate:date,version:'V'+version,url,urlMode:'manual'},actor,[],namingState,true,versionConfig);
        if(!saved.material)throw new Error('未创建交付素材。');
        saved.material.sourceType='AI 制作';
        saved.material.source={system:'AI_DEMO',taskId:task.id,simulated:true};
        saved.material.name=saved.material.name||'[AI演示] '+task.name;
        saved.demand.executionMaterialName=saved.material.name;
        result={demandId:d.id,materialId:saved.material.id,name:saved.material.name};
      }))return null;
      return result;
    }
    return {render,finishEditing:()=>grid.finishEdit(),weeklyDemandRecords,weeklySpuInventory,createWeeklyDemandDrafts,openWeeklyDemand,productionCandidates,ensureProductionSample,deliverProduction};
  };
})();

})();