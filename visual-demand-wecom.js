(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(global) {
  'use strict';

  const commonJS=typeof module!=='undefined'&&module.exports;
  const M=commonJS?require('./visual-demand-records-model.js'):global.VisualDemandRecordsModel;
  const storageKey='ai-visual-demand-wecom-scenes-v1';
  const deliveryKey='ai-visual-demand-wecom-scheduled-v1';
  const roles={requester:'需求对接人',producer:'制作人',creator:'创建人'};
  const triggers={status:'状态改变',time:'达到时间'};
  const timings={ddlDay:'DDL当天',previousDay:'DDL前1日'};
  const minuteMs=60000;
  const dayMs=24*60*minuteMs;
  const allowsTimedTrigger=type=>type==='visual-team';

  function statusesFor(type) {
    if(!M.currentDemandTypes.some(item=>item.value===type))return [];
    if(M.supportsSupplement(type,true))return [M.supplementStatus,'已完成'];
    if(M.completesOnSubmit(type,true))return ['已完成'];
    return ['待分配','待制作','制作中','项目暂停','已完成'];
  }

  function validateScene(input,scenes,id) {
    const {demandType,enabled,trigger='status'}=input;
    const statuses=M.filterValues(input.statuses),recipients=M.filterValues(input.recipients);
    const available=statusesFor(demandType);
    if(!available.length)throw new Error('请选择需求类型。');
    if(!statuses.length||statuses.some(status=>!available.includes(status)))throw new Error('请选择当前需求类型的进度状态。');
    if(!recipients.length||recipients.some(role=>!Object.hasOwn(roles,role)))throw new Error('请至少选择一种通知人角色。');
    if(!Object.hasOwn(triggers,trigger))throw new Error('请选择触发方式。');
    if(trigger==='time'&&!allowsTimedTrigger(demandType))throw new Error('该需求类型仅支持「状态改变」。');
    const scene={demandType,trigger,statuses,recipients,enabled:Boolean(enabled)};
    if(trigger==='time'){
      if(!Object.hasOwn(timings,input.timing)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.clock))
        throw new Error('请选择 DDL 通知日期并填写具体时间。');
      Object.assign(scene,{timing:input.timing,clock:input.clock});
    }
    const duplicate=scenes.some(other=>other.id!==id&&other.demandType===demandType&&other.enabled===scene.enabled&&
      (other.trigger||'status')===trigger&&(trigger==='status'||(other.timing===scene.timing&&other.clock===scene.clock))&&
      JSON.stringify(M.filterValues(other.statuses))===JSON.stringify(statuses)&&
      JSON.stringify(M.filterValues(other.recipients))===JSON.stringify(recipients));
    if(duplicate)throw new Error('已存在完全相同的触达场景，请调整配置。');
    return scene;
  }

  function scheduledAt(scene,ddl) {
    const at=Date.parse(ddl+'T'+scene.clock+':00+08:00');
    return at-(scene.timing==='previousDay'?dayMs:0);
  }

  function notificationsFor(scenes,demands,users,shouldNotify) {
    const active=scenes.filter(scene=>scene.enabled);
    if(!active.length)return [];
    const members=new Map(users.flatMap(user=>[[user.id,user],[user.name,user]]).filter(([key])=>key));
    const notifications=[];
    for(const demand of demands){
      const status=M.demandProgressStatus(demand);
      if(demand.deletedAt||demand.submissionState==='draft'||status==='草稿'||!status)continue;
      const matched=active.filter(scene=>scene.demandType===demand.demandType&&scene.statuses.includes(status)&&shouldNotify(scene,demand,status));
      if(!matched.length)continue;
      const people={
        requester:members.get(demand.requester),
        producer:M.usesDemandPostNumber(demand,true)?undefined:members.get(demand.owner??demand.executionOwner),
        creator:members.get(demand.createdById)||members.get(M.demandCreator(demand))
      };
      const recipients=[...new Map(matched.flatMap(scene=>scene.recipients).map(role=>people[role])
        .filter(Boolean).map(person=>[person.id,person])).values()];
      if(recipients.length)notifications.push({demandId:demand.id,status,recipients});
    }
    return notifications;
  }

  function collectNotifications(scenes,previous,current,users) {
    const priorStatuses=new Map(previous.filter(demand=>!demand.deletedAt).map(demand=>[demand.id,M.demandProgressStatus(demand)]));
    return notificationsFor(scenes,current,users,(scene,demand,status)=>
      (scene.trigger||'status')==='status'&&status!==priorStatuses.get(demand.id));
  }

  function collectScheduledNotifications(scenes,current,users,now) {
    const minute=Math.floor(now/minuteMs)*minuteMs;
    return notificationsFor(scenes,current,users,(scene,demand)=>{
      if(scene.trigger!=='time'||!allowsTimedTrigger(demand.demandType))return false;
      const ddl=M.dateValue(demand.ddl);
      return Boolean(ddl&&scheduledAt(scene,ddl)===minute);
    });
  }

  function create({escapeHtml:h,toast,users}) {
    function read(value=localStorage.getItem(storageKey)) {
      if(value===null)return [];
      const scenes=JSON.parse(value);
      if(!Array.isArray(scenes)||scenes.some(scene=>!scene?.id||typeof scene.enabled!=='boolean'||
        !Array.isArray(scene.recipients)||!Array.isArray(scene.statuses)))throw new Error('触达配置暂时无法读取。');
      return scenes.flatMap(scene=>{
        const statuses=M.filterValues(scene.statuses).filter(status=>status!=='草稿');
        if(!statuses.length&&scene.statuses.includes('草稿'))return [];
        return [{trigger:'status',...scene,statuses,recipients:M.filterValues(scene.recipients)}];
      });
    }
    const write=scenes=>localStorage.setItem(storageKey,JSON.stringify(scenes));
    const blankScene={demandType:'',trigger:'status',statuses:[],recipients:[],timing:'ddlDay',clock:'',enabled:true};
    const select=(name,label,entries,value,placeholder='')=>
      '<select name="'+name+'" aria-label="'+label+'" required>'+
      (placeholder?'<option value="">'+placeholder+'</option>':'')+
      entries.map(([key,text])=>'<option value="'+h(key)+'" '+(value===key?'selected':'')+'>'+h(text)+'</option>').join('')+'</select>';
    const triggerEntries=type=>allowsTimedTrigger(type)?Object.entries(triggers):[['status',triggers.status]];
    const roleEntries=Object.entries(roles);
    const statusesEntries=type=>statusesFor(type).map(status=>[status,M.progressLabel(status)]);
    const choiceText=(entries,selected)=>entries.filter(([value])=>selected.includes(value)).map(([,label])=>label).join('、');
    const action=(key,label)=>'<button type="button" class="table-link'+(key==='delete'||key==='confirm-delete'?' vd-delete-ad':'')+
      '" data-wecom-action="'+key+'">'+label+'</button>';
    let editor;

    function mount(root) {
      root.innerHTML='<section class="vd-wecom-settings" aria-label="视觉需求"><header><h2>视觉需求</h2>'+
        '<div class="vd-wecom-actions"><button type="button" class="button secondary" data-wecom-add>新增触达</button>'+
        '<button type="button" class="button primary" data-wecom-save>保存</button></div></header>'+
        '<p class="vd-warning" data-wecom-error role="alert" hidden></p><div data-wecom-scenes></div></section>';
      const table=root.querySelector('[data-wecom-scenes]'),add=root.querySelector('[data-wecom-add]');
      const saveButton=root.querySelector('[data-wecom-save]'),error=root.querySelector('[data-wecom-error]');
      let draft=[],baseline='',originalValue=null,originalIds=new Set(),deletingId='',readable=false;
      const hasChanges=()=>readable&&JSON.stringify(draft)!==baseline;
      const updateSaveButton=()=>{saveButton.disabled=!hasChanges();};
      const report=message=>{error.textContent=message;error.hidden=!message;};

      function dropdown(scene,key,label,entries,empty) {
        const summary=choiceText(entries,scene[key])||empty;
        const menuId='wecom-'+scene.id+'-'+key;
        const options=entries.map(([value,text])=>
          '<label class="asset-multi-option"><input type="checkbox" name="'+key+'" value="'+h(value)+'" '+
          (scene[key].includes(value)?'checked':'')+'><span>'+h(text)+'</span></label>').join('');
        return '<div data-wecom-picker data-empty-label="'+h(empty)+'">'+
          '<button type="button" class="vd-wecom-picker-button" aria-label="'+label+' · '+h(summary)+'" data-field-label="'+label+
          '" popovertarget="'+h(menuId)+'" '+(entries.length?'':'disabled')+'><span title="'+h(summary)+'">'+h(summary)+'</span><i aria-hidden="true">⌄</i></button>'+
          '<div class="asset-multi-menu vd-wecom-menu" popover="auto" id="'+h(menuId)+'" role="group" aria-label="'+label+'选项">'+options+'</div></div>';
      }
      function timeCell(scene) {
        return scene.trigger==='time'?
          '<fieldset aria-label="DDL通知时间">'+select('timing','通知日期',Object.entries(timings),scene.timing||'ddlDay')+
          '<input type="time" name="clock" aria-label="通知时间" value="'+h(scene.clock||'')+'" required><small>北京时间</small></fieldset>':
          '—';
      }
      function toggleMarkup(scene) {
        return '<button type="button" class="node-template-status-switch" role="switch" aria-label="触达开关" aria-checked="'+scene.enabled+
          '" data-wecom-action="toggle"><span class="node-template-switch-track" aria-hidden="true"></span><span>'+
          (scene.enabled?'开启':'关闭')+'</span></button>';
      }
      function rowMarkup(scene) {
        const trigger=allowsTimedTrigger(scene.demandType)?scene.trigger:'status';
        return '<tr class="vd-wecom-editor" data-wecom-id="'+h(scene.id)+'"><td>'+select('demandType','需求类型',
          M.currentDemandTypes.map(({value,label})=>[value,label]),scene.demandType,'请选择需求类型')+'</td>'+
          '<td data-wecom-trigger>'+select('trigger','触发方式',triggerEntries(scene.demandType),trigger)+'</td>'+
          '<td data-wecom-statuses>'+dropdown(scene,'statuses','进度状态',statusesEntries(scene.demandType),scene.demandType?'请选择进度状态':'请先选择需求类型')+'</td>'+
          '<td data-wecom-time>'+timeCell(scene)+'</td><td>'+dropdown(scene,'recipients','通知人',roleEntries,'请选择通知人')+'</td>'+
          '<td>'+toggleMarkup(scene)+'</td><td>'+action('delete','删除')+'</td></tr>'+
          (deletingId===scene.id?'<tr class="vd-wecom-delete" data-wecom-confirm-id="'+h(scene.id)+'"><td colspan="7"><div>'+
            '<span>删除后触达通知将失效</span>'+action('confirm-delete','确认删除')+action('cancel-delete','取消')+'</div></td></tr>':'');
      }
      function render() {
        const scroll=table.querySelector('.vd-table-scroll')?.scrollLeft||0;
        const rows=draft.map(rowMarkup);
        table.innerHTML='<div class="vd-table-scroll"><table class="vd-table vd-wecom-table" aria-label="视觉需求触达场景"><thead><tr>'+
          ['需求类型','触发方式','进度状态','时间','通知人','触达开关','操作'].map(label=>'<th scope="col">'+label+'</th>').join('')+
          '</tr></thead><tbody>'+(rows.join('')||'<tr><td colspan="7" class="vd-empty">暂无触达场景</td></tr>')+'</tbody></table></div>';
        table.querySelector('.vd-table-scroll').scrollLeft=scroll;
        updateSaveButton();
      }
      function load() {
        try {
          originalValue=localStorage.getItem(storageKey);
          draft=read(originalValue);
          baseline=JSON.stringify(draft);
          originalIds=new Set(draft.map(scene=>scene.id));
          deletingId='';
          readable=true;
          add.disabled=false;
          report('');
          render();
        } catch {
          readable=false;
          add.disabled=true;
          table.innerHTML='';
          report('触达配置暂时无法读取。');
          updateSaveButton();
        }
      }

      function save() {
        if(!hasChanges())return readable;
        try {
          if(localStorage.getItem(storageKey)!==originalValue)throw new Error('触达配置已在其他页面更新，请重新进入后再修改。');
          const scenes=draft.map((scene,index)=>{
            try {return {id:scene.id,...validateScene(scene,draft,scene.id)};}
            catch(error) {throw new Error('第 '+(index+1)+' 行，'+error.message);}
          });
          write(scenes);
          load();
          toast('企业微信触达配置已保存');
          return true;
        } catch(saveError) {
          const message=saveError.name==='QuotaExceededError'?'浏览器存储空间不足，配置未保存。':saveError.message;
          report(message||'配置保存失败，请重试。');
          error.scrollIntoView?.({block:'nearest'});
          return false;
        }
      }

      add.addEventListener('click',()=>{
        draft.unshift({id:M.uid('WECOM'),...M.clone(blankScene)});
        report('');
        render();
        table.querySelector('[name="demandType"]').focus();
      });
      saveButton.addEventListener('click',save);

      function changeField(event) {
        const field=event.target,tableRow=field.closest('[data-wecom-id]');
        const scene=draft.find(item=>item.id===tableRow?.dataset.wecomId);
        if(!scene||!field.name)return;
        if(field.name==='statuses'||field.name==='recipients'){
          const picker=field.closest('[data-wecom-picker]');
          scene[field.name]=M.filterValues([...picker.querySelectorAll('input:checked')].map(input=>input.value));
          const entries=field.name==='statuses'?statusesEntries(scene.demandType):roleEntries;
          const summary=choiceText(entries,scene[field.name])||picker.dataset.emptyLabel;
          const button=picker.querySelector('button'),value=button.querySelector('span');
          button.setAttribute('aria-label',button.dataset.fieldLabel+' · '+summary);
          value.textContent=summary;
          value.title=summary;
        }else{
          scene[field.name]=field.value;
          if(field.name==='demandType'){
            scene.statuses=scene.statuses.filter(status=>statusesFor(scene.demandType).includes(status));
            if(!allowsTimedTrigger(scene.demandType))scene.trigger='status';
            tableRow.querySelector('[data-wecom-trigger]').innerHTML=select('trigger','触发方式',triggerEntries(scene.demandType),scene.trigger);
            tableRow.querySelector('[data-wecom-statuses]').innerHTML=dropdown(scene,'statuses','进度状态',statusesEntries(scene.demandType),scene.demandType?'请选择进度状态':'请先选择需求类型');
          }
          if(field.name==='trigger'||field.name==='demandType'){
            if(scene.trigger==='status'){delete scene.timing;delete scene.clock;}
            else scene.timing ||= 'ddlDay';
            tableRow.querySelector('[data-wecom-time]').innerHTML=timeCell(scene);
          }
        }
        report('');
        updateSaveButton();
      }
      table.addEventListener('input',event=>{if(event.target.name==='clock')changeField(event);});
      table.addEventListener('change',changeField);
      table.addEventListener('beforetoggle',event=>{
        const menu=event.target;
        if(event.newState!=='open'||!menu.matches('.vd-wecom-menu'))return;
        const button=menu.parentElement.querySelector('button');
        const rect=button.getBoundingClientRect();
        const width=Math.min(Math.max(rect.width,158),window.innerWidth-20);
        const height=Math.min(menu.querySelectorAll('label').length*32+16,210);
        menu.style.left=Math.max(10,Math.min(rect.left,window.innerWidth-width-10))+'px';
        menu.style.top=(rect.bottom+height+8>window.innerHeight?Math.max(8,rect.top-height-5):rect.bottom+5)+'px';
        menu.style.width=width+'px';
      },true);
      table.addEventListener('scroll',()=>{
        table.querySelector('.vd-wecom-menu:popover-open')?.hidePopover();
      },true);
      table.addEventListener('click',event=>{
        const button=event.target.closest('[data-wecom-action]');
        if(!button)return;
        const key=button.dataset.wecomAction;
        const row=button.closest('tr');
        const id=row.dataset.wecomId||row.dataset.wecomConfirmId;
        const scene=draft.find(item=>item.id===id);
        if(!scene)return;
        if(key==='toggle'){
          scene.enabled=!scene.enabled;
          button.setAttribute('aria-checked',String(scene.enabled));
          button.lastElementChild.textContent=scene.enabled?'开启':'关闭';
          report('');
          updateSaveButton();
          return;
        }
        if(key==='delete'&&originalIds.has(id)){
          deletingId=id;
          render();
          table.querySelector('[data-wecom-action="confirm-delete"]').focus();
          return;
        }
        if(key!=='cancel-delete'){draft=draft.filter(item=>item.id!==id);report('');}
        deletingId='';
        render();
      });
      window.addEventListener('storage',event=>{if(event.key===storageKey&&!hasChanges())load();});
      editor={hasChanges,save,discard:load};
      load();
    }

    let preview,previewTimer;
    function showPreview(notices,trigger) {
      if(!notices.length)return;
      if(!preview){
        preview=document.createElement('div');
        preview.setAttribute('role','status');
        document.body.append(preview);
      }
      const [first]=notices;
      preview.className='toast show info vd-wecom-preview';
      const state=trigger==='time'?'当前为':'进入';
      preview.textContent=notices.length===1?
        '企业微信触达演示 · '+first.demandId+' '+state+'「'+M.progressLabel(first.status)+'」，通知 '+first.recipients.map(user=>user.name).join('、'):
        '企业微信触达演示 · '+notices.length+' 条视觉需求触发通知';
      clearTimeout(previewTimer);
      previewTimer=setTimeout(()=>{preview.className='toast info vd-wecom-preview';preview.textContent='';},5500);
    }
    function previewNotifications(previous,current) {
      try {showPreview(collectNotifications(read(),previous,current,users),'status');}
      catch { /* An unavailable preview cannot invalidate a saved demand. */ }
    }

    function startSchedule(readDemands) {
      let timer;
      function deliverDue() {
        const scenes=read();
        if(!scenes.some(scene=>scene.enabled&&scene.trigger==='time'))return;
        const now=Date.now(),minute=Math.floor(now/minuteMs)*minuteMs;
        const due=collectScheduledNotifications(scenes,readDemands(),users,now);
        if(!due.length)return;
        const last=JSON.parse(localStorage.getItem(deliveryKey)||'null');
        const sent=new Set(last?.minute===minute?last.keys:[]);
        const fresh=[];
        for(const notice of due){
          const recipients=notice.recipients.filter(user=>{
            const key=JSON.stringify([notice.demandId,user.id]);
            if(sent.has(key))return false;
            sent.add(key);
            return true;
          });
          if(recipients.length)fresh.push({...notice,recipients});
        }
        if(!fresh.length)return;
        localStorage.setItem(deliveryKey,JSON.stringify({minute,keys:[...sent]}));
        showPreview(fresh,'time');
      }
      async function tick() {
        clearTimeout(timer);
        const now=Date.now();
        timer=setTimeout(tick,minuteMs-(now%minuteMs));
        try {
          if(navigator.locks)await navigator.locks.request(deliveryKey,deliverDue);
          else deliverDue();
        } catch { /* The next minute still runs if browser storage is unavailable. */ }
      }
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});
      tick();
    }
    return {
      mount,previewNotifications,startSchedule,
      hasChanges:()=>editor?.hasChanges()||false,
      save:()=>editor?.save(),
      discard:()=>editor?.discard()
    };
  }

  const api={create,validateScene,statusesFor,collectNotifications,collectScheduledNotifications};
  if(commonJS)module.exports=api;
  else global.VisualDemandWecom=api;
})(typeof window!=='undefined'?window:globalThis);

})();