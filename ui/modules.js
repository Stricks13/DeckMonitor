const DeckModules=(()=>{
  const map=new Map();
  function register(id,label,open){
    if(typeof id!=='string'||id!==id.toLowerCase()||!/^[a-z][a-z0-9_]*$/.test(id))
      throw new Error('Invalid module id: '+id);
    if(typeof open!=='function'||!label)throw new Error('Invalid module');
    if(map.has(id))
      throw new Error('Duplicate module id: '+id);
    map.set(id,{label,open});
  }
  function labels(){
    const obj={};
    for(const[id,v]of map) obj[id]=v.label;
    return obj;
  }
  function has(id){return map.has(id);}
  function run(id){
    if(!map.has(id)) throw new Error('Unknown module: '+id);
    return map.get(id).open();
  }
  return{register,labels,has,run};
})();