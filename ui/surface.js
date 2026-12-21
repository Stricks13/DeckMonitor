(function(){
  var D={opacity:60,blur:16,border:1,shadow:16,radius:22,tint:'#132039'};
  function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
  function validHex(s){return /^#[0-9a-fA-F]{6}$/.test(s);}
  function hexToRgb(h){var r=parseInt(h.slice(1,3),16),g=parseInt(h.slice(3,5),16),b=parseInt(h.slice(5,7),16);return[r,g,b];}

  function apply(node,values){
    if(!node)return;node.classList.remove('customSurface');if(!values)return;
    var any=false;
    var opacity=D.opacity,blur=D.blur,border=D.border,shadow=D.shadow,radius=D.radius,tint=D.tint;
    if(values.opacity!=null){opacity=clamp(Number(values.opacity)||0,0,100);any=true;}
    if(values.blur!=null){blur=clamp(Number(values.blur)||0,0,40);any=true;}
    if(values.border!=null){border=clamp(Number(values.border)||0,0,4);any=true;}
    if(values.shadow!=null){shadow=clamp(Number(values.shadow)||0,0,60);any=true;}
    if(values.radius!=null){radius=clamp(Number(values.radius)||0,0,60);any=true;}
    if(values.tint!=null&&validHex(values.tint)){tint=values.tint;any=true;}
    if(!any)return;
    var rgb=hexToRgb(tint);
    var alpha=(opacity/100).toFixed(2);
    node.style.setProperty('--surface-bg','rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+','+alpha+')');
    node.style.setProperty('--surface-blur',blur+'px');
    node.style.setProperty('--surface-border',border+'px');
    node.style.setProperty('--surface-shadow',shadow+'px');
    node.style.setProperty('--surface-radius',radius+'px');
    if(any){node.classList.add('customSurface');}
  }

  function controls(parent,values,change){
    if(!parent)return;
    var current={};
    for(var k in D)current[k]=D[k];
    if(values)for(var vk in values)if(values[vk]!=null)current[vk]=values[vk];

    var defs=[
      {key:'opacity',label:tdText('불투명도'),type:'range',min:0,max:100,step:1},
      {key:'blur',label:tdText('블러'),type:'range',min:0,max:40,step:1},
      {key:'border',label:tdText('테두리'),type:'range',min:0,max:4,step:1},
      {key:'shadow',label:tdText('그림자'),type:'range',min:0,max:60,step:1},
      {key:'radius',label:tdText('모서리'),type:'range',min:0,max:60,step:1},
      {key:'tint',label:tdText('색상'),type:'color'}
    ];

    defs.forEach(function(d){
      var row=document.createElement('div');
      row.style.cssText='display:flex;align-items:center;gap:8px;margin:4px 0';

      var lbl=document.createElement('label');
      lbl.textContent=d.label;
      lbl.style.cssText='min-width:60px;font-size:13px;color:#ccc';

      var input=document.createElement('input');input.name=d.key;input.ariaLabel=d.label;
      if(d.type==='range'){
        input.type='range';
        input.min=d.min;input.max=d.max;input.step=d.step;
        input.value=current[d.key];
        input.style.cssText='flex:1';
      }else{
        input.type='color';
        input.value=current[d.key];
        input.style.cssText='width:40px;height:28px;border:none;padding:0;cursor:pointer';
      }

      var out=document.createElement('output');
      if(d.type==='range'){
        out.textContent=current[d.key];
        out.style.cssText='min-width:28px;text-align:right;font-size:13px;color:#ccc';
      }

      input.addEventListener('input',function(){
        var val=d.type==='range'?Number(input.value):input.value;
        if(d.type==='range')out.textContent=val;
        current[d.key]=val;
        if(change)change(d.key,val);
      });

      row.appendChild(lbl);
      row.appendChild(input);
      if(out)row.appendChild(out);
      parent.appendChild(row);
    });
  }

  window.Surface={apply:apply,controls:controls};
})();