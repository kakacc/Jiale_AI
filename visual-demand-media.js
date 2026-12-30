(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';

  const h = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icons = {local:'↑', url:'🔗'};
  const fileStorage = () => window.VisualDemandReference.fileStorage;
  const objectUrls = new Map();
  let observingPreviews = false;

  function markup(addressMarkup, {inputOnly = false, hideAddressLabel = false, filesOnly = false} = {}) {
    return `<section class="vd-form-full vd-material-input" data-material-input aria-label="${filesOnly?'素材文件':'素材'}">
      <span class="vd-material-label">${filesOnly?'素材文件':'素材'}</span>
      ${filesOnly?'':`<div class="vd-media-modes" role="group" aria-label="素材来源">
        <button type="button" data-material-mode="local" aria-pressed="true"><span aria-hidden="true">${icons.local}</span>本地上传</button>
        <button type="button" data-material-mode="url" aria-pressed="false"><span aria-hidden="true">${icons.url}</span>填写URL</button>
      </div>
      <small class="vd-media-source-hint">素材文件和 URL 可同时保存。</small>`}
      <div data-material-local>
        <input type="file" multiple accept="image/*,video/*" aria-label="上传素材文件" data-material-picker hidden>
        <div class="vd-media-grid" data-material-grid></div>
        <small class="vd-media-hint">支持同时上传多张图片或多个视频，可选择其中一个设为封面。单条素材文件合计不超过 ${window.VisualDemandRecordsModel.materialUploadLimitMb} MB。</small>
      </div>
      ${filesOnly?'':`<div data-material-url${inputOnly || hideAddressLabel ? ' class="vd-material-url-no-label"' : ''}${inputOnly ? ' data-material-input-only' : ''} hidden>${addressMarkup}</div>`}
      <div class="vd-media-feedback" role="status" hidden></div>
      <button type="button" class="text-button vd-media-retry" data-material-retry hidden>重试保存</button>
    </section>`;
  }

  const mediaFiles = media => Array.isArray(media?.files) ? media.files : [];
  const cover = media => mediaFiles(media).find(file => file.id === media?.coverId) || mediaFiles(media)[0];
  const availableFiles = media => mediaFiles(media).filter(file => !file.cleanedAt);
  const cleanedPreview = () => '<span class="vd-media-preview vd-media-cleaned">已清理</span>';

  function previewMarkup(file, interactive = true) {
    if (file.cleanedAt) return cleanedPreview();
    const tag = interactive ? 'button' : 'span';
    const attributes = interactive ? ` type="button" data-preview-type="${h(file.kind)}" data-preview-name="${h(file.name)}" data-preview-source="素材文件"
      aria-label="${file.kind === 'video' ? '播放' : '预览'} ${h(file.name)}" disabled` : '';
    return `<${tag} class="vd-media-preview" data-delivery-preview="${h(file.id)}"${attributes}>
      <span class="vd-media-placeholder" aria-hidden="true">${file.kind === 'video' ? '▶' : '▧'}</span>
      ${file.kind === 'video' ? '<video muted playsinline preload="metadata"></video><span class="vd-media-play" aria-hidden="true">▶</span><span class="vd-media-duration" hidden></span>' : '<img alt="">'}
    </${tag}>`;
  }

  function cards(files, coverId, editable, selectable = false) {
    return files.map(file => `<article class="vd-media-card" data-delivery-card="${h(file.id)}">
      <div class="vd-media-card-image">
        ${previewMarkup(file)}
        ${file.id === coverId ? '<span class="vd-media-cover">封面</span>' : editable && !file.cleanedAt ? `<button type="button" class="vd-media-set-cover" data-material-cover="${h(file.id)}" aria-label="设为封面 ${h(file.name)}">设为封面</button>` : ''}
        ${editable && !file.cleanedAt ? `<button type="button" class="vd-media-remove" data-material-remove="${h(file.id)}" aria-label="移除 ${h(file.name)}">×</button>` : ''}
        ${selectable && !file.cleanedAt ? `<label class="vd-media-file-select"><input type="checkbox" data-vd-browser-file="${h(file.id)}" aria-label="选择文件 ${h(file.name)}"></label>` : ''}
      </div>
      <div class="vd-media-file-caption"><span title="${h(file.name)}">${h(file.name)}</span>
        ${editable || file.cleanedAt ? '' : `<a class="table-link" data-delivery-download download="${h(file.name)}" aria-label="下载 ${h(file.name)}" hidden>下载</a>`}
      </div>
      <small class="vd-media-unavailable" hidden>当前浏览器未找到该文件</small>
    </article>`).join('');
  }

  function filesMarkup(media, {selectable = false} = {}) {
    const files = mediaFiles(media);
    return files.length
      ? `<div class="vd-media-grid vd-media-readonly">${cards(files, cover(media)?.id, false, selectable)}</div>`
      : '<span class="vd-optional">—</span>';
  }

  function fileSectionMarkup(media, {materialId = '', label = '素材文件'} = {}) {
    const empty = !availableFiles(media).length;
    return `<div class="detail-field detail-field-wide vd-media-file-section">
      <div class="vd-media-file-heading"><span>${h(label)}</span>
        <button type="button" class="text-button vd-media-package-button" data-delivery-package="${h(materialId)}" ${empty ? 'disabled' : ''}>下载素材包</button>
      </div>
      ${filesMarkup(media)}
      <small class="vd-media-feedback" data-delivery-package-status role="status" hidden></small>
    </div>`;
  }

  async function readArchiveFile(file, directory) {
    const blob = await fileStorage().get(file.id);
    if (!blob) throw new Error('当前浏览器找不到文件「'+file.name+'」，请在原上传浏览器重试。');
    return {name:file.name,blob,directory};
  }

  function saveArchive(archive, name) {
    const url = URL.createObjectURL(archive);
    const download = document.createElement('a');
    download.href = url;
    download.download = window.VisualDemandZip.safeName(name, '素材包')+'.zip';
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function downloadFileGroups(groups, name, beforeDownload) {
    const files = await Promise.all(groups.flatMap(({directory,files})=>files.map(file=>readArchiveFile(file,directory))));
    const archive = await window.VisualDemandZip.build(files);
    beforeDownload();
    saveArchive(archive,name);
  }

  async function downloadPackage(button, media, name) {
    const available = availableFiles(media);
    if (button.disabled || !available.length) return;
    const section = button.closest('.vd-media-file-section');
    const status = section.querySelector('[data-delivery-package-status]');
    const previews = [...section.querySelectorAll('[data-delivery-preview]')];
    button.disabled = true;
    button.textContent = '正在打包…';
    status.hidden = true;
    try {
      const files = await Promise.all(available.map(file=>readArchiveFile(file)));
      const archive = await window.VisualDemandZip.build(files);
      if (!button.isConnected || previews.some(preview => !preview.isConnected)) return;
      saveArchive(archive,name);
    } catch (error) {
      status.textContent = error.message || '素材包生成失败，请重试。';
      status.classList.add('is-error');
      status.hidden = false;
    } finally {
      button.textContent = '下载素材包';
      button.disabled = !section.querySelector('[data-delivery-preview]');
    }
  }

  function thumbnailFile(media) {
    const preferred = cover(media);
    return preferred?.cleanedAt ? availableFiles(media)[0] || preferred : preferred;
  }

  function fileThumbnailMarkup(file, interactive = true) {
    return `<span class="vd-media-thumbnail">${previewMarkup(file,interactive)}</span>`;
  }

  function thumbnailMarkup(material) {
    const file = thumbnailFile(material.media);
    if (file) return fileThumbnailMarkup(file);
    return material.url
      ? '<span class="vd-media-thumbnail vd-media-placeholder-tile" title="链接素材" aria-label="链接素材">🔗</span>'
      : '<span class="vd-media-thumbnail vd-media-placeholder-tile" aria-label="暂无内容"><span aria-hidden="true">▧</span><small>暂无内容</small></span>';
  }

  function folderThumbnailsMarkup(media) {
    const front = thumbnailFile(media);
    if (!front) return '';
    const others = mediaFiles(media).filter(file=>file!==front);
    return [front,...others.filter(file=>!file.cleanedAt),...others.filter(file=>file.cleanedAt)]
      .slice(0,3).map(file=>fileThumbnailMarkup(file,false)).join('');
  }

  function releasePreview(element) {
    const url = objectUrls.get(element);
    if (url) URL.revokeObjectURL(url);
    objectUrls.delete(element);
    delete element.dataset.mediaPreview;
    delete element.dataset.previewSrc;
    if (element instanceof HTMLButtonElement) element.disabled = true;
  }
  function invalidateCleanedPreviews(ids) {
    if (!ids.size) return;
    const sections = new Set();
    for (const element of document.querySelectorAll('[data-delivery-preview]')) {
      if (!ids.has(element.dataset.deliveryPreview)) continue;
      const previewUrl = objectUrls.get(element);
      const dialog = document.getElementById('mediaPreviewDialog');
      const player = dialog?.querySelector('img[src],video[src]');
      if (previewUrl && player?.src === previewUrl) {
        if (player.tagName === 'VIDEO') player.pause();
        player.remove();
        if (dialog.open) dialog.close();
      }
      const section = element.closest('.vd-media-file-section');
      if (section) sections.add(section);
      const card = element.closest('[data-delivery-card]');
      card?.querySelector('[data-delivery-download]')?.remove();
      card?.querySelector('[data-material-remove]')?.remove();
      card?.querySelector('[data-material-cover]')?.remove();
      card?.querySelector('.vd-media-file-select')?.remove();
      releasePreview(element);
      element.outerHTML = cleanedPreview();
    }
    for (const section of sections) {
      if (!section.querySelector('[data-delivery-preview]')) section.querySelector('[data-delivery-package]').disabled = true;
    }
  }
  function observePreviews() {
    if (observingPreviews) return;
    observingPreviews = true;
    new MutationObserver(() => {
      for (const element of objectUrls.keys()) {
        if (!element.isConnected) releasePreview(element);
      }
    }).observe(document.body, {childList:true, subtree:true});
    document.addEventListener('close', event => {
      for (const element of objectUrls.keys()) {
        if (event.target.contains(element)) releasePreview(element);
      }
    }, true);
  }

  function hydrate(scope, pending = new Map()) {
    observePreviews();
    for (const element of scope.querySelectorAll('[data-delivery-preview]')) {
      if (objectUrls.has(element)) continue;
      const key = element.dataset.deliveryPreview;
      const container = element.closest('[data-delivery-card]');
      const download = container?.querySelector('[data-delivery-download]');
      const note = container?.querySelector('.vd-media-unavailable');
      const missing = () => { if (note && element.isConnected) note.hidden = false; };
      Promise.resolve(pending.get(key) || fileStorage().get(key)).then(blob => {
        const dialog = element.closest('dialog');
        if (!element.isConnected || (dialog && !dialog.open) || objectUrls.has(element)) return;
        if (!blob) { missing(); return; }
        const src = URL.createObjectURL(blob);
        objectUrls.set(element, src);
        const media = element.querySelector('img,video');
        const duration = element.querySelector('.vd-media-duration');
        if (duration) media.onloadedmetadata = () => {
          if (!Number.isFinite(media.duration)) return;
          const seconds = Math.round(media.duration);
          duration.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
          duration.hidden = false;
          if (media.duration > .1) media.currentTime = .1;
        };
        media.onerror = () => { media.hidden = true; };
        media.src = src;
        if (element instanceof HTMLButtonElement) {
          element.dataset.mediaPreview = '';
          element.dataset.previewSrc = src;
          element.disabled = false;
        }
        if (download) { download.href = src; download.hidden = false; }
      }).catch(missing);
    }
  }

  function connect(root, {initial, url = '', manual = false, auto = false, allowUpload = true, generate = () => '', onChange} = {}) {
    const pending = new Map();
    const address = root.querySelector('input[name="url"]');
    const urlPanel = root.querySelector('[data-material-url]');
    let mode = address?(initial?.mode || (url ? 'url' : 'local')):'local';
    let files = [...mediaFiles(initial)];
    let coverId = cover(initial)?.id || '';
    let busy = false;
    let addressTouched = manual;
    let addressIncluded = auto || Boolean(url) || mode === 'url';
    const feedback = root.querySelector('.vd-media-feedback');
    const retry = root.querySelector('[data-material-retry]');
    const picker = root.querySelector('[data-material-picker]');
    const grid = root.querySelector('[data-material-grid]');
    const validateAddress = () => {
      const value = addressIncluded && address ? address.value.trim() : '';
      if (value && !window.VisualDemandRecordsModel.isMaterialAddress(value))
        throw new Error('请在「填写URL」中输入有效的 HTTP/HTTPS 链接或局域网共享路径。');
      return value;
    };
    function message(text, error = false, retryable = false) {
      feedback.textContent = text;
      feedback.hidden = !text;
      feedback.classList.toggle('is-error', error);
      retry.hidden = !retryable || !onChange;
    }
    function drawGrid() {
      grid.innerHTML = (allowUpload?'<button class="vd-media-drop" type="button" data-material-pick><span aria-hidden="true">＋</span><b>点击或拖拽上传</b><small>支持批量上传图片、视频</small></button>':'<p class="vd-media-hint">素材文件已到清理时间。</p>') + cards(files, coverId, true);
      hydrate(grid, pending);
    }
    function drawMode() {
      if (!address) return;
      root.querySelector('[data-material-local]').hidden = mode !== 'local';
      urlPanel.hidden = mode !== 'url';
      address.disabled = mode !== 'url';
      root.querySelectorAll('[data-material-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.materialMode === mode)));
    }
    function notify() { if (onChange) onChange(); }
    function addFiles(list) {
      const selected = [...list];
      if (!allowUpload || !selected.length || busy) return;
      const extensionTypes = {jpg:'image',jpeg:'image',png:'image',gif:'image',webp:'image',avif:'image',bmp:'image',heic:'image',svg:'image',mp4:'video',mov:'video',webm:'video',m4v:'video',avi:'video',ogg:'video'};
      const additions = [];
      for (const file of selected) {
        const kind = /^(image|video)\//.exec(file.type)?.[1] || (!file.type ? extensionTypes[file.name.split('.').at(-1)?.toLowerCase()] : '');
        if (!kind || !file.size) { message('请选择有效的图片或视频，本次选择尚未添加。', true); return; }
        const id = crypto.randomUUID();
        additions.push({id,kind,name:file.name,size:file.size,mime:file.type});
      }
      try { window.VisualDemandRecordsModel.assertMaterialUploadSize([...files,...additions]); }
      catch (error) { message(error.message+'本次选择未添加。', true); return; }
      additions.forEach((item,index) => pending.set(item.id,selected[index]));
      files.push(...additions);
      coverId ||= additions[0].id;
      message('');
      drawGrid();
      notify();
    }

    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || busy) return;
      if (button.hasAttribute('data-material-retry')) notify();
      if (button.hasAttribute('data-material-pick')) picker.click();
      if (button.dataset.materialMode && mode !== button.dataset.materialMode) {
        mode = button.dataset.materialMode;
        if (mode === 'url') {
          if (!addressTouched && (!addressIncluded || !address.value)) address.value = generate();
          addressIncluded = true;
        }
        drawMode();
        message('');
        notify();
      }
      if (button.dataset.materialCover && coverId !== button.dataset.materialCover) {
        coverId = button.dataset.materialCover;
        drawGrid();
        notify();
      }
      if (button.dataset.materialRemove) {
        const id = button.dataset.materialRemove;
        files = files.filter(file => file.id !== id);
        pending.delete(id);
        if (coverId === id) coverId = files[0]?.id || '';
        message('');
        drawGrid();
        notify();
      }
      if (button.hasAttribute('data-vd-regenerate-address')) {
        addressIncluded = true;
        addressTouched = false;
        address.value = generate();
        const status = root.querySelector('[data-material-address-state]');
        if (status) status.textContent = '已按规则生成，可手动修改。';
        notify();
      }
    });
    picker.addEventListener('change', () => { addFiles(picker.files); picker.value = ''; });
    for (const type of ['dragover','dragleave','drop']) {
      grid.addEventListener(type, event => {
        const drop = event.target.closest('[data-material-pick]');
        if (!drop) return;
        event.preventDefault();
        drop.classList.toggle('is-dragover',type === 'dragover');
        if (type === 'drop') addFiles(event.dataTransfer.files);
      });
    }
    address?.addEventListener('input', () => {
      addressIncluded = true;
      addressTouched = true;
      if (onChange) root.querySelector('[data-material-address-state]').textContent = '已手动修改。';
    });
    if (onChange) address?.addEventListener('change', notify);
    drawGrid();
    drawMode();
    return {
      loadRecord(value, url, manual) {
        pending.clear();
        mode = address?(value?.mode || (url ? 'url' : 'local')):'local';
        files = [...mediaFiles(value)];
        coverId = cover(value)?.id || '';
        if(address)address.value = url;
        addressTouched = manual;
        addressIncluded = Boolean(url) || mode === 'url';
        drawGrid();
        drawMode();
        message('');
      },
      updateGenerated() {
        if (address && addressIncluded && !addressTouched) address.value = generate();
      },
      get busy() { return busy; },
      get hasFiles() { return files.length>0; },
      async save(write) {
        if (busy) return false;
        let newFiles;
        try {
          const value = {url:validateAddress(),urlMode:addressIncluded && !addressTouched ? 'auto' : 'manual',
            media:{mode,files:[...files],coverId}};
          newFiles = new Map(files.filter(file => pending.has(file.id)).map(file => [file.id,pending.get(file.id)]));
          busy = true;
          await fileStorage().put(newFiles);
          if (!root.isConnected || (root.closest('dialog') && !root.closest('dialog').open) || write(value) === false) {
            await fileStorage().remove(newFiles.keys());
            return false;
          }
          for (const id of newFiles.keys()) pending.delete(id);
          message('');
          return true;
        } catch (error) {
          if (newFiles?.size) await fileStorage().remove(newFiles.keys()).catch(() => {});
          message(error.message || '素材保存失败，请重试。', true, true);
          return false;
        } finally { busy = false; }
      }
    };
  }

  window.VisualDemandMedia = {markup,connect,filesMarkup,fileSectionMarkup,downloadPackage,downloadFileGroups,thumbnailMarkup,folderThumbnailsMarkup,hydrate,mediaFiles,
    invalidateCleanedPreviews,removeUploadedFiles:ids=>fileStorage().remove(ids)};
})();

})();