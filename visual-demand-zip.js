(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';

  const max32 = 0xffffffff;
  const max16 = 0xffff;
  const crcTable = Uint32Array.from({length:256}, (_, byte) => {
    let crc = byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    return crc;
  });

  function safeName(value, fallback = '素材文件') {
    return String(value ?? '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'_').trim()
      .replace(/^\.+|[. ]+$/g, '') || fallback;
  }

  function distinctName(name, used) {
    const original = safeName(name);
    const dot = original.lastIndexOf('.');
    const [base,suffix] = dot > 0 ? [original.slice(0,dot),original.slice(dot)] : [original,''];
    let candidate = original;
    for (let index = 2; used.has(candidate.toLowerCase()); index++) candidate = base+' ('+index+')'+suffix;
    used.add(candidate.toLowerCase());
    return candidate;
  }

  async function crc32(blob) {
    let crc = 0xffffffff;
    const reader = blob.stream().getReader();
    try {
      for (;;) {
        const {value,done} = await reader.read();
        if (done) return (crc ^ 0xffffffff) >>> 0;
        for (const byte of value) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      }
    } finally { reader.releaseLock(); }
  }

  function fieldBlock(length, signature) {
    const bytes = new Uint8Array(length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0,signature,true);
    return {bytes,view};
  }

  function extra64(values) {
    if (!values.length) return new Uint8Array();
    const {bytes,view} = fieldBlock(4 + values.length*8,0);
    view.setUint16(0,1,true);
    view.setUint16(2,values.length*8,true);
    values.forEach((value,index) => view.setBigUint64(4+index*8,BigInt(value),true));
    return bytes;
  }

  async function build(files) {
    const encoder = new TextEncoder();
    const used = new Map();
    const body = [];
    const central = [];
    let offset = 0;
    let centralSize = 0;
    let zip64 = false;

    for (const {name,blob,directory} of files) {
      const folder = directory ? safeName(directory, '素材')+'/' : '';
      const key = folder.toLowerCase();
      if (!used.has(key)) used.set(key,new Set());
      const filename = encoder.encode(folder+distinctName(name,used.get(key)));
      if (filename.length > max16) throw new Error('有文件名过长，请缩短后重试。');
      const size = blob.size;
      const isLarge = size >= max32;
      const offsetLarge = offset >= max32;
      zip64 ||= isLarge || offsetLarge;
      // Media is already compressed. Store the original bytes and compute CRC incrementally.
      const crc = await crc32(blob);
      const localExtra = extra64(isLarge ? [size,size] : []);
      const centralExtra = extra64([...(isLarge?[size,size]:[]),...(offsetLarge?[offset]:[])]);
      const local = fieldBlock(30,0x04034b50);
      local.view.setUint16(4,isLarge?45:20,true);
      local.view.setUint16(6,0x0800,true);
      local.view.setUint16(12,33,true);
      local.view.setUint32(14,crc,true);
      local.view.setUint32(18,isLarge?max32:size,true);
      local.view.setUint32(22,isLarge?max32:size,true);
      local.view.setUint16(26,filename.length,true);
      local.view.setUint16(28,localExtra.length,true);
      body.push(local.bytes,filename,localExtra,blob);

      const descriptor = fieldBlock(46,0x02014b50);
      descriptor.view.setUint16(4,45,true);
      descriptor.view.setUint16(6,isLarge||offsetLarge?45:20,true);
      descriptor.view.setUint16(8,0x0800,true);
      descriptor.view.setUint16(14,33,true);
      descriptor.view.setUint32(16,crc,true);
      descriptor.view.setUint32(20,isLarge?max32:size,true);
      descriptor.view.setUint32(24,isLarge?max32:size,true);
      descriptor.view.setUint16(28,filename.length,true);
      descriptor.view.setUint16(30,centralExtra.length,true);
      descriptor.view.setUint32(42,offsetLarge?max32:offset,true);
      central.push(descriptor.bytes,filename,centralExtra);
      centralSize += descriptor.bytes.length+filename.length+centralExtra.length;
      offset += local.bytes.length+filename.length+localExtra.length+size;
    }

    const end = fieldBlock(22,0x06054b50);
    end.view.setUint16(8,Math.min(files.length,max16),true);
    end.view.setUint16(10,Math.min(files.length,max16),true);
    end.view.setUint32(12,Math.min(centralSize,max32),true);
    end.view.setUint32(16,Math.min(offset,max32),true);
    const tail = [];
    if (zip64 || files.length >= max16 || offset >= max32 || centralSize >= max32) {
      const record = fieldBlock(56,0x06064b50);
      record.view.setBigUint64(4,44n,true);
      record.view.setUint16(12,45,true);
      record.view.setUint16(14,45,true);
      record.view.setBigUint64(24,BigInt(files.length),true);
      record.view.setBigUint64(32,BigInt(files.length),true);
      record.view.setBigUint64(40,BigInt(centralSize),true);
      record.view.setBigUint64(48,BigInt(offset),true);
      const locator = fieldBlock(20,0x07064b50);
      locator.view.setBigUint64(8,BigInt(offset+centralSize),true);
      locator.view.setUint32(16,1,true);
      tail.push(record.bytes,locator.bytes);
    }
    return new Blob([...body,...central,...tail,end.bytes],{type:'application/zip'});
  }

  window.VisualDemandZip = {build,safeName};
})();

})();