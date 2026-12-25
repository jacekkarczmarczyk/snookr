//! The updates from the releases on GitHub (SNKR-186), as in mdread: the page asks for the latest release; "install"
//! downloads its installer, checks its SHA-256 against the one GitHub tells, starts it and closes the app; the installer
//! starts the new version. Only HTTPS to the addresses of this repository; nothing is downloaded without a click.

use std::{fs, process::Command, time::Duration};

use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::AppHandle;
use ureq::{
    Agent,
    tls::{RootCerts, TlsConfig, TlsProvider},
};

const LATEST: &str = "https://api.github.com/repos/jacekkarczmarczyk/snookr/releases/latest";
const BY_TAG: &str = "https://api.github.com/repos/jacekkarczmarczyk/snookr/releases/tags/v";
const PAGES: &str = "https://github.com/jacekkarczmarczyk/snookr/releases/";
const DOWNLOADS: &str = "https://github.com/jacekkarczmarczyk/snookr/releases/download/";
const MAX_ANSWER: u64 = 1024 * 1024;
const MAX_DOWNLOAD: u64 = 128 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(5 * 60);
/// The error of a download with another SHA-256: the page has words for it
const CHECKSUM: &str = "checksum";

#[derive(Serialize)]
pub struct App {
    version: String,
    /// The version for development is not updated
    updates: bool,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Release {
    version: String,
    page: String,
    notes: String,
    /// It is newer than this one and has an installer
    newer: bool,
    #[serde(skip)]
    installer: Option<Installer>,
}

#[derive(Debug, PartialEq)]
struct Installer {
    url: String,
    sha256: String,
}

fn version_of(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> App {
    App { version: version_of(&app), updates: !cfg!(debug_assertions) && !app.config().identifier.ends_with(".dev") }
}

/// The latest release; none when there is none yet
#[tauri::command(async)]
pub fn update_latest(app: AppHandle) -> Result<Option<Release>, String> {
    release_at(LATEST, &version_of(&app))
}

/// The release of the version, for what is new in it; none when there is no such one
#[tauri::command(async)]
pub fn update_notes(app: AppHandle) -> Result<Option<Release>, String> {
    let version = version_of(&app);
    release_at(&format!("{BY_TAG}{version}"), &version)
}

/// Downloads the latest release, starts its installer and closes the app
#[tauri::command(async)]
pub fn update_install(app: AppHandle) -> Result<(), String> {
    let release = update_latest(app.clone())?.filter(|release| release.newer).ok_or("no newer release")?;
    let installer = release.installer.ok_or("no installer")?;
    let bytes = get(&installer.url, "application/octet-stream", MAX_DOWNLOAD)?.ok_or("no installer")?;
    if sha256(&bytes) != installer.sha256 {
        return Err(CHECKSUM.to_owned());
    }
    let folder = std::env::temp_dir().join("snookr-update");
    fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let file = folder.join(format!("Snookr-{}-setup.exe", release.version));
    fs::write(&file, &bytes).map_err(|error| error.to_string())?;
    // passive: only the progress is shown; the app is started again after it
    Command::new(&file).args(["/P", "/R", "/UPDATE"]).spawn().map_err(|error| error.to_string())?;
    app.exit(0);
    Ok(())
}

fn release_at(url: &str, current: &str) -> Result<Option<Release>, String> {
    let Some(body) = get(url, "application/vnd.github+json", MAX_ANSWER)? else {
        return Ok(None);
    };
    let release: Value = serde_json::from_slice(&body).map_err(|error| error.to_string())?;
    read_release(&release, current).map(Some)
}

fn read_release(release: &Value, current: &str) -> Result<Release, String> {
    let version = release["tag_name"].as_str().and_then(|tag| tag.strip_prefix('v')).filter(|version| parse(version).is_some()).ok_or("tag_name")?;
    let page = release["html_url"].as_str().filter(|url| url.starts_with(PAGES)).ok_or("html_url")?;
    let assets = release["assets"].as_array().map(Vec::as_slice).unwrap_or_default();
    let installer = assets.iter().find(|asset| asset["name"].as_str().is_some_and(|name| name.ends_with("-setup.exe"))).and_then(|asset| {
        let url = asset["browser_download_url"].as_str().filter(|url| url.starts_with(DOWNLOADS))?;
        let sha256 = asset["digest"].as_str()?.strip_prefix("sha256:").filter(|hex| hex.len() == 64)?;
        Some(Installer { url: url.to_owned(), sha256: sha256.to_ascii_lowercase() })
    });
    Ok(Release {
        version: version.to_owned(),
        page: page.to_owned(),
        notes: release["body"].as_str().unwrap_or_default().trim().to_owned(),
        newer: installer.is_some() && parse(version) > parse(current),
        installer,
    })
}

fn parse(version: &str) -> Option<(u32, u32, u32)> {
    let mut parts = version.split('.').map(|part| part.parse().ok());
    let version = (parts.next()??, parts.next()??, parts.next()??);
    parts.next().is_none().then_some(version)
}

fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// What is at the address; none when nothing is (404)
fn get(url: &str, accept: &str, most: u64) -> Result<Option<Vec<u8>>, String> {
    // the TLS and the certificates of Windows
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    let agent: Agent = Agent::config_builder().https_only(true).timeout_global(Some(TIMEOUT)).tls_config(tls).user_agent(concat!("Snookr/", env!("CARGO_PKG_VERSION"))).build().into();
    match agent.get(url).header("Accept", accept).call() {
        Ok(mut response) => response.body_mut().with_config().limit(most).read_to_vec().map(Some).map_err(|error| error.to_string()),
        Err(ureq::Error::StatusCode(404)) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn release(tag: &str, url: &str, digest: &str) -> Value {
        json!({
            "tag_name": tag,
            "html_url": format!("{PAGES}tag/{tag}"),
            "body": " ### Features\n- one ",
            "assets": [{ "name": "notes.txt" }, { "name": "Snookr_0.2.0_x64-setup.exe", "browser_download_url": url, "digest": digest }],
        })
    }

    #[test]
    fn reads_a_newer_release() {
        let url = format!("{DOWNLOADS}v0.2.0/Snookr_0.2.0_x64-setup.exe");
        let digest = format!("sha256:{}", "AB".repeat(32));
        let read = read_release(&release("v0.2.0", &url, &digest), "0.1.9").unwrap();
        assert!(read.newer);
        assert_eq!(read.notes, "### Features\n- one");
        assert_eq!(read.installer, Some(Installer { url: url.clone(), sha256: "ab".repeat(32) }));
        assert!(!read_release(&release("v0.2.0", &url, &digest), "0.2.0").unwrap().newer);
        assert!(!read_release(&release("v0.2.0", &url, &digest), "0.10.0").unwrap().newer);
    }

    #[test]
    fn takes_no_installer_from_elsewhere_or_without_its_sum() {
        let digest = format!("sha256:{}", "ab".repeat(32));
        assert!(!read_release(&release("v0.2.0", "https://example.com/Snookr-setup.exe", &digest), "0.1.0").unwrap().newer);
        assert!(!read_release(&release("v0.2.0", &format!("{DOWNLOADS}v0.2.0/a-setup.exe"), "md5:12"), "0.1.0").unwrap().newer);
        assert!(read_release(&release("nightly", DOWNLOADS, &digest), "0.1.0").is_err());
    }

    #[test]
    fn hashes() {
        assert_eq!(sha256(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}
