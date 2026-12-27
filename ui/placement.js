// All classic placement math uses unstyled, viewport-relative slots. A button's
// visual scale, text zoom or pressed animation must never become saved geometry.
window.HomePlacement=(()=>{
  const EPS=1e-7;
  const overlap=(a,b)=>!a.hidden&&!b.hidden&&a.x<b.x+b.w-EPS&&a.x+a.w>b.x+EPS&&
    a.y<b.y+b.h-EPS&&a.y+a.h>b.y+EPS;
  const visible=items=>Object.entries(items).filter(([,r])=>!r.hidden);
  function conflicts(items){
    const pairs=[],list=visible(items);
    list.forEach(([id,a],i)=>{
      for(const [other,b] of list.slice(i+1))if(overlap(a,b))pairs.push([id,other]);
    });
    return pairs;
  }

  // A free rectangle can slide up/left until its edges hit another slot or
  // the viewport. Search those edges instead of guessing on a coarse grid.
  function space(items,requested,vw,vh,shrink=false){
    const others=visible(items).map(([,r])=>r);
    const clamp=(x,limit)=>Math.max(0,Math.min(limit,x));
    const axes=(pos,dim,size,px,pad)=>{
      const max=1-size, gap=pad/px;
      return [...new Set([gap,max-gap,requested[pos],...others.flatMap(r=>
        [r[pos]+r[dim]+gap,r[pos]-size-gap])].map(n=>clamp(n,max)))];
    };
    for(const scale of shrink?[1,.95,.9,.85,.8,.75,.7,.65]:[1]){
      const w=Math.min(1,Math.max(Math.min(requested.w,48/vw),requested.w*scale));
      const h=Math.min(1,Math.max(Math.min(requested.h,48/vh),requested.h*scale));
      for(const pad of [5,0]){
        let best=null,distance=Infinity;
        const xs=axes('x','w',w,vw,pad),ys=axes('y','h',h,vh,pad);
        for(const x of xs)for(const y of ys){
          const d=((x-requested.x)*vw)**2+((y-requested.y)*vh)**2;
          if(d>=distance)continue;
          const r={x,y,w,h,hidden:false};
          if(!others.some(o=>overlap(o,r))){distance=d;best=r}
        }
        if(best)return best;
      }
    }
    return null;
  }

  // Give larger panels priority over small controls. Keep unaffected slots
  // reserved, and leave the user's original state intact if any part fails.
  function repair(items,vw,vh){
    const next={...items};
    const pending=new Set();
    const ordered=Object.fromEntries(visible(items).sort(([,a],[,b])=>b.w*b.h-a.w*a.h));
    for(const [a,b] of conflicts(ordered))if(!pending.has(a))pending.add(b);
    for(const id of pending)delete next[id];
    for(const id of pending){
      const r=space(next,items[id],vw,vh,true);
      if(!r)return null;
      next[id]=r;
    }
    return next;
  }

  function group(items,ids){
    const rows=ids.map(id=>items[id]).filter(r=>r&&!r.hidden);
    if(!rows.length)return {x:0,y:0,w:1,h:1,hidden:true};
    const x=Math.min(...rows.map(r=>r.x)),y=Math.min(...rows.map(r=>r.y));
    return {x,y,w:Math.max(...rows.map(r=>r.x+r.w))-x,h:Math.max(...rows.map(r=>r.y+r.h))-y,hidden:false};
  }

  // Scale a group as a unit. Growing each small child to 48px independently
  // after scaling would cause the last row to pile up over the previous row.
  function transform(items,ids,from,to,vw,vh){
    const rows=ids.filter(id=>!items[id].hidden);
    const scale=(dim,screen)=>Math.max(to[dim]/from[dim],
      ...rows.map(id=>Math.min(1,48/(screen*items[id][dim]))));
    const sx=scale('w',vw),sy=scale('h',vh);
    const changes={};
    for(const id of rows){
      const r=items[id];
      changes[id]={...r,x:to.x+(r.x-from.x)*sx,y:to.y+(r.y-from.y)*sy,
        w:r.w*sx,h:r.h*sy};
    }
    return changes;
  }
  function blocked(items,changes){
    const fixed=visible(items).filter(([id])=>!Object.hasOwn(changes,id));
    return Object.values(changes).some(r=>fixed.some(([,b])=>overlap(r,b)));
  }
  // If the pointer just crosses a neighbour, stop at its edge. Never push a
  // neighbour or move on an untouched axis. A deeper collision stays invalid
  // until the pointer reaches another free area.
  function limit(from,to,walls,vw,vh,resize,reach=48){
    const hits=walls.filter(o=>overlap(to,o));
    if(!hits.length)return to;
    const choices=(pos,size,px)=>{
      const key=resize?size:pos, delta=to[key]-from[key];
      const result=[to[key]];
      if(!delta)return result;
      for(const o of walls){
        const v=resize?o[pos]-to[pos]:delta>0?o[pos]-to[size]:o[pos]+o[size];
        const back=(to[key]-v)/delta;
        if(back>0&&back<=1+EPS&&Math.abs(v-to[key])*px<=reach)result.push(v);
      }
      return [...new Set(result)];
    };
    const a=resize?'w':'x',b=resize?'h':'y';
    const xs=choices('x','w',vw),ys=choices('y','h',vh);
    let best=null,dist=Infinity;
    for(const x of xs)for(const y of ys){
      const d=((x-to[a])*vw)**2+((y-to[b])*vh)**2;
      if(d>=dist)continue;
      const r={...to,[a]:x,[b]:y};
      if(!walls.some(o=>overlap(r,o))){best=r;dist=d}
    }
    return best;
  }
  // Narrow button gaps can enlarge a tile slightly. Bound that decoration
  // at the midpoint of each free gap so adjacent hit targets never intersect.
  function scaleLimit(r,items){
    let max=Math.min(1.055,1+2*Math.min(r.x,1-r.x-r.w)/r.w,1+2*Math.min(r.y,1-r.y-r.h)/r.h);
    for(const o of Object.values(items)){
      if(o===r||o.hidden)continue;
      const x=Math.abs(2*(r.x-o.x)+r.w-o.w)/(r.w+o.w);
      const y=Math.abs(2*(r.y-o.y)+r.h-o.h)/(r.h+o.h);
      max=Math.min(max,Math.max(x,y));
    }
    return Math.max(1,max);
  }
  return {scaleLimit,limit,overlap,conflicts,space,repair,group,transform,blocked};
})();
