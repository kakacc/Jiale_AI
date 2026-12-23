(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(){
  'use strict';
  const G=window.VisualDemandGridModel,DB='ai-visual-demand-reference-files-v1';
  const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const types={
    image:{label:'图片',icon:'<rect x="2" y="2" width="12" height="12" rx="2"/><circle cx="10" cy="5.5" r="1.3"/><path d="m2 11 3.4-3.4a1.2 1.2 0 0 1 1.7 0L12.5 13"/>'},
    video:{label:'视频',icon:'<rect x="2" y="3.5" width="8.5" height="9" rx="2"/><path d="m10.5 6.3 3-1.9a.5.5 0 0 1 .8.4v6.4a.5.5 0 0 1-.8.4l-3-1.9"/>'},
    link:{label:'链接',icon:'<path d="m6.7 4.8 1.5-1.5a3 3 0 0 1 4.2 4.2l-1.5 1.5M9.3 11.2l-1.5 1.5a3 3 0 0 1-4.2-4.2l1.5-1.5m.9 3.1 4-4"/>'}
  };
  const icon=body=>'<svg viewBox="0 0 16 16" aria-hidden="true">'+body+'</svg>';
  const typeLabel=kind=>icon(types[kind].icon)+types[kind].label;
  function tableCell(record,editable){
    const items=Array.isArray(record.referenceItems)?record.referenceItems:[];
    const referenceAction=' type="button" data-grid-reference="'+h(record.id)+'"';
    const badges=Object.keys(types).map(kind=>{
      const count=items.filter(item=>item?.kind===kind).length;
      return count?'<button'+referenceAction+' class="vg-reference-badge">'+typeLabel(kind)+' '+count+'</button>':'';
    }).join('');
    if(badges)return '<div class="vg-reference-badges">'+badges+'</div>';
    if(String(record.reference||'').trim())return '<button'+referenceAction+' class="table-link vg-reference-cell-link" title="'+h(record.reference)+'">参考说明</button>';
    if(editable)return '<button'+referenceAction+' class="table-link vg-reference-add">'+icon('<path d="M8 3v10M3 8h10"/>')+'添加制作参考</button>';
    return '<span class="vg-reference-dash">—</span>';
  }
  let database;
  function db(){if(database)return database;database=new Promise((resolve,reject)=>{const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore('files');request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();database=null;};resolve(request.result);};request.onerror=()=>{database=null;reject(new Error('无法打开文件存储，请检查当前浏览器的存储权限。'));};});return database;}
  async function getFile(key){const database=await db();return new Promise((resolve,reject)=>{const request=database.transaction('files').objectStore('files').get(key);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
  async function putFiles(files){if(!files.size)return;const database=await db();return new Promise((resolve,reject)=>{const transaction=database.transaction('files','readwrite'),store=transaction.objectStore('files');for(const [key,file] of files)store.put(file,key);transaction.oncomplete=resolve;transaction.onerror=transaction.onabort=()=>reject(new Error('文件保存失败：浏览器存储空间不足或不可用。请减少文件后重试。'));});}
  async function removeFiles(keys) {
    const ids = [...keys];
    if (!ids.length) return;
    const database = await db();
    return new Promise((resolve,reject) => {
      const transaction = database.transaction('files','readwrite');
      for (const id of ids) transaction.objectStore('files').delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }
  const uid=()=>crypto.randomUUID();
  const sizeLabel=n=>n<1048576?Math.max(1,Math.ceil(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
  function control(d,editable=true){return '<div class="vg-reference-control"><p>'+h(G.referenceSummary(d)||'暂无制作参考')+'</p><button type="button" class="button secondary" data-reference-open="'+h(d.id||'')+'">'+(editable?'添加 / 管理制作参考':'查看制作参考')+'</button><small>支持多张图片、多个视频和多个链接</small></div>';}
  const externalTarget=' target="_blank" rel="noopener noreferrer"';
  function safeLink(value){
    try{
      const url=new URL(value);
      if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url;
    }catch{}
    return null;
  }
  function cardMarkup(item,readonly,enhanced){
    const url=item.kind==='link'?safeLink(item.url):null;
    const title=item.kind==='link'&&(!item.name||item.name===item.url)?url?.host||'参考链接':item.name;
    const fileNote=item.kind==='link'?'':'<span data-reference-file-note>'+h(sizeLabel(item.size))+'</span>';
    const download=item.kind==='link'?'':'<a data-reference-download download="'+h(item.name)+'" class="table-link">下载文件</a>';
    const remove=readonly?'':'<button type="button" class="text-button vg-danger" data-reference-remove="'+h(item.id)+'" aria-label="'+h('移除 '+(enhanced?title:item.name))+'">移除</button>';
    const media=item.kind==='image'?'<img alt="'+h(item.name)+'" loading="lazy">':'<video controls preload="metadata" aria-label="'+h(item.name)+'"></video>';
    if(!enhanced){
      const body=item.kind==='link'?'<div class="vg-reference-link-card"><span>↗ 参考链接</span>'+
        (url?'<a href="'+h(url.href)+'"'+externalTarget+'>'+h(item.url)+'</a>':h(item.url))+'</div>':
        '<div class="vg-reference-preview">'+media+fileNote+download+'</div>';
      return body+'<div class="vg-reference-item-footer"><span title="'+h(item.name)+'">'+h(item.name)+'</span>'+remove+'</div>';
    }
    const address=url?'<a class="vg-reference-address" href="'+h(url.href)+'"'+externalTarget+' title="'+h(url.href)+'">'+h(url.href)+'</a>':h(item.url);
    const header='<header class="vg-reference-card-header"><div class="vg-reference-card-primary"><span class="vg-reference-badge">'+typeLabel(item.kind)+'</span><strong title="'+h(title)+'">'+h(title)+'</strong><div class="vg-reference-card-actions">'+download+remove+'</div></div>'+
      '<div class="vg-reference-card-meta">'+(item.kind==='link'?address:fileNote)+'</div></header>';
    if(item.kind!=='link')return header+'<div class="vg-reference-preview">'+media+'</div>';
    const preview=url?'<div class="vg-reference-web-preview">'+
      '<iframe src="'+h(url.href)+'" title="'+h(title+' 网页预览')+'" sandbox referrerpolicy="no-referrer" loading="lazy" aria-hidden="true" tabindex="-1"></iframe>'+
      '<a class="vg-reference-preview-hit" href="'+h(url.href)+'"'+externalTarget+' aria-label="'+h('打开网页 '+url.hostname)+'"><span class="vg-reference-preview-open">打开网页 · '+h(url.hostname)+' '+icon('<path d="M8.5 3H13v4.5m0-4.5L7.3 8.7M6.5 4H3v9h9V9.5"/>')+'</span></a></div>':
      '<div class="vg-reference-web-preview vg-reference-preview-unavailable">网页预览不可用</div>';
    return header+preview;
  }
  function open({record,readonly=false,enhancedCards=false,onSave,onClose}){
    const old=document.getElementById('vgReferenceDialog');if(old?.open)return;old?.remove();
    const initial=G.referenceValue(record),value=structuredClone(initial),files=new Map(),cards=new Map();let busy=false,closed=false;
    const dialog=document.createElement('dialog');dialog.id='vgReferenceDialog';dialog.className='vg-reference-dialog';dialog.setAttribute('aria-label',readonly?'查看制作参考':'编辑制作参考');
    dialog.innerHTML='<header><div><h2>制作参考</h2><p>'+h(record.title||record.id||'需求参考')+'</p></div><button type="button" class="dialog-close" data-reference-close aria-label="关闭制作参考">×</button></header><div class="vg-reference-body">'+(!readonly?'<div class="vg-reference-upload"><label class="button secondary">＋ 上传图片<input type="file" accept="image/*" multiple aria-label="上传参考图片" data-reference-files="image"></label><label class="button secondary">＋ 上传视频<input type="file" accept="video/*" multiple aria-label="上传参考视频" data-reference-files="video"></label><span>可多选文件；文件保存在当前浏览器</span></div><div class="vg-reference-link"><input type="url" aria-label="参考链接" placeholder="输入HTTP/HTTPS链接，可多次添加" maxlength="2048"><button type="button" class="button secondary" data-reference-add-link>添加链接</button></div>':'')+'<div class="vg-reference-items"></div>'+(readonly?(value.text?'<section class="vg-reference-note"><h3>参考说明</h3><p>'+h(value.text)+'</p></section>':''):'<label class="vg-reference-note">参考说明（选填）<textarea aria-label="参考说明" maxlength="1500" rows="3" placeholder="补充说明；原有参考文字会保留">'+h(value.text)+'</textarea></label>')+'</div><div class="vg-reference-status" role="status">'+(readonly?'已保存的制作参考':'添加后点击「保存制作参考」；取消不写入需求')+'</div><footer><button type="button" class="button secondary vg-danger" data-reference-discard hidden>放弃修改</button><button type="button" class="button secondary" data-reference-close>'+(readonly?'关闭':'取消')+'</button>'+(!readonly?'<button type="button" class="button primary" data-reference-save>保存制作参考</button>':'')+'</footer>';
    document.body.append(dialog);dialog.showModal();
    const message=(text,error=false)=>{const el=dialog.querySelector('.vg-reference-status');el.textContent=text;el.classList.toggle('is-error',error);};
    const current=()=>({...value,text:dialog.querySelector('textarea')?.value??value.text});
    const dirty=()=>JSON.stringify(current())!==JSON.stringify(initial);
    const close=()=>{if(busy)return;closed=true;window.removeEventListener('beforeunload',warnUnload);dialog.close();dialog.remove();for(const card of cards.values())if(card.url)URL.revokeObjectURL(card.url);onClose?.();};
    const warnUnload=e=>{if(!readonly&&dirty()){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warnUnload);
    const requestClose=()=>{if(busy)return;if(!readonly&&dirty()){message('制作参考尚未保存，请保存，或点击「放弃修改」。',true);dialog.querySelector('[data-reference-discard]').hidden=false;}else close();};
    async function showMedia(item,card){
      try{
        const blob=files.get(item.assetKey)||await getFile(item.assetKey);
        if(closed||!card.element.isConnected)return;
        if(!blob){card.element.querySelector('[data-reference-file-note]').textContent='文件不在当前浏览器，请重新上传';return;}
        card.url=URL.createObjectURL(blob);
        card.element.querySelector('img,video').src=card.url;
        card.element.querySelector('[data-reference-download]').href=card.url;
      }catch(error){if(!closed)message(error.message,true);}
    }
    const list=dialog.querySelector('.vg-reference-items');
    const empty=document.createElement('div');empty.className='vg-reference-empty';empty.textContent='暂无图片、视频或链接';list.append(empty);
    function draw(){
      const items=value.items.filter(item=>Object.hasOwn(types,item?.kind));
      const ids=new Set(items.map(item=>item.id));
      for(const [id,card] of cards){
        if(ids.has(id))continue;
        card.element.remove();
        if(card.url)URL.revokeObjectURL(card.url);
        cards.delete(id);
      }
      empty.hidden=Boolean(items.length);
      for(const item of items){
        if(cards.has(item.id))continue;
        const element=document.createElement('article');
        element.className='vg-reference-item'+(enhancedCards?' vg-reference-item-enhanced':'');
        element.dataset.referenceItem=item.id;
        element.innerHTML=cardMarkup(item,readonly,enhancedCards);
        const card={element,url:''};
        cards.set(item.id,card);
        list.append(element);
        if(item.kind!=='link')showMedia(item,card);
      }
    }
    dialog.onchange=e=>{const kind=e.target.dataset.referenceFiles;if(!kind||readonly||busy)return;const additions=[];for(const file of e.target.files){let mime=file.type;if(!mime){const ext=file.name.split('.').pop().toLowerCase();mime=({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',avif:'image/avif',bmp:'image/bmp',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',m4v:'video/mp4',ogg:'video/ogg'})[ext]||'';}if(!mime.startsWith(kind+'/')||!file.size){message('请选择有效的'+(kind==='image'?'图片':'视频')+'文件；本次选择尚未添加。',true);e.target.value='';return;}const key=uid();additions.push({item:{id:key,kind,assetKey:key,name:file.name,size:file.size,mime},file});}
      additions.forEach(({item,file})=>{value.items.push(item);files.set(item.assetKey,file);});e.target.value='';draw();message('已添加 '+additions.length+' 个文件，点击保存后生效。');};
    function addLink(){const input=dialog.querySelector('input[type=url]'),url=input.value.trim();if(!url){message('请先输入参考链接。',true);return;}try{const normalized=G.normalizeReference({text:'',items:[{id:uid(),kind:'link',url}]});if(value.items.some(item=>item.kind==='link'&&item.url===normalized.items[0].url)){message('该链接已添加。',true);return;}value.items.push(normalized.items[0]);input.value='';draw();message('链接已添加，点击保存后生效。');}catch(error){message(error.message,true);input.focus();}}
    dialog.onclick=async e=>{
      if(e.target.closest('[data-reference-close]'))requestClose();if(e.target.closest('[data-reference-discard]'))close();if(readonly||busy)return;
      if(e.target.closest('[data-reference-add-link]'))addLink();const remove=e.target.closest('[data-reference-remove]');if(remove){const item=value.items.find(v=>v.id===remove.dataset.referenceRemove);value.items=value.items.filter(v=>v!==item);files.delete(item?.assetKey);draw();message('已移除参考项，保存后生效。');}
      if(e.target.closest('[data-reference-save]')){
        if(dialog.querySelector('input[type=url]').value.trim()){message('输入的链接尚未添加，请先点击「添加链接」。',true);return;}
        let normalized;try{normalized=G.normalizeReference(current());}catch(error){message(error.message,true);return;}
        busy=true;dialog.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=true);message('正在保存文件及制作参考…');
        try{await putFiles(files);await onSave?.(normalized);busy=false;close();}catch(error){busy=false;dialog.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=false);message(error.message+'；当前内容已保留，可重试。',true);}
      }
    };
    dialog.oncancel=e=>{e.preventDefault();requestClose();};dialog.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input[type=url]')){e.preventDefault();addLink();}};draw();
    return dialog;
  }
  window.VisualDemandReference={open,control,tableCell,fileStorage:{get:getFile,put:putFiles,remove:removeFiles}};
})();

})();