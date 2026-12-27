window.DeckSettings=(()=>{
 const defaults={'dm.homeSkin':'glass','dm.keyTransparency':'0','dm.keyBlur':'14','dm.accentSource':'skin','dm.customAccent':'#79e9d5'};
 function check(k,v){
   if(!Object.hasOwn(defaults,k))return;
   const valid={
    'dm.homeSkin':/^(glass|light|oled|original)$/,
    'dm.accentSource':/^(skin|theme|custom)$/,
    'dm.customAccent':/^#[a-f0-9]{6}$/i,
    'dm.keyTransparency':/^(100|[1-9]?\d)$/,
    'dm.keyBlur':/^([12]?\d|3[0-6])$/
   };
   if(!valid[k].test(v))throw Error(tdEnglish?'Invalid style value':'스타일 설정값을 확인하세요');
 }
 function commit(entries){
   const before=[];
   for(const [k,v] of entries)if(v!==null)check(k,v);
   try{
    for(const [k,v] of entries){
      const old=localStorage.getItem(k);
      if(old===v)continue;
      if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);
      before.push([k,old]);
    }
   }catch(err){
    for(const [k,v] of before.reverse())v===null?localStorage.removeItem(k):localStorage.setItem(k,v);
    throw err;
   }
 }
 return {defaults,check,commit};
})();
