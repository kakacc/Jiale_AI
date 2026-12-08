(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
// Sample rows for the weekly SPU and customer test plans.
window.weeklyMaterialPlanData = [
  {spu:'FI-MPA26162',stage:'放量',grade:'A',daily:2},
  {spu:'FI-MTH24344',stage:'稳定',grade:'B',daily:1},
  {spu:'FI-MJO16290',stage:'新品',grade:'B',daily:1}
];

// Sample BI decisions, dated to the day before the demo reporting week.
window.weeklySpuBiSample = [
  {spu:'FI-MPA26162',stage:'放量'},
  {spu:'FI-MTH24344',stage:'稳定'},
  {spu:'FI-MJO16290',stage:'新品'}
];

window.weeklyCustomerTestData = [
  {"group":"丽秋组","author":"丽秋","spu":"FI-MPA25486","testBatch":"A","testTotal":30,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/collections/pants-joggers/products/weekend-straight-leg-pants"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MJO16290","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/weekend-performance-jogger"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MPA26061","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/performancepro-utility-pants"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MPA26212","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/weekend-panel-straight-leg-pants"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MPA26162","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/weekend-soft-blend-multi-pocket-straight-leg-pants"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MSW25479","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/modal-blend-crew-neck-sweatshirt"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MTH13965","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/modal-blend-long-sleeve-tee"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MHD24328","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/weekend-curve-hem-hoodie"},
  {"group":"丽秋组","author":"丽秋","spu":"FI-MHD25503","testBatch":"B","testTotal":10,"promotionUrl":"https://www.fioboc.com/collections/new-customer-exclusive-picks","productUrl":"https://www.fioboc.com/products/modal-blend-long-sleeve-hoodie"}
];

})();