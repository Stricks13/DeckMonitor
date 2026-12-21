//! Native Windows GPU telemetry. Keep the adapter on one worker thread.
use serde_json::{json,Value};
use std::{sync::{mpsc,OnceLock},time::{Duration,Instant}};
use windows::{Wdk::Graphics::Direct3D::*,Win32::{Graphics::Dxgi::*,Foundation::LUID}};

struct Device {
    counters:crate::engine_load::Counters,id:String,
    name:String,total:f64,adapter:u32,luid:LUID,
    previous:Vec<Option<(Instant,i64)>>,compute:Vec<bool>,segments:u32,
}
impl Drop for Device {
    fn drop(&mut self) {
        if self.adapter!=0 {unsafe{let _=D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER{hAdapter:self.adapter});}}
    }
}
fn stats(luid:LUID,kind:D3DKMT_QUERYSTATISTICS_TYPE,index:u32)->Option<D3DKMT_QUERYSTATISTICS_RESULT>{
    let mut q=D3DKMT_QUERYSTATISTICS{AdapterLuid:luid,Type:kind,..Default::default()};
    if kind==D3DKMT_QUERYSTATISTICS_NODE{q.Anonymous.QueryNode=D3DKMT_QUERYSTATISTICS_QUERY_NODE{NodeId:index}}
    if kind==D3DKMT_QUERYSTATISTICS_SEGMENT{q.Anonymous.QuerySegment=D3DKMT_QUERYSTATISTICS_QUERY_SEGMENT{SegmentId:index}}
    unsafe{D3DKMTQueryStatistics(&mut q).is_ok().then_some(q.QueryResult)}
}
fn ratio(ticks:i64,elapsed:Duration)->Option<f64>{
    if ticks<0||elapsed.is_zero(){return None}
    Some((ticks as f64/100_000./elapsed.as_secs_f64()).min(100.))
}
impl Device{
    fn new()->Option<Self>{
        unsafe{
            let factory:IDXGIFactory1=CreateDXGIFactory1().ok()?;
            let desc=(0..32).map_while(|i|factory.EnumAdapters1(i).ok())
                .filter_map(|a|a.GetDesc1().ok())
                .filter(|a|a.Flags & 3==0 && a.DedicatedVideoMemory>0)
                .max_by_key(|a|a.DedicatedVideoMemory)?;
            let luid=desc.AdapterLuid;
            let mut open=D3DKMT_OPENADAPTERFROMLUID{AdapterLuid:luid,..Default::default()};
            let adapter=if D3DKMTOpenAdapterFromLuid(&mut open).is_ok(){open.hAdapter}else{0};
            let (nodes,segments)=stats(luid,D3DKMT_QUERYSTATISTICS_ADAPTER,0).map(|r|{
                let a=r.AdapterInformation;
                (a.NodeCount.min(128),a.NbSegments.min(128))
            }).unwrap_or_default();
            let mut compute=Vec::new();
            for i in 0..nodes{
                let mut data=D3DKMT_NODEMETADATA{NodeOrdinalAndAdapterIndex:i,..Default::default()};
                let ok=adapter!=0&&D3DKMTQueryAdapterInfo(&mut D3DKMT_QUERYADAPTERINFO{
                    hAdapter:adapter,Type:KMTQAITYPE_NODEMETADATA,pPrivateDriverData:std::ptr::addr_of_mut!(data).cast(),
                    PrivateDriverDataSize:size_of_val(&data) as u32
                }).is_ok();
                let raw=data.NodeData.FriendlyName;
                let label=String::from_utf16_lossy(&raw).to_ascii_lowercase();
                #[cfg(test)] eprintln!("engine {i} {}",label.trim_end_matches(char::from(0)));
                compute.push(ok&&label.contains("compute"));
            }
            Some(Self{adapter,luid,compute,segments,counters:crate::engine_load::Counters::open(),id:format!("0x{:08x}_0x{:08x}",luid.HighPart as u32,luid.LowPart),previous:vec![None;nodes as usize],
                name:String::from_utf16_lossy(&desc.Description).trim_end_matches(char::from(0)).to_string(),
                total:desc.DedicatedVideoMemory as f64/1073741824.})
        }
    }
    fn memory(&self)->Option<f64>{
        let mut bytes=None;
        for i in 0..self.segments{
            let s=unsafe{stats(self.luid,D3DKMT_QUERYSTATISTICS_SEGMENT,i)?.SegmentInformation};
            if s.Aperture==0{bytes=Some(bytes.unwrap_or(0u64).checked_add(s.BytesResident)?)}
        }
        bytes.map(|b|b as f64/1073741824.)
    }
    fn sample(&mut self)->Value{
        let mut perf=D3DKMT_ADAPTER_PERFDATA::default();
        let mut node=D3DKMT_NODE_PERFDATA::default();
        let mut caps=D3DKMT_ADAPTER_PERFDATACAPS::default();
        let query=|kind,ptr,size| self.adapter!=0 && unsafe{
            D3DKMTQueryAdapterInfo(&mut D3DKMT_QUERYADAPTERINFO{
                hAdapter:self.adapter,Type:kind,pPrivateDriverData:ptr,PrivateDriverDataSize:size
            }).is_ok()
        };
        macro_rules! get { ($kind:expr,$data:ident)=>{query($kind,std::ptr::addr_of_mut!($data).cast(),size_of_val(&$data) as u32)} }
        let ok=get!(KMTQAITYPE_ADAPTERPERFDATA,perf);
        let temp=(ok&&(1..=1600).contains(&perf.Temperature)).then_some(perf.Temperature as f64/10.);
        let fan=(ok&&perf.FanRPM<30000&&(perf.FanRPM>0||
            (get!(KMTQAITYPE_ADAPTERPERFDATA_CAPS,caps)&&caps.MaxFanRPM>0))).then_some(perf.FanRPM);
        let clock=(get!(KMTQAITYPE_NODEPERFDATA,node)&&node.Frequency>0&&node.Frequency<20_000_000_000)
            .then_some(node.Frequency as f64/1e6);
        let mut gpu:Option<f64>=None;
        let mut compute:Option<f64>=None;
        for (i,prev) in self.previous.iter_mut().enumerate(){
            let Some(result)=stats(self.luid,D3DKMT_QUERYSTATISTICS_NODE,i as u32) else{*prev=None;continue};
            let ticks=unsafe{result.NodeInformation.GlobalInformation.RunningTime};
            let now=Instant::now();
            if let Some((t,p))=prev.replace((now,ticks)){
                if let Some(v)=ticks.checked_sub(p).and_then(|d|ratio(d,now.duration_since(t))){
                    gpu=Some(gpu.unwrap_or(0.).max(v));
                    if self.compute[i]{compute=Some(compute.unwrap_or(0.).max(v))}
                }
            }
        }
        if let Some((peak,load))=self.counters.read(&self.id,&self.compute){
            gpu=Some(peak);
            if load.is_some(){compute=load}
        }
        let vram=self.memory();
        json!({"gpuName":self.name,"gpu":gpu,"compute":compute,"gputemp":temp,"fan":fan,"gpuclock":clock,
            "vram":vram,"vramtotal":self.total,"vrampercent":vram.map(|v|100.*v/self.total)})
    }
}

