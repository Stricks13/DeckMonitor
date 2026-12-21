pub fn paths() -> Vec<(String, String)> {
    let n = std::thread::available_parallelism().map(|v| v.get()).unwrap_or(1).min(64);
    let mut result = vec![
        ("cpuclock".to_string(), "\\Processor Information(_Total)\\Processor Frequency".to_string()),
        ("diskread".to_string(), "\\PhysicalDisk(_Total)\\Disk Read Bytes/sec".to_string()),
        ("diskwrite".to_string(), "\\PhysicalDisk(_Total)\\Disk Write Bytes/sec".to_string()),
    ];
    for i in 0..n {
        result.push((
            format!("core{}", i),
            format!("\\Processor Information({},{})\\% Processor Time", 0, i),
        ));
    }
    result
}
