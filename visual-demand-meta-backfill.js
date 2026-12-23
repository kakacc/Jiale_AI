(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function (global) {
  'use strict';

  const model = typeof module !== 'undefined' && module.exports
    ? require('./visual-demand-records-model.js') : global.VisualDemandRecordsModel;
  const timezone = 'Asia/Shanghai';
  const retryDelay = 5 * 60 * 1000;
  const dateFormat = new Intl.DateTimeFormat('sv-SE', {timeZone:timezone});
  const timeFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone:timezone, year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'
  });
  const text = value => String(value ?? '').trim();
  const account = value => text(value).replace(/^act_/i,'');
  const activeRuns = new WeakSet();

  function shiftDay(day, offset) {
    const date = new Date(day + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0,10);
  }

  function createdDay(value) {
    const stamp = text(value);
    if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(stamp)) return stamp.slice(0,10);
    const at = Date.parse(stamp);
    return Number.isFinite(at) ? dateFormat.format(at) : '';
  }

  function targetRecords(store, dataDate) {
    return store.namings.filter(record => !record.deletedAt &&
      model.normalizeAdvertisingPlatform(record.platform) === model.META_ADS &&
      createdDay(record.createdAt) === dataDate);
  }

  function matchKey(record) {
    const accountId = account(record.adAccountId);
    const name = text(record.adName);
    return accountId && name ? JSON.stringify([accountId,name]) : '';
  }

  function matchingIds(ads) {
    if (!Array.isArray(ads)) throw new Error('Meta Ads 返回的数据不完整。');
    const index = new Map();
    for (const ad of ads) {
      const key = matchKey(ad);
      const id = ad.adId;
      if (!key || typeof id !== 'string' || !id.trim()) throw new Error('Meta Ads 返回的广告数据缺少名称、账户或广告ID。');
      if (!index.has(key)) index.set(key,new Set());
      index.get(key).add(id.trim());
    }
    return index;
  }

  // A failed attempt stays attached to its original schedule date, even after midnight.
  async function runDailyJob(store, historyKey, execute, now, failureMessage, scheduleTime = '00:00') {
    const runDate = dateFormat.format(now);
    const runs = store[historyKey] ||= [];
    let run = runs.find(entry => entry.runDate === runDate);
    if (!run && now >= Date.parse(runDate + 'T' + scheduleTime + ':00+08:00')) {
      run = {runDate,dataDate:shiftDay(runDate,-1),attempts:[]};
      runs.unshift(run);
    } else {
      run = runs.find(entry => entry.runDate <= runDate &&
        entry.attempts.at(-1)?.status === 'failed' &&
        entry.attempts.at(-1).retryAt <= now);
      if (!run) return null;
    }

    if (activeRuns.has(run)) return null;
    const attempt = {startedAt:timeFormat.format(now),status:'success',total:0,records:[]};
    activeRuns.add(run);
    try {
      await execute(run,attempt);
    } catch (error) {
      attempt.status = 'failed';
      attempt.message = error?.message || failureMessage;
      attempt.retryAt = now + retryDelay;
    } finally {
      activeRuns.delete(run);
    }
    run.attempts.push(attempt);
    return run;
  }

  function runDue(store, lookup, now = Date.now()) {
    return runDailyJob(store,'metaAdIdRuns',async(run,attempt)=>{
      const candidates=targetRecords(store,run.dataDate).map(record=>({...record}));
      const wasManual=record=>record.adIdSource==='manual'||(!record.adIdSource&&Boolean(text(record.adId)));
      Object.assign(attempt,{total:candidates.length,matched:0,unmatched:0,ambiguous:0,skipped:0,manual:0});
      const targets = [...new Map(candidates.filter(record=>!wasManual(record)&&matchKey(record)).map(record =>
        [matchKey(record),{adAccountId:account(record.adAccountId),adName:text(record.adName)}])).values()];
      // A lookup must return a complete result for all requested accounts or fail the attempt.
      const index = matchingIds(targets.length ? await lookup(targets) : []);
      const current = new Map(targetRecords(store,run.dataDate).map(record => [record.id,record]));
      for (const candidate of candidates) {
        const record = current.get(candidate.id);
        if(record&&wasManual(record)){
          attempt.manual++;
          attempt.records.push({name:record.adName,status:'manual',adId:record.adId||''});
          continue;
        }
        if (!record || record.updatedAt !== candidate.updatedAt || record.adId !== candidate.adId || matchKey(record) !== matchKey(candidate)) {
          attempt.skipped++;
          attempt.records.push({name:candidate.adName,status:'skipped',adId:record?.adId||''});
          continue;
        }
        const ids = index.get(matchKey(candidate));
        const status = ids?.size === 1 ? 'matched' : ids?.size > 1 ? 'ambiguous' : 'unmatched';
        const adId = status === 'matched' ? ids.values().next().value : '';
        record.adId = adId;
        record.adIdSource='automatic';
        attempt[status]++;
        attempt.records.push({name:record.adName,status,adId});
      }
    },now,'Meta Ads 查询失败。');
  }

  async function demoLogs(now = Date.now()) {
    const today = dateFormat.format(now);
    const start = day => Date.parse(day+'T00:00:00+08:00');
    const yesterday = shiftDay(today,-1), earlier = shiftDay(today,-2);
    const format = (id, adName, day) => ({
      id, adName, platform:model.META_ADS, adAccountId:'demo-account',
      adId:'', createdAt:day+' 16:20:00'
    });
    const demo = {namings:[
      format('demo-1','DEMO_PaidSocial_ProductDisplay',yesterday),
      format('demo-2','DEMO_PaidSocial_UGC',yesterday),
      format('demo-3','DEMO_PaidSocial_Promotion',yesterday),
      format('demo-4','DEMO_PaidSocial_Styling',earlier)
    ]};
    const result = (adName, adId) => ({adName,adId,adAccountId:'demo-account'});
    for(let offset=-11;offset<=-2;offset++){
      await runDue(demo,async()=>[],start(shiftDay(today,offset)));
    }
    await runDue(demo,async()=>[result('DEMO_PaidSocial_Styling','9900000000000001')],start(yesterday));
    await runDue(demo,async()=>{throw new Error('演示：Meta Ads 查询超时');},start(today));
    await runDue(demo,async()=>[
      result('DEMO_PaidSocial_ProductDisplay','9900000000000002'),
      result('DEMO_PaidSocial_Promotion','9900000000000003'),
      result('DEMO_PaidSocial_Promotion','9900000000000004')
    ],start(today)+retryDelay);
    return demo.metaAdIdRuns;
  }

  const api = {runDue,demoLogs,runDailyJob,shiftDay,createdDay,retryDelay};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.VisualDemandMetaBackfill = api;
})(typeof window !== 'undefined' ? window : globalThis);

})();