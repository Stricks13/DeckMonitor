use std::collections::HashMap;
use windows::{core::{w,PCWSTR},Win32::System::Performance::*};

// PDH reports process rows. Sum by hardware engine, never across engines.
// Keep query and the two samples it needs on the same worker thread.
#[derive(Default)]
pub struct Counters{query:PDH_HQUERY,engines:PDH_HCOUNTER}
impl Drop for Counters{
    fn drop(&mut self){if !self.query.is_invalid(){unsafe{PdhCloseQuery(self.query);}}}
}
impl Counters{
    pub fn open()->Self{
        let mut c=Self::default();
        unsafe{
            if PdhOpenQueryW(PCWSTR::null(),0,&mut c.query)==0{
                PdhAddEnglishCounterW(c.query,w!("\\GPU Engine(*)\\Utilization Percentage"),0,&mut c.engines);
            }
        }
        c
    }
    pub fn read(&self,id:&str,compute:&[bool])->Option<(f64,Option<f64>)>{
        if self.engines.is_invalid(){return None}
        let (mut bytes,mut count)=(0,0);
        let mut devices:HashMap<String,HashMap<usize,f64>>=HashMap::new();
        unsafe{
            if PdhCollectQueryData(self.query)!=0{return None}
            PdhGetFormattedCounterArrayW(self.engines,PDH_FMT_DOUBLE,&mut bytes,&mut count,None);
            if bytes==0||bytes>16*1024*1024{return None}
            // Returned UTF-16 strings are owned by the same aligned PDH buffer.
            let mut buf=vec![0u64;(bytes as usize).div_ceil(8)];
            let ptr=buf.as_mut_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>();
            if PdhGetFormattedCounterArrayW(self.engines,PDH_FMT_DOUBLE,&mut bytes,&mut count,Some(ptr))!=0
                || count as usize>buf.len()*8/size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>(){return None}
            for row in std::slice::from_raw_parts(ptr,count as usize){
                if row.FmtValue.CStatus>1||row.szName.is_null(){continue}
                let Ok(name)=row.szName.to_string() else{continue};
                let name=name.to_ascii_lowercase();
                let Some((_,rest))=name.split_once("_luid_") else{continue};
                let Some((dev,rest))=rest.split_once("_phys_0_eng_") else{continue};
                let Some((n,kind))=rest.split_once("_engtype_") else{continue};
                let Ok(idx)=n.parse::<usize>() else{continue};
                let value=row.FmtValue.Anonymous.doubleValue;
                if !value.is_finite()||value<0.{continue}
                let engines=devices.entry(dev.into()).or_default();
                if kind.starts_with("compute")!=compute.get(idx).copied().unwrap_or(false){
                    engines.insert(usize::MAX,0.);
                }
                *engines.entry(idx).or_default()+=value;
            }
        }
        // Some virtual display stacks remap LUIDs. Only accept a unique complete
        // node layout with identical compute ordinals when exact matching fails.
        let rows=devices.get(id).or_else(||{
            if !compute.contains(&true){return None}
            let mut matches=devices.values().filter(|map|map.len()==compute.len()&&(0..compute.len()).all(|i|map.contains_key(&i)));
            let found=matches.next()?;
            matches.next().is_none().then_some(found)
        })?;
        let mut peak:f64=0.;
        let mut load:Option<f64>=None;
        for (&i,&v) in rows{
            if i==usize::MAX{continue}
            peak=peak.max(v.min(100.));
            if compute.get(i)==Some(&true){load=Some(load.unwrap_or(0.).max(v.min(100.)))}
        }
        Some((peak,load))
    }
}
