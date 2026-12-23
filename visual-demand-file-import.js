(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function(global) {
  'use strict';

  const commonJS=typeof module!=='undefined'&&module.exports;
  const M=commonJS?require('./visual-demand-records-model.js'):global.VisualDemandRecordsModel;
  const G=commonJS?require('./visual-demand-grid-model.js'):global.VisualDemandGridModel;
  const limit=200;
  const limitMessage=`每个文件最多导入 ${limit} 条数据（不含表头），请拆分文件后重试。`;
  const instructions=[
    'Excel 文件读取第一张工作表。按表头识别列，无法识别的单元格内容将导入为空。',
    '选项字段请填写平台配置中的中文显示值，人员类型字段请填写人员昵称。',
    '多选类型的字段格式为：a,b,c，使用英文逗号分隔多个选项。',
    '日期型字段请使用 YYYY-MM-DD格式。',
    '帖子编号请以文本填写，保留前导零和长数字。导入结果可下载行号和原因。',
    '需要重新导入时，可在「导入批次」中删除对应批次，再重新导入。',
    `每次仅支持上传1个Excel 文件，每个文件最多导入 ${limit} 条数据（不含表头），支持 .xlsx、.xls、.csv。导入的数据保存为草稿。`
  ];
  const text=value=>String(value??'').trim();

  function templateFields(type) {
    if(!M.currentDemandTypes.some(item=>item.value===type))throw new Error('请选择需求类型后再导入。');
    const demand={demandType:type,submissionState:'draft'};
    const fields=G.fields.filter(field=>!['reference','version'].includes(field.key)&&G.allowed(demand,field.key,true,true));
    if(M.completesOnSubmit(type,true))fields.push(G.fieldSpec('completionDate'));
    return fields.map(field=>{
      const label={requestDate:'下需日期',influencerHomepage:'帖子链接',
        ...(type===M.influencerDemandType?{owner:'帖子编号'}:{})}[field.key]||field.label;
      return {...field,label,required:M.isDemandFieldRequired(demand,field.key,true,true)};
    });
  }
  const templateName=type=>M.currentDemandTypes.find(item=>item.value===type)?.label+'导入模板.xlsx';
  const headerKey=value=>text(value).replace(/^[*＊]\s*|\s*[*＊]$/g,'').trim();

  function csvText(bytes) {
    const [first,second]=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
    if(first===255&&second===254)return new TextDecoder('utf-16le').decode(bytes);
    if(first===254&&second===255)return new TextDecoder('utf-16be').decode(bytes);
    try {return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
    catch {return new TextDecoder('gb18030').decode(bytes);}
  }

  function readRows(bytes,fileName,xlsx=global.XLSX) {
    const extension=/\.(xlsx|xls|csv)$/i.exec(fileName)?.[1].toLowerCase();
    if(!extension)throw new Error('请选择 .xlsx、.xls 或 .csv 文件。');
    if(!xlsx)throw new Error('表格读取组件暂时不可用，请刷新后重试。');
    let workbook;
    try{
      const csv=extension==='csv';
      workbook=xlsx.read(csv?csvText(bytes):bytes,{
        type:csv?'string':'array',raw:true,cellNF:true,cellFormula:false,cellHTML:false,sheets:0,
        ...(csv?{FS:','}:{})
      });
    }catch{throw new Error('无法读取文件，请检查文件格式、内容或密码保护。');}
    const sheet=workbook.Sheets[workbook.SheetNames[0]];
    const byRow=new Map(),date1904=Boolean(workbook.Workbook?.WBProps?.date1904);
    for(const [address,cell] of Object.entries(sheet||{})){
      if(!/^[A-Z]+[1-9]\d*$/.test(address)||!text(cell.v))continue;
      const {r,c}=xlsx.utils.decode_cell(address);
      if(!byRow.has(r))byRow.set(r,new Map());
      if(byRow.size>limit+1)throw new Error(limitMessage);
      let value=cell.t==='e'?'':cell.v;
      if(cell.t==='n'&&cell.z&&xlsx.SSF.is_date(cell.z)){
        const date=xlsx.SSF.parse_date_code(cell.v,{date1904});
        if(date)value=[date.y,String(date.m).padStart(2,'0'),String(date.d).padStart(2,'0')].join('-');
      }
      byRow.get(r).set(c,value);
    }
    const rows=[...byRow].sort(([a],[b])=>a-b).map(([index,cells])=>({line:index+1,cells}));
    if(rows.length<2)throw new Error('文件需包含表头和至少一条数据。');
    return rows;
  }

  function cellValue(field,value,demand,config) {
    let raw=text(value);
    if(!raw)return '';
    const key=field.key;
    if(field.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(raw)||M.dateValue(raw)!==raw))return '';
    if(key==='owner'&&demand.demandType===M.influencerDemandType&&typeof value!=='string')return '';
    if(key==='influencerAccount'&&!M.influencerAccountToken(raw))return '';
    const multiple=field.type==='multi'||field.multiple===true;
    if(field.type==='select'||multiple){
      const choices=config.options(key,demand);
      const values=multiple?raw.split(',').map(text):[raw];
      const matched=values.map(item=>{
        const options=choices.filter(option=>option.label===item);
        return options.length===1?options[0].value:'';
      });
      if(matched.some(value=>!value))return '';
      if(multiple)return [...new Set(matched)].join('、');
      [raw]=matched;
    }
    try {return G.normalize(key,raw,config,demand);}
    catch {return '';}
  }

  function importRows(store,rows,type,actor,config) {
    const [header,...data]=rows;
    if(!header||!data.length)throw new Error('文件需包含表头和至少一条数据。');
    if(data.length>limit)throw new Error(limitMessage);
    const fields=templateFields(type),mapped=new Map();
    for(const [index,label] of header.cells){
      const heading=headerKey(label);
      const field=fields.find(item=>heading===item.label||heading===item.label.replace(/^需求SPU$/,'SPU')||
        (item.key==='requestDate'&&heading==='下需时间'));
      if(!field)continue;
      if(mapped.has(field.key))throw new Error('表头「'+field.label+'」重复，请保留一列。');
      mapped.set(field.key,index);
    }
    if(!mapped.size)throw new Error('未识别当前需求类型的表头，请使用对应的导入模板。');
    const issues=[],ids=[],cleared=[],successful=[];
    const batchId=M.uid('VDIMPORT'),at=M.now();
    for(const {line,cells} of data){
      const draft=G.emptyDraft(type,actor,config);
      const rowCleared=[];
      let filled=false;
      for(const field of fields){
        if(!mapped.has(field.key))continue;
        const raw=cells.get(mapped.get(field.key));
        const value=cellValue(field,raw,draft,{...config,compactDeliveryEditing:true});
        if(!value&&text(raw))rowCleared.push({line,field:field.label,message:field.key==='owner'&&type===M.influencerDemandType&&typeof raw==='number'?
          '帖子编号须按文本填写，以保留前导零和长数字。':'字段值无法识别，已置空。'});
        draft[field.key]=value;
        if(value)filled=true;
      }
      try{
        if(!filled)throw new Error('该行没有可识别的内容。');
        if(draft.ddl&&draft.requestDate&&draft.ddl<draft.requestDate)throw new Error('DDL 不能早于下需日期。');
        if(config.uniqueInfluencerPostNumber)M.assertUniqueInfluencerPostNumber(store,draft);
        draft.revision=1;
        draft.importBatchId=batchId;
        M.appendLog(draft,'创建草稿','从表格导入第 '+line+' 行 · 批次 '+batchId,G.identity(actor).name);
        store.demands.unshift(draft);
        ids.push(draft.id);
        successful.push({line,id:draft.id});
        cleared.push(...rowCleared);
      }catch(error){issues.push({line,message:error.message});}
    }
    if(ids.length){
      store.demandImportBatches??=[];
      store.demandImportBatches.unshift({id:batchId,type,at,owner:G.identity(actor),ids:[...ids],successful,issues,cleared});
    }
    return {batchId,ids,issues,cleared,successful};
  }
  function ownedBatches(store,type,actor) {
    const user=G.identity(actor);
    return (store.demandImportBatches||[]).filter(batch=>batch.type===type&&(user.id?batch.owner.id===user.id:batch.owner.name===user.name));
  }
  function deleteBatch(store,type,batchId,actor){
    const batch=ownedBatches(store,type,actor).find(item=>item.id===batchId&&!item.deletedAt);
    if(!batch)throw new Error('导入批次不存在或已删除。');
    const demands=store.demands.filter(d=>d.importBatchId===batchId&&!d.deletedAt&&batch.ids.includes(d.id));
    const blocked=demands.filter(d=>!G.canViewDemand(d,actor)||G.deleteRecordIssue(store,d,true));
    if(blocked.length)throw new Error('批次中有 '+blocked.length+' 条需求不符合删除条件。');
    demands.forEach(d=>G.deleteRecord(store,{id:d.id},actor,true));
    batch.deletedAt=M.now();
    return demands.length;
  }

  function downloadTemplate(type) {
    const data=global.VisualDemandImportTemplates?.[type];
    if(!data)throw new Error('当前需求类型的导入模板暂时无法下载。');
    const bytes=Uint8Array.from(atob(data),char=>char.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=templateName(type);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }

  const api={limit,templateFields,templateName,instructions,readRows,importRows,ownedBatches,deleteBatch,downloadTemplate};
  if(commonJS)module.exports=api;
  else global.VisualDemandFileImport=api;
})(typeof window!=='undefined'?window:globalThis);

})();