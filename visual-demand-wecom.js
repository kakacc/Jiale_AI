(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(global) {
  'use strict';

  const commonJS=typeof module!=='undefined'&&module.exports;
  const M=commonJS?require('./visual-demand-records-model.js'):global.VisualDemandRecordsModel;
  const storageKey='ai-visual-demand-wecom-scenes-v1';
  const deliveryKey='ai-visual-demand-wecom-scheduled-v1';
  const inventoryDeliveryKey='ai-material-wecom-weekly-inventory-v1';
  const roles={requester:'需求对接人',producer:'制作人',creator:'创建人'};
  const triggers={status:'状态改变',time:'达到时间'};
  const timings={ddlDay:'DDL当天',previousDay:'DDL前1日'};
  const timedDemandStatuses=['待分配','待制作','制作中'];
  const minuteMs=60000;
  const dayMs=24*60*minuteMs;
  const weekMs=7*dayMs;
  const beijingOffset=8*60*minuteMs;
  const weekdays=['周一','周二','周三','周四','周五','周六','周日'].map((label,index)=>[String(index+1),label]);
  const inventoryId='weekly-inventory';
  const defaultInventory={recipients:['requester'],weekdays:['1'],clock:'09:00:00',enabled:false};
  const allowsTimedTrigger=type=>type==='visual-team';
  const memberDirectory=users=>new Map(users.flatMap(user=>[[user.id,user],[user.name,user]]).filter(([key])=>key));
  const clockPattern=/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
  const secondsClock=value=>value?.length===5?value+':00':value;
  const sceneStatuses=scene=>scene.trigger==='time'?timedDemandStatuses:M.filterValues(scene.statuses);

  function validateInventory(input) {
    const {clock,enabled}=input;
    const days=M.filterValues(input.weekdays??input.weekday);
    const recipients=M.filterValues(input.recipients);
    if(!recipients.length||recipients.some(role=>!Object.hasOwn(roles,role)))throw new Error('周度库存提醒至少选择一种通知人角色。');
    if(!days.length||days.some(day=>!weekdays.some(([value])=>value===day))||!clockPattern.test(clock))
      throw new Error('请至少选择一个周度库存提醒的星期，并填写通知时间。');
    return {recipients,weekdays:days,clock:secondsClock(clock),enabled:Boolean(enabled)};
  }

  function weeklyInventorySchedule(config,now) {
    const date=new Date(now+beijingOffset),currentDay=date.getUTCDay()||7;
    const [hours,minutes,seconds=0]=config.clock.split(':').map(Number);
    const today=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-beijingOffset;
    const todayAt=today+(hours*3600+minutes*60+seconds)*1000;
    const upcoming=config.weekdays.map(day=>todayAt+((Number(day)-currentDay+7)%7)*dayMs);
    return {
      latest:Math.max(...upcoming.map(at=>at<=now?at:at-weekMs)),
      next:Math.min(...upcoming.map(at=>at>now?at:at+weekMs))
    };
  }

  function collectWeeklyInventoryNotifications(config,store,users) {
    if(!config.enabled)return [];
    const members=memberDirectory(users),notices=new Map();
    for(const {material,demand,namingCount} of M.materialRows(store)){
      if(namingCount!==0)continue;
      const people={
        requester:members.get(demand.requesterId)||members.get(demand.requester),
        producer:M.usesDemandPostNumber(demand,true)?undefined:members.get(material.deliveredBy||demand.executionOwner||demand.owner),
        creator:members.get(material.createdById)||members.get(M.materialCreator(material,demand))
      };
      for(const role of config.recipients){
        const recipient=people[role];
        if(!recipient)continue;
        const key=recipient.id||recipient.name;
        if(!notices.has(key))notices.set(key,{recipient,materialIds:new Set()});
        notices.get(key).materialIds.add(material.id);
      }
    }
    return [...notices.values()].map(({recipient,materialIds})=>({recipient,materialIds:[...materialIds]}));
  }

  function statusesFor(type) {
    if(!M.currentDemandTypes.some(item=>item.value===type))return [];
    if(M.supportsSupplement(type,true))return [M.supplementStatus,'已完成'];
    if(M.completesOnSubmit(type,true))return ['已完成'];
    return ['待分配','待制作','制作中','项目暂停','已完成'];
  }

  function validateScene(input,scenes,id) {
    const {demandType,enabled,trigger='status'}=input;
    const name=String(input.name??'').trim();
    const statuses=sceneStatuses(input),recipients=M.filterValues(input.recipients);
    const available=statusesFor(demandType);
    if(name.length>200)throw new Error('场景名称最多 200 个字符。');
    if(!available.length)throw new Error('请选择需求类型。');
    if(!statuses.length||statuses.some(status=>!available.includes(status)))throw new Error('请选择当前需求类型的需求状态。');
    if(!recipients.length||recipients.some(role=>!Object.hasOwn(roles,role)))throw new Error('请至少选择一种通知人角色。');
    if(!Object.hasOwn(triggers,trigger))throw new Error('请选择触发方式。');
    if(trigger==='time'&&!allowsTimedTrigger(demandType))throw new Error('该需求类型仅支持「状态改变」。');
    const scene={name,demandType,trigger,statuses,recipients,enabled:Boolean(enabled)};
    if(trigger==='time'){
      if(!Object.hasOwn(timings,input.timing)||!clockPattern.test(input.clock))
        throw new Error('请选择 DDL 通知日期并填写具体时间。');
      Object.assign(scene,{timing:input.timing,clock:secondsClock(input.clock)});
    }
    const duplicate=scenes.some(other=>other.id!==id&&other.demandType===demandType&&other.enabled===scene.enabled&&
      (other.trigger||'status')===trigger&&(trigger==='status'||(other.timing===scene.timing&&secondsClock(other.clock)===scene.clock))&&
      JSON.stringify(sceneStatuses(other))===JSON.stringify(statuses)&&
      JSON.stringify(M.filterValues(other.recipients))===JSON.stringify(recipients));
    if(duplicate)throw new Error('已存在完全相同的触达场景，请调整配置。');
    return scene;
  }

  function scheduledAt(scene,ddl) {
    const at=Date.parse(ddl+'T'+secondsClock(scene.clock)+'+08:00');
    return at-(scene.timing==='previousDay'?dayMs:0);
  }

  function notificationsFor(scenes,demands,users,shouldNotify) {
    const active=scenes.filter(scene=>scene.enabled).map(scene=>({...scene,statuses:sceneStatuses(scene)}));
    if(!active.length)return [];
    const members=memberDirectory(users);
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

  function collectScheduledNotifications(scenes,current,users,now,since=Math.floor(now/minuteMs)*minuteMs) {
    return notificationsFor(scenes,current,users,(scene,demand)=>{
      if(scene.trigger!=='time'||!allowsTimedTrigger(demand.demandType))return false;
      const ddl=M.dateValue(demand.ddl);
      const at=ddl?scheduledAt(scene,ddl):NaN;
      return at>=since&&at<=now;
    });
  }

  function demandScheduleTimes(scenes,demands,from,through) {
    const timed=scenes.filter(scene=>scene.enabled&&scene.trigger==='time'&&allowsTimedTrigger(scene.demandType));
    const slots=new Set();
    for(const demand of demands){
      if(demand.deletedAt||demand.submissionState==='draft')continue;
      const ddl=M.dateValue(demand.ddl),status=M.demandProgressStatus(demand);
      if(!ddl||!status||status==='草稿')continue;
      for(const scene of timed){
        if(scene.demandType!==demand.demandType||!timedDemandStatuses.includes(status))continue;
        const at=scheduledAt(scene,ddl);
        if(at>=from&&at<=through)slots.add(at);
      }
    }
    return [...slots].sort((a,b)=>a-b);
  }

  function create({escapeHtml:h,toast,users,weeklyInventory=false}) {
    function read(value=localStorage.getItem(storageKey)) {
      const saved=value===null?[]:JSON.parse(value);
      const scenes=Array.isArray(saved)?saved:saved?.scenes;
      if(!Array.isArray(scenes)||scenes.some(scene=>!scene?.id||typeof scene.enabled!=='boolean'||
        !Array.isArray(scene.recipients)||!Array.isArray(scene.statuses)))throw new Error('触达配置暂时无法读取。');
      const activeScenes=scenes.flatMap(scene=>{
        const statuses=sceneStatuses(scene).filter(status=>status!=='草稿');
        if(!statuses.length&&scene.statuses.includes('草稿'))return [];
        return [{trigger:'status',...scene,statuses,recipients:M.filterValues(scene.recipients)}];
      });
      return {scenes:activeScenes,inventory:saved.inventory?validateInventory(saved.inventory):M.clone(defaultInventory)};
    }
    const write=(scenes,inventory)=>localStorage.setItem(storageKey,JSON.stringify({scenes,inventory}));
    const blankScene={name:'',demandType:'',trigger:'status',statuses:[],recipients:[],timing:'ddlDay',clock:'',enabled:true};
    const select=(name,label,entries,value,placeholder='')=>
      '<select name="'+name+'" aria-label="'+label+'" required>'+
      (placeholder?'<option value="">'+placeholder+'</option>':'')+
      entries.map(([key,text])=>'<option value="'+h(key)+'" '+(value===key?'selected':'')+'>'+h(text)+'</option>').join('')+'</select>';
    const triggerEntries=type=>allowsTimedTrigger(type)?Object.entries(triggers):[['status',triggers.status]];
    const roleEntries=Object.entries(roles);
    const statusesEntries=type=>statusesFor(type).map(status=>[status,M.progressLabel(status)]);
    const choiceText=(entries,selected)=>entries.filter(([value])=>selected.includes(value)).map(([,label])=>label).join('、');
    const inventoryCondition=recipients=>'按 '+(choiceText(roleEntries,recipients)||'所选通知人')+' 统计素材，广告命名数 = 0';
    const action=(key,label)=>'<button type="button" class="table-link'+(key==='delete'||key==='confirm-delete'?' vd-delete-ad':'')+
      '" data-wecom-action="'+key+'">'+label+'</button>';
    let editor,reschedule;

    function mount(root) {
      root.innerHTML='<p class="vd-warning vd-wecom-settings-error" data-wecom-error role="alert" hidden></p>'+(weeklyInventory?
        '<section class="vd-wecom-settings vd-wecom-inventory" aria-label="素材"><header><h2>素材</h2></header><div data-wecom-inventory></div></section>':'')+
        '<section class="vd-wecom-settings" aria-label="视觉需求"><header><h2>视觉需求</h2>'+
        '<button type="button" class="button secondary" data-wecom-add>新增触达</button></header>'+
        '<div data-wecom-scenes></div></section>'+
        '<div class="material-settings-footer"><button type="button" class="button primary" data-wecom-save>保存</button></div>';
      const table=root.querySelector('[data-wecom-scenes]'),inventoryTable=root.querySelector('[data-wecom-inventory]'),add=root.querySelector('[data-wecom-add]');
      const saveButton=root.querySelector('[data-wecom-save]'),error=root.querySelector('[data-wecom-error]');
      let draft=[],inventory,baseline='',originalValue=null,originalIds=new Set(),deletingId='',readable=false;
      const snapshot=()=>JSON.stringify({draft,inventory});
      const hasChanges=()=>readable&&snapshot()!==baseline;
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
        if(scene.trigger!=='time'||!allowsTimedTrigger(scene.demandType))return '';
        return '<span>时间到达</span><fieldset class="vd-wecom-condition-time" aria-label="DDL触发时间">'+
          select('timing','通知日期',Object.entries(timings),scene.timing||'ddlDay')+
          '<input type="time" step="1" name="clock" aria-label="触发时分秒" value="'+h(scene.clock||'')+'" required><small>北京时间</small></fieldset>';
      }
      function statusCondition(scene) {
        if(scene.trigger==='time'&&allowsTimedTrigger(scene.demandType))return '<span class="vd-wecom-fixed-condition">需求状态 不等于 已完成/暂停</span>';
        return '<span>需求状态变为</span>'+dropdown(scene,'statuses','需求状态',statusesEntries(scene.demandType),scene.demandType?'请选择需求状态':'请先选择需求类型');
      }
      function toggleMarkup(scene) {
        return '<button type="button" class="node-template-status-switch" role="switch" aria-label="触达开关" aria-checked="'+scene.enabled+
          '" data-wecom-action="toggle"><span class="node-template-switch-track" aria-hidden="true"></span><span>'+
          (scene.enabled?'开启':'关闭')+'</span></button>';
      }
      function rowMarkup(scene) {
        const trigger=allowsTimedTrigger(scene.demandType)?scene.trigger:'status';
        return '<tr class="vd-wecom-editor" data-wecom-id="'+h(scene.id)+'"><td><input type="text" name="name" aria-label="场景名称" placeholder="填写名称" maxlength="200" value="'+h(scene.name||'')+'"></td><td><div class="vd-wecom-conditions"><div class="vd-wecom-condition-row">'+
          '<label><span>需求类型 =</span>'+select('demandType','需求类型',
          M.currentDemandTypes.map(({value,label})=>[value,label]),scene.demandType,'请选择需求类型')+'</label>'+
          '<label><span>触发方式 =</span><span data-wecom-trigger>'+select('trigger','触发方式',triggerEntries(scene.demandType),trigger)+'</span></label></div>'+
          '<div class="vd-wecom-condition-row"><div data-wecom-time>'+timeCell(scene)+'</div><div data-wecom-statuses>'+statusCondition(scene)+'</div></div></div></td>'+
          '<td>立即</td><td>'+dropdown(scene,'recipients','通知人',roleEntries,'请选择通知人')+'</td>'+
          '<td>'+toggleMarkup(scene)+'</td><td>'+action('delete','删除')+'</td></tr>'+
          (deletingId===scene.id?'<tr class="vd-wecom-delete" data-wecom-confirm-id="'+h(scene.id)+'"><td colspan="6"><div>'+
            '<span>删除后触达通知将失效</span>'+action('confirm-delete','确认删除')+action('cancel-delete','取消')+'</div></td></tr>':'');
      }
      function renderInventory() {
        if(!inventoryTable)return;
        inventoryTable.innerHTML='<div class="vd-table-scroll"><table class="vd-table vd-wecom-inventory-table" aria-label="素材触达配置"><thead><tr>'+
          ['名称','触发条件','通知时间','通知人','触达开关'].map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+
          '<tr class="vd-wecom-editor" data-wecom-id="'+inventoryId+'"><td>周度库存提醒</td><td data-wecom-inventory-condition>'+h(inventoryCondition(inventory.recipients))+'</td><td>'+
          '<fieldset class="vd-wecom-weekly-time" aria-label="周度库存提醒时间">'+dropdown({id:inventoryId,...inventory},'weekdays','每周发送日',weekdays,'请选择星期')+
          '<input type="time" step="1" name="clock" aria-label="周度库存提醒通知时间" value="'+h(inventory.clock)+'" required><small>北京时间</small></fieldset></td><td>'+
          dropdown({id:inventoryId,...inventory},'recipients','周度库存提醒通知人',roleEntries,'请选择通知人')+'</td><td>'+
          toggleMarkup(inventory)+'</td></tr></tbody></table></div>';
      }
      function render() {
        const scroll=table.querySelector('.vd-table-scroll')?.scrollLeft||0;
        const rows=draft.map(rowMarkup);
        table.innerHTML='<div class="vd-table-scroll"><table class="vd-table vd-wecom-table" aria-label="视觉需求触达场景"><thead><tr>'+
          ['名称','触发条件','通知时间','通知人','触达开关','操作'].map(label=>'<th scope="col">'+label+'</th>').join('')+
          '</tr></thead><tbody>'+(rows.join('')||'<tr><td colspan="6" class="vd-empty">暂无触达场景</td></tr>')+'</tbody></table></div>';
        table.querySelector('.vd-table-scroll').scrollLeft=scroll;
        updateSaveButton();
      }
      function load() {
        try {
          originalValue=localStorage.getItem(storageKey);
          ({scenes:draft,inventory}=read(originalValue));
          baseline=snapshot();
          originalIds=new Set(draft.map(scene=>scene.id));
          deletingId='';
          readable=true;
          add.disabled=false;
          report('');
          renderInventory();
          render();
        } catch {
          readable=false;
          add.disabled=true;
          table.innerHTML='';
          if(inventoryTable)inventoryTable.innerHTML='';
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
          write(scenes,validateInventory(inventory));
          load();
          reschedule?.();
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
        const id=tableRow?.dataset.wecomId;
        const scene=id===inventoryId?inventory:draft.find(item=>item.id===id);
        if(!scene||!field.name)return;
        if(['statuses','recipients','weekdays'].includes(field.name)){
          const picker=field.closest('[data-wecom-picker]');
          scene[field.name]=M.filterValues([...picker.querySelectorAll('input:checked')].map(input=>input.value));
          const entries=field.name==='statuses'?statusesEntries(scene.demandType):field.name==='weekdays'?weekdays:roleEntries;
          const summary=choiceText(entries,scene[field.name])||picker.dataset.emptyLabel;
          const button=picker.querySelector('button'),value=button.querySelector('span');
          button.setAttribute('aria-label',button.dataset.fieldLabel+' · '+summary);
          value.textContent=summary;
          value.title=summary;
          if(id===inventoryId&&field.name==='recipients')tableRow.querySelector('[data-wecom-inventory-condition]').textContent=inventoryCondition(scene.recipients);
        }else{
          scene[field.name]=field.name==='clock'?secondsClock(field.value):field.value;
          if(field.name==='demandType'){
            scene.statuses=scene.statuses.filter(status=>statusesFor(scene.demandType).includes(status));
            if(!allowsTimedTrigger(scene.demandType))scene.trigger='status';
            tableRow.querySelector('[data-wecom-trigger]').innerHTML=select('trigger','触发方式',triggerEntries(scene.demandType),scene.trigger);
          }
          if(field.name==='trigger'||field.name==='demandType'){
            if(scene.trigger==='status'){delete scene.timing;delete scene.clock;}
            else scene.timing ||= 'ddlDay';
            tableRow.querySelector('[data-wecom-statuses]').innerHTML=statusCondition(scene);
            tableRow.querySelector('[data-wecom-time]').innerHTML=timeCell(scene);
          }
        }
        report('');
        updateSaveButton();
      }
      root.addEventListener('input',event=>{if(['clock','name'].includes(event.target.name))changeField(event);});
      root.addEventListener('change',changeField);
      root.addEventListener('beforetoggle',event=>{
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
      root.addEventListener('scroll',event=>{
        if(event.target.closest?.('.vd-wecom-menu'))return;
        root.querySelector('.vd-wecom-menu:popover-open')?.hidePopover();
      },true);
      root.addEventListener('click',event=>{
        const button=event.target.closest('[data-wecom-action]');
        if(!button)return;
        const key=button.dataset.wecomAction;
        const row=button.closest('tr');
        const id=row.dataset.wecomId||row.dataset.wecomConfirmId;
        const scene=id===inventoryId?inventory:draft.find(item=>item.id===id);
        if(!scene)return;
        if(key==='toggle'){
          scene.enabled=!scene.enabled;
          button.setAttribute('aria-checked',String(scene.enabled));
          button.lastElementChild.textContent=scene.enabled?'开启':'关闭';
          report('');
          updateSaveButton();
          return;
        }
        if(id===inventoryId)return;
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
      try {showPreview(collectNotifications(read().scenes,previous,current,users),'status');}
      catch { /* An unavailable preview cannot invalidate a saved demand. */ }
      reschedule?.();
    }

    function startSchedule(readBusiness) {
      let timer;
      function deliverDemandNotifications(scenes,now,readCurrent) {
        if(!scenes.some(scene=>scene.enabled&&scene.trigger==='time'))return;
        const demands=readCurrent().demands,since=now-minuteMs+1;
        const dueTimes=demandScheduleTimes(scenes,demands,since,now);
        if(!dueTimes.length)return;
        const last=JSON.parse(localStorage.getItem(deliveryKey)||'null');
        const previous=last?.slots||(last?.minute?{[last.minute]:last.keys}:{});
        const slots=Object.fromEntries(Object.entries(previous).filter(([slot])=>Number(slot)>=since));
        const fresh=[];
        for(const slot of dueTimes){
          const sent=new Set(slots[slot]);
          for(const notice of collectScheduledNotifications(scenes,demands,users,slot,slot)){
            const recipients=notice.recipients.filter(user=>{
              const key=JSON.stringify([notice.demandId,user.id]);
              if(sent.has(key))return false;
              sent.add(key);
              return true;
            });
            if(recipients.length)fresh.push({...notice,recipients});
          }
          slots[slot]=[...sent];
        }
        if(!fresh.length)return;
        localStorage.setItem(deliveryKey,JSON.stringify({slots}));
        showPreview(fresh,'time');
      }
      function deliverInventoryNotifications(inventory,now,readCurrent) {
        if(!weeklyInventory||!inventory.enabled)return;
        const {latest:slot}=weeklyInventorySchedule(inventory,now);
        if(now-slot>=minuteMs||localStorage.getItem(inventoryDeliveryKey)===String(slot))return;
        const notices=collectWeeklyInventoryNotifications(inventory,readCurrent(),users);
        localStorage.setItem(inventoryDeliveryKey,String(slot));
        if(!notices.length)return;
        const [first]=notices;
        toast('企业微信触达演示 · 周度库存提醒 · '+(notices.length===1?
          first.recipient.name+'有 '+first.materialIds.length+' 条未投放素材':'已汇总 '+notices.length+' 位通知人的未投放素材'));
      }
      function deliverDue() {
        const {scenes,inventory}=read(),now=Date.now();
        let current;
        const readCurrent=()=>current??=readBusiness();
        deliverDemandNotifications(scenes,now,readCurrent);
        deliverInventoryNotifications(inventory,now,readCurrent);
      }
      async function tick() {
        clearTimeout(timer);
        const now=Date.now();
        let delay=minuteMs-(now%minuteMs);
        try {
          const {scenes,inventory}=read();
          if(weeklyInventory&&inventory.enabled)delay=Math.min(delay,weeklyInventorySchedule(inventory,now).next-now);
          if(scenes.some(scene=>scene.enabled&&scene.trigger==='time')){
            const [next]=demandScheduleTimes(scenes,readBusiness().demands,now+1,now+delay);
            if(next!==undefined)delay=next-now;
          }
        } catch { /* Retry on the next tick. */ }
        timer=setTimeout(tick,delay);
        try {
          if(navigator.locks)await navigator.locks.request(deliveryKey,deliverDue);
          else deliverDue();
        } catch { /* Keep checking when browser storage is unavailable. */ }
      }
      reschedule=tick;
      window.addEventListener('storage',event=>{if(event.key===storageKey)tick();});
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

  const api={create,validateScene,validateInventory,statusesFor,collectNotifications,collectScheduledNotifications,demandScheduleTimes,weeklyInventorySchedule,collectWeeklyInventoryNotifications};
  if(commonJS)module.exports=api;
  else global.VisualDemandWecom=api;
})(typeof window!=='undefined'?window:globalThis);

})();