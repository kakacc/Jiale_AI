(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';

  window.createMaterialFileBrowser = function ({root,escapeHtml:h,media,getRows,nameFor,readStore,today,toast}) {
    const pageSize = 20;
    const selected = new Map();
    let folderId = '', page = 1, busy = false;
    const available = material=>media.mediaFiles(material?.media).filter(file=>!file.cleanedAt);
    const has = (id,fileId)=>selected.get(id)?.has(fileId)||false;
    const getPanel = ()=>root.querySelector('[data-vd-file-browser]');

    function namedMedia(row) {
      const name = nameFor(row.material,row.demand);
      const files = media.mediaFiles(row.material.media).map((file,index)=>{
        const extension = String(file.name||'').match(/\.[a-z0-9]{1,12}$/i)?.[0]||'';
        return {...file,name:`${name}_${index+1}${extension}`};
      });
      return {...row.material.media,files};
    }

    function setSelected(id,files,checked) {
      const ids = selected.get(id)||new Set();
      for (const file of files) {
        if (checked) ids.add(file.id);
        else ids.delete(file.id);
      }
      if (ids.size) selected.set(id,ids);
      else selected.delete(id);
    }

    function prune(rows) {
      const materials = new Map(rows.map(({material})=>[material.id,material]));
      for (const [id,files] of selected) {
        const valid = new Set(available(materials.get(id)).map(file=>file.id));
        for (const fileId of files) if (!valid.has(fileId)) files.delete(fileId);
        if (!files.size) selected.delete(id);
      }
    }

    function folderView(rows = getRows()) {
      const total = rows.length;
      const pages = Math.max(1,Math.ceil(total/pageSize));
      page = Math.min(page,pages);
      const open = rows.find(({material})=>material.id===folderId);
      if (!open) folderId = '';
      return {open,total,pages,visible:open ? [open] : rows.slice((page-1)*pageSize,page*pageSize)};
    }

    function folderCard({material,demand}) {
      const name = nameFor(material,demand), count = media.mediaFiles(material.media).length;
      const coverClass = count > 1 ? ' has-files has-stack' : count ? ' has-files' : '';
      return `<article class="vd-file-folder" data-vd-file-folder="${h(material.id)}">
        <button type="button" class="vd-file-folder-open" data-vd-open-file-folder="${h(material.id)}" aria-label="打开文件夹 ${h(name)} ${h(material.id)}">
          <span class="vd-file-folder-cover${coverClass}" aria-hidden="true">${media.folderThumbnailsMarkup(material.media)}</span>
          <strong title="${h(name)}">${h(name)}</strong>
          <small class="vd-file-folder-meta">
            <span title="${h(material.id)}">${h(material.id)}</span>
            <span>${count} 个文件</span>
          </small>
        </button>
        ${count ? `<label class="vd-file-folder-select"><input type="checkbox" data-vd-folder-check="${h(material.id)}" aria-label="选择文件夹 ${h(name)} ${h(material.id)}" ${available(material).length?'':'disabled'}></label>` : ''}
      </article>`;
    }

    function markup(rows = getRows()) {
      prune(rows);
      const {open,total,pages,visible} = folderView(rows);
      const showAll = visible.some(({material})=>available(material).length);
      const path = open ? `<div class="vd-file-browser-path"><button type="button" class="table-link" data-vd-close-file-folder>← 返回文件夹</button><strong>${h(nameFor(open.material,open.demand))}</strong></div>` : '';
      const selectAll = showAll ? `<label class="vd-file-browser-all"><input type="checkbox" data-vd-browser-all>${open?'全选此文件夹文件':'全选当前页文件夹'}</label>` : '';
      const contents = open && namedMedia(open);
      const body = contents
        ? (contents.files.length ? media.filesMarkup(contents,{selectable:true}) : '<p class="vd-empty">此素材暂无文件</p>') :
        (visible.length ? `<div class="vd-file-folders">${visible.map(folderCard).join('')}</div>` : '<p class="vd-empty">暂无符合条件的素材文件夹</p>');
      const pagination = !open&&pages>1 ? `<nav class="vd-pagination vd-file-browser-pagination" aria-label="素材文件夹分页">
        <span>共 ${total} 个文件夹，每页 ${pageSize} 个</span>
        <button type="button" class="button" data-vd-browser-page="previous" ${page===1?'disabled':''}>上一页</button>
        <span aria-live="polite">${page} / ${pages}</span>
        <button type="button" class="button" data-vd-browser-page="next" ${page===pages?'disabled':''}>下一页</button>
      </nav>` : '';
      return `<div class="vd-material-file-browser" data-vd-file-browser>${path}<div class="vd-file-browser-toolbar">
        <div>${selectAll}</div><div><span role="status" data-vd-browser-count></span>
        <button type="button" class="button secondary" data-vd-clear-material-files>取消选择</button>
        <button type="button" class="button primary" data-vd-download-material-files>批量下载</button></div>
      </div>${body}${pagination}</div>`;
    }

    function sync() {
      const panel = getPanel();
      if (!panel) return;
      const {visible} = folderView();
      const counts = new Map(visible.map(({material})=>[material.id,available(material).length]));
      const syncCheckbox = (input,total,count)=>{
        input.checked = total>0&&count===total;
        input.indeterminate = count>0&&count<total;
      };
      const all = panel.querySelector('[data-vd-browser-all]');
      if (all) {
        const total = visible.reduce((count,{material})=>count+counts.get(material.id),0);
        const count = visible.reduce((count,{material})=>count+(selected.get(material.id)?.size||0),0);
        syncCheckbox(all,total,count);
      }
      for (const checkbox of panel.querySelectorAll('[data-vd-folder-check]')) {
        const id = checkbox.dataset.vdFolderCheck;
        syncCheckbox(checkbox,counts.get(id)||0,selected.get(id)?.size||0);
        checkbox.closest('article').classList.toggle('is-selected',checkbox.checked||checkbox.indeterminate);
      }
      for (const checkbox of panel.querySelectorAll('[data-vd-browser-file]')) checkbox.checked = has(folderId,checkbox.dataset.vdBrowserFile);
      const count = [...selected.values()].reduce((sum,files)=>sum+files.size,0);
      panel.querySelector('[data-vd-browser-count]').textContent = `已选 ${count} 个文件`;
      panel.querySelector('[data-vd-clear-material-files]').disabled = !count||busy;
      const download = panel.querySelector('[data-vd-download-material-files]');
      download.disabled = !count||busy;
      download.textContent = busy?'正在打包…':'批量下载';
    }

    function renderPanel(selector,fallback) {
      getPanel().outerHTML = markup();
      const current = getPanel();
      sync();
      media.hydrate(current);
      (current.querySelector(selector)||current.querySelector(fallback))?.focus({preventScroll:true});
    }

    function navigate(id) {
      const previous = folderId;
      folderId = id;
      const selector = id ? '[data-vd-close-file-folder]' : `[data-vd-open-file-folder="${CSS.escape(previous)}"]`;
      renderPanel(selector,'[data-vd-open-file-folder]');
    }

    async function downloadSelected() {
      if (busy||!selected.size) return;
      const rows = getRows(), names = new Set();
      prune(rows);
      const groups = rows.filter(({material})=>selected.has(material.id)).map(row=>{
        const id = row.material.id;
        const base = window.VisualDemandZip.safeName(nameFor(row.material,row.demand),'素材');
        let directory = base;
        for (let index=2; names.has(directory.toLowerCase()); index++) directory = `${base} (${index})`;
        names.add(directory.toLowerCase());
        return {id,directory,files:namedMedia(row).files.filter(file=>has(id,file.id))};
      });
      if (!groups.length) { sync(); return; }
      busy = true;
      sync();
      try {
        await media.downloadFileGroups(groups,'素材文件_'+today(),()=>{
          const latest = new Map(readStore().map(({material})=>[material.id,new Set(available(material).map(file=>file.id))]));
          if (groups.some(group=>group.files.some(file=>!latest.get(group.id)?.has(file.id))))
            throw new Error('所选文件已更新，请重新勾选后下载。');
        });
        toast('素材文件已打包下载');
      } catch (error) {
        toast(error.message||'素材文件打包失败，请重试。','warning');
      } finally {
        busy = false;
        sync();
      }
    }

    root.addEventListener('click',event=>{
      const button = event.target.closest('button');
      if (!button?.closest('[data-vd-file-browser]')||button.disabled) return;
      const direction = button.dataset.vdBrowserPage;
      if (direction) {
        page += direction==='next' ? 1 : -1;
        renderPanel(`[data-vd-browser-page="${direction}"]:enabled`,'[data-vd-browser-page]:enabled');
        return;
      }
      if (button.hasAttribute('data-vd-open-file-folder')) navigate(button.dataset.vdOpenFileFolder);
      if (button.hasAttribute('data-vd-close-file-folder')) navigate('');
      if (button.hasAttribute('data-vd-clear-material-files')) { selected.clear(); sync(); }
      if (button.hasAttribute('data-vd-download-material-files')) downloadSelected();
    });

    root.addEventListener('change',event=>{
      const input = event.target;
      if (!input.closest('[data-vd-file-browser]')) return;
      const {visible} = folderView();
      const folder = input.dataset.vdFolderCheck, file = input.dataset.vdBrowserFile;
      if (folder) {
        const row = visible.find(({material})=>material.id===folder);
        if (row) setSelected(folder,available(row.material),input.checked);
      } else if (file) {
        setSelected(folderId,[{id:file}],input.checked);
      } else if (input.hasAttribute('data-vd-browser-all')) {
        for (const {material} of visible) setSelected(material.id,available(material),input.checked);
      } else return;
      sync();
    });

    return {markup,sync,reset:()=>{selected.clear();folderId='';page=1;}};
  };
})();

})();