(() => {
  const localStorage = window.aiMaterialStandaloneStorage;
(function () {
  'use strict';

  window.bindVisualDemandHeaderHelp=function(root,{selector,id,render,hoverHeader=false,hoverCell=false,showOnClick=true,host=document.body,tooltipClass='',topLayer=false}){
    let anchor=null,bubble=null;
    const icon=node=>node?.closest?.(selector);
    const hoveredIcon=node=>icon(node)||(hoverHeader?node?.closest?.('th')?.querySelector(selector):null)||
      (hoverCell?node?.closest?.('td')?.querySelector(selector):null);

    function hide(){
      if(anchor){
        if(anchor.hasAttribute('aria-expanded'))anchor.setAttribute('aria-expanded','false');
        anchor.removeAttribute('aria-describedby');
      }
      bubble?.remove();
      anchor=null;bubble=null;
    }
    function show(button){
      if(anchor===button)return;
      hide();
      const content=render(button);
      if(!content)return;
      anchor=button;
      bubble=document.createElement('div');
      bubble.className='vg-help-tooltip'+(tooltipClass?' '+tooltipClass:'');
      bubble.id=id;
      bubble.setAttribute('role','tooltip');
      bubble.innerHTML=content;
      if(topLayer){
        bubble.setAttribute('popover','manual');
        (button.closest('dialog[open]')||host).append(bubble);
        bubble.showPopover();
      }else host.append(bubble);
      if(button.hasAttribute('aria-expanded'))button.setAttribute('aria-expanded','true');
      button.setAttribute('aria-describedby',id);

      const rect=button.getBoundingClientRect(),box=bubble.getBoundingClientRect();
      const left=Math.max(12,Math.min(rect.left,window.innerWidth-box.width-12));
      const top=rect.bottom+8+box.height<=window.innerHeight?rect.bottom+8:Math.max(12,rect.top-box.height-8);
      bubble.style.left=left+'px';
      bubble.style.top=top+'px';
    }
    root.addEventListener('mouseover',event=>{const button=hoveredIcon(event.target);if(button)show(button);});
    root.addEventListener('mouseout',event=>{
      if(anchor&&hoveredIcon(event.target)===anchor&&hoveredIcon(event.relatedTarget)!==anchor)hide();
    });
    root.addEventListener('focusin',event=>{const button=icon(event.target);if(button)show(button);});
    root.addEventListener('focusout',event=>{if(anchor&&icon(event.target)===anchor)hide();});
    root.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
    root.addEventListener('click',event=>{
      const button=icon(event.target);
      if(button&&showOnClick){show(button);event.stopPropagation();}
      else if(topLayer)hide();
    });
    if(topLayer)root.addEventListener('close',event=>{if(anchor&&event.target.contains(anchor))hide();},true);
    root.addEventListener('scroll',hide,true);
    window.addEventListener('scroll',hide,true);
    window.addEventListener('resize',hide);
    return hide;
  };

  const escapeHtml = value => String(value).replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  window.visualDemandHelpIcon = (attribute,key,label) =>
    '<button type="button" class="vg-header-help" '+attribute+'="'+escapeHtml(key)+'" aria-label="'+escapeHtml(label)+'" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25"></circle><path d="M6.5 5.8a1.6 1.6 0 0 1 3 .8c0 1.2-1.5 1.3-1.5 2.4M8 11.2v.1"></path></svg></button>';
  const actualValues = '{} 的内容根据需求中实际获取的内容生成。';
  const materialFormula = person => '{SPU}_{素材格式}_{表达方式}_{主卖点}_{场景}_{'+person+'+完成日期}_{版本}_{素材类型}';
  const materialNotes = [
    ['英文标识','素材格式、表达方式、主卖点、场景、素材类型使用对应的英文标识，映射关系在「配置与规则」中配置。'],
    ['完成日期','按YYYYMMDD格式']
  ];
  const producerNote = ['制作人','使用其用户名。'];
  const influencerAccountNote = ['红人账号','仅保留填写内容中的英文字母和数字。'];
  const landingNote = ['落地页','去掉填写内容中除英文字母和数字以外的所有字符。'];
  const promoterNote = ['推广人','使用其用户名。'];

  const definitions = {
    url: {
      title:'URL生成规则',
      formulas:[['',String.raw`\\192.168.0.150\赵河东\FIOBOC素材-{业务渠道}\{年}\{渠道归类}\{月}月\{制作人}\{SPU}`]],
      notes:[]
    },
    material: {
      title:'素材命名规则',
      formulas:[['',materialFormula('制作人')]],
      notes:[materialNotes[0],producerNote,materialNotes[1]]
    },
    influencer: {
      title:'素材命名规则',
      formulas:[['',materialFormula('红人账号+帖子编号')]],
      notes:[materialNotes[0],influencerAccountNote,materialNotes[1]]
    },
    'material-all': {
      title:'素材命名规则',
      formulas:[['视觉组制作／投放组制作',materialFormula('制作人')],['红人素材制作',materialFormula('红人账号+帖子编号')]],
      notes:[materialNotes[0],producerNote,influencerAccountNote,materialNotes[1]]
    },
    meta: {
      title:'Meta Ads广告命名规则',
      formulas:[['','{SPU}_{投放主页}_{素材来源}_{落地页}_{推广人+素材完成日期}_{素材ID}_{素材类型}']],
      notes:[
        ['英文标识','投放主页、素材来源、素材类型使用对应的英文标识，映射关系在「配置与规则」中配置。'],
        landingNote,promoterNote,['素材完成日期','按 yyyyMMdd 格式。']
      ]
    },
    google: {
      title:'Google Ads广告命名规则',
      formulas:[['','{广告系列类型}_{子层级类型}_{SPU}_{素材类型}_{素材版本}_{落地页}_{推广人+广告上线日期}']],
      notes:[
        ['英文标识','广告系列类型、子层级类型、素材类型使用对应的英文标识，映射关系在「配置与规则」中配置。'],
        landingNote,promoterNote,['广告上线日期','按 yyyyMMdd 格式。']
      ]
    }
  };

  function ruleIcon(key) {
    const definition = definitions[key];
    return definition ? window.visualDemandHelpIcon('data-vd-rule',key,definition.title) : '';
  }

  function ruleMarkup(button) {
    const rule = definitions[button.dataset.vdRule];
    if (!rule) return '';
    const formulas = rule.formulas.map(([caption,expression]) =>
      `<div class="vd-rule-formula">${caption ? `<b>${escapeHtml(caption)}</b>` : ''}<code>${escapeHtml(expression).replace(/([_\\])/g,'$1<wbr>')}</code></div>`).join('');
    const notes = rule.notes.map(([label,note]) =>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(note)}</dd></div>`).join('');
    return `<strong>${escapeHtml(rule.title)}</strong>${formulas}<p>${actualValues}</p>${notes ? '<dl>'+notes+'</dl>' : ''}`;
  }

  function bindRules(root) {
    return window.bindVisualDemandHeaderHelp(root,{
      selector:'[data-vd-rule]',id:'vdNamingRuleTooltip',render:ruleMarkup,
      tooltipClass:'vd-rule-tooltip',topLayer:true
    });
  }

  window.VisualDemandNamingRules = {
    icon:ruleIcon,bind:bindRules,
    materialKey:demandType=>demandType==='influencer-material'?'influencer':'material'
  };
})();

})();