// One certificate per PC, pinned out of band by the QR code.
use std::{io::{self,Read,Write}, net::TcpStream, path::Path, sync::Arc};
use rustls::{ServerConfig,ServerConnection,StreamOwned,pki_types::PrivatePkcs8KeyDer};
use sha2::{Digest,Sha256};

pub type Config = Arc<ServerConfig>;
pub fn identity(dir:&Path)->Result<(Config,String), Box<dyn std::error::Error>> {
    std::fs::create_dir_all(dir)?;
    let cert=dir.join("companion-cert.der");
    let key=dir.join("companion-key.der");
    if !cert.exists() && !key.exists() {
        let pair=rcgen::generate_simple_self_signed(vec!["deckmonitor.local".into()])?;
        let mut opts=std::fs::OpenOptions::new();
        #[cfg(unix)] { use std::os::unix::fs::OpenOptionsExt; opts.mode(0o600); }
        opts.write(true).create_new(true).open(&key)?.write_all(&pair.key_pair.serialize_der())?;
        std::fs::write(&cert,pair.cert.der())?;
    }
    let der=std::fs::read(cert)?;
    let pin=format!("{:x}",Sha256::digest(&der));
    let config=ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()?.with_no_client_auth()
        .with_single_cert(vec![der.into()],PrivatePkcs8KeyDer::from(std::fs::read(key)?).into())?;
    Ok((Arc::new(config),pin))
}

// Read the HTTP header once, replay it only to tungstenite. Retain any
// bytes beyond the header, including data already decrypted by rustls.
trait Duplex:Read+Write+Send{}
impl<T:Read+Write+Send> Duplex for T{}
pub struct Transport {
    inner:Box<dyn Duplex>,
    prefix:io::Cursor<Vec<u8>>,
}
impl Transport {
    pub fn open(s:TcpStream,cfg:Option<Config>)->io::Result<(Self,String)> {
        let inner:Box<dyn Duplex>=match cfg {
            Some(c)=>Box::new(StreamOwned::new(ServerConnection::new(c).map_err(io::Error::other)?,s)),
            None=>Box::new(s),
        };
        let mut t=Self{inner,prefix:io::Cursor::new(vec![])};
        let mut buf=vec![];
        let mut block=[0;2048];
        loop {
            let n=t.inner.read(&mut block)?;
            if n==0 || buf.len()+n>16384 {return Err(io::ErrorKind::InvalidData.into())}
            buf.extend_from_slice(&block[..n]);
            if let Some(i)=buf.windows(4).position(|w|w==b"\r\n\r\n") {
                let head=String::from_utf8_lossy(&buf[..i+4]).into_owned();
                t.prefix=io::Cursor::new(buf);
                return Ok((t,head))
            }
        }
    }
}
impl Read for Transport {
    fn read(&mut self,b:&mut[u8])->io::Result<usize>{
        match self.prefix.read(b)? {0=>self.inner.read(b),n=>Ok(n)}
    }
}
impl Write for Transport {
    fn write(&mut self,b:&[u8])->io::Result<usize>{self.inner.write(b)}
    fn flush(&mut self)->io::Result<()>{self.inner.flush()}
}
