use windows::{core::PCWSTR,Win32::{Foundation::SIZE,Graphics::Gdi::*,System::Com::*,UI::Shell::*}};
use std::{path::Path,os::windows::ffi::OsStrExt};
use base64::{Engine,engine::general_purpose::STANDARD};
struct Com;
impl Drop for Com{fn drop(&mut self){unsafe{CoUninitialize()}}}
pub fn extract(path:&Path)->Option<String>{
 let wide:Vec<u16>=path.as_os_str().encode_wide().chain([0]).collect();
 unsafe{
 let _guard=CoInitializeEx(None,COINIT_APARTMENTTHREADED).is_ok().then(||Com);
 let item:IShellItemImageFactory=SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()),None).ok()?;
 let bmp=item.GetImage(SIZE{cx:128,cy:128},SIIGBF_ICONONLY|SIIGBF_BIGGERSIZEOK).ok()?;
 let result=encode(bmp);
 let _=DeleteObject(bmp.into());
 result
 }
}
unsafe fn encode(bmp:HBITMAP)->Option<String>{
 let mut bm=BITMAP::default();
 if GetObjectW(bmp.into(),size_of::<BITMAP>() as i32,Some(&mut bm as *mut _ as _))==0{return None}
 let (w,h)=(bm.bmWidth,bm.bmHeight);
 if !(1..=512).contains(&w)||!(1..=512).contains(&h){return None}
 let mut data=vec![0u8;(w*h*4) as usize];
 let mut info=BITMAPINFO::default();
 info.bmiHeader=BITMAPINFOHEADER{biSize:size_of::<BITMAPINFOHEADER>() as u32,biWidth:w,biHeight:-h,biPlanes:1,biBitCount:32,..Default::default()};
 let dc=CreateCompatibleDC(None);
 if dc.is_invalid(){return None}
 let rows=GetDIBits(dc,bmp,0,h as u32,Some(data.as_mut_ptr().cast()),&mut info,DIB_RGB_COLORS);
 let _=DeleteDC(dc);
 if rows!=h{return None}
 for px in data.chunks_exact_mut(4){px.swap(0,2);}
 let mut bytes=Vec::new();
 let mut enc=png::Encoder::new(&mut bytes,w as u32,h as u32);
 enc.set_color(png::ColorType::Rgba);enc.set_depth(png::BitDepth::Eight);
 enc.write_header().ok()?.write_image_data(&data).ok()?;
 Some(format!("data:image/png;base64,{}",STANDARD.encode(bytes)))
}
#[test] fn windows_icon(){assert!(extract(&std::env::current_exe().unwrap()).unwrap().starts_with("data:image/png;base64,iVBOR"))}
