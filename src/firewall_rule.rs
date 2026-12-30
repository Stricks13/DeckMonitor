// Construct only a narrow inbound rule. No path, port, rule name or command
// string is accepted from the WebView. netsh.exe is launched without a shell.
use std::net::Ipv4Addr;

pub const OWNER: &str = "DeckMonitor companion v1 (6285bfb6)";
pub const PRIVATE: i32 = 2;
pub const PUBLIC: i32 = 4;
pub fn name(profile: i32) -> Result<&'static str, &'static str> {
    match profile {
        PRIVATE => Ok("DeckMonitor Mobile (Private) 6285bfb6"),
        PUBLIC => Ok("DeckMonitor Mobile (Public) 6285bfb6"),
        _ => Err("profile"),
    }
}
pub fn single_host(text: &str) -> Option<Ipv4Addr> {
    let ip = text
        .split_once('/')
        .map_or(Some(text), |(ip, mask)| {
            matches!(mask, "32" | "255.255.255.255").then_some(ip)
        })?
        .parse::<Ipv4Addr>()
        .ok()?;
    (ip.is_private() || ip.is_link_local()).then_some(ip)
}
pub fn arguments(
    action: &str,
    profile: i32,
    address: &str,
    exe: &str,
    port: u16,
    state: &str,
) -> Result<String, &'static str> {
    let rule = name(profile)?;
    if !matches!(state, "missing" | "matched" | "stale") {
        return Err("conflict");
    }
    if action == "remove" && state != "missing" {
        return Ok(format!(
            r#"advfirewall firewall delete rule name="{rule}" dir=in"#
        ));
    }
    if action != "allow"
        || port < 1024
        || exe.is_empty()
        || exe.contains(['"', '\n', '\r', '\0', '%'])
    {
        return Err("invalid");
    }
    let (scope, remote) = if profile == PRIVATE {
        ("private", "LocalSubnet".to_owned())
    } else {
        ("public", single_host(address).ok_or("address")?.to_string())
    };
    let (op, dir) = if state == "missing" {
        ("add", "dir=in")
    } else {
        ("set", "dir=in new")
    };
    Ok(format!(
        r#"advfirewall firewall {op} rule name="{rule}" {dir} description="{OWNER}" program="{exe}" protocol=TCP localport={port} remoteip={remote} profile={scope} action=allow enable=yes edge=no"#
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restricted_rules() {
        let exe = r"C:\Apps & Games\Deck Monitor.exe";
        let local = arguments("allow", PRIVATE, "", exe, 47821, "missing").unwrap();
        for part in [
            "add rule",
            "dir=in",
            "profile=private",
            "remoteip=LocalSubnet",
            "localport=47821",
            "protocol=TCP",
            "edge=no",
            exe,
        ] {
            assert!(local.contains(part));
        }
        let public = arguments("allow", PUBLIC, "192.168.2.3", exe, 50505, "stale").unwrap();
        assert!(
            public.contains("set rule")
                && public.contains("dir=in new")
                && public.contains("profile=public")
                && public.contains("remoteip=192.168.2.3 ")
        );
        for ip in [
            "",
            "*",
            "LocalSubnet",
            "192.168.0.0/24",
            "8.8.8.8",
            "192.168.1.1,10.0.0.1",
            "10.0.0.1 profile=any",
        ] {
            assert!(arguments("allow", PUBLIC, ip, exe, 47821, "missing").is_err());
        }
        for p in [0, 1, 3, 6, 7] {
            assert!(arguments("allow", p, "", exe, 47821, "missing").is_err());
        }
        assert!(arguments("allow", PRIVATE, "", exe, 22, "missing").is_err());
        assert!(arguments("remove", PUBLIC, "", exe, 47821, "conflict").is_err());
        assert!(arguments("remove", PRIVATE, "", exe, 47821, "stale")
            .unwrap()
            .contains("delete rule"));
    }
}