fn request()->Option<Value>{
    type Reply=mpsc::Sender<Value>;
    static TX:OnceLock<mpsc::Sender<Reply>>=OnceLock::new();
    let worker=TX.get_or_init(||{
        let (tx,rx)=mpsc::channel::<Reply>();
        std::thread::spawn(move||{
            while let Ok(mut reply)=rx.recv(){
                let mut device=Device::new();
                let start=Instant::now();
                loop{
                    let data=device.as_mut().map(Device::sample).unwrap_or_else(||json!({}));
                    let _=reply.send(data);
                    if start.elapsed()>Duration::from_secs(300){break}
                    match rx.recv_timeout(Duration::from_secs(5)){Ok(next)=>reply=next,Err(_)=>break}
                }
            }
        });
        tx
    });
    let (tx,rx)=mpsc::channel();
    worker.send(tx).ok()?;
    rx.recv_timeout(Duration::from_secs(3)).ok()
}
#[tauri::command]
pub async fn gpu_usage()->Value{
    tauri::async_runtime::spawn_blocking(request).await.ok().flatten().unwrap_or_else(||json!({}))
}
#[test]
fn engine_time(){
    assert_eq!(ratio(5_000_000,Duration::from_secs(1)),Some(50.));
    assert_eq!(ratio(11_000_000,Duration::from_secs(1)),Some(100.));
    assert_eq!(ratio(-1,Duration::from_secs(1)),None);
}
#[test]
fn read_adapter(){
    for _ in 0..3{
        let v=request().unwrap();
        println!("{v}");
        if let Some(g)=v["gpu"].as_f64(){assert!((0.0..=100.).contains(&g))}
        std::thread::sleep(Duration::from_millis(900));
    }
}
